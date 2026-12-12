const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const { endpoint, fail } = require('../../shared/domain/foodWorkflow');
const { limiter } = require('../../shared/http/rateLimit');
const media = require('./mediaService');

const imageLimit = limiter({ name: 'image-upload', limit: 30, seconds: 3600, subject: req => req.user.userId });
const createImage = endpoint(async (req, res) => res.status(201).json({ image: await media.createImage(req) }));
const deleteImage = endpoint(async (req, res) => {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(req.params.id)) fail(400, 'ID ảnh không hợp lệ');
  await media.removeImage(req.params.id, req.user.userId);
  res.json({ message: 'Đã xóa ảnh' });
});

router.post('/uploads/images', auth, imageLimit, media.parseUpload, createImage);
router.delete('/uploads/images/:id', auth, deleteImage);

module.exports = router;
