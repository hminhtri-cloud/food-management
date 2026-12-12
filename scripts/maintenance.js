const fs=require('node:fs/promises');
const path=require('node:path');
const pool=require('../src/config/database');
const media=require('../src/modules/media/mediaService');
const main=async()=>{
 const expired=await pool.query('DELETE FROM rate_limit_buckets WHERE expires_at<NOW()');
 await pool.query("DELETE FROM contact_otps WHERE expires_at<NOW()-INTERVAL '30 days'");
 const assets=(await pool.query("SELECT id FROM media_assets WHERE created_at<NOW()-INTERVAL '24 hours'")).rows;
 let removed=0;for(const asset of assets){try{await media.removeImage(asset.id);removed++;}catch(error){if(error.status!==409&&error.status!==404)throw error;}}
 let orphanFiles=0;try{for(const filename of await fs.readdir(media.directory)){
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.webp$/i.test(filename))continue;
 const stat=await fs.stat(path.join(media.directory,filename));if(Date.now()-stat.mtimeMs<86400000)continue;
 if(!(await pool.query('SELECT id FROM media_assets WHERE filename=$1',[filename])).rows.length){await fs.unlink(path.join(media.directory,filename));orphanFiles++;}
 }}catch(error){if(error.code!=='ENOENT')throw error;}
 console.log({expiredRateBuckets:expired.rowCount,unusedImages:removed,orphanFiles});
};
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>pool.end());
module.exports=main;
