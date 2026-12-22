CREATE TABLE IF NOT EXISTS club.feedback_link (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  secret uuid NOT NULL DEFAULT gen_random_uuid(),
  enabled boolean NOT NULL DEFAULT true
);
INSERT INTO club.feedback_link DEFAULT VALUES ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS club.feedback (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'New' CHECK(status IN ('New','In progress','Resolved')),
  details jsonb NOT NULL,
  screenshot bytea
);
REVOKE ALL ON club.feedback_link, club.feedback FROM PUBLIC;
