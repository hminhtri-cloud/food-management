const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const { summary } = require('./summaryController');
const { adjust, adjustments, waste } = require('./adjustmentController');

router.post('/fridge/:id/adjustments', auth, adjust);
router.get('/fridge/adjustments', auth, adjustments);
router.get('/statistics/food-waste', auth, waste);
router.get('/fridge/summary', auth, summary);

module.exports = router;
