const {createHash}=require('node:crypto');
const pool=require('../../config/database');
const limiter=({name,limit,seconds,subject=req=>req.ip})=>async(req,res,next)=>{
 try{const now=Math.floor(Date.now()/1000),windowStart=Math.floor(now/seconds)*seconds;
 const key=createHash('sha256').update(`${name}:${subject(req)}`).digest('hex');
 const result=await pool.query(`INSERT INTO rate_limit_buckets(key,window_start,hits,expires_at) VALUES($1,$2::bigint,1,to_timestamp($2::bigint+$3::int))
 ON CONFLICT(key,window_start) DO UPDATE SET hits=rate_limit_buckets.hits+1 RETURNING hits`,[key,windowStart,seconds]);
 if(result.rows[0].hits>limit){res.set('Retry-After',String(windowStart+seconds-now));return res.status(429).json({message:'Quá nhiều yêu cầu, vui lòng thử lại sau'});}next();
 }catch(error){next(error);}
};
const install=(app)=>{
 // Chỉ tin reverse proxy loopback (cloudflared local), không tin X-Forwarded-For từ mọi nguồn.
 app.set('trust proxy','loopback');
 const login=limiter({name:'login-ip',limit:60,seconds:900});
 const signup=limiter({name:'register-ip',limit:10,seconds:3600});
 const otp=limiter({name:'otp-ip',limit:20,seconds:900});
 app.use('/api/auth/login',login);app.use('/api/auth/register',signup);
 for(const path of ['/api/auth/forgot-password','/api/auth/reset-password','/api/auth/verification'])app.use(path,otp);
};
module.exports={limiter,install};
