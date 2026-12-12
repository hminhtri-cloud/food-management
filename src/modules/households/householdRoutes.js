const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const { limiter } = require('../../shared/http/rateLimit');
const households = require('./householdController');

router.get('/households', auth, households.list);
router.post('/households', auth, households.create);
router.post('/households/join', auth, limiter({ name: 'household-join', limit: 30, seconds: 3600, subject: req => req.user.userId }), households.join);
router.get('/households/:id', auth, households.detail);
router.patch('/households/:id', auth, households.update);
router.delete('/households/:id', auth, households.remove);
router.post('/households/:id/invite', auth, households.invite);
router.delete('/households/:id/invite', auth, households.revokeInvite);
router.post('/households/:id/transfer', auth, households.transfer);
router.delete('/households/:id/members/:userId', auth, households.removeMember);
router.get('/households/:id/fridge', auth, households.stock);
router.post('/households/:id/fridge', auth, households.addStock);
router.put('/households/:id/fridge/:itemId', auth, households.editStock);
router.delete('/households/:id/fridge/:itemId', auth, households.removeStock);

module.exports = router;
