#!/usr/bin/env python3
"""Publish existing Bep Nha APIs with a dedicated remotely-managed CF tunnel."""
import argparse
import base64
import fcntl
import getpass
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
import tempfile
import time
from urllib.request import Request, urlopen
import uuid

FORMAT = "bepnha-public-https-v1"
ETC = Path("/etc/bepnha-public")
OPT = Path("/opt/bepnha-public")
UNIT = Path("/etc/systemd/system/bepnha-public.service")
SERVICE = "bepnha-public.service"
# Never join the production tunnel or take over its two hostnames by mistake.
PROTECTED_HOSTS = {"api.hminhtri.cloud", "admin-api.hminhtri.cloud"}
PROTECTED_TUNNELS = {"7a59dce6-492f-4b2e-916c-45bcd3a574d2"}
RELEASE_API = "https://api.github.com/repos/cloudflare/cloudflared/releases/latest"


class PublishError(RuntimeError):
    pass


def hostname(value):
    value = value.strip().lower()
    if (len(value) > 253 or "." not in value
            or not all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
                       for label in value.split("."))
            or re.fullmatch(r"[\d.]+", value)
            or value.endswith((".local", ".localhost", ".internal"))
            or value in PROTECTED_HOSTS):
        raise PublishError("Hostname không hợp lệ hoặc là domain production được bảo vệ.")
    return value


def tunnel_id(value):
    try:
        result = str(uuid.UUID(value))
    except (ValueError, AttributeError):
        raise PublishError("Tunnel ID phải là UUID lấy từ Cloudflare Dashboard.")
    if result in PROTECTED_TUNNELS:
        raise PublishError("Không dùng tunnel production. Hãy tạo tunnel demo riêng.")
    return result


def validate_token(raw, expected_id):
    """Validate identity without printing the secret or treating it as an API token."""
    try:
        if not 40 <= len(raw) <= 16384 or not re.fullmatch(r"[A-Za-z0-9_+/=-]+", raw):
            raise ValueError()
        data = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)))
        if (not isinstance(data, dict)
                or not all(isinstance(data.get(k), str) and data[k] for k in ("a", "s"))):
            raise ValueError()
        actual = tunnel_id(data.get("t"))
    except (ValueError, TypeError, KeyError, PublishError):
        raise PublishError("Token tunnel không đúng định dạng; chỉ dán token, không dán cả lệnh cài.")
    if actual != expected_id:
        raise PublishError("Token không thuộc Tunnel ID đã chọn. Không cài connector.")
    return raw


def release_asset(data):
    tag = data.get("tag_name", "")
    match = re.fullmatch(r"(\d{4})\.(\d+)\.(\d+)", tag)
    if not match or tuple(map(int, match.groups())) < (2025, 4, 0):
        raise PublishError("Bản cloudflared không hỗ trợ --token-file.")
    asset = next((a for a in data.get("assets", [])
                  if a.get("name") == "cloudflared-linux-amd64"), None)
    if not asset or not re.fullmatch(r"sha256:[0-9a-f]{64}", asset.get("digest") or ""):
        raise PublishError("GitHub chưa cung cấp SHA256 cho binary; dừng, không cài file chưa xác minh.")
    expected_url = f"https://github.com/cloudflare/cloudflared/releases/download/{tag}/cloudflared-linux-amd64"
    if asset.get("browser_download_url") != expected_url:
        raise PublishError("URL binary không thuộc bản phát hành Cloudflare chính thức.")
    return {"version": tag, "url": expected_url, "sha256": asset["digest"][7:]}


def check_loopback(output):
    for line in output.splitlines():
        fields = line.split()
        if len(fields) < 5:
            continue
        local = fields[3]
        host, _, port = local.rpartition(":")
        if port in {"3000", "3010", "5432"} and host not in {"127.0.0.1", "[::1]", "::1"}:
            raise PublishError(f"Cổng {port} đang nghe ngoài loopback. Kiểm tra lại trước khi public.")


