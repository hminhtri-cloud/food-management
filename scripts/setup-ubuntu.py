#!/usr/bin/env python3
"""Install Bep Nha on a fresh Ubuntu VM. Python standard library only."""
import argparse
import fcntl
import getpass
import ipaddress
import json
import os
from pathlib import Path
import platform
import pwd
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from urllib.request import Request, urlopen
import uuid

REPOSITORY = "https://github.com/hminhtri-cloud/food-management.git"
SOURCE_COMMIT = "3943d8a25bccbb19515c928638694acc6e565d11"
FORMAT = "bepnha-ubuntu-setup-v1"
PROJECT = "bepnha-auto"
DB_USER = "food_app"
DB_NAME = "food_management"


class SetupError(RuntimeError):
    pass


def private_write(path, text, exclusive=False):
    """Never follow a destination symlink; private atomic replacement."""
    path = Path(path)
    if path.is_symlink():
        raise SetupError(f"Không ghi vào symlink: {path.name}")
    if exclusive:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as stream:
            stream.write(text)
        return
    fd, temp = tempfile.mkstemp(prefix=".setup-", dir=path.parent)
    try:
        with os.fdopen(fd, "w") as stream:
            stream.write(text)
        os.replace(temp, path)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)


def load_state(root, commit):
    """Only adopt directories created by this installer, never a legacy .env."""
    root = Path(root)
    if root.is_symlink():
        raise SetupError("APP_DIR không được là symlink")
    state_file = root / ".setup-state.json"
    if not state_file.exists():
        if root.exists() and any(root.iterdir()):
            raise SetupError("Thư mục đã có dữ liệu nhưng không có marker của script; không ghi đè.")
        root.mkdir(parents=True, mode=0o700, exist_ok=True)
        os.chmod(root, 0o700)
        state = {"format": FORMAT, "owner_uid": os.getuid(), "id": str(uuid.uuid4()),
                 "source_commit": commit, "database_ready": False, "complete": False}
        private_write(state_file, json.dumps(state, indent=2) + "\n", exclusive=True)
        return state
    if state_file.is_symlink() or state_file.stat().st_uid != os.getuid():
        raise SetupError("Marker cài đặt không thuộc user hiện tại")
    state = json.loads(state_file.read_text())
    if (state.get("format") != FORMAT or state.get("owner_uid") != os.getuid()
            or state.get("source_commit") != commit):
        raise SetupError("Marker hoặc source commit khác; không tự nhận/xóa cài đặt có sẵn.")
    try:
        if str(uuid.UUID(state["id"])) != state["id"]:
            raise ValueError()
    except (ValueError, KeyError, AttributeError):
        raise SetupError("Installation ID không hợp lệ")
    return state


def read_config(path):
    """Read only the JSON-quoted dotenv syntax emitted by this installer."""
    result = {}
    for line in Path(path).read_text().splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, value = line.split("=", 1)
        result[key] = json.loads(value)
    if (result.get("DB_USER") != DB_USER or result.get("DB_NAME") != DB_NAME
            or result.get("DB_HOST") != "127.0.0.1"
            or not re.fullmatch(r"[0-9a-f]{64}", result.get("DB_PASSWORD", ""))):
        raise SetupError("Cấu hình DB không đúng định dạng script; không tự đổi password/database.")
    return result


def database_plan(info, marker):
    """An existing role/DB is usable only with our exact installation marker."""
    if info["roleExists"] and info.get("roleMarker") != marker:
        raise SetupError("Role food_app đã có từ trước; không đổi mật khẩu hoặc nhận quyền sở hữu.")
    if info["databaseExists"] and (
            info.get("databaseMarker") != marker or info.get("databaseOwner") != DB_USER):
        raise SetupError("Database food_management đã có từ trước; không migrate/seed/ghi đè.")
    if info["databaseExists"] and not info["roleExists"]:
        raise SetupError("Thông tin owner database không nhất quán")
    return not info["roleExists"], not info["databaseExists"]


def validate_health(data, portal, release):
    required = ({"day-plans-v1", "random-plans-v1", "partial-cooking-v1"} if portal == "user"
                else {"admin-web-v1", "admin-user-roles-v1"})
    if (data.get("portal") != portal or data.get("release") != release
            or not required.issubset(data.get("capabilities", []))):
        raise SetupError(f"Health {portal} không đúng release/capability cần thiết.")


