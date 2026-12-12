const router = require('express').Router();

router.use('/health', require('../modules/health/healthRoutes'));
router.use('/auth', require('../modules/auth/authRoutes'));
router.use(require('../modules/households/householdRoutes'));
router.use(require('../modules/shopping/shoppingRoutes'));
router.use(require('../modules/fridge/fridgeInsightsRoutes'));
router.use(require('../modules/planning/planningRoutes'));
router.use(require('../modules/recipes/reviewRoutes'));
router.use(require('../modules/auth/identityRoutes'));
router.use(require('../modules/media/mediaRoutes'));
router.use(require('../modules/ai/aiRoutes'));
router.use(require('../modules/catalog/catalogRoutes'));
router.use(require('../modules/cooking/cookingRoutes'));
router.use(require('../modules/notifications/notificationRoutes'));
router.use('/settings', require('../modules/account/settingsRoutes'));
router.use('/preferences', require('../modules/account/preferencesRoutes'));
router.use('/ingredients', require('../modules/catalog/ingredientRoutes'));
router.use('/fridge', require('../modules/fridge/fridgeRoutes'));
router.use('/recipes', require('../modules/recipes/recipeRoutes'));
router.use('/regions', require('../modules/catalog/regionRoutes'));
router.use('/favorites', require('../modules/recipes/favoriteRoutes'));

module.exports = router;
