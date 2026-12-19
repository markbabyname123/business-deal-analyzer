CREATE TABLE IF NOT EXISTS redemption_codes (
  code TEXT PRIMARY KEY,
  plan TEXT NOT NULL DEFAULT 'pro_lifetime',
  source TEXT NOT NULL DEFAULT 'appsumo',
  redeemed_by INTEGER,
  redeemed_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS redemption_codes_user ON redemption_codes(redeemed_by);

CREATE TABLE IF NOT EXISTS stripe_customers (
  user_id INTEGER PRIMARY KEY,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  plan TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pending_upgrades (
  email TEXT PRIMARY KEY,
  plan TEXT NOT NULL,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS broker_branding (
  user_id INTEGER PRIMARY KEY,
  firm_name TEXT NOT NULL DEFAULT '',
  contact_line TEXT NOT NULL DEFAULT '',
  logo_data_url TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
