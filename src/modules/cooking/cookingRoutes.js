const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const cooking = require('./cookingController');

router.get('/cooking-sessions', auth, cooking.list);
router.post('/cooking-sessions', auth, cooking.create);
router.get('/cooking-sessions/:id', auth, cooking.get);

module.exports = router;
