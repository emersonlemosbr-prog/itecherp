const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const app = require('../server');
const db = require('../db/database');

async function req(baseUrl, method, path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, body: data };
}

test('Ativação de conta por e-mail: cadastro tradicional, bloqueio antes da ativação, token inválido/expirado/usado, reenvio e login', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const email = `ativacao-${Date.now()}@example.com`;
  const password = 'Password123!';

  // 1. Cadastro tradicional
  const regRes = await req(baseUrl, 'POST', '/api/auth/register-store', {
    storeName: 'Loja Ativação Teste',
    email,
    erpPassword: password,
    confirmErpPassword: password,
  });
  assert.equal(regRes.status, 201);
  assert.equal(regRes.body.requiresActivation, true);
  assert.equal(regRes.body.store.plan, 'trial');

  const userId = regRes.body.user.id;
  const storeId = regRes.body.store.id;

  const userRow = await db.queryOne('SELECT requires_email_verification, email_verified_at FROM users WHERE id = $1', [userId]);
  assert.equal(Number(userRow.requires_email_verification), 1);
  assert.equal(userRow.email_verified_at, null);

  // 2. Login bloqueado antes da ativação
  const preLoginRes = await req(baseUrl, 'POST', '/api/auth/login', {
    username: email,
    password,
  });
  assert.equal(preLoginRes.status, 403);
  assert.equal(preLoginRes.body.code, 'EMAIL_NOT_VERIFIED');

  // 3. Reenvio de ativação (resposta genérica para e-mail pendente e inexistente)
  const resendPending = await req(baseUrl, 'POST', '/api/auth/resend-activation', { email });
  assert.equal(resendPending.status, 200);
  assert.equal(resendPending.body.success, true);

  const resendUnknown = await req(baseUrl, 'POST', '/api/auth/resend-activation', {
    email: `naoexiste-${Date.now()}@example.com`,
  });
  assert.equal(resendUnknown.status, 200);
  assert.equal(resendUnknown.body.message, resendPending.body.message);

  // 4. Token inválido
  const invalidRes = await req(baseUrl, 'POST', '/api/auth/activate-account', {
    token: 'token-invalido-123',
  });
  assert.equal(invalidRes.status, 400);
  assert.equal(invalidRes.body.code, 'INVALID_TOKEN');

  // 5. Token expirado
  const expiredRaw = crypto.randomBytes(32).toString('hex');
  const expiredHash = crypto.createHash('sha256').update(expiredRaw).digest('hex');
  await db.execute(
    'INSERT INTO account_activation_tokens (user_id, store_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
    [userId, storeId, expiredHash, new Date(Date.now() - 60_000).toISOString()]
  );
  const expiredRes = await req(baseUrl, 'POST', '/api/auth/activate-account', { token: expiredRaw });
  assert.equal(expiredRes.status, 400);
  assert.equal(expiredRes.body.code, 'TOKEN_EXPIRED');

  // 6. Token válido -> ativa conta
  const validRaw = crypto.randomBytes(32).toString('hex');
  const validHash = crypto.createHash('sha256').update(validRaw).digest('hex');
  await db.execute(
    'INSERT INTO account_activation_tokens (user_id, store_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
    [userId, storeId, validHash, new Date(Date.now() + 600_000).toISOString()]
  );
  const actRes = await req(baseUrl, 'POST', '/api/auth/activate-account', { token: validRaw });
  assert.equal(actRes.status, 200);
  assert.equal(actRes.body.success, true);

  // 7. Reutilização de token -> rejeitada
  const reuseRes = await req(baseUrl, 'POST', '/api/auth/activate-account', { token: validRaw });
  assert.equal(reuseRes.status, 400);
  assert.equal(reuseRes.body.code, 'TOKEN_USED');

  // 8. Login liberado após ativação
  const postLoginRes = await req(baseUrl, 'POST', '/api/auth/login', {
    username: email,
    password,
  });
  assert.equal(postLoginRes.status, 200);
  assert.ok(postLoginRes.body.token);
});
