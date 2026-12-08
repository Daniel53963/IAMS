'use strict';
const store = require('../store');
const audit = require('./audit');
const users = require('./users');
const { notFound } = require('../utils/errors');

async function create(actor, { name, shortName, type }) {
  const id = store.newId();
  const doc = {
    name,
    shortName: shortName || null,
    type,
    status: 'ACTIVE',
    attendanceThreshold: 75,
    createdAt: new Date().toISOString(),
  };
  await store.create('institutions', id, doc);
  await audit.log({ ...actor, institutionId: id }, 'INSTITUTION_CREATED', { name });
  return { ...doc, id };
}

async function list() {
  const rows = await store.find('institutions');
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

async function get(id) {
  const i = await store.get('institutions', id);
  if (!i) throw notFound('Institution not found.');
  return i;
}

async function setStatus(actor, id, status) {
  await get(id);
  await store.update('institutions', id, { status });
  await audit.log({ ...actor, institutionId: id }, 'INSTITUTION_STATUS', { status });
}

async function addAdmin(actor, institutionId, { email, name }) {
  await get(institutionId);
  const u = await users.createUser({ ...actor, institutionId }, { institutionId, role: 'INSTITUTION_ADMIN', email, name });
  return users.publicUser(u);
}

async function setThreshold(actor, id, value) {
  await store.update('institutions', id, { attendanceThreshold: value });
  await audit.log(actor, 'THRESHOLD_CHANGED', { value });
}

module.exports = { create, list, get, setStatus, addAdmin, setThreshold };
