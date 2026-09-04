import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { AsyncLocalStorage } from 'node:async_hooks';

// Garantir carregamento das variáveis de ambiente
dotenv.config();

// Configuração Centralizada do Supabase
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '';
export const isSupabaseEnabled = supabaseUrl !== '' && supabaseKey !== '';
export const isSupabaseAuthEnabled = supabaseUrl !== '' && supabasePublishableKey !== '';

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
export const serviceSupabase = isSupabaseEnabled ? createClient(supabaseUrl, supabaseKey, clientOptions) : null;
export const publicSupabase = isSupabaseAuthEnabled ? createClient(supabaseUrl, supabasePublishableKey, clientOptions) : null;
const databaseContext = new AsyncLocalStorage();
const cloudflareBindingsContext = new AsyncLocalStorage();

export const runWithCloudflareBindings = (bindings, callback) => cloudflareBindingsContext.run(bindings || {}, callback);
const getCloudflareBindings = () => cloudflareBindingsContext.getStore() || {};
export const getCloudflareDb = () => getCloudflareBindings().DB || null;
export const getCloudflareAi = () => getCloudflareBindings().AI || null;
export const isCloudflareDatabaseEnabled = () => Boolean(getCloudflareDb());

export const createUserSupabase = (accessToken) => {
  if (!isSupabaseAuthEnabled || !accessToken) return null;
  return createClient(supabaseUrl, supabasePublishableKey, {
    ...clientOptions,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
};

export const runWithDatabaseContext = (context, callback) => databaseContext.run(context, callback);
export const getDatabaseContext = () => databaseContext.getStore() || {};
export const getCurrentUserId = () => getDatabaseContext().user?.id || null;
export const getCurrentProfile = () => getDatabaseContext().profile || null;

// Existing repositories keep using `supabase`; requests are transparently routed
// through the authenticated client so Postgres RLS remains the final authority.
export const supabase = isSupabaseEnabled ? new Proxy({}, {
  get(_target, property) {
    const client = getDatabaseContext().supabase || serviceSupabase;
    const value = client?.[property];
    return typeof value === 'function' ? value.bind(client) : value;
  },
}) : null;

const getDb = () => {
  throw new Error('Nenhum banco configurado. Use Cloudflare D1 ou Supabase.');
};

// Helper functions using Promises
export const dbRun = (sql, params = []) => {
  if (isCloudflareDatabaseEnabled()) {
    return getCloudflareDb().prepare(sql).bind(...params).run().then((result) => ({
      id: result.meta?.last_row_id, changes: result.meta?.changes || 0, ...result,
    }));
  }
  return new Promise((resolve, reject) => {
    getDb().run(sql, params, function (err) {
      if (err) {
        reject(err);
      } else {
        resolve({ id: this.lastID, changes: this.changes });
      }
    });
  });
};

export const dbGet = (sql, params = []) => {
  if (isCloudflareDatabaseEnabled()) return getCloudflareDb().prepare(sql).bind(...params).first();
  return new Promise((resolve, reject) => {
    getDb().get(sql, params, (err, row) => {
      if (err) {
        reject(err);
      } else {
        resolve(row);
      }
    });
  });
};

export const dbAll = (sql, params = []) => {
  if (isCloudflareDatabaseEnabled()) return getCloudflareDb().prepare(sql).bind(...params).all().then((result) => result.results || []);
  return new Promise((resolve, reject) => {
    getDb().all(sql, params, (err, rows) => {
      if (err) {
        reject(err);
      } else {
        resolve(rows);
      }
    });
  });
};

// Initialize schema
export const initDb = async () => {
  if (isCloudflareDatabaseEnabled()) {
    console.log('[Database] Cloudflare D1 está ativo. Schema gerenciado por migrações.');
    return;
  }
  if (isSupabaseEnabled) {
    console.log('[Database] Supabase está ativo. Pulando inicialização do banco SQLite.');
    return;
  }

  console.log('Inicializando tabelas do banco de dados SQLite...');
  
  // Leads table
  await dbRun(`
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      segment TEXT,
      phone TEXT,
      whatsapp TEXT,
      email TEXT,
      website TEXT,
      instagram TEXT,
      facebook TEXT,
      city TEXT,
      state TEXT,
      address TEXT,
      rating REAL,
      reviews_count INTEGER,
      followers INTEGER,
      description TEXT,
      category TEXT,
      gmaps_link TEXT,
      instagram_link TEXT,
      status TEXT DEFAULT 'Novo Lead',
      opportunity_score INTEGER DEFAULT 0,
      has_website INTEGER DEFAULT 0,
      website_analysis TEXT, -- Store JSON
      social_analysis TEXT,  -- Store JSON
      ai_report TEXT,
      first_message TEXT,
      owner TEXT,
      value_negotiated REAL DEFAULT 0,
      next_action TEXT,
      notes TEXT,
      latitude REAL,
      longitude REAL,
      schedule TEXT,
      reviews TEXT, -- JSON
      gallery TEXT, -- JSON
      first_contact_date TEXT,
      last_contact_date TEXT,
      history TEXT, -- JSON
      proposal_text TEXT,
      proposal_sent INTEGER DEFAULT 0,
      archived INTEGER DEFAULT 0,
      archived_at TEXT,
      created_at TEXT,
      updated_at TEXT,
      UNIQUE(name, city)
    )
  `);

  // Migrate columns dynamically for older databases
  const addColumnSafe = async (columnName, definition) => {
    try {
      await dbRun(`ALTER TABLE leads ADD COLUMN ${columnName} ${definition}`);
  } catch (e) {
      if (!String(e.message).includes('duplicate column name')) throw e;
    }
  };
  await addColumnSafe('owner', 'TEXT');
  await addColumnSafe('value_negotiated', 'REAL DEFAULT 0');
  await addColumnSafe('next_action', 'TEXT');
  await addColumnSafe('notes', 'TEXT');
  await addColumnSafe('latitude', 'REAL');
  await addColumnSafe('longitude', 'REAL');
  await addColumnSafe('schedule', 'TEXT');
  await addColumnSafe('reviews', 'TEXT');
  await addColumnSafe('gallery', 'TEXT');
  await addColumnSafe('first_contact_date', 'TEXT');
  await addColumnSafe('last_contact_date', 'TEXT');
  await addColumnSafe('history', 'TEXT');
  await addColumnSafe('proposal_text', 'TEXT');
  await addColumnSafe('proposal_sent', 'INTEGER DEFAULT 0');
  await addColumnSafe('labels', 'TEXT DEFAULT "[]"');
  await addColumnSafe('probability', 'INTEGER DEFAULT 50');
  await addColumnSafe('next_contact_date', 'TEXT');
  await addColumnSafe('archived', 'INTEGER DEFAULT 0');
  await addColumnSafe('archived_at', 'TEXT');

  try {
    await dbRun(`CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_name_city ON leads(name, city)`);
  } catch (e) {
    if (!String(e.message).includes('already exists')) throw e;
  }
  await dbRun('CREATE INDEX IF NOT EXISTS idx_leads_status_created_at ON leads(status, created_at DESC)');
  await dbRun('CREATE INDEX IF NOT EXISTS idx_leads_city_score ON leads(city, opportunity_score DESC)');
  await dbRun('CREATE INDEX IF NOT EXISTS idx_leads_archived_created ON leads(archived, created_at DESC)');
  await dbRun(`
    UPDATE leads
    SET archived = 1,
        archived_at = COALESCE(archived_at, last_contact_date, updated_at, datetime('now'))
    WHERE status = 'Mensagem enviada' AND archived = 0
  `);

  // Follow-ups table
  await dbRun(`
    CREATE TABLE IF NOT EXISTS follow_ups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER,
      sequence_day INTEGER,
      message TEXT,
      status TEXT DEFAULT 'Agendado',
      scheduled_for TEXT,
      sent_at TEXT,
      FOREIGN KEY(lead_id) REFERENCES leads(id) ON DELETE CASCADE
    )
  `);

  // Settings table (key-value storage)
  await dbRun(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    )
  `);

  await dbRun(`CREATE TABLE IF NOT EXISTS ai_generations (
    id TEXT PRIMARY KEY, purpose TEXT, prompt_hash TEXT, model TEXT, lead_ids TEXT,
    status TEXT, result TEXT, token_usage TEXT, error TEXT, created_at TEXT, completed_at TEXT
  )`);
  await dbRun(`CREATE TABLE IF NOT EXISTS outreach_messages (
    id TEXT PRIMARY KEY, lead_id INTEGER NOT NULL, generation_id TEXT, channel TEXT NOT NULL,
    recipient TEXT, subject TEXT, message TEXT NOT NULL, status TEXT DEFAULT 'draft', provider TEXT,
    external_id TEXT, requires_approval INTEGER DEFAULT 1, scheduled_for TEXT, sent_at TEXT,
    error TEXT, metadata TEXT DEFAULT '{}', created_at TEXT, updated_at TEXT,
    FOREIGN KEY(lead_id) REFERENCES leads(id) ON DELETE CASCADE
  )`);
  await dbRun('CREATE INDEX IF NOT EXISTS idx_outreach_status_created ON outreach_messages(status, created_at DESC)');

  // Insert default settings if they don't exist
  const defaultSettings = [
    { key: 'gemini_api_key', value: '' },
    { key: 'openai_api_key', value: '' },
    { key: 'claude_api_key', value: '' },
    { key: 'google_places_api_key', value: '' },
    { key: 'resend_api_key', value: '' },
    { key: 'email_from', value: '' },
    { key: 'meta_access_token', value: '' },
    { key: 'whatsapp_phone_number_id', value: '' },
    { key: 'instagram_account_id', value: '' },
    { key: 'agency_services', value: 'Social media, edição de conteúdo, tráfego pago, sites e automação' },
    { key: 'agency_offer', value: 'Diagnóstico gratuito de presença digital com oportunidades práticas' },
    { key: 'outreach_tone', value: 'Humano, consultivo, direto e sem pressão' },
    { key: 'outreach_approval_required', value: 'true' },
    { key: 'outreach_daily_limit', value: '20' },
    { key: 'whatsapp_webhook_url', value: '' },
    { key: 'telegram_webhook_url', value: '' },
    { key: 'notion_api_key', value: '' },
    { key: 'notion_database_id', value: '' },
    { key: 'google_sheets_url', value: '' },
    { key: 'follow_up_day_2', value: 'Olá [Nome], tudo bem? Lembra da nossa conversa sobre as melhorias na presença digital da [Empresa]? Queria saber se teve tempo de dar uma olhada no relatório gratuito que preparei. Fico à disposição!' },
    { key: 'follow_up_day_5', value: 'Oi [Nome], espero que esteja tendo uma boa semana. Só passando para saber se você viu a mensagem anterior. Com um site moderno e as automações certas, a [Empresa] conseguiria converter bem mais clientes da região. Podemos marcar um bate-papo de 10 minutos?' },
    { key: 'follow_up_day_10', value: 'Olá [Nome], tudo bem? Para não tomar muito seu tempo, este será meu último contato por aqui. Se em algum momento você quiser estruturar um site moderno, identidade visual ou chatbots inteligentes de WhatsApp para a [Empresa], basta me chamar. Sucesso nos negócios!' }
  ];

  for (const setting of defaultSettings) {
    await dbRun(
      `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
      [setting.key, setting.value]
    );
  }

  console.log('Tabelas inicializadas com sucesso.');
};

export default null;
