const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const reviews = require('./reviewController');

router.get('/recipes/:id/my-review', auth, reviews.mine);
router.put('/recipes/:id/my-review', auth, reviews.save);
router.delete('/recipes/:id/my-review', auth, reviews.remove);
router.get('/recipes/:id/reviews', auth, reviews.list);

module.exports = router;
