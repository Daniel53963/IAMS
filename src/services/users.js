'use strict';
const store = require('../store');
const auth = require('../auth');
const audit = require('./audit');
const face = require('./face');
const { notFound, conflict, badRequest, forbidden } = require('../utils/errors');

// Never send these fields to a browser.
const PRIVATE_FIELDS = ['faceDescriptor'];

function publicUser(u) {
  if (!u) return null;
  const out = { ...u, faceEnrolled: Array.isArray(u.faceDescriptor) };
  for (const f of PRIVATE_FIELDS) delete out[f];
  return out;
}

// Creates the Firebase login AND our profile. If the second step fails, the first is undone.
async function createUser(actor, { institutionId, role, email, name, matricNo, staffNo, departmentId, level }) {
  email = email.toLowerCase();

  if (departmentId) {
    const dep = await store.get('departments', departmentId);
    if (!dep || dep.institutionId !== institutionId) throw badRequest('Unknown department.');
  }

  let keyId = null;
  const idNo = role === 'STUDENT' ? matricNo : staffNo;
  if (idNo) {
    keyId = `${institutionId}:${role}:${idNo.toLowerCase()}`;
    try {
      await store.create('keys', keyId, { institutionId });
    } catch (e) {
      if (e.code === 'ALREADY_EXISTS') throw conflict(`That ${role === 'STUDENT' ? 'matric' : 'staff'} number is already registered.`, 'ID_EXISTS');
      throw e;
    }
  }

  let uid;
  try {
    uid = await auth.createUser({ email, name });
    const doc = {
      email,
      name,
      role,
      institutionId,
      status: 'ACTIVE',
      matricNo: role === 'STUDENT' ? matricNo : null,
      staffNo: role !== 'STUDENT' ? staffNo || null : null,
      departmentId: departmentId || null,
      level: role === 'STUDENT' ? level || null : null,
      faceDescriptor: null,
      faceEnrolledAt: null,
      createdAt: new Date().toISOString(),
    };
    await store.create('users', uid, doc);
    await audit.log(actor, 'USER_CREATED', { userId: uid, role, email });
    return { ...doc, id: uid };
  } catch (e) {
    if (uid) await auth.deleteUser(uid);
    if (keyId) await store.remove('keys', keyId);
    throw e;
  }
}

async function listByRole(institutionId, role) {
  const rows = await store.find('users', [['institutionId', '==', institutionId], ['role', '==', role]]);
  return rows.map(publicUser).sort((a, b) => a.name.localeCompare(b.name));
}

async function getInInstitution(institutionId, id) {
  const u = await store.get('users', id);
  if (!u || u.institutionId !== institutionId) throw notFound('User not found.');
  return u;
}

async function setStatus(actor, institutionId, id, status) {
  const u = await getInInstitution(institutionId, id);
  if (u.id === actor.id) throw badRequest('You cannot change your own status.');
  if (u.role === 'SUPER_ADMIN') throw forbidden();
  await store.update('users', id, { status });
  await auth.setDisabled(id, status === 'SUSPENDED');
  await audit.log(actor, status === 'SUSPENDED' ? 'USER_SUSPENDED' : 'USER_REACTIVATED', { userId: id });
}

async function enrollFace(user, { descriptor, consent }) {
  if (consent !== true) throw badRequest('You must agree to the biometric consent notice first.', 'CONSENT_REQUIRED');
  if (!face.isValidDescriptor(descriptor)) throw badRequest('Face data is invalid. Please try again.');
  if (user.faceDescriptor) throw conflict('Your face is already enrolled. Ask your institution admin to reset it.', 'FACE_EXISTS');
  const now = new Date().toISOString();
  await store.update('users', user.id, { faceDescriptor: descriptor, faceEnrolledAt: now, consentAt: now });
}

async function resetFace(actor, institutionId, id) {
  const u = await getInInstitution(institutionId, id);
  if (u.role !== 'STUDENT') throw badRequest('Only students have face data.');
  await store.update('users', id, { faceDescriptor: null, faceEnrolledAt: null });
  await audit.log(actor, 'FACE_RESET', { userId: id });
}

module.exports = { publicUser, createUser, listByRole, getInInstitution, setStatus, enrollFace, resetFace };
