'use strict';
const path = require('path');
const express = require('express');
const config = require('./config');
const { securityHeaders, permissionsPolicy } = require('./middleware/security');
const { globalLimiter } = require('./middleware/rateLimit');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);

  app.use(securityHeaders);
  app.use(permissionsPolicy);
  app.use(globalLimiter);
  app.use(express.json({ limit: '50kb' })); // a face descriptor is ~3 KB, so this is plenty

  // API: never cached by browsers or proxies.
  app.use('/api/v1', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); }, require('./routes'));
  app.use('/api', notFoundHandler);

  // The website itself (HTML/CSS/JS) is served from the same server, so no CORS is needed.
  app.use(express.static(path.join(__dirname, '..', 'frontend'), { index: 'index.html', dotfiles: 'ignore', maxAge: config.isProd ? '1h' : 0 }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
