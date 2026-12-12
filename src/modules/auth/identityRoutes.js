const router = require('express').Router();
const auth = require('../../shared/http/authMiddleware');
const sessions = require('./sessionController');
const verification = require('./verificationController');

router.get('/auth/sessions', auth, sessions.list);
router.delete('/auth/sessions/:id', auth, sessions.revoke);
router.post('/auth/logout-all', auth, sessions.revokeAll);
router.post('/auth/verification/request', auth, verification.request);
router.post('/auth/verification/confirm', auth, verification.confirm);

module.exports = router;
