const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'itech-simplified-reg-'));
process.env.ITECH_DB_PATH = path.join(tempDir, 'test.db');
process.env.JWT_SECRET = 'test-jwt-secret-simplified-reg';

const authRoutes = require('../routes/auth');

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
});

test.after(async () => {
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {}
});

test('Cadastro simplificado: geração automática de nickname único, preservação manual e concorrência', async () => {
  // 1. Primeiro cadastro com prefixo joao
  const res1 = await fetch(`${baseUrl}/api/auth/register-store`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'joao@gmail.com',
      erpPassword: 'SenhaSegura123!',
      confirmErpPassword: 'SenhaSegura123!',
    }),
  });
  assert.equal(res1.status, 201);
  const data1 = await res1.json();
  assert.equal(data1.user.username, 'joao');

  // 2. Segundo cadastro com mesmo prefixo e outro domínio -> gera sufixo único
  const res2 = await fetch(`${baseUrl}/api/auth/register-store`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'joao@outlook.com',
      erpPassword: 'SenhaSegura123!',
      confirmErpPassword: 'SenhaSegura123!',
    }),
  });
  assert.equal(res2.status, 201);
  const data2 = await res2.json();
  assert.notEqual(data2.user.username, 'joao');
  assert.ok(data2.user.username.startsWith('joao_'));

  // 3. Preservação de nickname informado manualmente (e rejeição 409 em conflito explícito)
  const resManual = await fetch(`${baseUrl}/api/auth/register-store`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storeName: 'Loja Manual',
      ownerName: 'Maria',
      email: 'maria@empresa.com',
      nickname: 'maria_custom',
      erpPassword: 'SenhaSegura123!',
      confirmErpPassword: 'SenhaSegura123!',
    }),
  });
  assert.equal(resManual.status, 201);
  const dataManual = await resManual.json();
  assert.equal(dataManual.user.username, 'maria_custom');

  const resManualDup = await fetch(`${baseUrl}/api/auth/register-store`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storeName: 'Outra Loja',
      ownerName: 'Maria 2',
      email: 'maria2@empresa.com',
      nickname: 'maria_custom',
      erpPassword: 'SenhaSegura123!',
      confirmErpPassword: 'SenhaSegura123!',
    }),
  });
  assert.equal(resManualDup.status, 409);

  // 4. Cadastros simultâneos com o mesmo prefixo
  const [conc1, conc2] = await Promise.all([
    fetch(`${baseUrl}/api/auth/register-store`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'carlos@dominio1.com',
        erpPassword: 'SenhaSegura123!',
        confirmErpPassword: 'SenhaSegura123!',
      }),
    }),
    fetch(`${baseUrl}/api/auth/register-store`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'carlos@dominio2.com',
        erpPassword: 'SenhaSegura123!',
        confirmErpPassword: 'SenhaSegura123!',
      }),
    }),
  ]);
  assert.equal(conc1.status, 201);
  assert.equal(conc2.status, 201);
  const concData1 = await conc1.json();
  const concData2 = await conc2.json();
  assert.notEqual(concData1.user.username, concData2.user.username);
});
