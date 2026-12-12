#!/usr/bin/env bash
# Run as root only on the dedicated food-harbor server, never the backend host.
set -euo pipefail
HARBOR=/home/ubuntu/harbor
test -f "$HARBOR/docker-compose.yml"
test -f /data/secret/cert/server.crt
test -f /data/secret/cert/server.key
test -f /etc/letsencrypt/live/harbor.hminhtri.cloud/fullchain.pem

backup_if_present() {
  if [ -f "$1" ] && [ ! -e "$1.before-food-completion" ]; then
    cp -p "$1" "$1.before-food-completion"
  fi
}

backup_if_present /etc/systemd/system/food-harbor.service
cat > /etc/systemd/system/food-harbor.service <<'UNIT'
[Unit]
Description=Food Harbor Compose startup recovery
Requires=docker.service
After=docker.service network-online.target
Wants=network-online.target
StartLimitIntervalSec=0

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/home/ubuntu/harbor
ExecStart=/usr/bin/docker compose up -d --wait --wait-timeout 180
ExecStop=/usr/bin/docker compose stop
TimeoutStartSec=240
TimeoutStopSec=120
Restart=on-failure
RestartSec=30

[Install]
WantedBy=multi-user.target
UNIT

mkdir -p /etc/letsencrypt/renewal-hooks/{pre,deploy,post}
for file in \
  /etc/letsencrypt/renewal-hooks/pre/40-food-harbor.sh \
  /etc/letsencrypt/renewal-hooks/deploy/40-food-harbor.sh \
  /etc/letsencrypt/renewal-hooks/post/40-food-harbor.sh; do
  backup_if_present "$file"
done

cat > /etc/letsencrypt/renewal-hooks/pre/40-food-harbor.sh <<'HOOK'
#!/bin/sh
# Managed by Food completion. Free standalone HTTP-01 port only if Harbor is running.
set -eu
if [ "$(docker inspect -f '{{.State.Running}}' nginx 2>/dev/null || true)" = true ]; then
  docker compose --project-directory /home/ubuntu/harbor stop proxy
  touch /run/food-harbor-certbot-stopped
fi
HOOK

cat > /etc/letsencrypt/renewal-hooks/deploy/40-food-harbor.sh <<'HOOK'
#!/bin/sh
# Managed by Food completion. Certbot's symlinks are not Harbor's copied TLS files.
set -eu
if [ "${RENEWED_LINEAGE:-}" != /etc/letsencrypt/live/harbor.hminhtri.cloud ]; then exit 0; fi
openssl x509 -in "$RENEWED_LINEAGE/fullchain.pem" -noout -checkend 0
install -o 10000 -g 10000 -m 600 "$RENEWED_LINEAGE/fullchain.pem" /data/secret/cert/server.crt
install -o 10000 -g 10000 -m 600 "$RENEWED_LINEAGE/privkey.pem" /data/secret/cert/server.key
if [ "$(docker inspect -f '{{.State.Running}}' nginx 2>/dev/null || true)" = true ]; then
  docker compose --project-directory /home/ubuntu/harbor exec -T --interactive=false proxy nginx -t
  docker compose --project-directory /home/ubuntu/harbor exec -T --interactive=false proxy nginx -s reload
fi
HOOK

cat > /etc/letsencrypt/renewal-hooks/post/40-food-harbor.sh <<'HOOK'
#!/bin/sh
# Managed by Food completion. Restart even if certificate validation failed.
set -eu
if [ -f /run/food-harbor-certbot-stopped ]; then
  docker compose --project-directory /home/ubuntu/harbor up -d --wait --wait-timeout 90 proxy
  rm /run/food-harbor-certbot-stopped
fi
HOOK
chmod 755 /etc/letsencrypt/renewal-hooks/{pre,deploy,post}/40-food-harbor.sh
systemctl daemon-reload
systemctl enable --now food-harbor.service
systemctl is-active food-harbor.service
systemctl is-enabled food-harbor.service

# Test deploy hook with the existing valid certificate; does not request a new one.
RENEWED_LINEAGE=/etc/letsencrypt/live/harbor.hminhtri.cloud \
  /etc/letsencrypt/renewal-hooks/deploy/40-food-harbor.sh
curl --fail --silent --show-error --resolve harbor.hminhtri.cloud:443:127.0.0.1 \
  https://harbor.hminhtri.cloud/api/v2.0/health
printf '\nHarbor recovery service and certificate deploy hook verified. HTTP-01 dry-run still needs correct public DNS.\n'
