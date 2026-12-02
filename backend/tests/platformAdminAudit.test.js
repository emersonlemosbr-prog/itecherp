const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../server');
const db = require('../db/database');
const { createStoreWithInitialData } = require('../services/multiTenantService');

async function req(baseUrl, method, path, token, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, body: data };
}

async function getSuperadminToken() {
  let admin = await db.queryOne("SELECT * FROM platform_users WHERE role = 'superadmin' LIMIT 1");
  if (!admin) {
    const res = await db.execute(
      "INSERT INTO platform_users (name, email, password_hash, role, active) VALUES ($1, $2, $3, 'superadmin', 1)",
      ['Superadmin Teste', 'superadmin-audit@itech.local', 'hash-placeholder']
    );
    admin = await db.queryOne('SELECT * FROM platform_users WHERE id = $1', [res.lastInsertRowid]);
  }
  return jwt.sign(
    {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: 'platform_admin',
      type: 'platform',
      session_version: admin.session_version || 1,
    },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
}

test('Auditoria /admin-plataforma: segurança, ações administrativas e exclusão segura de loja', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const unauthRes = await req(baseUrl, 'GET', '/api/platform/stores');
  assert.equal(unauthRes.status, 401);

  const token = await getSuperadminToken();

  // Criar loja artificial com usuários e nota para testar dependências na exclusão
  const created = await createStoreWithInitialData({
    storeName: 'Loja Auditoria Delete',
    ownerName: 'Dono Auditoria',
    ownerEmail: `audit-del-${Date.now()}@example.com`,
    ownerPhone: '11999990000',
    username: `auditdel_${Date.now()}`,
    erpPassword: 'Password123!',
    ownerPassword: 'Password123!',
    plan: 'trial',
    status: 'active',
    gracePeriodDays: 0,
    dueDate: '2099-12-31',
  });
  const storeId = created.storeId || created.store?.id;

  // 1. Listagem e busca
  const listRes = await req(baseUrl, 'GET', '/api/platform/stores?search=Loja%20Auditoria%20Delete', token);
  assert.equal(listRes.status, 200);
  assert.ok(Array.isArray(listRes.body.stores));
  assert.ok(listRes.body.stores.some((s) => s.id === storeId));

  // 2. Detalhes e histórico
  const detailRes = await req(baseUrl, 'GET', `/api/platform/stores/${storeId}`, token);
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.body.store.id, storeId);

  const histRes = await req(baseUrl, 'GET', `/api/platform/stores/${storeId}/history`, token);
  assert.equal(histRes.status, 200);

  // 3. Suspender e Reativar
  const suspRes = await req(baseUrl, 'POST', `/api/platform/stores/${storeId}/suspend`, token, { reason: 'Teste auditoria' });
  assert.equal(suspRes.status, 200);

  const reactRes = await req(baseUrl, 'POST', `/api/platform/stores/${storeId}/reactivate`, token, {});
  assert.equal(reactRes.status, 200);

  // 4. Alterar vencimento e registrar pagamento
  const dueRes = await req(baseUrl, 'PUT', `/api/platform/stores/${storeId}/due-date`, token, { due_date: '2099-12-31' });
  assert.equal(dueRes.status, 200);

  const payRes = await req(baseUrl, 'POST', `/api/platform/stores/${storeId}/payment`, token, {
    amount: 99.9,
    payment_method: 'pix',
    plan: 'pro',
    notes: 'Pagamento teste',
  });
  assert.equal(payRes.status, 200);

  // 5. Rejeitar exclusão sem confirmação EXCLUIR e rejeitar exclusão da loja 1
  const badDelRes = await req(baseUrl, 'DELETE', `/api/platform/stores/${storeId}`, token, { confirmation: 'ERRADO' });
  assert.equal(badDelRes.status, 400);

  const store1DelRes = await req(baseUrl, 'DELETE', '/api/platform/stores/1?confirmation=EXCLUIR', token, { confirmation: 'EXCLUIR' });
  assert.equal(store1DelRes.status, 403);

  // 6. Exclusão definitiva da loja artificial
  const delRes = await req(baseUrl, 'DELETE', `/api/platform/stores/${storeId}?confirmation=EXCLUIR`, token, { confirmation: 'EXCLUIR' });
  assert.equal(delRes.status, 200);
  assert.equal(delRes.body.success, true);

  const deletedStore = await db.queryOne('SELECT id FROM stores WHERE id = $1', [storeId]);
  assert.equal(deletedStore, null);

  const store1 = await db.queryOne('SELECT id FROM stores WHERE id = 1');
  assert.ok(store1, 'Loja principal (id=1) deve permanecer intacta');
});
