'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const load = (env) => spawnSync(process.execPath, ['-e', "require('./src/config')"], { cwd: __dirname + '/..', env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });

test('fake database / fake login can NEVER start outside NODE_ENV=test', () => {
  for (const env of [
    { NODE_ENV: 'production', STORE: 'memory' },
    { NODE_ENV: 'production', AUTH_MODE: 'test' },
    { STORE: 'memory' },                      // NODE_ENV forgotten
    { NODE_ENV: 'development', AUTH_MODE: 'test' },
  ]) {
    const r = load(env);
    assert.notEqual(r.status, 0, JSON.stringify(env) + ' should be refused');
    assert.match(r.stderr, /Refusing to start/);
  }
  assert.equal(load({ NODE_ENV: 'production' }).status, 0);
  assert.equal(load({ NODE_ENV: 'test', STORE: 'memory', AUTH_MODE: 'test' }).status, 0);
});
