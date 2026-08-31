-- Initial schema for the Embeddable Widget & Lead-Capture Platform.
-- Every table that stores customer data carries tenant_id and is always
-- queried with an explicit tenant filter — that's what makes isolation real,
-- not just implied by ownership of a widget.
--
-- Primary keys are generated application-side (uuid v4, see src/) rather
-- than via a Postgres DEFAULT, so the schema has zero extension
-- dependencies (no pgcrypto) and works unmodified on any managed Postgres.

CREATE TABLE IF NOT EXISTS tenants (
  id            UUID PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS widgets (
  id               UUID PRIMARY KEY,
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  type             TEXT NOT NULL CHECK (type IN ('signup_form', 'cta', 'popover')),
  title            TEXT NOT NULL,
  description      TEXT,
  fields           JSONB NOT NULL DEFAULT '[]'::jsonb,
  button_text      TEXT NOT NULL DEFAULT 'Submit',
  display_options  JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active        BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_widgets_tenant_id ON widgets(tenant_id);

CREATE TABLE IF NOT EXISTS submissions (
  id            UUID PRIMARY KEY,
  widget_id     UUID NOT NULL REFERENCES widgets(id) ON DELETE CASCADE,
  tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  data          JSONB NOT NULL,
  ip            TEXT,
  geo_country   TEXT,
  geo_city      TEXT,
  geo_provider  TEXT,
  spam_flag     BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_submissions_tenant_id ON submissions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_submissions_widget_id ON submissions(widget_id);
CREATE INDEX IF NOT EXISTS idx_submissions_created_at ON submissions(created_at);
