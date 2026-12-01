-- Private knowledge-base chunks and vector similarity search RPC.
-- Reconciled with remote Supabase migration 20261129010730_create_kb_chunks.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS public.kb_chunks (
  id text PRIMARY KEY,
  content text NOT NULL,
  metadata jsonb NOT NULL,
  embedding vector(384) NOT NULL
);

CREATE INDEX IF NOT EXISTS kb_chunks_doc_idx
  ON public.kb_chunks USING btree ((metadata ->> 'doc_id'));
CREATE INDEX IF NOT EXISTS kb_chunks_lang_idx
  ON public.kb_chunks USING btree ((metadata ->> 'language'));
CREATE INDEX IF NOT EXISTS kb_chunks_embedding_idx
  ON public.kb_chunks USING hnsw (embedding vector_cosine_ops);

CREATE OR REPLACE FUNCTION public.match_kb_chunks(
  query_embedding vector,
  match_count integer DEFAULT 5,
  filter_language text DEFAULT NULL::text,
  filter_doc_id text DEFAULT NULL::text
)
RETURNS TABLE(
  id text,
  content text,
  metadata jsonb,
  similarity double precision
)
LANGUAGE sql
STABLE
AS $function$
  select id, content, metadata,
         1 - (embedding <=> query_embedding) as similarity
  from kb_chunks
  where (filter_language is null or metadata->>'language' = filter_language)
    and (filter_doc_id  is null or metadata->>'doc_id'  = filter_doc_id)
  order by embedding <=> query_embedding
  limit match_count;
$function$;
