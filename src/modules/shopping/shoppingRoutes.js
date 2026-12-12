const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const shopping = require('./shoppingController');

router.post('/shopping-list/move-to-fridge', auth, shopping.moveMany);
router.get('/shopping-list', auth, shopping.list);
router.post('/shopping-list/items', auth, shopping.create);
router.patch('/shopping-list/items/:id', auth, shopping.update);
router.delete('/shopping-list/items/:id', auth, shopping.remove);
router.post('/shopping-list/from-recipe/:recipeId', auth, shopping.fromRecipe);
router.post('/shopping-list/items/:id/move-to-fridge', auth, shopping.move);

module.exports = router;
