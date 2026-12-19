-- Server access only. The Amplify public Data API must not expose these tables.
CREATE SCHEMA IF NOT EXISTS club;
REVOKE ALL ON SCHEMA club FROM PUBLIC;

CREATE TABLE IF NOT EXISTS club.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('blog','report','writeup','event')),
  title varchar(160) NOT NULL CHECK (length(trim(title)) > 0),
  summary varchar(500) NOT NULL CHECK (length(trim(summary)) > 0),
  body varchar(30000) NOT NULL CHECK (length(trim(body)) > 0),
  author varchar(100) NOT NULL CHECK (length(trim(author)) > 0),
  link varchar(2048) CHECK (link LIKE 'https://%'),
  published boolean NOT NULL DEFAULT false,
  starts_at timestamptz,
  venue varchar(200),
  capacity integer CHECK (capacity BETWEEN 1 AND 100000),
  registration_open boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (type = 'event' AND starts_at IS NOT NULL AND venue IS NOT NULL
      AND length(trim(venue)) > 0 AND capacity IS NOT NULL)
    OR (type <> 'event' AND starts_at IS NULL AND venue IS NULL
      AND capacity IS NULL AND NOT registration_open)
  )
);
CREATE INDEX IF NOT EXISTS published_feed ON club.posts(created_at DESC) WHERE published;

CREATE TABLE IF NOT EXISTS club.registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES club.posts(id) ON DELETE CASCADE,
  name varchar(100) NOT NULL CHECK (length(trim(name)) > 0),
  email varchar(254) NOT NULL CHECK (length(trim(email)) > 0),
  checked_in boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS event_email ON club.registrations(post_id, lower(email));

CREATE TABLE IF NOT EXISTS club.sessions (
  fingerprint text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON club.sessions(expires_at);
CREATE TABLE IF NOT EXISTS club.limits (
  bucket text PRIMARY KEY,
  hits integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS limits_expiry ON club.limits(expires_at);
REVOKE ALL ON ALL TABLES IN SCHEMA club FROM PUBLIC;
