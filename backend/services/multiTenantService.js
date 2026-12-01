// services/multiTenantService.js
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../db/database');

const DEFAULT_SETTINGS_TEMPLATE = {
  store: {
    name: '',
    trade_name: '',
    cnpj: '',
    ie: '',
    email: '',
    phone: '',
    whatsapp: '',
    address: {
      street: '',
      number: '',
      complement: '',
      district: '',
      city: '',
      state: '',
      zip: '',
    },
    logo: '',
  },
  documents: {
    receipt_terms: 'Agradecemos a preferência! Garantia legal de 90 dias.',
    warranty_terms: 'Garantia legal de 90 dias para defeitos de fabricação e serviços executados.',
    quote_terms: 'Orçamento válido por 10 dias.',
    ticket_message: 'Obrigado pela preferência! Volte sempre.',
    warranty_days: 90,
    name: true,
    logo: true,
    cnpj: true,
    address: true,
    phone: true,
    whatsapp: true,
    email: true,
    website: true,
  },
  system: {
    theme: 'dark',
    color: '#ffbe0b',
    home: '/',
    page_size: 20,
    notifications: true,
    sounds: false,
    confirm_delete: true,
    edit_order_number: false,
    dashboard_refresh: true,
    financial_refresh: true,
    auto_backup: false,
    backup_frequency: 'daily',
  },
  finance: {
    rates: [3.19, 4.59, 5.99, 7.39, 8.79, 10.19, 11.59, 12.99, 14.39, 15.79, 17.19, 18.59],
    margin: 100,
    risk: 9.97,
    labor: 80,
    supplies_frame: 0,
    supplies_glue: 0.5,
    protector: 2,
    default_payment_method: 'pix',
    payments: {
      pix: true,
      cash: true,
      credit_card: true,
      debit_card: true,
      credit_account: true,
    },
  },
};

/**
 * Extrai com segurança a parte da data no formato YYYY-MM-DD, imune a fuso horário ou tipo Date/string
 */
function extractDateOnlyString(val) {
  if (!val) return null;
  if (typeof val === 'string') {
    const match = val.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : val.slice(0, 10);
  }
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).slice(0, 10);
}

const SUSPENSION_COLUMNS = {
  suspended_at: 'TIMESTAMPTZ',
  suspension_reason: 'TEXT',
  suspended_by_name: 'VARCHAR(255)'
};
let suspensionColsEnsured = false;
let suspensionColsPromise = null;

async function ensureStoreSuspensionColumns() {
  if (suspensionColsEnsured) return;
  if (suspensionColsPromise) return suspensionColsPromise;

  suspensionColsPromise = (async () => {
    try {
      if (typeof db.isSqlite === 'boolean' && db.isSqlite) {
        const columns = await db.query('PRAGMA table_info(stores)');
        const sqliteExisting = new Set(columns.map(column => column.name));
        for (const column of Object.keys(SUSPENSION_COLUMNS)) {
          if (!sqliteExisting.has(column)) {
            const sqliteType = column === 'suspended_at' ? 'TEXT' : column === 'suspended_by_name' ? 'TEXT' : 'TEXT';
            await db.exec(`ALTER TABLE stores ADD COLUMN ${column} ${sqliteType}`);
          }
        }
        const verifiedColumns = new Set((await db.query('PRAGMA table_info(stores)')).map(column => column.name));
        const missingSqliteColumns = Object.keys(SUSPENSION_COLUMNS).filter(column => !verifiedColumns.has(column));
        if (missingSqliteColumns.length) {
          const error = new Error(`Campos de suspensão ausentes após a migração: ${missingSqliteColumns.join(', ')}.`);
          error.code = 'STORE_SUSPENSION_SCHEMA_INCOMPLETE';
          throw error;
        }
        suspensionColsEnsured = true;
        return;
      }

      const before = await db.query(`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_name = 'stores'
          AND column_name = ANY($1::text[])
      `, [Object.keys(SUSPENSION_COLUMNS)]);
      const existing = new Set(before.map(column => column.column_name));

      for (const [column, type] of Object.entries(SUSPENSION_COLUMNS)) {
        if (!existing.has(column)) {
          try {
            await db.query(`ALTER TABLE stores ADD COLUMN ${column} ${type}`);
          } catch (cause) {
            const error = new Error(`Não foi possível criar a coluna stores.${column}. Verifique as permissões DDL do usuário do banco.`);
            error.code = 'STORE_SUSPENSION_SCHEMA_DDL_FAILED';
            error.cause = cause;
            throw error;
          }
        }
      }

      const after = await db.query(`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_name = 'stores'
          AND column_name = ANY($1::text[])
      `, [Object.keys(SUSPENSION_COLUMNS)]);
      const verified = new Set(after.map(column => column.column_name));
      const missing = Object.keys(SUSPENSION_COLUMNS).filter(column => !verified.has(column));
      if (missing.length) {
        const error = new Error(`Campos de suspensão ausentes após a migração: ${missing.join(', ')}.`);
        error.code = 'STORE_SUSPENSION_SCHEMA_INCOMPLETE';
        throw error;
      }

      suspensionColsEnsured = true;
    } finally {
      suspensionColsPromise = null;
    }
  })();

  return suspensionColsPromise;
}

