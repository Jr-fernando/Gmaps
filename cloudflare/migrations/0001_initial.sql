PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','operator','owner')),
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, segment TEXT, category TEXT, phone TEXT, whatsapp TEXT, email TEXT,
  website TEXT, instagram TEXT, instagram_link TEXT, facebook TEXT, city TEXT, state TEXT,
  address TEXT, rating REAL, reviews_count INTEGER DEFAULT 0, followers INTEGER DEFAULT 0,
  description TEXT, gmaps_link TEXT, latitude REAL, longitude REAL,
  status TEXT NOT NULL DEFAULT 'Novo Lead', opportunity_score INTEGER NOT NULL DEFAULT 0,
  has_website INTEGER NOT NULL DEFAULT 0, website_analysis TEXT DEFAULT '{}', social_analysis TEXT DEFAULT '{}',
  ai_report TEXT, first_message TEXT, owner TEXT, value_negotiated REAL DEFAULT 0,
  next_action TEXT, notes TEXT, schedule TEXT, reviews TEXT DEFAULT '[]', gallery TEXT DEFAULT '[]',
  first_contact_date TEXT, last_contact_date TEXT, history TEXT DEFAULT '[]', proposal_text TEXT,
  proposal_sent INTEGER DEFAULT 0, labels TEXT DEFAULT '[]', probability INTEGER DEFAULT 50,
  next_contact_date TEXT, archived INTEGER NOT NULL DEFAULT 0, archived_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(user_id, name, city)
);

CREATE TABLE IF NOT EXISTS follow_ups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  sequence_day INTEGER, message TEXT, status TEXT NOT NULL DEFAULT 'Agendado',
  scheduled_for TEXT, sent_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL, value TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, key)
);

CREATE TABLE IF NOT EXISTS ai_generations (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL, prompt_hash TEXT, model TEXT NOT NULL, lead_ids TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending', result TEXT NOT NULL DEFAULT '{}', token_usage TEXT NOT NULL DEFAULT '{}',
  error TEXT, created_at TEXT NOT NULL, completed_at TEXT
);

CREATE TABLE IF NOT EXISTS outreach_messages (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  generation_id TEXT REFERENCES ai_generations(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email','whatsapp','instagram')),
  recipient TEXT, subject TEXT, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
  provider TEXT, external_id TEXT, requires_approval INTEGER NOT NULL DEFAULT 1,
  scheduled_for TEXT, sent_at TEXT, error TEXT, metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usage_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 1,
  metadata TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_user_expiry_idx ON sessions(user_id, expires_at);
CREATE INDEX IF NOT EXISTS leads_user_created_idx ON leads(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS leads_user_status_idx ON leads(user_id, archived, status, created_at DESC);
CREATE INDEX IF NOT EXISTS leads_user_city_score_idx ON leads(user_id, city, opportunity_score DESC);
CREATE INDEX IF NOT EXISTS follow_ups_user_scheduled_idx ON follow_ups(user_id, status, scheduled_for);
CREATE INDEX IF NOT EXISTS outreach_user_status_idx ON outreach_messages(user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS usage_user_type_created_idx ON usage_events(user_id, event_type, created_at DESC);
