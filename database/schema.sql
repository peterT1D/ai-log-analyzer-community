CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  github_id TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  webhook_url TEXT,
  webhook_secret TEXT,
  webhook_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  notification_provider TEXT,
  notification_url TEXT,
  notification_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  notification_min_severity TEXT NOT NULL DEFAULT 'critical',
  email_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  token_type TEXT NOT NULL CHECK (token_type IN ('email_verification', 'password_reset')),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  scheduled_for_deletion BOOLEAN NOT NULL DEFAULT FALSE,
  delete_after TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'investigating', 'resolved', 'ignored')),
  service_name TEXT,
  environment TEXT,
  release TEXT,
  resolution_notes TEXT,
  log_type TEXT,
  confidence DOUBLE PRECISION CHECK (confidence >= 0 AND confidence <= 1),
  summary TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  root_cause TEXT NOT NULL,
  remediation JSONB NOT NULL DEFAULT '[]'::jsonb,
  timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  uncertainties JSONB NOT NULL DEFAULT '[]'::jsonb,
  status_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  share_token TEXT UNIQUE,
  share_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS analysis_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT,
  service_name TEXT,
  environment TEXT,
  release TEXT,
  log_type TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  summary TEXT,
  severity TEXT CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  root_cause TEXT,
  confidence DOUBLE PRECISION CHECK (confidence >= 0 AND confidence <= 1),
  evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  uncertainties JSONB NOT NULL DEFAULT '[]'::jsonb,
  incident_id UUID REFERENCES incidents(id) ON DELETE SET NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS usage_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS incidents_user_created_idx ON incidents(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS analysis_jobs_user_status_idx ON analysis_jobs(user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS usage_logs_user_action_created_idx ON usage_logs(user_id, action, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_user_created_idx ON audit_logs(user_id, created_at DESC);

ALTER TABLE users ADD COLUMN IF NOT EXISTS github_id TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS webhook_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS webhook_secret TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS webhook_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS notification_provider TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS notification_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS notification_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS notification_min_severity TEXT NOT NULL DEFAULT 'critical';
ALTER TABLE users ADD COLUMN IF NOT EXISTS digest_email_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS digest_email_min_severity TEXT NOT NULL DEFAULT 'high';
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'new';
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS service_name TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS environment TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS release TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS resolution_notes TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS log_type TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS confidence DOUBLE PRECISION;
ALTER TABLE incidents ALTER COLUMN confidence TYPE DOUBLE PRECISION
  USING CASE
    WHEN confidence IS NULL THEN NULL
    WHEN confidence > 1 THEN confidence / 100.0
    ELSE confidence::double precision
  END;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS evidence JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS uncertainties JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS status_history JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS share_token TEXT UNIQUE;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS share_expires_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS auth_tokens_user_type_idx ON auth_tokens(user_id, token_type);

-- One monitoring source per account for the first release.
CREATE TABLE IF NOT EXISTS monitor_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS monitor_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES monitor_sources(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  window_start TIMESTAMPTZ NOT NULL,
  log_text TEXT NOT NULL DEFAULT '',
  event_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  lease_until TIMESTAMPTZ,
  lease_token UUID,
  incident_id UUID REFERENCES incidents(id) ON DELETE SET NULL,
  error_message TEXT,
  email_sent_at TIMESTAMPTZ,
  email_skipped_at TIMESTAMPTZ,
  email_attempts INTEGER NOT NULL DEFAULT 0,
  email_next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_id, window_start)
);
CREATE INDEX IF NOT EXISTS monitor_groups_work_idx ON monitor_groups (status, next_attempt_at, window_start);
CREATE TABLE IF NOT EXISTS monitor_batches (
  source_id UUID NOT NULL REFERENCES monitor_sources(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (source_id, batch_id)
);
CREATE INDEX IF NOT EXISTS monitor_batches_received_idx ON monitor_batches (source_id, received_at);

ALTER TABLE monitor_groups ADD COLUMN IF NOT EXISTS email_skipped_at TIMESTAMPTZ;

-- Security schema for fresh installs. Use npm run db:migrate for upgrades.
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS invitations_expiry_idx ON invitations(expires_at);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  reset_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_expiry_idx ON rate_limits(reset_at);
CREATE TABLE IF NOT EXISTS auth_attempts (
  token UUID PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS analysis_reservations (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS analysis_reservations_expiry_idx ON analysis_reservations(expires_at);
CREATE INDEX IF NOT EXISTS analysis_reservations_user_idx ON analysis_reservations(user_id, created_at);

ALTER TABLE incidents ADD COLUMN IF NOT EXISTS share_token_hash TEXT UNIQUE;
UPDATE incidents SET share_token_hash = encode(digest(share_token, 'sha256'), 'hex'), share_token = NULL WHERE share_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS auth_tokens_expiry_idx ON auth_tokens(expires_at);

CREATE TABLE IF NOT EXISTS maintenance_state (
  name TEXT PRIMARY KEY,
  last_run_at TIMESTAMPTZ NOT NULL
);
