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

test('Trial de 15 dias: criação ativa, histórico, expiração, suspensão, lembretes e conversão para plano pago', async () => {
  const db = require('../db/database');
  const { checkStoreSubscription } = require('../services/multiTenantService');
  const { processSubscriptionReminders } = require('../services/subscriptionReminderService');

  const res = await fetch(`${baseUrl}/api/auth/register-store`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'trial15@empresa.com',
      erpPassword: 'SenhaSegura123!',
      confirmErpPassword: 'SenhaSegura123!',
    }),
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.store.status, 'active');
  assert.equal(data.store.plan, 'trial');

  const storeRow = await db.queryOne('SELECT * FROM stores WHERE id = $1', [data.store.id]);
  assert.equal(storeRow.status, 'active');
  assert.equal(storeRow.plan, 'trial');
  assert.equal(Number(storeRow.grace_period_days), 0);

  const expectedDue = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  assert.equal(String(storeRow.due_date).slice(0, 10), expectedDue);

  const historyRow = await db.queryOne(
    "SELECT * FROM store_subscription_history WHERE store_id = $1 AND action = 'trial_started'",
    [data.store.id]
  );
  assert.ok(historyRow);

  // Acesso permitido durante os 15 dias
  const activeCheck = await checkStoreSubscription(data.store.id);
  assert.equal(activeCheck.canAccessErp, true);
  assert.equal(Boolean(activeCheck.isSuspended), false);

  // Lembretes de cobrança não são enviados para lojas em trial
  const threeDaysAhead = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await db.query('UPDATE stores SET due_date = $1 WHERE id = $2', [threeDaysAhead, data.store.id]);
  await processSubscriptionReminders();
  const notifCount = await db.queryOne(
    'SELECT COUNT(*) AS total FROM user_notifications WHERE store_id = $1',
    [data.store.id]
  );
  assert.equal(Number(notifCount.total), 0);

  // Suspensão automática após o vencimento (data controlada no passado)
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await db.query('UPDATE stores SET due_date = $1 WHERE id = $2', [yesterday, data.store.id]);
  const expiredCheck = await checkStoreSubscription(data.store.id);
  assert.equal(expiredCheck.status, 'suspended');
  assert.equal(expiredCheck.isSuspended, true);

  // Conversão para plano pago (standard + grace_period_days = 3)
  const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await db.query(
    "UPDATE stores SET plan = 'standard', status = 'active', due_date = $1, grace_period_days = 3, suspended_at = NULL WHERE id = $2",
    [nextMonth, data.store.id]
  );
  const paidCheck = await checkStoreSubscription(data.store.id);
  assert.equal(paidCheck.status, 'active');
  assert.equal(Boolean(paidCheck.isSuspended), false);
});
