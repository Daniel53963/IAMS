'use strict';
// In-memory database. ONLY used by automated tests (config blocks it in production).
const crypto = require('crypto');

function create() {
  const data = new Map(); // collection -> Map(id -> doc)
  const col = (c) => {
    if (!data.has(c)) data.set(c, new Map());
    return data.get(c);
  };
  const clone = (v) => structuredClone(v);

  function matches(doc, [field, op, val]) {
    const v = doc[field];
    if (op === '==') return v === val;
    if (op === 'in') return val.includes(v);
    if (op === 'array-contains') return Array.isArray(v) && v.includes(val);
    throw new Error('Unsupported operator ' + op);
  }

  return {
    newId: () => crypto.randomBytes(10).toString('hex'),
    async get(c, id) {
      const d = col(c).get(id);
      return d ? clone(d) : null;
    },
    async getMany(c, ids) {
      return ids.map((id) => col(c).get(id)).filter(Boolean).map(clone);
    },
    async set(c, id, doc) {
      col(c).set(id, { ...clone(doc), id });
    },
    async create(c, id, doc) {
      if (col(c).has(id)) {
        const e = new Error('ALREADY_EXISTS');
        e.code = 'ALREADY_EXISTS';
        throw e;
      }
      col(c).set(id, { ...clone(doc), id });
    },
    async update(c, id, patch) {
      const d = col(c).get(id);
      if (!d) {
        const e = new Error('NOT_FOUND');
        e.code = 'NOT_FOUND';
        throw e;
      }
      col(c).set(id, { ...d, ...clone(patch), id });
    },
    async remove(c, id) {
      col(c).delete(id);
    },
    async find(c, filters = [], { limit } = {}) {
      let out = [...col(c).values()].filter((d) => filters.every((f) => matches(d, f))).map(clone);
      if (limit) out = out.slice(0, limit);
      return out;
    },
    _reset() {
      data.clear();
    },
  };
}

module.exports = { create };
