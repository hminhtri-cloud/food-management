const path=require('node:path');
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const sharp=require('sharp');
const multer=require('multer');
const {pool,transaction,fail}=require('../../shared/domain/foodWorkflow');
const directory=path.resolve(process.env.UPLOAD_DIR||path.join(__dirname,'../../../var/uploads'));
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:1,fields:2}}).single('image');
const parseUpload=(req,res,next)=>upload(req,res,error=>{
 if(!error)return next();return res.status(error.code==='LIMIT_FILE_SIZE'?413:400).json({message:error.code==='LIMIT_FILE_SIZE'?'Ảnh tối đa 5 MB':'Multipart upload không hợp lệ'});
});
const assetId=url=>typeof url==='string'?url.match(/(?:^|\/)uploads\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i)?.[1]:null;
const validateAsset=async(client,url,userId)=>{
 const value=assetId(url);if(!value){if(typeof url==='string'&&url.startsWith('/uploads/'))fail(400,'URL ảnh upload không hợp lệ');return;}
 const asset=(await client.query('SELECT user_id FROM media_assets WHERE id=$1 FOR KEY SHARE',[value])).rows[0];
 if(!asset)fail(400,'Ảnh upload không tồn tại');if(userId&&asset.user_id!==userId)fail(403,'Ảnh không thuộc tài khoản của bạn');
};
const createImage=async(req)=>{
 if(!req.file)fail(400,'Cần file image dạng JPEG, PNG hoặc WebP');
 let output;try{const image=sharp(req.file.buffer,{limitInputPixels:16000000,animated:false});const metadata=await image.metadata();
 if(!['jpeg','png','webp'].includes(metadata.format)||metadata.pages>1)fail(400,'Chỉ nhận ảnh tĩnh JPEG, PNG, WebP');
 output=await image.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer();
 }catch(error){if(error.status)throw error;fail(400,'Nội dung ảnh không hợp lệ hoặc ảnh quá lớn');}
 const value=randomUUID(),filename=`${value}.webp`;await fs.mkdir(directory,{recursive:true,mode:0o700});
 await fs.writeFile(path.join(directory,filename),output,{flag:'wx',mode:0o600});
 try{await pool.query('INSERT INTO media_assets(id,user_id,filename,content_type,size) VALUES($1,$2,$3,$4,$5)',[value,req.user.userId,filename,'image/webp',output.length]);}
 catch(error){await fs.unlink(path.join(directory,filename)).catch(()=>{});throw error;}
 return {id:value,url:`${(process.env.PUBLIC_BASE_URL||'').replace(/\/$/,'')}/uploads/${value}`,contentType:'image/webp',size:output.length};
};
const isReferenced=async(client,value)=>(await client.query(`SELECT EXISTS(SELECT 1 FROM users WHERE avatar_url LIKE $1)
 OR EXISTS(SELECT 1 FROM recipes WHERE image_url LIKE $1) AS referenced`,[`%/uploads/${value}`])).rows[0].referenced;
const removeImage=async(value,userId)=>{
 const filename=await transaction(async client=>{const asset=(await client.query('SELECT * FROM media_assets WHERE id=$1 FOR UPDATE',[value])).rows[0];
 if(!asset||userId&&asset.user_id!==userId)fail(404,'Không tìm thấy ảnh của bạn');if(await isReferenced(client,value))fail(409,'Ảnh đang được hồ sơ/công thức sử dụng');
 await client.query('DELETE FROM media_assets WHERE id=$1',[value]);return asset.filename;});
 await fs.unlink(path.join(directory,filename)).catch(error=>{if(error.code!=='ENOENT')throw error;});
};
const serve=async(req,res,next)=>{try{if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(req.params.id))return res.status(404).json({message:'Không tìm thấy ảnh'});
 const asset=(await pool.query('SELECT filename,content_type FROM media_assets WHERE id=$1',[req.params.id])).rows[0];if(!asset)return res.status(404).json({message:'Không tìm thấy ảnh'});
 res.set('X-Content-Type-Options','nosniff');res.type(asset.content_type);res.sendFile(asset.filename,{root:directory,maxAge:'1d'},error=>{if(error&&!res.headersSent)res.status(error.statusCode===404?404:500).json({message:'Không thể đọc ảnh'});});
 }catch(error){next(error);}};
module.exports={directory,parseUpload,createImage,removeImage,serve,validateAsset,assetId};
