const {pool,endpoint,id,body,text,transaction,lockUser,fail}=require('../../shared/domain/foodWorkflow');
const bcrypt=require('bcrypt');
const list=endpoint(async(req,res)=>{res.json({sessions:(await pool.query(`SELECT id,device_name AS "deviceName",user_agent AS "userAgent",created_at AS "createdAt",last_used_at AS "lastUsedAt",expires_at AS "expiresAt",id=$2 AS current
 FROM refresh_tokens WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>NOW() AND token_version=(SELECT token_version FROM users WHERE id=$1) ORDER BY id DESC`,[req.user.userId,req.user.sid||null])).rows});});
const revoke=endpoint(async(req,res)=>{const result=await pool.query('UPDATE refresh_tokens SET revoked_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING id',[id(req.params.id),req.user.userId]);if(!result.rows.length)fail(404,'Không tìm thấy phiên của bạn');res.json({message:'Đã thu hồi phiên'});});
const revokeAll=endpoint(async(req,res)=>{const data=body(req.body),password=text(data.currentPassword,'currentPassword',72);
 await transaction(async client=>{await lockUser(client,req.user.userId);const user=(await client.query('SELECT password_hash FROM users WHERE id=$1',[req.user.userId])).rows[0];if(!await bcrypt.compare(password,user.password_hash))fail(401,'Sai mật khẩu');
 await client.query('UPDATE users SET token_version=token_version+1 WHERE id=$1',[req.user.userId]);await client.query('UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,NOW()) WHERE user_id=$1',[req.user.userId]);});res.json({message:'Đã đăng xuất tất cả phiên, vui lòng đăng nhập lại'});
});
module.exports={list,revoke,revokeAll};
