const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const notifications = require('./notificationController');

router.post('/devices', auth, notifications.registerDevice);
router.delete('/devices/:id', auth, notifications.removeDevice);
router.get('/settings/notifications', auth, notifications.getSettings);
router.put('/settings/notifications', auth, notifications.updateSettings);

module.exports = router;
