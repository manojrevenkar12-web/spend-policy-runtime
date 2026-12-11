-- Budgets are reserved at authorisation time and settled at clearing. Money is integer cents.
CREATE TABLE IF NOT EXISTS budgets (
  team_id        text    NOT NULL,
  month          text    NOT NULL,
  limit_cents    bigint  NOT NULL CHECK (limit_cents >= 0),
  reserved_cents bigint  NOT NULL DEFAULT 0,
  PRIMARY KEY (team_id, month)
);

CREATE TABLE IF NOT EXISTS policies (
  version      text PRIMARY KEY,
  rules        jsonb NOT NULL,
  approved_by  text NOT NULL,
  activated_at timestamptz NOT NULL DEFAULT now()
);

-- One row per authorisation id: a retried request returns the stored decision instead of deciding twice.
CREATE TABLE IF NOT EXISTS authorisations (
  auth_id        text PRIMARY KEY,
  team_id        text NOT NULL,
  month          text NOT NULL,
  amount_cents   bigint NOT NULL,
  outcome        text NOT NULL CHECK (outcome IN ('approve', 'decline')),
  receipt        boolean NOT NULL,
  reasons        jsonb NOT NULL,
  policy_version text NOT NULL,
  reserved_cents bigint NOT NULL,
  settled        boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- Transactional outbox: written in the same transaction as the decision, published to Kafka by the relay.
CREATE TABLE IF NOT EXISTS outbox (
  id           bigserial PRIMARY KEY,
  event_id     text UNIQUE NOT NULL,
  topic        text NOT NULL,
  key          text NOT NULL,
  payload      jsonb NOT NULL,
  published_at timestamptz
);
CREATE INDEX IF NOT EXISTS outbox_unpublished ON outbox (id) WHERE published_at IS NULL;

-- Consumers record what they applied, so a redelivered event changes nothing.
CREATE TABLE IF NOT EXISTS processed_events (
  consumer text NOT NULL,
  event_id text NOT NULL,
  PRIMARY KEY (consumer, event_id)
);
