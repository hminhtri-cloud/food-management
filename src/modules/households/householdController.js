const {randomBytes,createHash}=require('node:crypto');
const {pool,endpoint,fail,id,text,body,quantity,date,transaction,lockUser,exists}=require('../../shared/domain/foodWorkflow');
const digest=code=>createHash('sha256').update(code).digest('hex');
const activeUser=async(client,userId)=>{await lockUser(client,userId);if(!(await client.query("SELECT 1 FROM users WHERE id=$1 AND status='ACTIVE' AND role='USER'",[userId])).rowCount)fail(403,'Tài khoản không còn hoạt động');};
// Every operation checks live membership under the same household lock as writes.
const access=async(client,householdId,userId,owner=false)=>{
  const group=(await client.query(`SELECT h.id,h.name,h.owner_id AS "ownerId",h.invite_expires_at AS "inviteExpiresAt"
    FROM households h JOIN household_members m ON m.household_id=h.id
    WHERE h.id=$1 AND m.user_id=$2 FOR UPDATE OF h`,[householdId,userId])).rows[0];
  if(!group)fail(404,'Không tìm thấy gia đình của bạn');
  if(owner&&group.ownerId!==userId)fail(403,'Chỉ chủ gia đình được thực hiện thao tác này');
  return group;
};
const members=async(client,householdId)=>(await client.query(`SELECT u.id,u.full_name AS "fullName",u.avatar_url AS "avatarUrl",u.status,
  m.joined_at AS "joinedAt" FROM household_members m JOIN users u ON u.id=m.user_id
  WHERE m.household_id=$1 ORDER BY m.joined_at,u.id`,[householdId])).rows;
const list=endpoint(async(req,res)=>res.json({households:(await pool.query(`SELECT h.id,h.name,h.owner_id AS "ownerId",
  (SELECT COUNT(*)::int FROM household_members WHERE household_id=h.id) AS "memberCount"
  FROM households h JOIN household_members m ON m.household_id=h.id WHERE m.user_id=$1 ORDER BY h.id`,[req.user.userId])).rows}));
