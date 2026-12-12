const {test}=require('node:test');
const {randomUUID}=require('node:crypto');
const bcrypt=require('bcrypt');
const userApp=require('../server'),adminApp=require('../admin-server'),pool=require('../src/config/database');
const smoke=require('../scripts/smoke');

test('Deployment smoke kiểm tra hai cổng và luồng mua → tủ → nấu → lịch sử',async()=>{
 const users=[],servers=[],prefix=`smoke-${randomUUID()}`,password=randomUUID(),env={};
 for(const name of['SMOKE_USER_URL','SMOKE_ADMIN_URL','SMOKE_IDENTIFIER','SMOKE_PASSWORD','SMOKE_ADMIN_IDENTIFIER','SMOKE_ADMIN_PASSWORD','SMOKE_RECIPE_ID'])env[name]=process.env[name];
 const args=[...process.argv];
 try{
  const hash=await bcrypt.hash(password,4);
  for(const role of['USER','ADMIN'])users.push((await pool.query('INSERT INTO users(email,password_hash,role) VALUES($1,$2,$3) RETURNING id',[`${prefix}-${role}@example.com`,hash,role])).rows[0].id);
  for(const app of[userApp,adminApp]){const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));servers.push(server);}
  Object.assign(process.env,{SMOKE_USER_URL:`http://127.0.0.1:${servers[0].address().port}`,SMOKE_ADMIN_URL:`http://127.0.0.1:${servers[1].address().port}`,
   SMOKE_IDENTIFIER:`${prefix}-USER@example.com`,SMOKE_PASSWORD:password,SMOKE_ADMIN_IDENTIFIER:`${prefix}-ADMIN@example.com`,SMOKE_ADMIN_PASSWORD:password});
  process.env.SMOKE_RECIPE_ID=String((await pool.query("SELECT id FROM recipes WHERE slug='rau-muong-luoc'")).rows[0].id);
  process.argv.push('--write');await smoke();
 }finally{
  process.argv=args;for(const[name,value]of Object.entries(env)){if(value===undefined)delete process.env[name];else process.env[name]=value;}
  for(const server of servers)await new Promise(resolve=>server.close(resolve));
  await pool.query('DELETE FROM users WHERE id=ANY($1::int[])',[users]);await pool.end();
 }
});
