'use strict';
const store = require('../store');

// Records who did what. Failures here must never break the real action.
async function log(actor, action, details = {}) {
  try {
    await store.set('auditLogs', store.newId(), {
      institutionId: actor.institutionId || null,
      actorId: actor.id,
      actorRole: actor.role,
      action,
      details,
      at: new Date().toISOString(),
    });
  } catch (e) {
    console.error('[audit] failed to write log:', e.message);
  }
}

async function list(institutionId, limit = 200) {
  const rows = await store.find('auditLogs', [['institutionId', '==', institutionId]]);
  return rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

module.exports = { log, list };
