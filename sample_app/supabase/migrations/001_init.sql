-- CodeNadi sample_app schema for Postgres + PostgREST / Supabase

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'web_anon') THEN
    CREATE ROLE web_anon NOLOGIN;
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS notes (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notes_anon_all ON notes;
CREATE POLICY notes_anon_all ON notes
  FOR ALL
  TO web_anon
  USING (true)
  WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO web_anon;
GRANT ALL ON TABLE notes TO web_anon;
GRANT USAGE, SELECT ON SEQUENCE notes_id_seq TO web_anon;

-- Planted issue for Phase 6: table WITHOUT Row Level Security
CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT ALL ON TABLE audit_logs TO web_anon;
GRANT USAGE, SELECT ON SEQUENCE audit_logs_id_seq TO web_anon;
