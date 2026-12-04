'use strict';
const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const helmet = require('helmet');

module.exports = function frontend(directory) {
  const router = express.Router();
  const index = path.join(directory, 'index.html');
  if (!fs.existsSync(index)) return router;
  const policy = helmet.contentSecurityPolicy({ directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"], scriptSrcAttr: ["'none'"],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com'],
    // blob: exibe fotos lidas pela API com autorização (PhotoManager) e prévias de upload.
    imgSrc: ["'self'", 'data:', 'blob:', 'https://images.unsplash.com'],
    // ViaCEP: consulta de endereço pelo CEP no cadastro de hospedagens (frontend/src/lib/cep.ts).
    connectSrc: ["'self'", 'https://viacep.com.br'], objectSrc: ["'none'"],
    frameAncestors: ["'none'"], baseUri: ["'self'"],
    // Permite também a verificação local por HTTP; o proxy da AWS força HTTPS.
    upgradeInsecureRequests: null,
  } });
  router.use('/assets', policy, express.static(path.join(directory, 'assets'), {
    immutable: true, maxAge: '1y', fallthrough: true, index: false, dotfiles: 'deny',
  }));
  // Fotos das cidades (frontend/public/images/cities): sem isto o card cai no placeholder.
  router.use('/images/cities', express.static(path.join(directory, 'images', 'cities'), {
    maxAge: '1d', fallthrough: true, index: false, dotfiles: 'deny', extensions: false,
  }));
  router.get(['/', '/index.html'], policy, (_req, res) => {
    res.set('Cache-Control', 'no-store').sendFile(index);
  });
  return router;
};
