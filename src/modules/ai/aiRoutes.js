const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const { endpoint } = require('../../shared/domain/foodWorkflow');
const { limiter } = require('../../shared/http/rateLimit');
const media = require('../media/mediaService');
const { recognize } = require('./geminiService');
const { scanReceipt, chat } = require('./assistantService');
const { importIngredients } = require('./importService');

const aiLimit = limiter({ name: 'ai-image-recognition', limit: 20, seconds: 3600, subject: req => req.user.userId });
router.post('/ai/recognize-ingredients', auth, aiLimit, media.parseUpload, endpoint(async (req, res) => {
  res.json({ recognition: await recognize(req) });
}));
router.post('/ai/scan-receipt', auth, aiLimit, media.parseUpload, endpoint(async (req, res) => {
  res.json({ recognition: await scanReceipt(req) });
}));
router.post('/ai/chat', auth, aiLimit, endpoint(async (req, res) => {
  res.json({ chat: await chat(req) });
}));
router.post('/ai/import', auth, endpoint(async (req, res) => {
  const result = await importIngredients(req);
  res.status(result.replayed ? 200 : 201).json(result);
}));

module.exports = router;