/**
 * Verifica o status de assinatura da loja e aplica suspensão inteligente se vencida além da tolerância.
 */
async function checkStoreSubscription(storeOrId) {
  await ensureStoreSuspensionColumns();
  let store = storeOrId;
  const storeId = (typeof storeOrId === 'object' && storeOrId !== null)
    ? storeOrId.id
    : storeOrId;
  if (typeof storeId === 'number' || (typeof storeId === 'string' && /^\d+$/.test(storeId))) {
    store = await db.queryOne('SELECT * FROM stores WHERE id = $1', [Number(storeId)]);
  }

  if (!store) {
    return { isAccessible: false, canAccessErp: false, status: 'not_found', effectiveStatus: 'not_found', reason: 'Loja não encontrada.' };
  }

  const now = new Date();
  const todayStr = extractDateOnlyString(now);
  const dueDateStr = extractDateOnlyString(store.due_date);

  // Se a loja está aguardando ativação inicial pelo Superadmin
  if (store.status === 'pending_activation') {
    return {
      isAccessible: false,
      canAccessErp: false,
      status: 'pending_activation',
      effectiveStatus: 'pending_activation',
      reason: 'Sua loja está aguardando ativação pela nossa equipe.',
      dueDate: dueDateStr,
      storeName: store.name,
      contact: getPlatformContactInfo()
    };
  }

  // Se a loja estava marcada como 'overdue', mas possui vencimento vigente (hoje ou no futuro),
  // normaliza para 'active'
  if (store.status === 'overdue' && dueDateStr && dueDateStr >= todayStr) {
    const prevStatus = store.status;
    store.status = 'active';
    await db.query(`
      UPDATE stores
      SET status = 'active', updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
    `, [store.id]);

    await db.query(`
      INSERT INTO store_subscription_history (store_id, action, previous_status, new_status, notes, performed_by_name)
      VALUES ($1, 'auto_reactivated_valid_due_date', $2, 'active', 'Normalização automática por vencimento vigente', 'Sistema')
    `, [store.id, prevStatus]);
  }

  // Se a loja está suspensa (manualmente ou por atraso após tolerância):
  // O ACESSO AO ERP É PERMITIDO EM MODO RESTRITO (Leitura + conclusão de OS existentes)
  if (store.status === 'suspended') {
    return {
      isAccessible: true,
      canAccessErp: true,
      isSuspended: true,
      status: 'suspended',
      effectiveStatus: 'suspended',
      reason: store.suspension_reason || 'Acesso temporariamente limitado por pendência administrativa.',
      suspendedAt: store.suspended_at || null,
      dueDate: dueDateStr,
      storeName: store.name,
      contact: getPlatformContactInfo()
    };
  }

  // Se tem data de vencimento, verificar atraso e tolerância
  if (dueDateStr) {
    const dueDate = new Date(`${dueDateStr}T23:59:59`);
    const graceDays = Number.isInteger(Number(store.grace_period_days)) && Number(store.grace_period_days) >= 0
      ? Number(store.grace_period_days)
      : 3;
    const graceLimitDate = new Date(dueDate.getTime() + graceDays * 24 * 60 * 60 * 1000);

    if (now > graceLimitDate) {
      // Ultrapassou a tolerância: suspender automaticamente no banco
      const nowIso = now.toISOString();
      const autoReason = `Mensalidade vencida em ${dueDateStr} após prazo de tolerância de ${graceDays} dia(s).`;
      if (store.status !== 'suspended') {
        await db.query(`
          UPDATE stores
          SET status = 'suspended',
              suspended_at = $1,
              suspension_reason = $2,
              suspended_by_name = 'Sistema',
              updated_at = CURRENT_TIMESTAMP
          WHERE id = $3
        `, [nowIso, autoReason, store.id]);

        await db.query(`
          INSERT INTO store_subscription_history (store_id, action, previous_status, new_status, notes, performed_by_name)
          VALUES ($1, 'auto_suspended_overdue', $2, 'suspended', $3, 'Sistema')
        `, [store.id, store.status, autoReason]);

        store.status = 'suspended';
        store.suspended_at = nowIso;
        store.suspension_reason = autoReason;
      }

      return {
        isAccessible: true,
        canAccessErp: true,
        isSuspended: true,
        status: 'suspended',
        effectiveStatus: 'suspended',
        reason: store.suspension_reason || autoReason,
        suspendedAt: store.suspended_at || nowIso,
        dueDate: dueDateStr,
        storeName: store.name,
        contact: getPlatformContactInfo()
      };
    } else if (now > dueDate) {
      // Venceu mas ainda está na tolerância: marca como 'overdue' se ainda não estiver
      if (store.status !== 'overdue') {
        await db.query(`
          UPDATE stores
          SET status = 'overdue', updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
        `, [store.id]);

        await db.query(`
          INSERT INTO store_subscription_history (store_id, action, previous_status, new_status, notes, performed_by_name)
          VALUES ($1, 'status_overdue', $2, 'overdue', 'Assinatura em período de tolerância', 'Sistema')
        `, [store.id, store.status]);
      }
      return {
        isAccessible: true,
        canAccessErp: true,
        isSuspended: false,
        status: 'overdue',
        effectiveStatus: 'overdue',
        inGracePeriod: true,
        dueDate: dueDateStr,
        storeName: store.name,
        contact: getPlatformContactInfo()
      };
    }
  }

  return {
    isAccessible: true,
    canAccessErp: true,
    status: store.status,
    effectiveStatus: store.status,
    dueDate: dueDateStr,
    storeName: store.name
  };
}

