const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const planning = require('./planningController');
const day = require('./dayPlanController');
const { preview } = require('./planningPreviewController');

router.get('/meal-plans', auth, planning.listPlans);
router.get('/meal-plans/day', auth, day.get);
router.put('/meal-plans/day', auth, day.save);
router.post('/meal-plans/preview', auth, preview);
router.post('/meal-plans/generate',auth,require('./randomPlanController').generate);
router.post('/meal-plans/generate/confirm',auth,require('./randomPlanController').confirm);
router.post('/meal-plans', auth, planning.createPlan);
router.patch('/meal-plans/:id', auth, planning.updatePlan);
router.delete('/meal-plans/:id', auth, planning.deletePlan);
router.post('/meal-plans/shopping-list', auth, planning.planShopping);

module.exports = router;
