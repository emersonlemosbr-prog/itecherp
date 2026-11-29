const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'itech-google-link-'));
process.env.ITECH_DB_PATH = path.join(tempDir, 'test.db');
process.env.JWT_SECRET = 'test-jwt-secret-google-link';
process.env.GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';

const db = require('../db/database');
const googleAuthService = require('../services/googleAuthService');
const authRoutes = require('../routes/auth');

const originalVerify = googleAuthService.verifyGoogleIdToken;
let server;
let baseUrl;

test.before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });

  const hash = await bcrypt.hash('SenhaAtual123!', 10);
  // Loja 101 (ativa, sem Google vinculado)
  await db.execute(
    "INSERT INTO stores (id, name, owner_name, owner_email, status, due_date) VALUES (101, 'Loja 101', 'Dono 1', 'dono1@test.com', 'active', '2099-12-31')"
  );
  await db.execute(
    "INSERT INTO users (id, username, email, password_hash, full_name, role, is_master, active, store_id, session_version) VALUES (101, 'dono101', 'dono1@test.com', $1, 'Dono 1', 'admin', 1, 1, 101, 1)",
    [hash]
  );
  await db.execute(
    "INSERT INTO users (id, username, email, password_hash, full_name, role, is_master, active, store_id, session_version) VALUES (102, 'func101', 'func1@test.com', $1, 'Func 1', 'employee', 0, 1, 101, 1)",
    [hash]
  );

  // Loja 102 (já com google_id vinculado)
  await db.execute(
    "INSERT INTO stores (id, name, owner_name, owner_email, status, due_date, google_id) VALUES (102, 'Loja 102', 'Dono 2', 'dono2@test.com', 'active', '2099-12-31', 'google-sub-loja-2')"
  );

  // Loja 103 (suspensa)
  await db.execute(
    "INSERT INTO stores (id, name, owner_name, owner_email, status, due_date) VALUES (103, 'Loja 103', 'Dono 3', 'dono3@test.com', 'suspended', '2020-01-01')"
  );
  await db.execute(
    "INSERT INTO users (id, username, email, password_hash, full_name, role, is_master, active, store_id, session_version) VALUES (103, 'dono103', 'dono3@test.com', $1, 'Dono 3', 'admin', 1, 1, 103, 1)",
    [hash]
  );
});

test.after(async () => {
  googleAuthService.verifyGoogleIdToken = originalVerify;
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {}
});

function signToken(id, role, store_id) {
  return jwt.sign({ id, role, store_id, session_version: 1 }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

test('Vinculação autenticada da conta Google: segurança, conflitos e sucesso', async () => {
  const adminToken = signToken(101, 'admin', 101);
  const empToken = signToken(102, 'employee', 101);
  const suspendedToken = signToken(103, 'admin', 103);

  // 1. Não autenticado -> 401
  const unauthRes = await fetch(`${baseUrl}/api/auth/google/link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential: 'tok', password: 'SenhaAtual123!' }),
  });
  assert.equal(unauthRes.status, 401);

  // 2. Funcionário -> 403
  const empRes = await fetch(`${baseUrl}/api/auth/google/link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${empToken}` },
    body: JSON.stringify({ credential: 'tok', password: 'SenhaAtual123!' }),
  });
  assert.equal(empRes.status, 403);

  // 3. Loja suspensa -> 403
  const suspRes = await fetch(`${baseUrl}/api/auth/google/link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${suspendedToken}` },
    body: JSON.stringify({ credential: 'tok', password: 'SenhaAtual123!' }),
  });
  assert.equal(suspRes.status, 403);

  // 4. Senha incorreta -> 401
  const wrongPwdRes = await fetch(`${baseUrl}/api/auth/google/link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ credential: 'tok', password: 'Errada' }),
  });
  assert.equal(wrongPwdRes.status, 401);

  // 5. Status inicial antes de vincular
  const statusBefore = await fetch(`${baseUrl}/api/auth/account-security`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(statusBefore.status, 200);
  const beforeData = await statusBefore.json();
  assert.equal(beforeData.googleLinked, false);
  assert.equal(beforeData.canLinkGoogle, true);

  // 6. Tentativa de vincular identidade Google já usada pela Loja 2 -> 409
  googleAuthService.verifyGoogleIdToken = async () => ({
    sub: 'google-sub-loja-2',
    email: 'dono2@test.com',
    name: 'Dono 2',
  });
  const conflictRes = await fetch(`${baseUrl}/api/auth/google/link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ credential: 'tok-loja-2', password: 'SenhaAtual123!' }),
  });
  assert.equal(conflictRes.status, 409);

  // 7. Vinculação bem-sucedida para Loja 1
  googleAuthService.verifyGoogleIdToken = async () => ({
    sub: 'google-sub-loja-1',
    email: 'dono1.google@gmail.com',
    name: 'Dono 1',
  });
  const okRes = await fetch(`${baseUrl}/api/auth/google/link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ credential: 'tok-loja-1', password: 'SenhaAtual123!' }),
  });
  assert.equal(okRes.status, 200);
  const okData = await okRes.json();
  assert.equal(okData.googleLinked, true);

  // 8. Status atualizado após vinculação
  const statusAfter = await fetch(`${baseUrl}/api/auth/account-security`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const afterData = await statusAfter.json();
  assert.equal(afterData.googleLinked, true);

  // 9. Tentativa de vincular novamente na mesma loja -> 409
  const dupRes = await fetch(`${baseUrl}/api/auth/google/link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ credential: 'tok-outro', password: 'SenhaAtual123!' }),
  });
  assert.equal(dupRes.status, 409);
});
