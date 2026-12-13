const express = require('express');
const path = require('node:path');
const router = express.Router();
const directory = path.resolve(__dirname, '../../admin-web');
router.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
  });
  next();
});
router.get('/', (req, res) => res.sendFile(path.join(directory, 'index.html')));
router.use('/assets', express.static(directory, {index:false, dotfiles:'deny', etag:true}));
router.use((req, res) => res.status(404).type('text').send('Không tìm thấy trang quản trị'));
module.exports = router;
