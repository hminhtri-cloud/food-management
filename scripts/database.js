const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
const pool=require('../src/config/database');
const {Pool}=require('pg');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const env=()=>({...process.env,...Object.fromEntries(Object.entries({PGHOST:process.env.DB_HOST,PGPORT:process.env.DB_PORT,PGUSER:process.env.DB_USER,PGPASSWORD:process.env.DB_PASSWORD}).filter(([,v])=>v!==undefined))});
const run=(command,args)=>new Promise((resolve,reject)=>{const child=spawn(command,args,{env:env(),stdio:['ignore','inherit','inherit']});child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(new Error(`${command} thất bại (${code})`)));});
const setup=async()=>{
 for(const [table,file]of[['users','schema.sql'],['refresh_tokens','refresh_tokens.sql'],['ingredient_categories','fridge.sql'],['user_preferences','user_preferences.sql'],['password_reset_otps','password_reset_otps.sql']]){
  if(!(await pool.query('SELECT to_regclass($1) AS name',[`public.${table}`])).rows[0].name){await pool.query(await fs.readFile(path.join(root,'database',file),'utf8'));console.log('Applied',file);}
 }
  for(const file of['user_contacts.sql','recipes.sql','admin_statistics.sql','daily_workflows.sql','backend_completion.sql','households.sql','meal_composer.sql','planning_reservations.sql','vietnamese_catalog.sql','ai_imports.sql','simple_experience.sql']){
  await pool.query(await fs.readFile(path.join(root,'database',file),'utf8'));console.log('Applied',file);
 }
};
const counts=async(client)=>{const result={};for(const table of['users','ingredients','recipes','shopping_items','cooking_sessions','meal_plans','media_assets'])result[table]=(await client.query(`SELECT COUNT(*)::int AS count FROM ${table}`)).rows[0].count;return result;};
const backup=async()=>{
 process.umask(0o077);
 const parent=path.resolve(process.env.BACKUP_DIR||path.join(root,'backups'));await fs.mkdir(parent,{recursive:true,mode:0o700});
 const folder=await fs.mkdtemp(path.join(parent,new Date().toISOString().replace(/[:.]/g,'-')+'-'));
 const client=await pool.connect();let savedCounts,assets;
 try{await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const snapshot=(await client.query('SELECT pg_export_snapshot() AS snapshot')).rows[0].snapshot;
 savedCounts=await counts(client);assets=(await client.query('SELECT filename FROM media_assets ORDER BY filename')).rows;
 await run('pg_dump',['--no-password','--format=custom','--no-owner','--no-privileges',`--snapshot=${snapshot}`,`--file=${path.join(folder,'database.dump')}`,`--dbname=${process.env.DB_NAME}`]);
 await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 const uploadDir=require('../src/modules/media/mediaService').directory;
 await fs.mkdir(path.join(folder,'uploads'));const images=[];
 for(const asset of assets){const target=path.join(folder,'uploads',asset.filename);await fs.copyFile(path.join(uploadDir,asset.filename),target);
 images.push({filename:asset.filename,sha256:createHash('sha256').update(await fs.readFile(target)).digest('hex')});}
 await fs.writeFile(path.join(folder,'manifest.json'),JSON.stringify({createdAt:new Date().toISOString(),counts:savedCounts,images},null,2),{mode:0o600});
 console.log('Backup complete:',folder);return folder;
};
const restore=async(folder,database,uploadTarget,{onCreated}={})=>{
 if(!folder||!database||!uploadTarget||!/^[_a-zA-Z][_a-zA-Z0-9]{0,62}$/.test(database)||database===process.env.DB_NAME)throw new Error('Dùng: db:restore -- <backup-folder> <database-mới-khác-DB_NAME> <uploads-folder-mới>');
 folder=path.resolve(folder);uploadTarget=path.resolve(uploadTarget);
 const manifest=JSON.parse(await fs.readFile(path.join(folder,'manifest.json'),'utf8'));
 for(const image of manifest.images||[]){if(!/^[a-f0-9-]+\.webp$/i.test(image.filename))throw new Error('Tên ảnh trong manifest không hợp lệ');
 if(createHash('sha256').update(await fs.readFile(path.join(folder,'uploads',image.filename))).digest('hex')!==image.sha256)throw new Error('Ảnh backup sai checksum');}
 try{await fs.access(uploadTarget);throw new Error('Thư mục upload đích đã tồn tại');}catch(error){if(error.code!=='ENOENT')throw error;}
 await run('createdb',['--',database]);
 if(onCreated)onCreated();
 await run('pg_restore',['--exit-on-error','--no-owner','--no-privileges',`--dbname=${database}`,path.join(folder,'database.dump')]);
 await fs.cp(path.join(folder,'uploads'),uploadTarget,{recursive:true,errorOnExist:true,force:false});
 const restored=new Pool({host:process.env.DB_HOST,port:process.env.DB_PORT,user:process.env.DB_USER,password:process.env.DB_PASSWORD,database});
 try{const actual=await counts(restored);if(JSON.stringify(actual)!==JSON.stringify(manifest.counts))throw new Error('Số bản ghi khác manifest; kiểm tra ghi dữ liệu đồng thời khi backup');console.log('Restore verified:',{database,uploads:uploadTarget,counts:actual});}finally{await restored.end();}
};
if(require.main===module){const [command,...args]=process.argv.slice(2);(async()=>{
  if(command==='migrate')await setup();else if(command==='seed'){for(const file of['seed.sql','seed_recipes.sql','seed_catalog.sql','seed_meal_types.sql'])await pool.query(await fs.readFile(path.join(root,'database',file),'utf8'));await require('./seed-catalog.cjs').seedCatalog(pool);await require('./seed-vietnamese.cjs').seedVietnamese(pool);await require('./seed-simple-experience.cjs').seedSimple(pool);console.log('Seed complete');}
 else if(command==='backup')await backup();else if(command==='restore')await restore(...args);else throw new Error('Lệnh: migrate | seed | backup | restore');
})().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>pool.end());}
module.exports={setup,backup,restore};
