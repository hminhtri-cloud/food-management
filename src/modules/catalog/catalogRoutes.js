const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const catalog = require('./catalogController');
const { types } = require('./dishTypes');

router.get('/dish-types', auth, (req, res) => res.json({ dishTypes: types }));
router.get('/ingredient-categories', auth, catalog.categories);
router.get('/units', auth, catalog.units);

module.exports = router;
