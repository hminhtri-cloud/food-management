const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const sharp=require('sharp');
const pool=require('../src/config/database');
const media=require('../src/modules/media/mediaService');
const {backup,restore}=require('./database');

const main=async()=>{
 const database=`food_restore_verify_${randomUUID().replace(/-/g,'')}`;let userId,image,sandbox,created=false;
 try{
  userId=(await pool.query("INSERT INTO users(email,password_hash) VALUES($1,'backup-verification-no-login') RETURNING id",[`backup-${randomUUID()}@example.com`])).rows[0].id;
  image=await media.createImage({user:{userId},file:{buffer:await sharp({create:{width:4,height:4,channels:3,background:'blue'}}).png().toBuffer()}});
  const folder=await backup();
  const parent=path.join(__dirname,'../var');await fs.mkdir(parent,{recursive:true});sandbox=await fs.mkdtemp(path.join(parent,'restore-check-'));
  // restore không bao giờ ghi đè database ứng dụng; tên sandbox chỉ script này tạo.
  await restore(folder,database,path.join(sandbox,'uploads'),{onCreated:()=>{created=true;}});
  if(!(await fs.readFile(path.join(sandbox,'uploads',`${image.id}.webp`))).length)throw new Error('Thiếu ảnh sau restore');
  console.log('Backup/restore verification passed, including uploaded image');
 }finally{
  if(created)await pool.query(`DROP DATABASE "${database}"`);
  if(image)await media.removeImage(image.id,userId);
  if(userId)await pool.query('DELETE FROM users WHERE id=$1',[userId]);
  if(sandbox)await fs.rm(sandbox,{recursive:true,force:true});
 }
};
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>pool.end());
module.exports=main;
