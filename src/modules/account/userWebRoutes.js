const express = require('express');
const path = require('node:path');
const router = express.Router();
const directory = path.resolve(__dirname, '../../user-web');
router.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: blob: data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  });
  next();
});
router.get('/', (req, res) => {
  // Keep the HTML self-hosted: prevent an edge proxy injecting analytics
  // scripts that violate script-src 'self'. API/private data stay no-store.
  res.set('Cache-Control', 'no-store, no-transform');
  res.sendFile(path.join(directory, 'index.html'));
});
router.use('/assets', express.static(directory, { index: false, dotfiles: 'deny' }));
router.use((req, res) => res.status(404).type('text').send('Không tìm thấy trang người dùng'));
module.exports = router;
