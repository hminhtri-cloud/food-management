const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const catalog = require('./catalogController');
const { types } = require('./dishTypes');

router.get('/dish-types', auth, (req, res) => res.json({ dishTypes: types }));
router.get('/ingredient-categories', auth, catalog.categories);
router.get('/units', auth, catalog.units);
const {pool,endpoint,body,boolean}=require('../../shared/domain/foodWorkflow');
router.get('/pantry-settings',auth,endpoint(async(req,res)=>{
  res.json({pantryEnabled:await require('./ingredientDefaults').pantryEnabled(pool,req.user.userId),ingredients:(await pool.query('SELECT id,name FROM ingredients WHERE is_pantry_staple ORDER BY name')).rows});
}));
router.put('/pantry-settings',auth,endpoint(async(req,res)=>{
  const enabled=boolean(body(req.body).pantryEnabled,'pantryEnabled');
  await pool.query('INSERT INTO user_preferences(user_id,pantry_enabled) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET pantry_enabled=$2,updated_at=NOW()',[req.user.userId,enabled]);
  res.json({pantryEnabled:enabled});
}));

module.exports = router;
