const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const { endpoint } = require('../../shared/domain/foodWorkflow');
const { limiter } = require('../../shared/http/rateLimit');
const media = require('../media/mediaService');
const { recognize } = require('./geminiService');

const aiLimit = limiter({ name: 'ai-image-recognition', limit: 20, seconds: 3600, subject: req => req.user.userId });
router.post('/ai/recognize-ingredients', auth, aiLimit, media.parseUpload, endpoint(async (req, res) => {
  res.json({ recognition: await recognize(req) });
}));

module.exports = router;
