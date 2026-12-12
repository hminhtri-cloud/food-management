#!/usr/bin/env bash
# Execute only after backup, registry push and pull-only Docker login succeeded.
set -eo pipefail
umask 077
. /home/ubuntu/.nvm/nvm.sh
set -u
cd /home/ubuntu/food-container-deploy
test -f .managed-by-food-completion
. ./.env.compose
compose() { sudo -n docker compose --env-file .env.compose "$@"; }
stopped=0
previous_container="$(compose ps -q user)"
previous_running=0
if [ -n "$previous_container" ] && [ "$(sudo -n docker inspect -f '{{.State.Running}}' "$previous_container")" = true ]; then
  previous_running=1
fi
candidate="food-user-check-$(date +%s)"
cleanup() {
  code=$?
  trap - EXIT
  sudo -n docker rm -f "$candidate" >/dev/null 2>&1 || true
  if [ "$code" -ne 0 ] && [ "$stopped" -eq 1 ]; then
    if [ "$previous_running" -eq 1 ] && [ -f .env.compose.previous ]; then
      printf 'Deployment failed; restoring previous pinned Docker image.\n' >&2
      cp .env.compose.previous .env.compose
      if ! compose up -d --wait --wait-timeout 120 user admin; then
        compose stop user admin || true
        pm2 restart food-user food-admin --update-env
        pm2 save
      fi
    else
      printf 'Deployment failed; restoring previous PM2 backend.\n' >&2
      compose stop user admin || true
      pm2 restart food-user food-admin --update-env
      pm2 save
    fi
  elif [ "$code" -ne 0 ] && [ "$previous_running" -eq 1 ] && [ -f .env.compose.previous ]; then
    cp .env.compose.previous .env.compose
  fi
  exit "$code"
}
trap cleanup EXIT
compose config --quiet
compose pull user admin
compose run --rm migrate
compose run --rm seed

mkdir -p "$UPLOADS_PATH"
if [ "$(stat -c %u "$UPLOADS_PATH")" = 0 ]; then
  # Compose creates a missing bind-mount directory as root during the first run.
  # Adjust only this known uploads directory, never recursively chown user files.
  sudo -n chown 1000:1000 "$UPLOADS_PATH"
fi
test "$(stat -c %u "$UPLOADS_PATH")" = 1000
sudo -n docker run -d --name "$candidate" --network host --read-only \
  --tmpfs /tmp:size=64m,mode=1777 \
  --env-file "$APP_ENV_FILE" \
  -e NODE_ENV=production -e DB_HOST=127.0.0.1 -e BIND_HOST=127.0.0.1 \
  -e USER_PORT=13000 -e UPLOAD_DIR=/app/var/uploads \
  --mount "type=bind,src=$UPLOADS_PATH,dst=/app/var/uploads" \
  "$BACKEND_IMAGE" node server.js >/dev/null
node <<'JS'
(async()=>{
 for(let n=0;n<30;n++){
  try{
   const response=await fetch('http://127.0.0.1:13000/api/health',{signal:AbortSignal.timeout(3000)});
   const health=await response.json();
   if(response.ok&&health.capabilities?.includes('day-plans-v1')&&health.aiConfigured){
    const route=await fetch('http://127.0.0.1:13000/api/meal-plans/day?date=2099-01-01');
    if(route.status!==401)throw new Error('Unexpected day-plan routing/authentication');
    console.log('Candidate container: database, day-plan routing and AI config OK');return;
   }
  }catch{}
  await new Promise(resolve=>setTimeout(resolve,500));
 }
 throw new Error('Candidate backend not ready; production PM2 was not stopped');
})().catch(error=>{console.error(error.message);process.exitCode=1});
JS
sudo -n docker rm -f "$candidate" >/dev/null
stopped=1
pm2 stop food-user food-admin
compose up -d --wait --wait-timeout 120 user admin
node <<'JS'
(async()=>{
 for(const [port,portal] of [[3000,'user'],[3010,'admin']]){
  const response=await fetch(`http://127.0.0.1:${port}/api/health`);
  const health=await response.json();
  if(!response.ok||health.portal!==portal||!health.aiConfigured)throw new Error('Post-cutover health failed');
  if(portal==='user'&&!health.capabilities?.includes('ai-receipts-v1'))throw new Error('Wrong backend release');
  console.log('Container health:',JSON.stringify(health));
 }
})().catch(error=>{console.error(error.message);process.exitCode=1});
JS
pm2 save
stopped=0
compose ps
printf 'Cutover complete. PostgreSQL and Cloudflare tunnel remain on the host. PM2 apps saved stopped for rollback.\n'