def public_ip(override=None):
    if override:
        return str(ipaddress.ip_address(override))
    # Azure IMDS, not the IP of the laptop or the source address of an NSG rule.
    url = ("http://169.254.169.254/metadata/instance/network/interface/0/ipv4/"
           "ipAddress/0/publicIpAddress?api-version=2021-02-01&format=text")
    try:
        with urlopen(Request(url, headers={"Metadata": "true"}), timeout=2) as response:
            return str(ipaddress.ip_address(response.read().decode().strip()))
    except Exception:
        return None


BOOTSTRAP_ADMIN = r"""
const fs=require('node:fs'),bcrypt=require('bcrypt'),pool=require('./src/config/database');
const input=JSON.parse(fs.readFileSync(0,'utf8'));
(async()=>{const c=await pool.connect();try{
 await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(214741,1)');
 let user=(await c.query('SELECT id,role,status,password_hash FROM users WHERE lower(email)=lower($1) FOR UPDATE',[input.email])).rows[0];
 let action='unchanged';
 if(user){
  if(user.status!=='ACTIVE'||!(await bcrypt.compare(input.password,user.password_hash)))
   throw Error('Tai khoan da ton tai nhung thong tin khong khop; khong reset mat khau.');
  if(user.role!=='ADMIN'){
   await c.query("UPDATE users SET role='ADMIN',token_version=token_version+1,updated_at=NOW() WHERE id=$1",[user.id]);
   await c.query('UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,NOW()) WHERE user_id=$1',[user.id]);
   action='promoted';
  }
 }else{
  const hash=await bcrypt.hash(input.password,12);
  user=(await c.query("INSERT INTO users(email,password_hash,full_name,role) VALUES($1,$2,'Demo Admin','ADMIN') RETURNING id",[input.email,hash])).rows[0];
  action='created';
 }
 await c.query('COMMIT');console.log(JSON.stringify({id:user.id,role:'ADMIN',action}));
}catch(e){await c.query('ROLLBACK');console.error(e.message);process.exitCode=1;}
finally{c.release();await pool.end();}})().catch(()=>{process.exitCode=1});
"""


