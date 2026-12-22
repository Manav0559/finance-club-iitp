-- Keep migrated editors identifiable to the master, without requiring email at sign-in.
CREATE TABLE IF NOT EXISTS club.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  grants jsonb NOT NULL DEFAULT '{}'
);
CREATE UNIQUE INDEX IF NOT EXISTS role_names ON club.roles(lower(name));
ALTER TABLE club.editors ALTER COLUMN email DROP NOT NULL;
ALTER TABLE club.editors ALTER COLUMN wing DROP NOT NULL;
ALTER TABLE club.editors ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE club.editors ADD COLUMN IF NOT EXISTS role_id uuid REFERENCES club.roles ON DELETE SET NULL;
ALTER TABLE club.editors ADD COLUMN IF NOT EXISTS must_change boolean NOT NULL DEFAULT true;
ALTER TABLE club.editors ADD COLUMN IF NOT EXISTS key_expires timestamptz;
INSERT INTO club.roles (name,grants)
  SELECT DISTINCT initcap(wing)||' editor',jsonb_build_object(wing,'edit')
  FROM club.editors WHERE username IS NULL AND wing IS NOT NULL ON CONFLICT DO NOTHING;
DELETE FROM club.sessions WHERE editor_id IN (SELECT id FROM club.editors WHERE username IS NULL);
UPDATE club.editors e SET username='member_'||replace(e.id::text,'-',''),
  role_id=(SELECT id FROM club.roles WHERE name=initcap(e.wing)||' editor')
  WHERE e.username IS NULL;
ALTER TABLE club.editors ALTER COLUMN username SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS editor_names ON club.editors(lower(username));
CREATE INDEX IF NOT EXISTS editor_roles ON club.editors(role_id);
CREATE INDEX IF NOT EXISTS editor_sessions ON club.sessions(editor_id);
ALTER TABLE club.posts ADD COLUMN IF NOT EXISTS hidden boolean NOT NULL DEFAULT false;
ALTER TABLE club.posts ADD COLUMN IF NOT EXISTS removed_at timestamptz;
ALTER TABLE club.posts ADD COLUMN IF NOT EXISTS removed_by text;
CREATE INDEX IF NOT EXISTS trash_expiry ON club.posts(removed_at) WHERE removed_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS club.history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES club.posts ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('entry','resource','results','submission')),
  actor text NOT NULL,
  removed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  registration_id uuid REFERENCES club.registrations ON DELETE CASCADE,
  filename text, payload bytea, href text, snapshot jsonb
);
CREATE INDEX IF NOT EXISTS history_expiry ON club.history(removed_at);
CREATE INDEX IF NOT EXISTS history_entry ON club.history(post_id);
CREATE TABLE IF NOT EXISTS club.activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor text NOT NULL, action text NOT NULL, subject text NOT NULL
);
REVOKE ALL ON ALL TABLES IN SCHEMA club FROM PUBLIC;
