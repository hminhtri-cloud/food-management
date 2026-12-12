#!/usr/bin/env python3
"""Run on food-harbor after uploading source; never print credentials."""
import base64
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import urllib.request
import urllib.error
import yaml

os.umask(0o077)
root = Path(sys.argv[1]).resolve()
image = sys.argv[2] if len(sys.argv) > 2 else "harbor.hminhtri.cloud/food-management/backend:completion-20261211"
config = yaml.safe_load(Path("/home/ubuntu/harbor/harbor.yml").read_text())
password = str(config["harbor_admin_password"])
with tempfile.TemporaryDirectory(prefix="food-push-auth-") as authdir:
    docker = ["docker", "--config", authdir]
    subprocess.run(docker + ["login", "harbor.hminhtri.cloud", "-u", "admin", "--password-stdin"],
                   input=password.encode(), check=True)
    subprocess.run(docker + ["build", "-t", image, "."], cwd=root, check=True)
    subprocess.run(docker + ["push", image], check=True)

# Create a dedicated pull-only robot; store its secret locally mode 600, never in logs.
auth = base64.b64encode(("admin:" + password).encode()).decode()
robot_file = root / "ec2-pull-robot.json"
def request(path, data=None):
    req = urllib.request.Request("https://harbor.hminhtri.cloud/api/v2.0" + path,
        headers={"Authorization": "Basic " + auth, "Content-Type": "application/json"},
        data=None if data is None else json.dumps(data).encode())
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.load(response)
if not robot_file.exists():
    result = request("/robots", {
        "name": "ec2-pull-completion-" + str(os.getpid()),
        "description": "Food backend EC2 pull-only deployment account",
        "level": "project", "duration": 365,
        "permissions": [{"kind": "project", "namespace": "food-management",
                         "access": [{"resource": "repository", "action": "pull"}]}],
    })
    robot_file.write_text(json.dumps({"username": result["name"], "secret": result["secret"]}))
    robot_file.chmod(0o600)
digest = subprocess.check_output(["docker", "image", "inspect", image, "--format", "{{json .RepoDigests}}"], text=True).strip()
print("Harbor image pushed; pull-only robot stored privately; repo digests:", digest)
