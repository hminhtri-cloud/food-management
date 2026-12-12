#!/usr/bin/env bash
# Back up the current production DB before any schema/container cutover.
set -eo pipefail
umask 077
. /home/ubuntu/.nvm/nvm.sh
cd /home/ubuntu/food-management
BACKUP_DIR="$(mktemp -d /home/ubuntu/food-backup-before-docker-XXXXXXXX)"
export BACKUP_DIR
pm2 save
cp -p /home/ubuntu/.pm2/dump.pm2 "$BACKUP_DIR/pm2-dump.pm2"
cp -p .env "$BACKUP_DIR/app.env"
node <<'JS'
const fs=require('node:fs/promises'),path=require('node:path'),{spawn}=require('node:child_process');
const env=require('dotenv').parse(require('node:fs').readFileSync('.env'));
const {Client}=require('pg');
(async()=>{
 const client=new Client({host:env.DB_HOST,port:env.DB_PORT,user:env.DB_USER,password:env.DB_PASSWORD,database:env.DB_NAME});
 await client.connect();
 try{
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const snapshot=(await client.query('SELECT pg_export_snapshot() AS id')).rows[0].id;
  const counts={};
  for(const table of ['users','ingredients','recipes','user_ingredients','refresh_tokens','media_assets']){
   if((await client.query('SELECT to_regclass($1) AS name',[`public.${table}`])).rows[0].name)
    counts[table]=Number((await client.query(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0].n);
  }
  await new Promise((resolve,reject)=>{
   const child=spawn('pg_dump',['--no-password','--format=custom','--no-owner','--no-privileges',`--snapshot=${snapshot}`,'--file',path.join(process.env.BACKUP_DIR,'database.dump'),'--dbname',env.DB_NAME],
     {env:{...process.env,PGHOST:env.DB_HOST,PGPORT:env.DB_PORT,PGUSER:env.DB_USER,PGPASSWORD:env.DB_PASSWORD},stdio:['ignore','inherit','inherit']});
   child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(new Error('Database backup failed')));
  });
  await client.query('COMMIT');
  const uploads=path.resolve(env.UPLOAD_DIR||'var/uploads');
  try{await fs.access(uploads);await fs.cp(uploads,path.join(process.env.BACKUP_DIR,'uploads'),{recursive:true});}catch(error){if(error.code!=='ENOENT')throw error;}
  await fs.writeFile(path.join(process.env.BACKUP_DIR,'manifest.json'),JSON.stringify({createdAt:new Date().toISOString(),counts,uploads},null,2),{mode:0o600});
  console.log('Backup verified:',JSON.stringify({folder:process.env.BACKUP_DIR,counts}));
 }finally{await client.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1});
JS
test -s "$BACKUP_DIR/database.dump"
if ! command -v docker >/dev/null; then
  sudo -n apt-get update
  sudo -n apt-get install -y docker.io docker-compose-v2
fi
sudo -n systemctl enable --now docker
sudo -n docker version --format '{{.Server.Version}}'
printf 'Backend backup and Docker preparation complete. Existing PM2 applications remain running.\n'
