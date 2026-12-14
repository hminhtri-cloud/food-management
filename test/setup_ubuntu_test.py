"""Installer tests: temporary files and mocked commands only, no sudo/cloud/DB."""
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/setup-ubuntu.py"
spec = importlib.util.spec_from_file_location("bepnha_setup", SCRIPT)
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


class FakeInstaller(setup.Installer):
    def __init__(self, args):
        super().__init__(args)
        self.commands = []

    def run(self, command, **kwargs):
        self.commands.append((command, kwargs))
        return ""


class SetupTests(unittest.TestCase):
    def test_passwordless_sudo_does_not_prompt_for_validation_password(self):
        args = setup.parser().parse_args([])
        instance = FakeInstaller(args)
        instance.authorize_sudo()
        self.assertEqual(instance.commands, [
            (["sudo", "-n", "true"], {"capture": True})
        ])

    def test_password_required_sudo_validates_once_then_checks_noninteractive_access(self):
        instance = FakeInstaller(setup.parser().parse_args([]))
        calls = []
        def run(command, **kwargs):
            calls.append(command)
            if len(calls) == 1:
                raise setup.SetupError("password required")
            return ""
        instance.run = run
        instance.authorize_sudo()
        self.assertEqual(calls, [
            ["sudo", "-n", "true"], ["sudo", "-v"], ["sudo", "-n", "true"]
        ])

    def test_failed_sudo_authentication_stops_before_installation(self):
        instance = FakeInstaller(setup.parser().parse_args([]))
        calls = []
        def run(command, **kwargs):
            calls.append(command)
            raise setup.SetupError("authentication failed")
        instance.run = run
        instance.guard_runtime = lambda: self.fail("Must not inspect/install after auth failure")
        with self.assertRaises(setup.SetupError):
            instance.dependencies()
        self.assertEqual(calls, [["sudo", "-n", "true"], ["sudo", "-v"]])

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name) / "runtime"

    def tearDown(self):
        self.temp.cleanup()

    def installer(self, *flags):
        args = setup.parser().parse_args(["--app-dir", str(self.root), *flags])
        instance = FakeInstaller(args)
        instance.state = setup.load_state(self.root, setup.SOURCE_COMMIT)
        instance.source.mkdir()
        (instance.source / "compose.yaml").write_text("services: {}\n")
        return instance

    def test_new_state_is_private_and_has_installation_id(self):
        state = setup.load_state(self.root, setup.SOURCE_COMMIT)
        self.assertEqual(state["source_commit"], setup.SOURCE_COMMIT)
        self.assertFalse(state["complete"])
        self.assertEqual(self.root.stat().st_mode & 0o777, 0o700)
        self.assertEqual((self.root / ".setup-state.json").stat().st_mode & 0o777, 0o600)

    def test_existing_state_reuses_the_same_identity(self):
        first = setup.load_state(self.root, setup.SOURCE_COMMIT)
        self.assertEqual(setup.load_state(self.root, setup.SOURCE_COMMIT), first)

    def test_legacy_directory_is_never_adopted(self):
        self.root.mkdir()
        old = self.root / ".env"
        old.write_text("private original")
        with self.assertRaises(setup.SetupError):
            setup.load_state(self.root, setup.SOURCE_COMMIT)
        self.assertEqual(old.read_text(), "private original")
        self.assertFalse((self.root / ".setup-state.json").exists())

    def test_different_source_revision_is_not_an_implicit_upgrade(self):
        setup.load_state(self.root, setup.SOURCE_COMMIT)
        with self.assertRaises(setup.SetupError):
            setup.load_state(self.root, "a" * 40)

    def test_invalid_installation_id_is_rejected(self):
        setup.load_state(self.root, setup.SOURCE_COMMIT)
        path = self.root / ".setup-state.json"
        data = json.loads(path.read_text()); data["id"] = "';DROP"
        path.write_text(json.dumps(data))
        with self.assertRaises(setup.SetupError):
            setup.load_state(self.root, setup.SOURCE_COMMIT)

    def test_private_write_never_follows_symlinks(self):
        self.root.mkdir()
        target = self.root / "real"
        target.write_text("original")
        alias = self.root / "alias"
        alias.symlink_to(target)
        with self.assertRaises(setup.SetupError):
            setup.private_write(alias, "replaced")
        self.assertEqual(target.read_text(), "original")

    def test_exclusive_write_does_not_overwrite_existing_file(self):
        self.root.mkdir()
        target = self.root / "file"
        setup.private_write(target, "old", exclusive=True)
        with self.assertRaises(FileExistsError):
            setup.private_write(target, "new", exclusive=True)
        self.assertEqual(target.read_text(), "old")

    def test_empty_database_plan_creates_only_new_resources(self):
        self.assertEqual(setup.database_plan({"roleExists": False, "databaseExists": False}, "own"), (True, True))

    def test_owned_database_is_reused(self):
        info = {"roleExists": True, "roleMarker": "own", "databaseExists": True,
                "databaseMarker": "own", "databaseOwner": setup.DB_USER}
        self.assertEqual(setup.database_plan(info, "own"), (False, False))

    def test_unknown_existing_role_is_never_reset(self):
        with self.assertRaises(setup.SetupError):
            setup.database_plan({"roleExists": True, "roleMarker": None, "databaseExists": False}, "own")

    def test_unknown_database_is_never_migrated(self):
        info = {"roleExists": True, "roleMarker": "own", "databaseExists": True,
                "databaseMarker": "other", "databaseOwner": setup.DB_USER}
        with self.assertRaises(setup.SetupError):
            setup.database_plan(info, "own")

    def test_database_with_wrong_owner_is_never_adopted(self):
        info = {"roleExists": True, "roleMarker": "own", "databaseExists": True,
                "databaseMarker": "own", "databaseOwner": "someone_else"}
        with self.assertRaises(setup.SetupError):
            setup.database_plan(info, "own")

    def test_interrupted_owned_role_can_continue_with_new_database(self):
        info = {"roleExists": True, "roleMarker": "own", "databaseExists": False}
        self.assertEqual(setup.database_plan(info, "own"), (False, True))

    def test_config_is_private_and_rerun_keeps_database_and_jwt_secrets(self):
        instance = self.installer()
        instance.config()
        before = (self.root / ".env").read_bytes()
        instance.config()
        self.assertEqual((self.root / ".env").read_bytes(), before)
        self.assertEqual((self.root / ".env").stat().st_mode & 0o777, 0o600)
        values = setup.read_config(self.root / ".env")
        self.assertEqual(len(values["DB_PASSWORD"]), 64)
        self.assertEqual(len(values["JWT_ACCESS_SECRET"]), 96)
        for command, kwargs in instance.commands:
            self.assertNotIn(values["DB_PASSWORD"], " ".join(command))
            self.assertNotIn(values["JWT_ACCESS_SECRET"], " ".join(command))

    def test_missing_env_for_existing_database_does_not_regenerate_password(self):
        instance = self.installer()
        instance.state["database_ready"] = True
        with self.assertRaises(setup.SetupError):
            instance.config()
        self.assertFalse((self.root / ".env").exists())

    def test_user_modified_compose_env_is_not_overwritten(self):
        instance = self.installer()
        instance.config()
        path = self.root / ".env.compose"
        path.write_text("custom configuration\n")
        with self.assertRaises(setup.SetupError):
            instance.config()
        self.assertEqual(path.read_text(), "custom configuration\n")

    def test_user_modified_compose_yaml_is_not_overwritten(self):
        instance = self.installer()
        instance.config()
        path = self.root / "compose.yaml"
        path.write_text("custom yaml\n")
        with self.assertRaises(setup.SetupError):
            instance.config()
        self.assertEqual(path.read_text(), "custom yaml\n")

    def test_runtime_env_with_wrong_database_is_rejected(self):
        instance = self.installer()
        instance.config()
        path = self.root / ".env"
        path.write_text(path.read_text().replace('"food_management"', '"other_database"'))
        with self.assertRaises(setup.SetupError):
            setup.read_config(path)

    def test_migrate_and_seed_close_stdin_and_wait_for_health(self):
        instance = self.installer()
        instance.deploy()
        commands = instance.commands
        self.assertIn("build", commands[0][0])
        migration, seed, start = commands[1:]
        self.assertIn("migrate", migration[0])
        self.assertIn("seed", seed[0])
        self.assertEqual(migration[1]["data"], "")
        self.assertEqual(seed[1]["data"], "")
        self.assertIn("-T", migration[0])
        self.assertIn("--wait", start[0])
        self.assertIn("--wait-timeout", start[0])

    def test_existing_installation_only_checks_health_and_optional_admin(self):
        instance = self.installer("--skip-admin")
        instance.state["complete"] = True
        calls = []
        instance.preflight = lambda: None
        instance.dependencies = lambda: self.fail("Must not reinstall packages")
        instance.checkout = lambda: self.fail("Must not checkout source")
        instance.database = lambda: self.fail("Must not mutate DB")
        instance.deploy = lambda: self.fail("Must not redeploy")
        instance.check = lambda: calls.append("check")
        instance.admin = lambda: calls.append("admin")
        instance.summary = lambda: calls.append("summary")
        instance.execute()
        self.assertEqual(calls, ["check", "admin", "summary"])

    def test_check_mode_does_not_create_or_change_admin_accounts(self):
        instance = self.installer("--check")
        instance.state["complete"] = True
        calls = []
        instance.preflight = lambda: None
        instance.check = lambda: calls.append("check")
        instance.admin = lambda: self.fail("Must not prompt or grant roles")
        instance.summary = lambda: calls.append("summary")
        instance.execute()
        self.assertEqual(calls, ["check", "summary"])

    def test_health_rejects_wrong_release_portal_or_capabilities(self):
        good = {"portal": "admin", "release": "test",
                "capabilities": ["admin-web-v1", "admin-user-roles-v1"]}
        setup.validate_health(good, "admin", "test")
        for change in [{"release": "old"}, {"portal": "user"}, {"capabilities": []}]:
            with self.assertRaises(setup.SetupError):
                setup.validate_health({**good, **change}, "admin", "test")

    def test_public_ip_override_does_not_query_network(self):
        with patch.object(setup, "urlopen", side_effect=AssertionError("No network")):
            self.assertEqual(setup.public_ip("20.24.82.109"), "20.24.82.109")

    def test_missing_azure_metadata_does_not_guess_client_ip(self):
        with patch.object(setup, "urlopen", side_effect=TimeoutError()):
            self.assertIsNone(setup.public_ip())

    def test_skip_admin_never_reads_password(self):
        instance = self.installer("--skip-admin")
        with patch("builtins.input", side_effect=AssertionError("Must not read")), \
                patch.object(setup.getpass, "getpass", side_effect=AssertionError("Must not read")):
            instance.admin()

    def test_admin_password_is_stdin_not_command_line_or_log(self):
        instance = self.installer()
        password = "private-test-pass-not-production"
        output = io.StringIO()
        with patch.object(setup.sys.stdin, "isatty", return_value=True), \
                patch("builtins.input", return_value="Example@Example.invalid"), \
                patch.object(setup.getpass, "getpass", side_effect=[password, password]), \
                contextlib.redirect_stdout(output):
            instance.admin()
        self.assertEqual(len(instance.commands), 1)
        command, kwargs = instance.commands[0]
        self.assertNotIn(password, " ".join(command))
        self.assertTrue(kwargs["sensitive"])
        self.assertEqual(json.loads(kwargs["data"]), {"email": "example@example.invalid", "password": password})
        self.assertNotIn(password, output.getvalue())

    def test_admin_password_mismatch_does_not_run_docker(self):
        instance = self.installer()
        with patch.object(setup.sys.stdin, "isatty", return_value=True), \
                patch("builtins.input", return_value="test@example.invalid"), \
                patch.object(setup.getpass, "getpass", side_effect=["password-one", "password-two"]):
            with self.assertRaises(setup.SetupError):
                instance.admin()
        self.assertEqual(instance.commands, [])

    def test_summary_without_metadata_asks_for_real_ip_not_an_executable_placeholder(self):
        instance = self.installer()
        output = io.StringIO()
        with patch.object(setup, "public_ip", return_value=None), contextlib.redirect_stdout(output):
            instance.summary()
        text = output.getvalue()
        self.assertIn("read -r VM_IP", text)
        self.assertNotIn("THAY_BANG", text)
        self.assertIn("KHÔNG DÁN TRONG SSH", text)
        result = json.loads((self.root / "setup-result.json").read_text())
        self.assertIsNone(result["azurePublicIp"])

    def test_summary_uses_azure_public_ip_when_available(self):
        instance = self.installer()
        output = io.StringIO()
        with patch.object(setup, "public_ip", return_value="20.24.82.109"), contextlib.redirect_stdout(output):
            instance.summary()
        self.assertIn('export VM_IP="20.24.82.109"', output.getvalue())
        self.assertNotIn("read -r VM_IP", output.getvalue())

    def test_database_error_stops_before_migration_or_start(self):
        instance = self.installer("--skip-admin")
        calls = []
        instance.preflight = lambda: None
        instance.dependencies = lambda: calls.append("packages")
        instance.checkout = lambda: calls.append("source")
        instance.config = lambda: calls.append("config")
        def denied():
            raise setup.SetupError("Unmanaged database")
        instance.database = denied
        instance.backup = lambda: self.fail("Must not back up/adopt unmanaged database")
        instance.deploy = lambda: self.fail("Must not migrate or start")
        with self.assertRaises(setup.SetupError):
            instance.execute()
        self.assertEqual(calls, ["packages", "source", "config"])
        self.assertFalse(instance.state["complete"])

    def test_health_timeout_is_error_not_false_pass(self):
        instance = self.installer()
        with patch.object(setup, "urlopen", side_effect=TimeoutError()):
            with self.assertRaises(setup.SetupError):
                instance.check()

    def test_foreign_compose_project_is_rejected_without_stopping_it(self):
        instance = self.installer()
        def run(command, **kwargs):
            if "inspect" in command:
                return json.dumps([{"Config": {"Labels": {
                    "com.docker.compose.project.working_dir": "/another/deployment"}},
                    "State": {"Running": True}}])
            return "container-id"
        instance.run = run
        with patch.object(setup.shutil, "which", return_value="/usr/bin/docker"):
            with self.assertRaises(setup.SetupError):
                instance.guard_runtime()

    def test_busy_port_without_managed_container_is_rejected(self):
        instance = self.installer()
        with patch.object(setup.shutil, "which", return_value=None), \
                patch.object(setup.socket, "socket") as socket:
            socket.return_value.__enter__.return_value.bind.side_effect = OSError("busy")
            with self.assertRaises(setup.SetupError):
                instance.guard_runtime()
        self.assertEqual(instance.commands, [])

    def test_owned_running_containers_can_keep_their_ports(self):
        instance = self.installer()
        calls = []
        def run(command, **kwargs):
            calls.append(command)
            if "inspect" in command:
                return json.dumps([{"Config": {"Labels": {
                    "com.docker.compose.project.working_dir": str(self.root),
                    "com.docker.compose.service": service}},
                    "State": {"Running": True}} for service in ("user", "admin")])
            return "user-id\nadmin-id"
        instance.run = run
        with patch.object(setup.shutil, "which", return_value="/usr/bin/docker"), \
                patch.object(setup.socket, "socket") as socket:
            socket.return_value.__enter__.return_value.bind.side_effect = OSError("busy")
            instance.guard_runtime()
        self.assertFalse(any("stop" in c or "rm" in c or "kill" in c for c in calls))

    def test_stopped_container_does_not_justify_a_busy_port(self):
        instance = self.installer()
        def run(command, **kwargs):
            if "inspect" in command:
                return json.dumps([{"Config": {"Labels": {
                    "com.docker.compose.project.working_dir": str(self.root),
                    "com.docker.compose.service": "user"}},
                    "State": {"Running": False}}])
            return "stopped-id"
        instance.run = run
        with patch.object(setup.shutil, "which", return_value="/usr/bin/docker"), \
                patch.object(setup.socket, "socket") as socket:
            socket.return_value.__enter__.return_value.bind.side_effect = OSError("busy")
            with self.assertRaises(setup.SetupError):
                instance.guard_runtime()


if __name__ == "__main__":
    unittest.main()