def matching_health(data, expected):
    return (data.get("portal") == expected["portal"]
            and data.get("release") == expected["release"]
            and bool(data.get("release")))


def service_text():
    return f"""# {FORMAT}
[Unit]
Description=Bep Nha demo public HTTPS tunnel
Wants=network-online.target
After=network-online.target

[Service]
Type=simple
DynamicUser=yes
LoadCredential=tunnel-token:{ETC}/tunnel.token
ExecStart={OPT}/cloudflared tunnel --no-autoupdate --loglevel warn run --token-file %d/tunnel-token
Restart=on-failure
RestartSec=5
TimeoutStartSec=0
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
CapabilityBoundingSet=

[Install]
WantedBy=multi-user.target
"""


# Privileged writes are exclusive or identical-only. Secrets travel on stdin,
# never in command arguments; existing/symlink files are never overwritten.
WRITE = r"""
import os,sys
from pathlib import Path
p=Path(sys.argv[1]);mode=int(sys.argv[2],8);data=sys.stdin.buffer.read()
if p.is_symlink():raise SystemExit(2)
if p.exists():
 if p.stat().st_uid!=0 or p.read_bytes()!=data:raise SystemExit(3)
 os.chmod(p,mode)
else:
 fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,mode)
 with os.fdopen(fd,"wb") as f:f.write(data)
"""


