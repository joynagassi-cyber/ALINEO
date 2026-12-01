-- Revoke browser-visible Supabase API role grants on public.kb_chunks and match_kb_chunks.
-- Alineo's backend API connects with PostgreSQL owner credentials; anon/authenticated roles get no access.
ALTER TABLE public.kb_chunks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.kb_chunks FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.match_kb_chunks(vector, integer, text, text) FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.kb_chunks IS 'Private Alineo knowledge-base chunks; accessed only by the authenticated API service.';
