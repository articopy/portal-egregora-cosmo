import { extractContentKeywords, foldAccents } from "./text-ptbr";

export interface QueryCheckItem {
  query: string;
  inTitle: boolean;
  inFirstTwoLines: boolean;
  inFullDescription: boolean;
  matchedTitleRatio: number;
  matchedLeadRatio: number;
  status: "forte" | "parcial" | "ausente";
}

export interface SeoQueryCheckReport {
  queries: QueryCheckItem[];
  leadSnippet: string;
  passedCount: number;
  totalCount: number;
}

/**
 * Portagem do "Query Test" de `/yt-seo`:
 * Verifica se as 3 buscas reais que o vídeo deve vencer aparecem no Título
 * e nas 2 primeiras linhas (~160 chars) da Descrição (âncora GEO).
 */
export function checkSeoQueries(params: {
  title: string;
  description: string;
  queries: string[];
}): SeoQueryCheckReport {
  const cleanTitle = String(params.title || "").trim();
  const cleanDesc = String(params.description || "").trim();

  // Primeiras 2 linhas não vazias ou primeiros 180 caracteres (acima do "...mais")
  const nonEmptyLines = cleanDesc
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const firstTwoLines = nonEmptyLines.slice(0, 2).join(" ");
  const leadSnippet =
    firstTwoLines.length > 200 ? firstTwoLines.slice(0, 200) : firstTwoLines || cleanDesc.slice(0, 180);

  const foldedTitle = foldAccents(cleanTitle);
  const foldedLead = foldAccents(leadSnippet);
  const foldedDesc = foldAccents(cleanDesc);
  const titleKw = extractContentKeywords(cleanTitle, 3);
  const leadKw = extractContentKeywords(leadSnippet, 3);
  const descKw = extractContentKeywords(cleanDesc, 3);

  const cleanQueries = params.queries
    .map((q) => String(q || "").trim())
    .filter((q) => q.length >= 2)
    .slice(0, 5);

  const items: QueryCheckItem[] = cleanQueries.map((query) => {
    const foldedQuery = foldAccents(query);
    const qKw = Array.from(extractContentKeywords(query, 3));

    const exactInTitle = foldedTitle.includes(foldedQuery);
    const exactInLead = foldedLead.includes(foldedQuery);
    const exactInDesc = foldedDesc.includes(foldedQuery);

    const matchedTitleRatio =
      qKw.length === 0
        ? exactInTitle
          ? 1
          : 0
        : qKw.filter((w) => titleKw.has(w)).length / qKw.length;
    const matchedLeadRatio =
      qKw.length === 0
        ? exactInLead
          ? 1
          : 0
        : qKw.filter((w) => leadKw.has(w)).length / qKw.length;
    const matchedDescRatio =
      qKw.length === 0
        ? exactInDesc
          ? 1
          : 0
        : qKw.filter((w) => descKw.has(w)).length / qKw.length;

    const inTitle = exactInTitle || matchedTitleRatio >= 0.66;
    const inFirstTwoLines = exactInLead || matchedLeadRatio >= 0.66;
    const inFullDescription = exactInDesc || matchedDescRatio >= 0.66;

    const status: QueryCheckItem["status"] =
      inTitle && inFirstTwoLines
        ? "forte"
        : inTitle || inFirstTwoLines || inFullDescription
          ? "parcial"
          : "ausente";

    return {
      query,
      inTitle,
      inFirstTwoLines,
      inFullDescription,
      matchedTitleRatio: Number(matchedTitleRatio.toFixed(2)),
      matchedLeadRatio: Number(matchedLeadRatio.toFixed(2)),
      status,
    };
  });

  return {
    queries: items,
    leadSnippet,
    passedCount: items.filter((i) => i.status === "forte").length,
    totalCount: items.length,
  };
}

/**
 * Infere automaticamente até 3 buscas-alvo a partir do campo Tags (cauda longa)
 * caso o usuário não tenha informado explicitamente as 3 buscas.
 */
export function inferQueriesFromTags(tagsText: string): string[] {
  if (!tagsText || !tagsText.trim()) return [];
  const listaProntaMatch = tagsText.match(/lista\s+(?:pronta|consolidada)[^:\n]*:\s*([^\n]+)/i);
  const rawCsv = listaProntaMatch ? listaProntaMatch[1] : "";
  const pool = rawCsv
    ? rawCsv.split(",").map((s) => s.trim())
    : tagsText
        .split(/\r?\n|,/)
        .map((s) => s.replace(/^[\d.\-*•\s]+/, "").trim());

  // Prefere termos com 2+ palavras (buscas reais de cauda longa/média)
  const queries = pool
    .filter((s) => s.length >= 6 && s.length <= 70 && !s.includes(":") && s.split(/\s+/).length >= 2)
    .slice(0, 3);

  return Array.from(new Set(queries));
}
