'use strict';
const crypto = require('crypto');
const { getAdmin } = require('../firebaseAdmin');

function create() {
  const db = getAdmin().firestore();
  db.settings({ ignoreUndefinedProperties: true });
  const withId = (snap) => ({ ...snap.data(), id: snap.id });

  return {
    newId: () => crypto.randomBytes(10).toString('hex'),

    async get(c, id) {
      const snap = await db.collection(c).doc(id).get();
      return snap.exists ? withId(snap) : null;
    },
    async getMany(c, ids) {
      if (ids.length === 0) return [];
      const refs = ids.map((id) => db.collection(c).doc(id));
      const snaps = await db.getAll(...refs);
      return snaps.filter((s) => s.exists).map(withId);
    },
    async set(c, id, doc) {
      await db.collection(c).doc(id).set(doc);
    },
    async create(c, id, doc) {
      try {
        await db.collection(c).doc(id).create(doc);
      } catch (e) {
        if (e.code === 6 || /already exists/i.test(e.message)) {
          const err = new Error('ALREADY_EXISTS');
          err.code = 'ALREADY_EXISTS';
          throw err;
        }
        throw e;
      }
    },
    async update(c, id, patch) {
      try {
        await db.collection(c).doc(id).update(patch);
      } catch (e) {
        if (e.code === 5) {
          const err = new Error('NOT_FOUND');
          err.code = 'NOT_FOUND';
          throw err;
        }
        throw e;
      }
    },
    async remove(c, id) {
      await db.collection(c).doc(id).delete();
    },

    // filters: [[field, '==' | 'in' | 'array-contains', value], ...]
    // Only equality-style filters are used so that no custom Firestore index is ever needed.
    async find(c, filters = [], { limit } = {}) {
      const inFilter = filters.find((f) => f[1] === 'in');
      const rest = filters.filter((f) => f !== inFilter);

      const run = async (extra) => {
        let q = db.collection(c);
        for (const [field, op, val] of [...rest, ...extra]) q = q.where(field, op, val);
        if (limit) q = q.limit(limit);
        const snap = await q.get();
        return snap.docs.map(withId);
      };

      if (!inFilter) return run([]);
      const [field, , values] = inFilter;
      if (values.length === 0) return [];
      const results = [];
      for (let i = 0; i < values.length; i += 30) {
        results.push(...(await run([[field, 'in', values.slice(i, i + 30)]])));
      }
      return limit ? results.slice(0, limit) : results;
    },
  };
}

module.exports = { create };
