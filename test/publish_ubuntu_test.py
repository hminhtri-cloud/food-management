"""Offline-only tests: no root, packages, cloud deployment, real token or DNS."""
import base64
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch
import uuid

spec = importlib.util.spec_from_file_location(
    "publish", Path(__file__).resolve().parents[1] / "scripts/publish-ubuntu.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class PublishTests(unittest.TestCase):
    def token(self, tid):
        # Synthetic test material, not a valid Cloudflare credential.
        return base64.b64encode(json.dumps(
            {"a": "test-account", "t": tid, "s": "NOT-A-REAL-SECRET"}).encode()).decode()

    def publisher(self):
        return m.Publisher(m.parser().parse_args([]))

    def test_demo_hostname(self):
        self.assertEqual(m.hostname(" Demo-API.Example.COM "), "demo-api.example.com")

    def test_bad_or_sensitive_hostnames(self):
        for host in ["https://demo.example.com", "127.0.0.1", "localhost",
                     "demo.example.com:3000", "demo.example.com/a", "x@demo.example.com",
                     "x\n.example.com", "a..com", "-a.example.com",
                     "api.hminhtri.cloud", "admin-api.hminhtri.cloud", "test.local"]:
            with self.subTest(host=host), self.assertRaises(m.PublishError):
                m.hostname(host)

    def test_uuid_is_canonical(self):
        tid = str(uuid.uuid4())
        self.assertEqual(m.tunnel_id(tid.upper()), tid)

    def test_production_tunnel_is_rejected(self):
        with self.assertRaises(m.PublishError):
            m.tunnel_id(next(iter(m.PROTECTED_TUNNELS)))

    def test_token_identity_matches(self):
        tid = str(uuid.uuid4())
        token = self.token(tid)
        self.assertEqual(m.validate_token(token, tid), token)

    def test_wrong_tunnel_token_never_installs(self):
        token = self.token(str(uuid.uuid4()))
        with self.assertRaises(m.PublishError) as error:
            m.validate_token(token, str(uuid.uuid4()))
        self.assertNotIn(token, str(error.exception))

    def test_invalid_token_does_not_leak_input_in_errors(self):
        for token in ["do-not-print-me", "cloudflared service install abc",
                      "x" * 17000, base64.b64encode(b'{"a":"x"}').decode()]:
            with self.assertRaises(m.PublishError) as error:
                m.validate_token(token, str(uuid.uuid4()))
            self.assertNotIn(token, str(error.exception))

    def test_production_token_is_rejected(self):
        token = self.token(next(iter(m.PROTECTED_TUNNELS)))
        with self.assertRaises(m.PublishError):
            m.validate_token(token, str(uuid.uuid4()))

    def release(self):
        return {"tag_name": "2026.1.0", "assets": [{
            "name": "cloudflared-linux-amd64", "digest": "sha256:" + "a" * 64,
            "browser_download_url": "https://github.com/cloudflare/cloudflared/releases/download/2026.1.0/cloudflared-linux-amd64"}]}

    def test_official_release_with_digest(self):
        result = m.release_asset(self.release())
        self.assertEqual(result["sha256"], "a" * 64)
        self.assertEqual(result["version"], "2026.1.0")

    def test_download_requires_official_exact_url_and_sha256(self):
        for change in [{"digest": None}, {"digest": "md5:" + "a" * 32},
                       {"browser_download_url": "https://other.example.com/cloudflared"}]:
            data = self.release()
            data["assets"][0].update(change)
            with self.assertRaises(m.PublishError):
                m.release_asset(data)

    def test_old_or_ambiguous_version_is_rejected(self):
        for tag in ["2024.12.0", "2025.3.0", "latest", "../2026.1.0"]:
            data = self.release()
            data["tag_name"] = tag
            with self.assertRaises(m.PublishError):
                m.release_asset(data)

    def test_existing_loopback_listeners_are_allowed(self):
        m.check_loopback("LISTEN 0 100 127.0.0.1:3000 0.0.0.0:*\n"
                         "LISTEN 0 100 [::1]:5432 [::]:*\n"
                         "LISTEN 0 100 0.0.0.0:22 0.0.0.0:*")

    def test_public_api_or_database_listener_is_rejected(self):
        for address in ["0.0.0.0:3000", "*:3010", "[::]:5432", "10.0.0.4:3000"]:
            with self.assertRaises(m.PublishError):
                m.check_loopback(f"LISTEN 0 100 {address} 0.0.0.0:*")

    def test_health_must_match_portal_and_release(self):
        expected = {"portal": "user", "release": "release-1"}
        self.assertTrue(m.matching_health(expected, expected))
        for actual in [{"portal": "admin", "release": "release-1"},
                       {"portal": "user", "release": "old"}, {}]:
            self.assertFalse(m.matching_health(actual, expected))

    def test_service_keeps_secret_out_of_arguments_and_uses_sandbox(self):
        text = m.service_text()
        self.assertIn("--token-file %d/tunnel-token", text)
        self.assertNotIn("--token ", text)
        self.assertIn("LoadCredential=", text)
        self.assertIn("DynamicUser=yes", text)
        self.assertIn("NoNewPrivileges=yes", text)
        self.assertIn("ProtectSystem=strict", text)
        self.assertNotIn("0.0.0.0", text)

    def test_root_writer_is_exclusive_and_rejects_symlinks(self):
        self.assertIn("O_EXCL", m.WRITE)
        self.assertIn("O_NOFOLLOW", m.WRITE)
        self.assertIn("p.read_bytes()!=data", m.WRITE)
        self.assertNotIn("os.replace", m.WRITE)

    def test_subprocess_failure_does_not_print_credentials(self):
        pub = self.publisher()
        result = subprocess.CompletedProcess(["sudo"], 1, "secret-token", "private-data")
        with patch.object(m.subprocess, "run", return_value=result):
            with self.assertRaises(m.PublishError) as error:
                pub.sudo("python3", "-c", m.WRITE, "/tmp/not-executed", "600",
                         data="secret-token")
        self.assertNotIn("secret-token", str(error.exception))
        self.assertNotIn("private-data", str(error.exception))

    def test_same_hostname_for_two_portals_is_rejected(self):
        pub = self.publisher()
        with patch("builtins.input", side_effect=[
            "demo.example.com", "demo.example.com", str(uuid.uuid4())]):
            with self.assertRaises(m.PublishError):
                pub.choose()

    def test_existing_configuration_is_reused_without_prompt(self):
        pub = self.publisher()
        pub.state = {"format": m.FORMAT, "owner_uid": 1234, "user_host": "user.example.com",
                     "admin_host": "admin.example.com", "tunnel_id": str(uuid.uuid4())}
        before = pub.state.copy()
        with patch("builtins.input", side_effect=AssertionError("Must not prompt")):
            pub.choose()
        self.assertEqual(pub.state, before)

    def test_existing_configuration_is_not_silently_changed(self):
        pub = self.publisher()
        pub.state = {"user_host": "user.example.com", "admin_host": "admin.example.com",
                     "tunnel_id": str(uuid.uuid4())}
        pub.args.user_hostname = "another.example.com"
        with self.assertRaises(m.PublishError):
            pub.choose()

    def test_check_mode_does_not_install_or_write(self):
        pub = self.publisher()
        pub.args.check = True
        pub.state = {"user_host": "user.example.com", "admin_host": "admin.example.com",
                     "tunnel_id": str(uuid.uuid4())}
        pub.preflight = lambda: None
        pub.exists = lambda p: True
        pub.install = lambda: self.fail("Check must not install or enable service")
        pub.check = lambda: None
        pub.summary = lambda: None
        pub.execute()

    def test_check_without_existing_install_fails_before_prompts(self):
        pub = self.publisher()
        pub.args.check = True
        pub.preflight = lambda: None
        pub.choose = lambda: self.fail("Must not ask for credentials")
        with self.assertRaises(m.PublishError):
            pub.execute()

    def test_https_check_retries_then_passes(self):
        pub = self.publisher()
        pub.state = {"user_host": "user.example.com", "admin_host": "admin.example.com"}
        pub.local = {x: {"portal": x, "release": "test"} for x in ["user", "admin"]}
        calls = []
        def get(url):
            calls.append(url)
            return {"portal": "user" if "user." in url else "admin",
                    "release": "old" if len(calls) <= 2 else "test"}
        pub.get_json = get
        with patch.object(m.time, "sleep"):
            pub.check()
        self.assertEqual(len(calls), 4)

    def test_failed_public_health_never_reports_pass(self):
        pub = self.publisher()
        pub.state = {"user_host": "user.example.com", "admin_host": "admin.example.com"}
        pub.local = {"user": {"portal": "user", "release": "test"},
                     "admin": {"portal": "admin", "release": "test"}}
        pub.get_json = lambda url: {}
        output = io.StringIO()
        with patch.object(m.time, "sleep"), contextlib.redirect_stdout(output):
            with self.assertRaises(m.PublishError):
                pub.check()
        self.assertNotIn("PASS", output.getvalue())


if __name__ == "__main__":
    unittest.main()