/**
 * Retorna as informações de contato do administrador da plataforma para regularização.
 */
function getPlatformContactInfo() {
  return {
    name: process.env.PLATFORM_ADMIN_CONTACT_NAME || 'Administração iTech ERP',
    email: process.env.PLATFORM_ADMIN_CONTACT_EMAIL || 'suporte@itecherp.com.br',
    whatsapp: process.env.PLATFORM_ADMIN_CONTACT_WHATSAPP || '(11) 99999-9999',
    message: 'Para ativar ou regularizar sua assinatura, fale diretamente com o suporte.'
  };
}

/**
 * Valida a disponibilidade de um nickname operacional de ERP
 */
async function isNicknameAvailable(nickname) {
  if (!nickname || typeof nickname !== 'string') return false;
  const clean = nickname.trim().toLowerCase();
  if (!/^[\w.@-]{3,60}$/.test(clean)) return false;
  const existing = await db.queryOne('SELECT id FROM users WHERE LOWER(username) = $1', [clean]);
  return !existing;
}

/**
 * Cadastra uma nova loja no sistema (Multi-tenant)
 */
async function createStoreWithInitialData({
  storeName,
  ownerName,
  ownerEmail,
  email,
  phone,
  contactPhone,
  ownerPassword,
  googleId = null,
  nickname,
  erpPassword,
  plan = 'trial'
}) {
  const finalEmail = (ownerEmail || email || '').trim();
  const finalPhone = (contactPhone || phone || '').trim();

  if (!finalEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(finalEmail)) {
    throw new Error('Informe um e-mail válido para o proprietário.');
  }
  if (!erpPassword || erpPassword.length < 6) {
    throw new Error('A senha do ERP deve ter no mínimo 6 caracteres.');
  }

  const emailLocalPart = finalEmail.split('@')[0].replace(/[^\w.@-]/g, '') || 'usuario';
  const resolvedStoreName = (storeName && storeName.trim()) ? storeName.trim() : 'Minha Loja';
  const resolvedOwnerName = (ownerName && ownerName.trim()) ? ownerName.trim() : emailLocalPart;
  const hasExplicitNickname = Boolean(nickname && nickname.trim());
  let resolvedNickname = hasExplicitNickname ? nickname.trim() : emailLocalPart.slice(0, 48);
  if (!hasExplicitNickname && resolvedNickname.length < 3) {
    resolvedNickname = `${resolvedNickname}001`.slice(0, 60);
  }
  if (!/^[\w.@-]{3,60}$/.test(resolvedNickname)) {
    throw new Error('Informe um nickname válido para o login no ERP (3 a 60 caracteres).');
  }

  const cleanOwnerEmail = finalEmail.toLowerCase();
  let cleanNickname = resolvedNickname;

  return db.transaction(async (tx) => {
    // 1. Verificar se o e-mail do proprietário já existe
    const existingStore = await tx.queryOne('SELECT id FROM stores WHERE LOWER(owner_email) = $1', [cleanOwnerEmail]);
    if (existingStore) {
      const err = new Error('Já existe uma loja cadastrada com este e-mail de proprietário.');
      err.statusCode = 409;
      throw err;
    }

    // 1.1. Verificar se a conta Google já está vinculada
    if (googleId) {
      const existingGoogle = await tx.queryOne('SELECT id FROM stores WHERE google_id = $1', [googleId]);
      if (existingGoogle) {
        const err = new Error('Esta conta Google já está vinculada a uma loja existente no sistema.');
        err.statusCode = 409;
        throw err;
      }
    }

    // 2. Verificar se o nickname operacional já existe
    let existingUser = await tx.queryOne('SELECT id FROM users WHERE LOWER(username) = $1', [cleanNickname.toLowerCase()]);
    if (existingUser) {
      if (hasExplicitNickname) {
        const err = new Error('Este nickname já está em uso por outro usuário. Escolha outro.');
        err.statusCode = 409;
        throw err;
      }
      const baseNick = cleanNickname.slice(0, 50);
      for (let attempt = 0; attempt < 5 && existingUser; attempt++) {
        const suffix = crypto.randomBytes(3).toString('hex');
        cleanNickname = `${baseNick}_${suffix}`;
        existingUser = await tx.queryOne('SELECT id FROM users WHERE LOWER(username) = $1', [cleanNickname.toLowerCase()]);
      }
      if (existingUser) {
        cleanNickname = `${baseNick.slice(0, 42)}_${Date.now().toString(36)}`;
      }
    }

    // 3. Hashes de senha
    const ownerHash = ownerPassword ? bcrypt.hashSync(ownerPassword, 10) : null;
    const erpHash = bcrypt.hashSync(erpPassword, 10);

    // 4. Inserir a nova loja em avaliação gratuita de 15 dias
    const slugBase = resolvedStoreName.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').slice(0, 40);
    const slug = `${slugBase}-${Date.now().toString(36)}`;
    const trialDueDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const storeInsert = await tx.queryOne(`
      INSERT INTO stores (name, slug, owner_name, owner_email, owner_password_hash, google_id, status, plan, due_date, grace_period_days, contact_phone)
      VALUES ($1, $2, $3, $4, $5, $6, 'active', $7, $8, 0, $9)
      RETURNING id
    `, [resolvedStoreName, slug, resolvedOwnerName, cleanOwnerEmail, ownerHash, googleId, 'trial', trialDueDate, finalPhone || null]);

    const storeId = storeInsert.id;

    await tx.query(`
      INSERT INTO store_subscription_history (store_id, action, previous_status, new_status, new_due_date, notes, performed_by_name)
      VALUES ($1, 'trial_started', NULL, 'active', $2, 'Início do período de avaliação gratuita de 15 dias', 'Sistema')
    `, [storeId, trialDueDate]);

    // 5. Inserir o usuário Administrador Master da nova loja
    const userInsert = await tx.queryOne(`
      INSERT INTO users (store_id, full_name, username, email, password_hash, role, active, is_master, job_title)
      VALUES ($1, $2, $3, $4, $5, 'admin', 1, 1, 'Proprietário')
      RETURNING id
    `, [storeId, resolvedOwnerName, cleanNickname, cleanOwnerEmail, erpHash]);

    const userId = userInsert.id;

    // 6. Criar configurações iniciais do sistema para a loja
    const storeSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS_TEMPLATE));
    storeSettings.store.name = resolvedStoreName;
    storeSettings.store.trade_name = resolvedStoreName;
    storeSettings.store.email = cleanOwnerEmail;

    await tx.query(`
      INSERT INTO system_settings (store_id, value, version, updated_at)
      VALUES ($1, $2, 1, CURRENT_TIMESTAMP)
      ON CONFLICT (store_id) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP
    `, [storeId, JSON.stringify(storeSettings)]);

    // 7. Criar sequências de numeração inicial (começam em 1)
    for (const kind of ['order', 'sale', 'device_sale', 'report']) {
      await tx.query(`
        INSERT INTO document_sequences (store_id, kind, next_value)
        VALUES ($1, $2, 1)
        ON CONFLICT (store_id, kind) DO NOTHING
      `, [storeId, kind]);
    }

    // 8. Registrar histórico de assinatura
    await tx.query(`
      INSERT INTO store_subscription_history (store_id, action, new_status, notes, performed_by_name)
      VALUES ($1, 'registered', 'pending_activation', 'Cadastro inicial realizado pelo portal público. Aguardando ativação.', 'Cliente (Público)')
    `, [storeId]);

    return {
      storeId,
      userId,
      storeName: storeName.trim(),
      ownerName: ownerName.trim(),
      ownerEmail: cleanOwnerEmail,
      nickname: cleanNickname,
      status: 'pending_activation'
    };
  });
}

module.exports = {
  checkStoreSubscription,
  ensureStoreSuspensionColumns,
  getPlatformContactInfo,
  isNicknameAvailable,
  createStoreWithInitialData,
  DEFAULT_SETTINGS_TEMPLATE
};
