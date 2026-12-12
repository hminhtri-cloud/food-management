const {pool,endpoint,fail,id,text,body,paging,pagination,transaction,lockUser,exists}=require('../../shared/domain/foodWorkflow');
const save=endpoint(async(req,res)=>{const data=body(req.body),recipeId=id(req.params.id);if(!Number.isInteger(data.rating)||data.rating<1||data.rating>5)fail(400,'rating từ 1 đến 5');
 const comment=data.comment==null?null:text(data.comment,'comment',2000);
 const review=await transaction(async client=>{await lockUser(client,req.user.userId);await exists(client,'recipes',recipeId,'recipeId');
 return(await client.query(`INSERT INTO recipe_reviews(user_id,recipe_id,rating,comment) VALUES($1,$2,$3,$4)
 ON CONFLICT(user_id,recipe_id) DO UPDATE SET rating=EXCLUDED.rating,comment=EXCLUDED.comment,updated_at=NOW()
 RETURNING id,recipe_id AS "recipeId",rating,comment,visible,updated_at AS "updatedAt"`,[req.user.userId,recipeId,data.rating,comment])).rows[0];});res.json({review});
});
const mine=endpoint(async(req,res)=>{const recipeId=id(req.params.id);await exists(pool,'recipes',recipeId,'recipeId');
 res.json({review:(await pool.query('SELECT id,recipe_id AS "recipeId",rating,comment,visible,created_at AS "createdAt" FROM recipe_reviews WHERE user_id=$1 AND recipe_id=$2',[req.user.userId,recipeId])).rows[0]||null});
});
const remove=endpoint(async(req,res)=>{await pool.query('DELETE FROM recipe_reviews WHERE user_id=$1 AND recipe_id=$2',[req.user.userId,id(req.params.id)]);res.json({message:'Đã xóa đánh giá'});});
const list=endpoint(async(req,res)=>{const recipeId=id(req.params.id),p=paging(req.query);if(!(await pool.query('SELECT id FROM recipes WHERE id=$1',[recipeId])).rows.length)fail(404,'Không tìm thấy món');
 const total=(await pool.query('SELECT COUNT(*)::int AS total FROM recipe_reviews WHERE recipe_id=$1 AND visible',[recipeId])).rows[0].total;
 const rows=(await pool.query(`SELECT r.id,r.rating,r.comment,r.created_at AS "createdAt",u.full_name AS "authorName",r.user_id=$2 AS "isMine"
 FROM recipe_reviews r JOIN users u ON u.id=r.user_id WHERE r.recipe_id=$1 AND r.visible ORDER BY r.id DESC LIMIT $3 OFFSET $4`,[recipeId,req.user.userId,p.limit,p.offset])).rows;
 res.json({reviews:rows,pagination:pagination(total,p)});
});
const adminList=endpoint(async(req,res)=>{const p=paging(req.query),value=req.query.visible;if(value!==undefined&&!['true','false'].includes(value))fail(400,'visible phải là true/false');
 const params=[value===undefined?null:value==='true',`%${p.search}%`],where="WHERE ($1::boolean IS NULL OR visible=$1) AND COALESCE(comment,'') ILIKE $2";
 const total=(await pool.query(`SELECT COUNT(*)::int AS total FROM recipe_reviews ${where}`,params)).rows[0].total;
 res.json({reviews:(await pool.query(`SELECT id,user_id AS "userId",recipe_id AS "recipeId",rating,comment,visible,created_at AS "createdAt" FROM recipe_reviews ${where} ORDER BY id DESC LIMIT $3 OFFSET $4`,[...params,p.limit,p.offset])).rows,pagination:pagination(total,p)});
});
const moderate=endpoint(async(req,res)=>{const data=body(req.body);if(typeof data.visible!=='boolean')fail(400,'visible phải là boolean');const review=(await pool.query('UPDATE recipe_reviews SET visible=$1,updated_at=NOW() WHERE id=$2 RETURNING id,visible',[data.visible,id(req.params.id)])).rows[0];if(!review)fail(404,'Không tìm thấy đánh giá');res.json({review});});
module.exports={save,mine,remove,list,adminList,moderate};
