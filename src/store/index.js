'use strict';
const config = require('../config');

const store = config.storeMode === 'memory' ? require('./memory').create() : require('./firestore').create();
module.exports = store;
