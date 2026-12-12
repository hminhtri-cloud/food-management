const {randomInt}=require('node:crypto');
const bcrypt=require('bcrypt');
const {pool,transaction,fail,lockUser}=require('../../shared/domain/foodWorkflow');
const normalizePhone=value=>{
 if(typeof value!=='string'||!/^\+?\d{8,15}$/.test(value.trim()))fail(400,'SĐT không hợp lệ');return value.trim();
};
const deliver=async({channel,destination,otp,purpose})=>{
 if(channel==='EMAIL'){
 const transporter=require('../../config/mailer');
 await transporter.sendMail({from:`"Food Management" <${process.env.SMTP_USER}>`,to:destination,
 subject:purpose==='VERIFY'?'Xác minh email Food Management':'Đặt lại mật khẩu Food Management',text:`Mã xác minh của bạn: ${otp}. Có hiệu lực 5 phút. Không chia sẻ mã này.`});return;
 }
 const sid=process.env.TWILIO_ACCOUNT_SID,secret=process.env.TWILIO_AUTH_TOKEN,from=process.env.TWILIO_PHONE_NUMBER;
 if(!sid||!secret||!from)fail(503,'Dịch vụ SMS chưa được cấu hình');
 const to=/^0\d{9}$/.test(destination)?`+84${destination.slice(1)}`:destination;
 if(!/^\+\d{8,15}$/.test(to))fail(400,'SMS cần SĐT E.164 hoặc số Việt Nam 10 chữ số bắt đầu bằng 0');
 const response=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,{
 method:'POST',headers:{Authorization:`Basic ${Buffer.from(`${sid}:${secret}`).toString('base64')}`,'Content-Type':'application/x-www-form-urlencoded'},
 body:new URLSearchParams({To:to,From:from,Body:`Food Management: ma OTP ${otp}, hieu luc 5 phut. Khong chia se ma.`}),signal:AbortSignal.timeout(10000)});
 if(!response.ok)fail(503,'Không thể gửi SMS lúc này');
};
const ensureDelivery=(channel,sender)=>{if(channel==='SMS'&&!sender&&(!process.env.TWILIO_ACCOUNT_SID||!process.env.TWILIO_AUTH_TOKEN||!process.env.TWILIO_PHONE_NUMBER))fail(503,'Dịch vụ SMS chưa được cấu hình');};
const issue=async({userId,purpose,channel,sender})=>{
 ensureDelivery(channel,sender);
 return transaction(async client=>{await lockUser(client,userId);
 const user=(await client.query("SELECT email,phone,status FROM users WHERE id=$1",[userId])).rows[0];
 if(!user||user.status!=='ACTIVE')fail(401,'Tài khoản không hoạt động');
 const destination=channel==='EMAIL'?user.email:user.phone;if(!destination)fail(400,'Tài khoản chưa có liên hệ tương ứng');
 const recent=await client.query("SELECT id FROM contact_otps WHERE user_id=$1 AND purpose=$2 AND channel=$3 AND created_at>NOW()-INTERVAL '60 seconds'",[userId,purpose,channel]);
 if(recent.rows.length)return;
 const otp=String(randomInt(100000,1000000)),hash=await bcrypt.hash(otp,10);
 await client.query("UPDATE contact_otps SET used_at=NOW() WHERE user_id=$1 AND purpose=$2 AND channel=$3 AND used_at IS NULL",[userId,purpose,channel]);
 await client.query("INSERT INTO contact_otps(user_id,purpose,channel,destination,otp_hash,expires_at) VALUES($1,$2,$3,$4,$5,NOW()+INTERVAL '5 minutes')",[userId,purpose,channel,destination,hash]);
 try{await(sender||deliver)({channel,destination,otp,purpose});}catch(error){if(error.status)throw error;fail(503,'Không thể gửi mã xác minh lúc này');}
 });
};
const consume=async({userId,purpose,channel,otp,newPassword})=>{
 if(typeof otp!=='string'||!/^\d{6}$/.test(otp))fail(400,'OTP cần 6 chữ số');
 if(purpose==='RESET'&&(typeof newPassword!=='string'||newPassword.length<6||Buffer.byteLength(newPassword)>72))fail(400,'Mật khẩu từ 6 ký tự, tối đa 72 byte');
 const result=await transaction(async client=>{await lockUser(client,userId);
 const user=(await client.query("SELECT email,phone,status FROM users WHERE id=$1",[userId])).rows[0];
 const record=(await client.query("SELECT *,expires_at>NOW() AS valid FROM contact_otps WHERE user_id=$1 AND purpose=$2 AND channel=$3 ORDER BY id DESC LIMIT 1 FOR UPDATE",[userId,purpose,channel])).rows[0];
 if(!user||user.status!=='ACTIVE'||!record||record.used_at||!record.valid||record.attempts>=5||record.destination!==(channel==='EMAIL'?user.email:user.phone))return false;
 if(!await bcrypt.compare(otp,record.otp_hash)){await client.query('UPDATE contact_otps SET attempts=attempts+1 WHERE id=$1',[record.id]);return false;}
 await client.query('UPDATE contact_otps SET used_at=NOW() WHERE id=$1',[record.id]);
 if(purpose==='VERIFY')await client.query(`UPDATE users SET ${channel==='EMAIL'?'email':'phone'}_verified_at=NOW(),updated_at=NOW() WHERE id=$1`,[userId]);
 else{await client.query('UPDATE users SET password_hash=$1,token_version=token_version+1,updated_at=NOW() WHERE id=$2',[await bcrypt.hash(newPassword,10),userId]);
 await client.query('UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,NOW()) WHERE user_id=$1',[userId]);
 await client.query('UPDATE password_reset_otps SET used_at=NOW() WHERE user_id=$1 AND used_at IS NULL',[userId]);
 await client.query("UPDATE contact_otps SET used_at=NOW() WHERE user_id=$1 AND used_at IS NULL AND purpose='RESET'",[userId]);}
 return true;});
 if(!result)fail(400,'OTP không hợp lệ, hết hạn hoặc vượt số lần thử');
};
module.exports={normalizePhone,issue,consume,ensureDelivery};
