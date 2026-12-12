const { createHash } = require('node:crypto');
const { pool, endpoint, fail, id, text, body, quantity, transaction, lockUser, getUnits, unitInfo, cents, paging, pagination } = require('../../shared/domain/foodWorkflow');
const range = require('../../shared/domain/dateRange');

const key = (req) => {
  const value = req.get("Idempotency-Key");
  if (!value || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) fail(400,"Cần Idempotency-Key là UUID");
  return value;
};
const adjust = endpoint(async(req,res) => {
  const batchId = id(req.params.id), data = body(req.body), amount = quantity(data.quantity);
  if (!["USED","EXPIRED","SPOILED","OTHER"].includes(data.reason)) fail(400,"reason không hợp lệ");
  const note = data.note == null ? null : text(data.note,"note",1000), requestKey=key(req);
  const hash=createHash("sha256").update(JSON.stringify({batchId,amount,reason:data.reason,note})).digest("hex");
  const result = await transaction(async(client) => {
    await lockUser(client,req.user.userId);
    const previous=(await client.query("SELECT * FROM fridge_adjustments WHERE user_id=$1 AND request_key=$2",[req.user.userId,requestKey])).rows[0];
    if(previous){if(previous.request_hash!==hash)fail(409,"Key đã dùng cho nội dung khác"); const {request_hash,request_key,...adjustment}=previous; return {adjustment,replayed:true};}
    const batch=(await client.query(`SELECT ui.*,i.name,c.name AS category_name FROM user_ingredients ui
      JOIN ingredients i ON i.id=ui.ingredient_id LEFT JOIN ingredient_categories c ON c.id=i.category_id
      WHERE ui.id=$1 AND ui.user_id=$2 FOR UPDATE OF ui`,[batchId,req.user.userId])).rows[0];
    if(!batch)fail(404,"Không tìm thấy lô của bạn");
    if(cents(batch.quantity)<cents(amount))fail(409,"Không đủ số lượng");
    await client.query("UPDATE user_ingredients SET quantity=quantity-$1,updated_at=NOW() WHERE id=$2",[amount,batchId]);
    const inserted=(await client.query(`INSERT INTO fridge_adjustments(user_id,fridge_item_id,ingredient_id,ingredient_name,category_name,quantity,unit,reason,note,request_key,request_hash)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,[req.user.userId,batchId,batch.ingredient_id,batch.name,batch.category_name,amount,batch.unit,data.reason,note,requestKey,hash])).rows[0];
    const {request_hash,request_key,...adjustment}=(await client.query("SELECT * FROM fridge_adjustments WHERE id=$1",[inserted.id])).rows[0];
    return {adjustment,replayed:false};
  }); res.status(result.replayed?200:201).json(result);
});
const adjustments = endpoint(async(req,res)=>{
  const p=paging(req.query),period=range(req.query),params=[req.user.userId,period.from,period.to,`%${p.search}%`];
  const where="WHERE user_id=$1 AND created_at >= ($2::date::timestamp AT TIME ZONE 'UTC') AND created_at < (($3::date+1)::timestamp AT TIME ZONE 'UTC') AND ingredient_name ILIKE $4";
  const total=(await pool.query(`SELECT COUNT(*)::int AS total FROM fridge_adjustments ${where}`,params)).rows[0].total;
  const rows=(await pool.query(`SELECT id,fridge_item_id,ingredient_id,ingredient_name,category_name,quantity::float8 AS quantity,unit,reason,note,created_at FROM fridge_adjustments ${where} ORDER BY id DESC LIMIT $5 OFFSET $6`,[...params,p.limit,p.offset])).rows;
  res.json({adjustments:rows,period,pagination:pagination(total,p)});
});
const waste = endpoint(async(req,res)=>{
  const period=range(req.query),units=await getUnits();
  const rows=(await pool.query(`SELECT ingredient_name,category_name,quantity::float8 AS quantity,unit,reason,
    (created_at AT TIME ZONE 'UTC')::date::text AS date FROM fridge_adjustments
    WHERE user_id=$1 AND reason<>'USED' AND created_at>=($2::date::timestamp AT TIME ZONE 'UTC')
    AND created_at<(($3::date+1)::timestamp AT TIME ZONE 'UTC') ORDER BY created_at`,[req.user.userId,period.from,period.to])).rows;
  const groups=new Map();
  for(const row of rows){const u=unitInfo(row.unit,units),groupKey=JSON.stringify([row.date,row.category_name,u.group,row.reason]);
    const entry=groups.get(groupKey)||{date:row.date,categoryName:row.category_name,reason:row.reason,conversionGroup:u.group,unit:u.group==="mass"?"g":u.group==="volume"?"ml":u.code,quantity:0,events:0};
    entry.quantity+=cents(row.quantity)*u.factor;entry.events++;groups.set(groupKey,entry);}
  res.json({period,discardEvents:rows.length,groups:[...groups.values()].map(item=>({...item,quantity:item.quantity/100}))});
});

module.exports = { adjust, adjustments, waste };
