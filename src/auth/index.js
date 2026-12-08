'use strict';
const config = require('../config');

const auth = config.authMode === 'test' ? require('./testAuth').create() : require('./firebaseAuth').create();
module.exports = auth;
