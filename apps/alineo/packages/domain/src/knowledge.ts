export const KNOWLEDGE_EMBEDDING_MODEL =
  "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2" as const;
export const KNOWLEDGE_EMBEDDING_DIMENSIONS = 384 as const;
export const KNOWLEDGE_SIMILARITY_THRESHOLD = 0.45 as const;
export const KNOWLEDGE_RESULT_LIMIT = 5 as const;

export interface KnowledgeSourceSummary {
  /** Existing kb_chunks metadata.doc_id; used only as a read-only search filter. */
  docId: string;
  title: string;
  author?: string;
  language: "fr" | "en";
  chunkCount: number;
}

export interface KnowledgeSkillSummary {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  rules: string[];
}

export interface KnowledgeBaseSnapshot {
  configured: boolean;
  catalogReady: boolean;
  model: typeof KNOWLEDGE_EMBEDDING_MODEL;
  dimensions: typeof KNOWLEDGE_EMBEDDING_DIMENSIONS;
  similarityThreshold: typeof KNOWLEDGE_SIMILARITY_THRESHOLD;
  resultLimit: typeof KNOWLEDGE_RESULT_LIMIT;
  totalChunks: number;
  sourceCount: number;
  languageCounts: { fr: number; en: number; other: number };
  skill: KnowledgeSkillSummary;
  sources: KnowledgeSourceSummary[];
  error?: string;
}

export interface KnowledgeHit {
  title: string;
  author?: string;
  language: "fr" | "en";
  pageStart: number;
  pageEnd: number;
  citation: string;
  similarity: number;
  content: string;
}

export interface KnowledgeSearchResponse {
  query: string;
  results: KnowledgeHit[];
  message?: string;
}
