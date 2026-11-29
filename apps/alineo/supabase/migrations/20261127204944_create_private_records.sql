-- Alineo stores per-user application records in JSONB. The API connects with the
-- PostgreSQL owner credentials; browser-visible Supabase API roles get no access.
CREATE TABLE IF NOT EXISTS public.records (
  owner text NOT NULL,
  kind text NOT NULL,
  id text NOT NULL,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner, kind, id)
);

CREATE INDEX IF NOT EXISTS records_owner_kind_updated_at_idx
  ON public.records (owner, kind, updated_at DESC, id);
CREATE INDEX IF NOT EXISTS records_kind_updated_at_idx
  ON public.records (kind, updated_at ASC);
CREATE INDEX IF NOT EXISTS records_data_gin_idx
  ON public.records USING gin (data jsonb_path_ops);

ALTER TABLE public.records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.records FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.records IS 'Private Alineo records; accessed only by the authenticated API service.';
