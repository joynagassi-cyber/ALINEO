-- Private knowledge-base chunks and vector similarity search RPC.
-- Reconciled with remote Supabase migration 20261129010730_create_kb_chunks.
CREATE EXTENSION IF NOT EXISTS vector;

DO $$
DECLARE
  vector_schema text;
BEGIN
  SELECT n.nspname
    INTO vector_schema
    FROM pg_extension e
    JOIN pg_namespace n ON n.oid = e.extnamespace
   WHERE e.extname = 'vector';

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS public.kb_chunks (
       id text PRIMARY KEY,
       content text NOT NULL,
       metadata jsonb NOT NULL,
       embedding %I.vector(384) NOT NULL
     )',
    vector_schema
  );

  EXECUTE 'CREATE INDEX IF NOT EXISTS kb_chunks_doc_idx
             ON public.kb_chunks USING btree ((metadata ->> ''doc_id''))';
  EXECUTE 'CREATE INDEX IF NOT EXISTS kb_chunks_lang_idx
             ON public.kb_chunks USING btree ((metadata ->> ''language''))';
  EXECUTE format(
    'CREATE INDEX IF NOT EXISTS kb_chunks_embedding_idx
       ON public.kb_chunks USING hnsw (embedding %I.vector_cosine_ops)',
    vector_schema
  );

  EXECUTE format(
    'CREATE OR REPLACE FUNCTION public.match_kb_chunks(
       query_embedding %1$I.vector,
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
     SET search_path = public, %1$I
     AS $function$
       select id, content, metadata,
              1 - (embedding <=> query_embedding) as similarity
       from public.kb_chunks
       where (filter_language is null or metadata->>''language'' = filter_language)
         and (filter_doc_id  is null or metadata->>''doc_id''  = filter_doc_id)
       order by embedding <=> query_embedding
       limit match_count;
     $function$',
    vector_schema
  );

  EXECUTE 'ALTER TABLE public.kb_chunks ENABLE ROW LEVEL SECURITY';
END
$$;
