-- Existing entries belong to the club until the master assigns a wing.
CREATE TABLE IF NOT EXISTS club.editors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(254) UNIQUE NOT NULL,
  password_hash text NOT NULL,
  wing text NOT NULL CHECK (wing IN ('investing','consulting','product','marketing')),
  enabled boolean NOT NULL DEFAULT true
);
ALTER TABLE club.sessions ADD COLUMN IF NOT EXISTS editor_id uuid REFERENCES club.editors ON DELETE CASCADE;
ALTER TABLE club.posts ADD COLUMN IF NOT EXISTS wing text NOT NULL DEFAULT 'club'
  CHECK (wing IN ('club','investing','consulting','product','marketing'));
ALTER TABLE club.posts ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}';
DO $categories$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='club.posts'::regclass AND conname='club_post_categories') THEN
    ALTER TABLE club.posts DROP CONSTRAINT IF EXISTS posts_type_check;
    ALTER TABLE club.posts ADD CONSTRAINT club_post_categories CHECK (type IN ('event','blog','report','writeup','roadmap','course','material'));
  END IF;
END $categories$;
CREATE INDEX IF NOT EXISTS posts_by_wing ON club.posts(wing,created_at DESC);
ALTER TABLE club.registrations ADD COLUMN IF NOT EXISTS receipt text;
ALTER TABLE club.registrations ADD COLUMN IF NOT EXISTS team text;
ALTER TABLE club.registrations ADD COLUMN IF NOT EXISTS members integer;
CREATE UNIQUE INDEX IF NOT EXISTS submission_receipt ON club.registrations(receipt);
CREATE TABLE IF NOT EXISTS club.submissions (
  registration_id uuid PRIMARY KEY REFERENCES club.registrations ON DELETE CASCADE,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  filename text, payload bytea, href text,
  status text NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Shortlisted','Selected','Not selected','Reviewed')),
  score numeric(5,2) CHECK(score BETWEEN 0 AND 100),
  feedback text NOT NULL DEFAULT '',
  public_label text NOT NULL DEFAULT '',
  place integer CHECK(place>=1),
  CHECK ((href IS NULL AND filename IS NOT NULL AND payload IS NOT NULL)
     OR (href IS NOT NULL AND filename IS NULL AND payload IS NULL))
);
CREATE TABLE IF NOT EXISTS club.attachments (
  post_id uuid REFERENCES club.posts ON DELETE CASCADE,
  slot text NOT NULL CHECK(slot IN ('resource','results')),
  filename text NOT NULL, payload bytea NOT NULL,
  PRIMARY KEY(post_id,slot)
);
REVOKE ALL ON ALL TABLES IN SCHEMA club FROM PUBLIC;