const create=endpoint(async(req,res)=>{
  const name=text(body(req.body).name,'name',100);
  const household=await transaction(async client=>{
    await activeUser(client,req.user.userId);
    if((await poolCount(client,req.user.userId))>=10)fail(409,'Mỗi tài khoản chỉ tạo tối đa 10 gia đình');
    const group=(await client.query('INSERT INTO households(name,owner_id) VALUES($1,$2) RETURNING id,name,owner_id AS "ownerId"',[name,req.user.userId])).rows[0];
    await client.query('INSERT INTO household_members(household_id,user_id) VALUES($1,$2)',[group.id,req.user.userId]);return group;
  });res.status(201).json({household});
});
const poolCount=async(client,userId)=>(await client.query('SELECT COUNT(*)::int AS count FROM households WHERE owner_id=$1',[userId])).rows[0].count;
const detail=endpoint(async(req,res)=>res.json(await transaction(async client=>{
  const household=await access(client,id(req.params.id),req.user.userId);return {household,members:await members(client,household.id)};
})));
const update=endpoint(async(req,res)=>{
  const name=text(body(req.body).name,'name',100);
  await transaction(async client=>{const group=await access(client,id(req.params.id),req.user.userId,true);await client.query('UPDATE households SET name=$1 WHERE id=$2',[name,group.id]);});
  res.json({message:'Đã đổi tên gia đình'});
});
const invite=endpoint(async(req,res)=>{
  const code=randomBytes(12).toString('hex');
  const result=await transaction(async client=>{const group=await access(client,id(req.params.id),req.user.userId,true);
    return(await client.query(`UPDATE households SET invite_hash=$1,invite_expires_at=NOW()+INTERVAL '7 days' WHERE id=$2
      RETURNING invite_expires_at AS "expiresAt"`,[digest(code),group.id])).rows[0];});
  res.json({inviteCode:code,...result});
});
const revokeInvite=endpoint(async(req,res)=>{
  await transaction(async client=>{const group=await access(client,id(req.params.id),req.user.userId,true);await client.query('UPDATE households SET invite_hash=NULL,invite_expires_at=NULL WHERE id=$1',[group.id]);});
  res.json({message:'Đã thu hồi mã mời'});
});
const join=endpoint(async(req,res)=>{
  const code=text(body(req.body).inviteCode,'inviteCode',24).toLowerCase();if(!/^[a-f0-9]{24}$/.test(code))fail(400,'Mã mời gồm 24 ký tự, kiểm tra lại mã được chia sẻ');
  const household=await transaction(async client=>{
    await activeUser(client,req.user.userId);
    const group=(await client.query(`SELECT id,name,owner_id AS "ownerId" FROM households WHERE invite_hash=$1 AND invite_expires_at>NOW() FOR UPDATE`,[digest(code)])).rows[0];
    if(!group)fail(404,'Mã mời không tồn tại, đã hết hạn hoặc đã bị thu hồi');
    const count=(await client.query('SELECT COUNT(*)::int AS count FROM household_members WHERE household_id=$1',[group.id])).rows[0].count;
    const existing=(await client.query('SELECT 1 FROM household_members WHERE household_id=$1 AND user_id=$2',[group.id,req.user.userId])).rowCount;
    if(!existing&&count>=100)fail(409,'Gia đình đã đủ 100 thành viên');
    await client.query('INSERT INTO household_members(household_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[group.id,req.user.userId]);return group;
  });res.json({household});
});
const removeMember=endpoint(async(req,res)=>{
  const target=id(req.params.userId,'userId');
  await transaction(async client=>{const group=await access(client,id(req.params.id),req.user.userId);
    if(target===group.ownerId)fail(409,'Chủ gia đình phải chuyển quyền hoặc xóa gia đình trước khi rời');
    if(target!==req.user.userId&&group.ownerId!==req.user.userId)fail(403,'Chỉ chủ gia đình được xóa thành viên khác');
    if(!(await client.query('DELETE FROM household_members WHERE household_id=$1 AND user_id=$2 RETURNING user_id',[group.id,target])).rowCount)fail(404,'Không tìm thấy thành viên');
  });res.json({message:'Đã rời / xóa thành viên khỏi gia đình'});
});
const transfer=endpoint(async(req,res)=>{
  const target=id(body(req.body).userId,'userId');
  await transaction(async client=>{
    await lockUser(client,target);
    const group=await access(client,id(req.params.id),req.user.userId,true);
    if(!(await client.query(`SELECT 1 FROM household_members m JOIN users u ON u.id=m.user_id
      WHERE m.household_id=$1 AND m.user_id=$2 AND u.status='ACTIVE' AND u.role='USER'`,[group.id,target])).rowCount)fail(400,'Chọn thành viên đang hoạt động trong gia đình');
    if(target!==group.ownerId&&(await poolCount(client,target))>=10)fail(409,'Thành viên đã sở hữu tối đa 10 gia đình');
    // Old invite must not remain usable after ownership changes.
    await client.query('UPDATE households SET owner_id=$1,invite_hash=NULL,invite_expires_at=NULL WHERE id=$2',[target,group.id]);
  });res.json({message:'Đã chuyển quyền chủ gia đình'});
});
const remove=endpoint(async(req,res)=>{
  await transaction(async client=>{const group=await access(client,id(req.params.id),req.user.userId,true);await client.query('DELETE FROM households WHERE id=$1',[group.id]);});
  res.json({message:'Đã xóa gia đình và tủ chung'});
});
const stockColumns=`s.id,s.ingredient_id AS "ingredientId",i.name,i.category_id AS "categoryId",c.name AS "categoryName",
  s.quantity::float8 AS quantity,s.unit,s.expires_at::text AS expires_at,
  CASE WHEN s.expires_at IS NULL THEN 'NO_EXPIRY' WHEN s.expires_at<CURRENT_DATE THEN 'EXPIRED'
    WHEN s.expires_at<=CURRENT_DATE+3 THEN 'EXPIRING_SOON' ELSE 'FRESH' END AS expiry_status`;
const stock=endpoint(async(req,res)=>res.json(await transaction(async client=>{
  const group=await access(client,id(req.params.id),req.user.userId);
  return {ingredients:(await client.query(`SELECT ${stockColumns} FROM household_ingredients s JOIN ingredients i ON i.id=s.ingredient_id
    LEFT JOIN ingredient_categories c ON c.id=i.category_id WHERE s.household_id=$1 ORDER BY s.expires_at NULLS LAST,s.id`,[group.id])).rows};
})));
const saveStock=update=>endpoint(async(req,res)=>{
  const data=body(req.body),amount=quantity(data.quantity,'quantity',update),unit=text(data.unit,'unit',30),expiresAt=date(data.expiresAt??null);
  await transaction(async client=>{const group=await access(client,id(req.params.id),req.user.userId);
    if(update){if(!(await client.query('UPDATE household_ingredients SET quantity=$1,unit=$2,expires_at=$3,updated_at=NOW() WHERE household_id=$4 AND id=$5 RETURNING id',[amount,unit,expiresAt,group.id,id(req.params.itemId)])).rowCount)fail(404,'Không tìm thấy lô trong tủ chung');}
    else{const ingredient=id(data.ingredientId,'ingredientId');await exists(client,'ingredients',ingredient,'ingredientId');await client.query('INSERT INTO household_ingredients(household_id,ingredient_id,added_by,quantity,unit,expires_at) VALUES($1,$2,$3,$4,$5,$6)',[group.id,ingredient,req.user.userId,amount,unit,expiresAt]);}
  });res.status(update?200:201).json({message:'Đã lưu nguyên liệu vào tủ chung'});
});
const removeStock=endpoint(async(req,res)=>{
  await transaction(async client=>{const group=await access(client,id(req.params.id),req.user.userId);
    if(!(await client.query('DELETE FROM household_ingredients WHERE household_id=$1 AND id=$2 RETURNING id',[group.id,id(req.params.itemId)])).rowCount)fail(404,'Không tìm thấy lô trong tủ chung');
  });res.json({message:'Đã xóa lô khỏi tủ chung'});
});
module.exports={list,create,detail,update,invite,revokeInvite,join,removeMember,transfer,remove,stock,addStock:saveStock(false),editStock:saveStock(true),removeStock};