class Installer:
    def __init__(self, args):
        self.args = args
        self.root = Path(args.app_dir).expanduser().absolute()
        self.source = self.root / "source"
        self.image = "bepnha/backend:setup-" + args.source_ref[:12]
        self.release = "setup-" + args.source_ref[:12]
        self.state = None
        self.lock = None

    def run(self, command, *, data=None, capture=False, sensitive=False, cwd=None):
        result = subprocess.run(command, input=data, text=True, cwd=cwd,
                                stdout=subprocess.PIPE if capture or sensitive else None,
                                stderr=subprocess.PIPE if capture or sensitive else None)
        if result.returncode:
            detail = "" if sensitive else (result.stderr or "")[-1200:].strip()
            raise SetupError(f"Lệnh {Path(command[0]).name} thất bại (exit {result.returncode})."
                             + ("\n" + detail if detail else ""))
        return result.stdout or ""

    def compose(self, *arguments, **kwargs):
        return self.run(["sudo", "-n", "docker", "compose", "-p", PROJECT,
                         "--project-directory", str(self.root), "--env-file",
                         str(self.root / ".env.compose"), "-f", str(self.root / "compose.yaml"),
                         *arguments], **kwargs)

    def psql(self, sql, sensitive=False):
        return self.run(["sudo", "-n", "-u", "postgres", "psql", "-X", "-A", "-t",
                         "-h", "/var/run/postgresql", "-p", "5432", "-U", "postgres",
                         "-v", "ON_ERROR_STOP=1", "-d", "postgres"],
                        data=sql, capture=True, sensitive=sensitive, cwd="/")

    def save_state(self):
        private_write(self.root / ".setup-state.json", json.dumps(self.state, indent=2) + "\n")

    def preflight(self):
        if os.geteuid() == 0:
            raise SetupError("Chạy bằng azureuser: python3 bepnha-setup.py; không sudo cả script.")
        os_release = Path("/etc/os-release")
        content = os_release.read_text() if os_release.exists() else ""
        if not re.search(r'^ID="?ubuntu"?$', content, re.M) or not re.search(
                r'^VERSION_ID="24\.04"$', content, re.M) or platform.machine() != "x86_64":
            raise SetupError("Script dành cho Ubuntu 24.04 x64 trên VM, không chạy trên Mac.")
        if not re.fullmatch(r"[0-9a-f]{40}", self.args.source_ref):
            raise SetupError("--source-ref phải là commit SHA 40 ký tự, không phải tên branch.")
        if "\n" in str(self.root) or "\r" in str(self.root):
            raise SetupError("Đường dẫn không được chứa ký tự xuống dòng.")
        if self.args.public_ip:
            try:
                ipaddress.ip_address(self.args.public_ip)
            except ValueError:
                raise SetupError("--public-ip phải là địa chỉ IP, không phải URL hoặc placeholder.")
        if self.args.check and not (self.root / ".setup-state.json").is_file():
            raise SetupError("Chưa có cài đặt do script quản lý ở thư mục này.")
        self.state = load_state(self.root, self.args.source_ref)
        if not self.state["complete"] and shutil.disk_usage(self.root).free < 6 * 1024**3:
            raise SetupError("Cần ít nhất 6 GiB disk trống trước khi cài/build.")
        lock_path = self.root / ".setup.lock"
        if lock_path.is_symlink():
            raise SetupError("Lock file không hợp lệ")
        self.lock = open(lock_path, "a")
        os.chmod(lock_path, 0o600)
        try:
            fcntl.flock(self.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SetupError("Một lần setup khác đang chạy ở thư mục này.")

    def authorize_sudo(self):
        # Azure can allow NOPASSWD commands while `sudo -v` still prompts
        # because of a different verifypw policy. Try the actual capability.
        try:
            self.run(["sudo", "-n", "true"], capture=True)
            return
        except SetupError:
            pass
        print("Sudo yêu cầu xác thực: nhập mật khẩu tài khoản Ubuntu nếu đã đặt.", flush=True)
        self.run(["sudo", "-v"])
        self.run(["sudo", "-n", "true"], capture=True)

    def dependencies(self):
        print("[1/8] Cài Docker, Compose và PostgreSQL 16...", flush=True)
        self.authorize_sudo()
        # Refuse busy ports/foreign projects before apt can upgrade their services.
        self.guard_runtime()
        self.run(["sudo", "-n", "apt-get", "update"])
        self.run(["sudo", "-n", "env", "DEBIAN_FRONTEND=noninteractive", "apt-get",
                  "install", "-y", "docker.io", "docker-compose-v2", "postgresql",
                  "postgresql-client", "git", "curl", "ca-certificates"])
        self.run(["sudo", "-n", "systemctl", "enable", "--now", "docker", "postgresql"])
        version = self.run(["psql", "--version"], capture=True)
        if not re.search(r"\b16\.", version):
            raise SetupError("Cần PostgreSQL client/server major 16.")
        server_version = int(self.psql("SHOW server_version_num;").strip())
        if not 160000 <= server_version < 170000:
            raise SetupError("PostgreSQL đang nghe cổng5432 không phải major16; không đổi cluster cũ.")
        self.run(["sudo", "-n", "docker", "compose", "version"])
        self.guard_runtime()

    def guard_runtime(self):
        # Do not use another deployment's Compose project or bound ports.
        ids = (self.run(["sudo", "-n", "docker", "ps", "-aq", "--filter",
                        f"label=com.docker.compose.project={PROJECT}"], capture=True).split()
               if shutil.which("docker") else [])
        running = set()
        if ids:
            details = json.loads(self.run(["sudo", "-n", "docker", "inspect", *ids], capture=True))
            for item in details:
                directory = item["Config"]["Labels"].get("com.docker.compose.project.working_dir")
                if directory != str(self.root):
                    raise SetupError("Compose project bepnha-auto đang thuộc thư mục khác; dừng an toàn.")
                if item["State"]["Running"]:
                    running.add(item["Config"]["Labels"].get("com.docker.compose.service"))
        for service, port in (("user", 3000), ("admin", 3010)):
            with socket.socket() as sock:
                try:
                    sock.bind(("127.0.0.1", port))
                except OSError:
                    if service not in running:
                        raise SetupError(f"Cổng {port} đang được dùng. Không dừng backend cũ.")

    def checkout(self):
        print("[2/8] Lấy source đã cố định phiên bản...", flush=True)
        if self.source.is_symlink():
            raise SetupError("source/ không được là symlink")
        if self.source.exists() and not (self.source / ".git").is_dir():
            raise SetupError("source/ có dữ liệu không phải Git; không ghi đè.")
        self.source.mkdir(exist_ok=True)
        if not (self.source / ".git").exists():
            self.run(["git", "init", str(self.source)])
            self.run(["git", "-C", str(self.source), "remote", "add", "origin", REPOSITORY])
        origin = self.run(["git", "-C", str(self.source), "remote", "get-url", "origin"], capture=True).strip()
        if origin != REPOSITORY:
            raise SetupError("Git origin khác repo dự kiến; không tự thay.")
        if self.run(["git", "-C", str(self.source), "status", "--porcelain"], capture=True).strip():
            raise SetupError("Source có thay đổi riêng; không checkout/ghi đè.")
        self.run(["git", "-C", str(self.source), "fetch", "--depth", "1", "origin", self.args.source_ref])
        self.run(["git", "-C", str(self.source), "checkout", "--detach", self.args.source_ref])
        actual = self.run(["git", "-C", str(self.source), "rev-parse", "HEAD"], capture=True).strip()
        if actual != self.args.source_ref:
            raise SetupError("Source commit không khớp.")

    def config(self):
        print("[3/8] Tạo cấu hình riêng; giữ nguyên secret nếu chạy lại...", flush=True)
        env = self.root / ".env"
        if not env.exists():
            if self.state["database_ready"]:
                raise SetupError(".env đã mất; không sinh password mới cho DB đang có.")
            values = {"DB_HOST": "127.0.0.1", "DB_PORT": "5432", "DB_USER": DB_USER,
                      "DB_NAME": DB_NAME, "DB_PASSWORD": secrets.token_hex(32),
                      "JWT_ACCESS_SECRET": secrets.token_hex(48),
                      "JWT_ACCESS_EXPIRES_IN": "15m", "USER_PORT": "3000",
                      "ADMIN_PORT": "3010", "GEMINI_API_KEY": ""}
            private_write(env, "\n".join(k+"="+json.dumps(v) for k, v in values.items())+"\n", exclusive=True)
        if env.is_symlink():
            raise SetupError(".env không được là symlink")
        self.values = read_config(env)
        expected = {
            "BACKEND_IMAGE": self.image, "APP_ENV_FILE": str(env),
            "UPLOADS_PATH": str(self.root / "uploads"), "APP_RELEASE": self.release,
        }
        compose_env = self.root / ".env.compose"
        text = "\n".join(k+"="+v for k, v in expected.items())+"\n"
        if compose_env.is_symlink():
            raise SetupError(".env.compose không được là symlink")
        if compose_env.exists() and compose_env.read_text() != text:
            raise SetupError(".env.compose đã được sửa; không ghi đè cấu hình.")
        if not compose_env.exists():
            private_write(compose_env, text, exclusive=True)
        compose_yaml = self.root / "compose.yaml"
        source_text = (self.source / "compose.yaml").read_text()
        if compose_yaml.is_symlink():
            raise SetupError("compose.yaml không được là symlink")
        if compose_yaml.exists() and compose_yaml.read_text() != source_text:
            raise SetupError("compose.yaml có thay đổi riêng; không ghi đè.")
        if not compose_yaml.exists():
            private_write(compose_yaml, source_text, exclusive=True)
        uploads = self.root / "uploads"
        if uploads.is_symlink():
            raise SetupError("uploads không được là symlink")
        uploads.mkdir(exist_ok=True)
        self.run(["sudo", "-n", "chown", "1000:1000", str(uploads)])
        (self.root / "backups").mkdir(mode=0o700, exist_ok=True)

    def database(self):
        print("[4/8] Tạo DB mới hoặc xác nhận marker DB của lần setup này...", flush=True)
        marker = FORMAT + ":" + self.state["id"]
        info = json.loads(self.psql(f"""
SELECT json_build_object(
 'roleExists',EXISTS(SELECT 1 FROM pg_roles WHERE rolname='{DB_USER}'),
 'roleMarker',(SELECT shobj_description(oid,'pg_authid') FROM pg_roles WHERE rolname='{DB_USER}'),
 'databaseExists',EXISTS(SELECT 1 FROM pg_database WHERE datname='{DB_NAME}'),
 'databaseMarker',(SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname='{DB_NAME}'),
 'databaseOwner',(SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname='{DB_NAME}'));
"""))
        new_role, new_db = database_plan(info, marker)
        if new_role:
            password = self.values["DB_PASSWORD"]  # Generated hex only, never command-line arguments.
            self.psql(f"CREATE ROLE {DB_USER} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '{password}';\n"
                      f"COMMENT ON ROLE {DB_USER} IS '{marker}';", sensitive=True)
        if new_db:
            self.psql(f"CREATE DATABASE {DB_NAME} OWNER {DB_USER};\n"
                      f"COMMENT ON DATABASE {DB_NAME} IS '{marker}';")
        self.state["database_ready"] = True
        self.save_state()

    def backup(self):
        print("[5/8] Sao lưu trước migration...", flush=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S") + "-" + uuid.uuid4().hex[:6]
        folder = self.root / "backups" / stamp
        folder.mkdir(mode=0o700)
        with open(folder / "database.dump", "xb") as stream:
            os.chmod(stream.name, 0o600)
            subprocess.run(["sudo", "-n", "-u", "postgres", "pg_dump", "-Fc",
                            "-h", "/var/run/postgresql", "-p", "5432", "-U", "postgres",
                            "--no-owner", "--no-privileges", DB_NAME], stdout=stream, check=True, cwd="/")
        self.run(["pg_restore", "--list", str(folder / "database.dump")], capture=True)
        with open(folder / "uploads.tar.gz", "xb") as stream:
            os.chmod(stream.name, 0o600)
            subprocess.run(["sudo", "-n", "tar", "-czf", "-", "-C", str(self.root), "uploads"],
                           stdout=stream, check=True)
        for name in (".env", ".env.compose", "compose.yaml", ".setup-state.json"):
            shutil.copyfile(self.root / name, folder / name)
            os.chmod(folder / name, 0o600)
        self.state["backup"] = str(folder)
        self.save_state()

    def deploy(self):
        print("[6/8] Build image, migrate và seed...", flush=True)
        self.run(["sudo", "-n", "docker", "build", "-t", self.image, str(self.source)])
        for service in ("migrate", "seed"):
            self.compose("--profile", "tools", "run", "-T", "--rm", service, data="")
        print("[7/8] Chạy User/Admin và chờ healthy...", flush=True)
        self.compose("up", "-d", "--wait", "--wait-timeout", "120", "user", "admin")

    def check(self):
        for portal, port in (("user", 3000), ("admin", 3010)):
            try:
                with urlopen(f"http://127.0.0.1:{port}/api/health", timeout=10) as response:
                    if response.status != 200:
                        raise SetupError(f"HTTP health {portal} không phải 200.")
                    validate_health(json.load(response), portal, self.release)
            except SetupError:
                raise
            except Exception:
                raise SetupError(f"Không đọc được health {portal}; xem logs user/admin.")

    def admin(self):
        if self.args.skip_admin or not sys.stdin.isatty():
            print("Bỏ qua tạo ADMIN. Chạy lại script trong Terminal để nhập email/mật khẩu nếu cần.")
            return
        email = input("\nEmail ADMIN muốn tạo (Enter để bỏ qua): ").strip().lower()
        if not email:
            return
        if len(email) > 255 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
            raise SetupError("Email không hợp lệ.")
        password = getpass.getpass("Mật khẩu ADMIN (nhập ẩn, ít nhất 6 ký tự): ")
        confirm = getpass.getpass("Nhập lại mật khẩu: ")
        if password != confirm or len(password) < 6 or len(password.encode()) > 72:
            raise SetupError("Mật khẩu không khớp hoặc ngoài độ dài 6 ký tự / 72 byte.")
        try:
            self.compose("exec", "-T", "user", "node", "-e", BOOTSTRAP_ADMIN,
                         data=json.dumps({"email": email, "password": password}), sensitive=True)
        except SetupError:
            raise SetupError("Backend đã chạy nhưng chưa tạo ADMIN. Kiểm tra email/password; "
                             "script không reset tài khoản đã có thông tin khác.")
        print("PASS: tài khoản ADMIN sẵn sàng. Không lưu/in mật khẩu trong script hoặc log.")

    def summary(self):
        ip = public_ip(self.args.public_ip)
        user = pwd.getpwuid(os.getuid()).pw_name
        result = {"status": "PASS", "sourceCommit": self.args.source_ref, "release": self.release,
                  "appDir": str(self.root), "azurePublicIp": ip,
                  "userSwagger": "http://127.0.0.1:13000/",
                  "adminSwagger": "http://127.0.0.1:13010/",
                  "adminWeb": "http://127.0.0.1:13010/admin/",
                  "backup": self.state.get("backup"), "aiConfiguredByInstaller": False}
        private_write(self.root / "setup-result.json", json.dumps(result, ensure_ascii=False, indent=2)+"\n")
        print("\nPASS: backend và PostgreSQL đã chạy, cả User/Admin health đúng release.")
        print("Không tự mở cổng Internet, đổi NSG/DNS/domain hoặc thêm key AI.")
        print("\n=== CHỈ CHẠY KHỐI SAU TRÊN TERMINAL MAC MỚI, KHÔNG DÁN TRONG SSH ===")
        print("Sửa tên file PEM trong SSH_KEY nếu khóa trên Mac có tên khác.")
        print('export SSH_KEY="$HOME/Downloads/bepnha-demo_key.pem"')
        if ip:
            print(f'export VM_IP="{ip}"')
        else:
            print("printf 'Dan Public IP tu Azure VM Overview: '\nread -r VM_IP")
        print(f'ssh -i "$SSH_KEY" -o IdentitiesOnly=yes -o ConnectTimeout=10 -o ExitOnForwardFailure=yes -N \\\n'
              f'  -L 13000:127.0.0.1:3000 -L 13010:127.0.0.1:3010 "{user}@$VM_IP"')
        print("Đổi SSH_KEY nếu tên file PEM trên Mac khác. Giữ cửa sổ tunnel mở.")
        print("Swagger USER : http://127.0.0.1:13000/")
        print("Swagger ADMIN: http://127.0.0.1:13010/")
        print("Web-admin    : http://127.0.0.1:13010/admin/")
        print("Backend vẫn chạy trên VM Azure; localhost trên Mac đi qua SSH tunnel.")

    def execute(self):
        os.umask(0o077)
        try:
            self.preflight()
            if self.args.check:
                if not self.state["complete"]:
                    raise SetupError("Chưa có lần setup hoàn tất ở thư mục này.")
                self.check()
            elif self.state["complete"]:
                print("Cài đặt này đã hoàn tất: chỉ kiểm tra health, không seed/ghi đè hoặc đổi secret.")
                self.check()
                self.admin()
            else:
                self.dependencies()
                self.checkout()
                self.config()
                self.database()
                self.backup()
                self.deploy()
                print("[8/8] Kiểm tra HTTP health và release...", flush=True)
                self.check()
                self.state["complete"] = True
                self.save_state()
                self.admin()
            self.summary()
        finally:
            if self.lock:
                self.lock.close()


def parser():
    p = argparse.ArgumentParser(description="Dựng Bếp Nhà trên Ubuntu 24.04 x64 mới, không xóa/nhận DB cũ.")
    p.add_argument("--app-dir", default=str(Path.home() / "bepnha-auto"), help="Thư mục riêng (mặc định ~/bepnha-auto)")
    p.add_argument("--source-ref", default=SOURCE_COMMIT, help="Commit app SHA40; không tự theo branch")
    p.add_argument("--skip-admin", action="store_true", help="Không hỏi tạo tài khoản ADMIN")
    p.add_argument("--check", action="store_true", help="Chỉ kiểm tra lần setup đã hoàn tất, không cài đặt")
    p.add_argument("--public-ip", help="Public IP Azure để in lệnh tunnel; không thay đổi mạng")
    return p


if __name__ == "__main__":
    try:
        Installer(parser().parse_args()).execute()
    except KeyboardInterrupt:
        print("\nERROR: đã dừng theo yêu cầu; không xóa database. Có thể chạy lại cùng script/thư mục.", file=sys.stderr)
        sys.exit(130)
    except Exception as error:
        # No credential values or stdin bodies are printed by our exception handler.
        print(f"\nERROR: {error}", file=sys.stderr)
        print("Đừng xóa .env hoặc database để thử lại. Gửi phần lỗi đã che bí mật để kiểm tra.", file=sys.stderr)
        sys.exit(1)
