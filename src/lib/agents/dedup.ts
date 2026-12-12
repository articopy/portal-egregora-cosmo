import { query } from "@/lib/db";
import { llmOrchestrator } from "./gemini-orchestrator";

export const SIMILARITY_BLOCK_THRESHOLD = 0.75;

export interface SimilarityMatch {
  source: "youtube_catalog" | "pautas_v2";
  id: string;
  title: string;
  similarity: number;
}

export interface DedupCheckResult {
  maxSimilarity: number;
  isDuplicate: boolean;
  closestMatch: SimilarityMatch | null;
  topMatches: SimilarityMatch[];
  embedding: number[] | null;
  method: "embedding" | "lexical_fallback";
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Number(Math.max(0, Math.min(1, dot / denom)).toFixed(4));
}

function tokenizeNormalized(text: string): Set<string> {
  const stopWords = new Set([
    "para", "como", "sobre", "voce", "voces", "seus", "suas", "mais", "menos",
    "muito", "pela", "pelo", "pelos", "pelas", "entre", "ainda", "quando",
    "porque", "video", "canal", "cosmo", "alma", "essa", "esse", "isso", "esta",
  ]);
  const tokens = String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));
  return new Set(tokens);
}

export function lexicalSimilarity(a: string, b: string): number {
  const setA = tokenizeNormalized(a);
  const setB = tokenizeNormalized(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Number((intersection / union).toFixed(4));
}

export function parseEmbeddingJson(raw: string | null | undefined): number[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === "number") {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function generateSafeEmbedding(text: string): Promise<number[] | null> {
  try {
    const res = await llmOrchestrator.embedText(text);
    return res.values;
  } catch (err) {
    console.warn("[Dedup] Embedding indisponível, usando fallback léxico:", (err as Error).message);
    return null;
  }
}

/**
 * Compara um tema/pauta candidata contra todo o catálogo do YouTube (`youtube_videos_catalog`)
 * e contra todas as pautas anteriores (`pautas_v2`) do criador, sinalizando conflitos >= 0.75.
 */
export async function checkSemanticDuplicity(params: {
  condominoId: string;
  candidateText: string;
  excludePautaId?: string | null;
  extraExistingVectors?: Array<{ id: string; title: string; embedding: number[] | null }>;
}): Promise<DedupCheckResult> {
  const catalogRows = await query<{
    youtube_video_id: string;
    title: string;
    embedding_json: string | null;
  }>(
    `SELECT youtube_video_id, title, embedding_json
     FROM youtube_videos_catalog
     WHERE condomino_id = ?`,
    [params.condominoId]
  );

  const pautaRows = await query<{
    id: string;
    titulo: string;
    sinopse: string;
    embedding_json: string | null;
  }>(
    `SELECT id, titulo, sinopse, embedding_json
     FROM pautas_v2
     WHERE condomino_id = ? AND status <> 'archived' ${params.excludePautaId ? "AND id <> ?" : ""}`,
    params.excludePautaId ? [params.condominoId, params.excludePautaId] : [params.condominoId]
  );

  const candidateEmbedding = await generateSafeEmbedding(params.candidateText);
  const matches: SimilarityMatch[] = [];
  const usedEmbedding = Boolean(candidateEmbedding);

  for (const v of catalogRows) {
    const vec = parseEmbeddingJson(v.embedding_json);
    const score =
      candidateEmbedding && vec
        ? cosineSimilarity(candidateEmbedding, vec)
        : lexicalSimilarity(params.candidateText, v.title);
    matches.push({
      source: "youtube_catalog",
      id: v.youtube_video_id,
      title: v.title,
      similarity: score,
    });
  }

  for (const p of pautaRows) {
    const vec = parseEmbeddingJson(p.embedding_json);
    const score =
      candidateEmbedding && vec
        ? cosineSimilarity(candidateEmbedding, vec)
        : lexicalSimilarity(params.candidateText, `${p.titulo} ${p.sinopse}`);
    matches.push({
      source: "pautas_v2",
      id: p.id,
      title: p.titulo,
      similarity: score,
    });
  }

  if (params.extraExistingVectors) {
    for (const extra of params.extraExistingVectors) {
      const score =
        candidateEmbedding && extra.embedding
          ? cosineSimilarity(candidateEmbedding, extra.embedding)
          : lexicalSimilarity(params.candidateText, extra.title);
      matches.push({
        source: "pautas_v2",
        id: extra.id,
        title: extra.title,
        similarity: score,
      });
    }
  }

  matches.sort((a, b) => b.similarity - a.similarity);
  const topMatches = matches.slice(0, 5);
  const closestMatch = topMatches[0] || null;
  const maxSimilarity = closestMatch ? closestMatch.similarity : 0;

  return {
    maxSimilarity,
    isDuplicate: maxSimilarity >= SIMILARITY_BLOCK_THRESHOLD,
    closestMatch,
    topMatches,
    embedding: candidateEmbedding,
    method: usedEmbedding ? "embedding" : "lexical_fallback",
  };
}
