const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const webpush = require('web-push');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'itech-tracking-push-'));
process.env.ITECH_DB_PATH = path.join(tempDir, 'test.db');

const vapid = webpush.generateVAPIDKeys();
process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
process.env.VAPID_SUBJECT = 'mailto:suporte@itechcloud.app';

const db = require('../db/database');
const trackingPush = require('../services/trackingPush');

const originalSend = webpush.sendNotification;
let server;
let baseUrl;
const tokenA = 'token-os-a-123456';
const tokenB = 'token-os-b-654321';

test.before(async () => {
  const hashA = crypto.createHash('sha256').update(tokenA).digest('hex');
  const hashB = crypto.createHash('sha256').update(tokenB).digest('hex');

  await db.execute(
    "INSERT INTO customers (id, first_name, last_name, phone) VALUES (101, 'Cliente', 'Teste', '11999999999')"
  );
  await db.execute(
    "INSERT INTO service_orders (id, order_number, customer_id, entry_date, status, public_token_hash) VALUES (101, 'OS-101', 101, '2026-01-01', 'received', $1)",
    [hashA]
  );
  await db.execute(
    "INSERT INTO service_orders (id, order_number, customer_id, entry_date, status, public_token_hash) VALUES (102, 'OS-102', 101, '2026-01-01', 'received', $1)",
    [hashB]
  );

  const app = express();
  const find = async (req, res, next) => {
    const h = crypto.createHash('sha256').update(req.params.token).digest('hex');
    const row = await db.queryOne('SELECT id FROM service_orders WHERE public_token_hash = $1', [h]);
    if (!row) return res.status(404).json({ error: 'Acompanhamento não encontrado.' });
    next();
  };
  trackingPush.mount(app, db, find);

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  webpush.sendNotification = originalSend;
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {}
});

test('Push do acompanhamento público: chave VAPID, inscrição, isolamento, envio e limpeza', async () => {
  // 1. Chave pública VAPID retornada corretamente
  const keyRes = await fetch(`${baseUrl}/api/public/push-key`);
  assert.equal(keyRes.status, 200);
  const keyData = await keyRes.json();
  assert.equal(keyData.publicKey, vapid.publicKey);

  // 2. Rejeitar subscription não-HTTPS
  const badSubRes = await fetch(`${baseUrl}/api/public/service-order/${tokenA}/subscriptions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: 'http://insecure.example/push', keys: { p256dh: 'abc', auth: 'def' } }),
  });
  assert.equal(badSubRes.status, 400);

  // 3. Registrar subscription válida para OS A
  const subA = { endpoint: 'https://fcm.googleapis.com/fcm/send/sub-os-a', keys: { p256dh: 'p256dh-a', auth: 'auth-a' } };
  const subRes = await fetch(`${baseUrl}/api/public/service-order/${tokenA}/subscriptions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(subA),
  });
  assert.equal(subRes.status, 201);

  // 4. Isolamento entre OS A e OS B
  const checkA = await (await fetch(`${baseUrl}/api/public/service-order/${tokenA}/subscriptions?endpoint=${encodeURIComponent(subA.endpoint)}`)).json();
  const checkB = await (await fetch(`${baseUrl}/api/public/service-order/${tokenB}/subscriptions?endpoint=${encodeURIComponent(subA.endpoint)}`)).json();
  assert.equal(checkA.subscribed, true);
  assert.equal(checkB.subscribed, false);

  // 5. Token inexistente -> 404
  const notFound = await fetch(`${baseUrl}/api/public/service-order/token-invalido/subscriptions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(subA),
  });
  assert.equal(notFound.status, 404);

  // 6. Disparo de notificação quando status muda + atualização de last_history sem duplicar
  const sent = [];
  webpush.sendNotification = async (sub, payload) => {
    sent.push({ sub, payload: JSON.parse(payload) });
  };
  await db.execute(
    "UPDATE service_orders SET status = 'ready' WHERE id = 101"
  );

  const worker = trackingPush.startWorker(db, { intervalMs: 30 });
  await new Promise((r) => setTimeout(r, 150));
  worker.stop();

  assert.equal(sent.length, 1);
  assert.equal(sent[0].payload.title, 'OS-101');
  assert.equal(sent[0].payload.body, 'Status: Pronto para Retirada');
  assert.equal(sent[0].payload.url, `/acompanhamento/${tokenA}`);

  const rowsAfterSend = await db.query('SELECT last_history FROM tracking_push WHERE order_id = 101');
  assert.equal(rowsAfterSend.length, 1);
  assert.ok(rowsAfterSend[0].last_history > 0);

  // 7. Remoção automática de subscription expirada (HTTP 410)
  webpush.sendNotification = async () => {
    const err = new Error('Gone');
    err.statusCode = 410;
    throw err;
  };
  await db.execute("UPDATE service_orders SET status = 'delivered' WHERE id = 101");
  const worker410 = trackingPush.startWorker(db, { intervalMs: 30 });
  await new Promise((r) => setTimeout(r, 150));
  worker410.stop();

  const rowsAfter410 = await db.query('SELECT * FROM tracking_push WHERE order_id = 101');
  assert.equal(rowsAfter410.length, 0);

  // 8. Re-inscrever e validar cancelamento manual de subscription (DELETE)
  const resubRes = await fetch(`${baseUrl}/api/public/service-order/${tokenA}/subscriptions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(subA),
  });
  assert.equal(resubRes.status, 201);

  const delRes = await fetch(`${baseUrl}/api/public/service-order/${tokenA}/subscriptions`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: subA.endpoint }),
  });
  assert.equal(delRes.status, 200);

  const checkAAfterDel = await (await fetch(`${baseUrl}/api/public/service-order/${tokenA}/subscriptions?endpoint=${encodeURIComponent(subA.endpoint)}`)).json();
  assert.equal(checkAAfterDel.subscribed, false);
});
