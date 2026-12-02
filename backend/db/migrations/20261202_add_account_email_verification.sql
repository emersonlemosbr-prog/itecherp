-- Migration: Verificação de e-mail e tokens de ativação de conta (PostgreSQL & SQLite)
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS requires_email_verification INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS account_activation_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  store_id INTEGER REFERENCES stores(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_account_activation_tokens_user_id ON account_activation_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_account_activation_tokens_hash ON account_activation_tokens(token_hash);