class Publisher:
    def __init__(self, args):
        self.args = args
        self.state = None
        self.local = {}

    def run(self, command, *, data=None, check=True, quiet=False):
        result = subprocess.run(command, input=data, text=True,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if check and result.returncode:
            # Never echo arbitrary subprocess output: it may contain credentials.
            raise PublishError(f"Lệnh {Path(command[0]).name} thất bại (exit {result.returncode}); không in secret/log.")
        return result

    def sudo(self, *args, **kw):
        return self.run(["sudo", "-n", *args], **kw)

    def exists(self, path):
        # Refuse dangling symlinks too.
        return (self.sudo("test", "-e", str(path), check=False).returncode == 0
                or self.sudo("test", "-L", str(path), check=False).returncode == 0)

    def write(self, path, data, mode="600"):
        self.sudo("python3", "-c", WRITE, str(path), mode, data=data)

    def read_json(self, path):
        try:
            return json.loads(self.sudo("cat", str(path)).stdout)
        except (ValueError, TypeError):
            raise PublishError("Marker không hợp lệ; không nhận cấu hình có sẵn.")

    def get_json(self, url):
        request = Request(url, headers={"User-Agent": FORMAT, "Cache-Control": "no-cache"})
        with urlopen(request, timeout=12) as response:
            if response.status != 200 or response.geturl() != url:
                raise PublishError("Health bị redirect hoặc không trả HTTP 200.")
            return json.load(response)

    def preflight(self):
        if os.geteuid() == 0:
            raise PublishError("Chạy bằng azureuser, không sudo cả script.")
        os_release = Path("/etc/os-release")
        text = os_release.read_text() if os_release.exists() else ""
        if (not re.search(r'^ID="?ubuntu"?$', text, re.M)
                or 'VERSION_ID="24.04"' not in text or platform.machine() != "x86_64"):
            raise PublishError("Script dành cho VM Ubuntu 24.04 x64, không chạy trên Mac.")
        if self.sudo("true", check=False).returncode:
            self.run(["sudo", "-v"])
            self.sudo("true")
        guarded = (ETC, OPT, UNIT, ETC / "managed.json", ETC / "tunnel.token",
                   OPT / "release.json", OPT / "cloudflared")
        for path in guarded:
            if self.sudo("test", "-L", str(path), check=False).returncode == 0:
                raise PublishError("Đường dẫn quản lý là symlink; không đi theo hoặc ghi đè.")
            if self.exists(path):
                if self.sudo("stat", "-c", "%u", str(path)).stdout.strip() != "0":
                    raise PublishError("Cấu hình có sẵn không thuộc root; không nhận/ghi đè.")
        if self.exists(ETC / "managed.json"):
            self.state = self.read_json(ETC / "managed.json")
            if self.state.get("format") != FORMAT or self.state.get("owner_uid") != os.getuid():
                raise PublishError("Marker không thuộc installer/user này.")
        elif any(self.exists(p) for p in (ETC, OPT, UNIT)):
            raise PublishError("Đã có thư mục/service không có marker của script; không ghi đè.")
        if (not self.state
                and self.run(["pgrep", "-x", "cloudflared"], check=False).returncode == 0):
            raise PublishError("VM có tiến trình cloudflared khác; dùng VM demo riêng.")
        # Refuse a host already used by another Cloudflare deployment.
        for unit in ("cloudflared.service", "cloudflared-update.service"):
            if self.sudo("systemctl", "is-active", "--quiet", unit, check=False).returncode == 0:
                raise PublishError("VM đang có cloudflared khác hoạt động; không thay production.")
        check_loopback(self.run(["ss", "-ltnH"]).stdout)
        for portal, port in (("user", 3000), ("admin", 3010)):
            try:
                health = self.get_json(f"http://127.0.0.1:{port}/api/health")
            except Exception:
                raise PublishError(f"Backend {portal} chưa healthy. Chạy setup-ubuntu.py trước.")
            if health.get("portal") != portal or not health.get("release"):
                raise PublishError(f"Health {portal} không đúng backend Bếp Nhà.")
            self.local[portal] = health

    def choose(self):
        existing = self.state or {}
        values = {
            "user_host": hostname(self.args.user_hostname or existing.get("user_host")
                                  or input("Domain Swagger USER (không có https://): ")),
            "admin_host": hostname(self.args.admin_hostname or existing.get("admin_host")
                                   or input("Domain Swagger ADMIN (không có https://): ")),
            "tunnel_id": tunnel_id(self.args.tunnel_id or existing.get("tunnel_id")
                                   or input("Tunnel ID của tunnel DEMO MỚI: ").strip()),
        }
        if values["user_host"] == values["admin_host"]:
            raise PublishError("User/Admin cần hai hostname khác nhau.")
        if existing and any(existing.get(k) != v for k, v in values.items()):
            raise PublishError("Cấu hình khác lần cài trước; không tự đổi tunnel hoặc domain.")
        self.state = existing or {"format": FORMAT, "owner_uid": os.getuid(), **values}

    def install(self):
        print("[1/3] Chuẩn bị connector riêng; không mở cổng inbound...", flush=True)
        for folder, mode in ((ETC, "700"), (OPT, "755")):
            self.sudo("install", "-d", "-m", mode, "-o", "root", "-g", "root", str(folder))
        self.write(ETC / "managed.json", json.dumps(self.state, sort_keys=True) + "\n")
        token_path = ETC / "tunnel.token"
        if not self.exists(token_path):
            if not sys.stdin.isatty():
                raise PublishError("Chạy trong Terminal tương tác để nhập token ẩn.")
            token = validate_token(getpass.getpass("Dán TUNNEL TOKEN (nhập ẩn): ").strip(),
                                   self.state["tunnel_id"])
            self.write(token_path, token + "\n")
        else:
            validate_token(self.sudo("cat", str(token_path)).stdout.strip(), self.state["tunnel_id"])
        if not self.exists(OPT / "release.json"):
            info = release_asset(self.get_json(RELEASE_API))
            with urlopen(Request(info["url"], headers={"User-Agent": FORMAT}), timeout=60) as response:
                if not response.geturl().startswith("https://"):
                    raise PublishError("Không tải binary qua HTTP.")
                binary = response.read(100 * 1024 * 1024 + 1)
            if len(binary) > 100 * 1024 * 1024 or hashlib.sha256(binary).hexdigest() != info["sha256"]:
                raise PublishError("Binary không khớp SHA256 chính thức. Không chạy file này.")
            with tempfile.TemporaryDirectory(prefix="bepnha-cloudflared-") as temp:
                file = Path(temp) / "cloudflared"
                file.write_bytes(binary)
                # install only if absent; never replace an existing binary.
                if self.exists(OPT / "cloudflared"):
                    raise PublishError("Có binary nhưng thiếu marker release; dừng để kiểm tra.")
                self.sudo("install", "-m", "755", "-o", "root", "-g", "root",
                          str(file), str(OPT / "cloudflared"))
            self.write(OPT / "release.json", json.dumps(info, sort_keys=True) + "\n", "644")
        info = self.read_json(OPT / "release.json")
        actual = self.sudo("sha256sum", str(OPT / "cloudflared")).stdout.split()[0]
        if actual != info.get("sha256"):
            raise PublishError("Binary đã thay đổi so với checksum lần cài; không tự ghi đè.")
        self.write(UNIT, service_text(), "644")
        self.sudo("systemctl", "daemon-reload")
        self.sudo("systemctl", "enable", "--now", SERVICE)

    def check(self):
        print("[2/3] Kiểm tra HTTPS public và đúng portal/release...", flush=True)
        pending = {"user": self.state["user_host"], "admin": self.state["admin_host"]}
        for attempt in range(20):
            for portal, host in list(pending.items()):
                try:
                    data = self.get_json(f"https://{host}/api/health")
                    if matching_health(data, self.local[portal]):
                        del pending[portal]
                except Exception:
                    pass
            if not pending:
                return
            if attempt < 19:
                time.sleep(3)
        raise PublishError("HTTPS chưa khớp health: " + ", ".join(pending)
                           + ". Kiểm tra Published routes/DNS/Access/egress 7844; connector được giữ để xử lý, không báo PASS.")

    def summary(self):
        print("[3/3] PASS: hai hostname HTTPS trả health đúng portal và release hiện tại.")
        print("Swagger USER : https://" + self.state["user_host"] + "/")
        print("User Web     : https://" + self.state["user_host"] + "/app/")
        print("Swagger ADMIN: https://" + self.state["admin_host"] + "/")
        print("Admin Web    : https://" + self.state["admin_host"] + "/admin/")
        print("Không cần SSH tunnel trên máy người xem. Không sửa NSG/DNS/database/password.")
        print("Health pass không thay thế test nghiệp vụ/AI; giữ VM và tunnel hoạt động.")

    def execute(self):
        self.preflight()
        if self.args.check and not self.state:
            raise PublishError("Chưa có connector do script quản lý.")
        self.choose()
        if self.args.check:
            if not self.exists(ETC / "managed.json"):
                raise PublishError("Chưa có connector do script quản lý.")
        else:
            print("Yêu cầu: đã tạo tunnel DEMO RIÊNG và hai Published routes trong Dashboard.")
            print("Không dùng token của tunnel production. Domain phải thuộc quyền quản lý của anh.")
            self.install()
        self.check()
        self.summary()


def parser():
    p = argparse.ArgumentParser(description="Public HTTPS cho backend có sẵn; Cloudflare remote tunnel riêng.")
    p.add_argument("--user-hostname")
    p.add_argument("--admin-hostname")
    p.add_argument("--tunnel-id")
    p.add_argument("--check", action="store_true", help="Chỉ kiểm tra cấu hình/HTTPS, không cài hoặc khởi động service")
    return p


if __name__ == "__main__":
    args = parser().parse_args()
    try:
        # One process per user. The root-owned markers prevent adopting other installs.
        os.umask(0o077)
        lock = Path.home() / ".bepnha-publish.lock"
        fd = os.open(lock, os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "w") as stream:
            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
            Publisher(args).execute()
    except KeyboardInterrupt:
        print("\nERROR: dừng theo yêu cầu; không xóa backend hay dữ liệu.", file=sys.stderr)
        sys.exit(130)
    except Exception as error:
        # Only our explicit safe diagnostics; no arbitrary urllib/subprocess body.
        message = str(error) if isinstance(error, PublishError) else type(error).__name__
        print("\nERROR: " + message, file=sys.stderr)
        print("Không gửi tunnel token lên chat/video/Git. Xem docs/public-https.md.", file=sys.stderr)
        sys.exit(1)
