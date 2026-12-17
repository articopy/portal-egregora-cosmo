import {
  extractContentKeywords,
  foldAccents,
  PTBR_STOPWORDS,
  PTBR_VAGUE_WORDS,
  tokenizeFolded,
  tokenizePtBr,
} from "./text-ptbr";

export type TitleLintIssueKind =
  | "length_hard"
  | "length_desktop"
  | "mobile_cut"
  | "shouting"
  | "vague"
  | "specificity"
  | "front_load"
  | "duplicate"
  | "thumb_length";

export interface TitleLintIssue {
  kind: TitleLintIssueKind;
  severity: "error" | "warning" | "info";
  message: string;
}

export interface TitleLintResult {
  title: string;
  thumbText: string;
  chars: number;
  mobilePreview: string;
  score: number;
  band: "EXCELENTE" | "BOM" | "AJUSTAR";
  sharedWords: string[];
  thumbWordCount: number;
  issues: TitleLintIssue[];
  good: string[];
}

export const TITLE_LIMITS = {
  MOBILE_FEED: 40,
  DESKTOP_SEARCH: 60,
  IDEAL_MAX: 70,
  YOUTUBE_HARD: 100,
  THUMB_IDEAL_MAX_WORDS: 4,
};

/**
 * Portagem PT-BR determinística de `title.py` (/yt-package).
 * Avalia o PAR (Título + Texto da Thumbnail) como unidade única de clique,
 * respeitando o Cérebro SEO/GEO da Cosmo Alma TV.
 */
export function lintTitleAndThumb(title: string, thumbText?: string | null): TitleLintResult {
  const cleanTitle = String(title || "").trim();
  const cleanThumb = String(thumbText || "").trim();
  const chars = cleanTitle.length;

  const issues: TitleLintIssue[] = [];
  const good: string[] = [];

  // 1. Limite de caracteres (YouTube Hard / Desktop / Mobile)
  if (chars === 0) {
    return {
      title: "",
      thumbText: cleanThumb,
      chars: 0,
      mobilePreview: "",
      score: 0,
      band: "AJUSTAR",
      sharedWords: [],
      thumbWordCount: tokenizePtBr(cleanThumb).length,
      issues: [{ kind: "length_hard", severity: "error", message: "Título vazio." }],
      good: [],
    };
  }

  if (chars > TITLE_LIMITS.YOUTUBE_HARD) {
    issues.push({
      kind: "length_hard",
      severity: "error",
      message: `${chars} caracteres — ultrapassa o limite máximo do YouTube (${TITLE_LIMITS.YOUTUBE_HARD}).`,
    });
  } else if (chars > TITLE_LIMITS.IDEAL_MAX) {
    issues.push({
      kind: "length_desktop",
      severity: "warning",
      message: `${chars} caracteres — acima do teto ideal de ${TITLE_LIMITS.IDEAL_MAX} (busca desktop corta perto de ${TITLE_LIMITS.DESKTOP_SEARCH}).`,
    });
  } else if (chars > TITLE_LIMITS.DESKTOP_SEARCH) {
    issues.push({
      kind: "length_desktop",
      severity: "info",
      message: `${chars} caracteres — dentro do teto de 70, mas a busca desktop corta perto de ${TITLE_LIMITS.DESKTOP_SEARCH}.`,
    });
  } else {
    good.push(`${chars} caracteres — cabe inteiro na busca desktop (≤ ${TITLE_LIMITS.DESKTOP_SEARCH}).`);
  }

  // Preview real de corte no feed mobile (~40 caracteres)
  let mobilePreview = cleanTitle;
  if (chars > TITLE_LIMITS.MOBILE_FEED) {
    const rawSlice = cleanTitle.slice(0, TITLE_LIMITS.MOBILE_FEED);
    const lastSpace = rawSlice.lastIndexOf(" ");
    const head = lastSpace > 18 ? rawSlice.slice(0, lastSpace) : rawSlice;
    mobilePreview = `${head}...`;
    issues.push({
      kind: "mobile_cut",
      severity: "info",
      message: `No feed mobile exibe "${mobilePreview}" — confira se o tema central sobrevive antes do corte.`,
    });
  } else {
    good.push("Título completo visível até no feed mobile (≤ 40 chars).");
  }

  // 2. Excesso de CAIXA ALTA (spam visual)
  const rawTokens = cleanTitle.split(/\s+/).filter(Boolean);
  const allCapsWords = rawTokens.filter((w) => {
    const lettersOnly = w.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
    return lettersOnly.length > 2 && lettersOnly === lettersOnly.toUpperCase();
  });
  if (allCapsWords.length > 2) {
    issues.push({
      kind: "shouting",
      severity: "warning",
      message: `${allCapsWords.length} palavras em CAIXA ALTA — use no máximo 2 para não soar como spam.`,
    });
  } else if (allCapsWords.length > 0) {
    good.push(`${allCapsWords.length} palavra(s) em destaque de caixa alta (equilibrado).`);
  }

  // 3. Palavras vagas vs. especificidade (números, nomes próprios, perguntas)
  const foldedTokens = tokenizeFolded(cleanTitle);
  const vagueHits = Array.from(new Set(foldedTokens.filter((w) => PTBR_VAGUE_WORDS.has(w))));
  if (vagueHits.length > 0) {
    issues.push({
      kind: "vague",
      severity: "warning",
      message: `Termo(s) vago(s): ${vagueHits.join(", ")} — troque por um número, arquétipo, nome ou benefício concreto.`,
    });
  }

  const numbers = cleanTitle.match(/\d[\d.,]*%?/g) || [];
  const properNounsMid = rawTokens
    .slice(1)
    .filter((w) => /^[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]{2,}/.test(w.replace(/^["'(«]+/, "")));
  if (numbers.length > 0) {
    good.push(`Carrega dado concreto (${numbers.slice(0, 3).join(", ")}).`);
  } else if (properNounsMid.length > 0) {
    good.push("Carrega nome/conceito específico no título.");
  } else {
    issues.push({
      kind: "specificity",
      severity: "info",
      message: "Sem número, data ou termo específico — adicionar um costuma elevar o CTR.",
    });
  }

  if (cleanTitle.endsWith("?")) {
    good.push("Usa pergunta aberta no título (gera curiosidade ativa).");
  }

  // 4. Front-loading (tema principal nos primeiros termos)
  const firstThreeContent = foldedTokens.slice(0, 3).filter((w) => !PTBR_STOPWORDS.has(w));
  if (firstThreeContent.length === 0) {
    issues.push({
      kind: "front_load",
      severity: "warning",
      message: "As 3 primeiras palavras são só conectivos — traga a palavra-chave principal para o início.",
    });
  } else {
    good.push("Palavra-chave posicionada logo na abertura do título.");
  }

  // 5. Sinergia Título × Texto da Thumbnail (Regra de Ouro Cosmo Alma TV)
  const thumbWords = tokenizePtBr(cleanThumb);
  const thumbWordCount = thumbWords.length;
  let sharedWords: string[] = [];

  if (cleanThumb) {
    const titleKw = extractContentKeywords(cleanTitle, 3);
    const thumbKw = extractContentKeywords(cleanThumb, 3);
    sharedWords = Array.from(titleKw).filter((w) => thumbKw.has(w));

    if (sharedWords.length > 0) {
      issues.push({
        kind: "duplicate",
        severity: "error",
        message: `A capa repete palavra(s) do título (${sharedWords.join(", ")}) — o texto da thumbnail deve COMPLEMENTAR, não repetir.`,
      });
    } else {
      good.push("Sinergia perfeita: texto da thumbnail e título não repetem palavras.");
    }

    if (thumbWordCount > TITLE_LIMITS.THUMB_IDEAL_MAX_WORDS) {
      issues.push({
        kind: "thumb_length",
        severity: "warning",
        message: `${thumbWordCount} palavras na capa — o teto legível no celular é de 2 a ${TITLE_LIMITS.THUMB_IDEAL_MAX_WORDS} palavras.`,
      });
    } else if (thumbWordCount >= 2) {
      good.push(`Texto da capa enxuto (${thumbWordCount} palavras — alta leitura mobile).`);
    }
  }

  // Pontuação ponderada por severidade (info pesa pouco, error pesa mais)
  let penalty = 0;
  for (const issue of issues) {
    if (issue.severity === "error") penalty += 24;
    else if (issue.severity === "warning") penalty += 13;
    else penalty += 5;
  }
  const bonus = Math.min(16, good.length * 3);
  const score = Math.max(0, Math.min(100, 100 - penalty + bonus - 10));
  const band: TitleLintResult["band"] =
    score >= 78 ? "EXCELENTE" : score >= 58 ? "BOM" : "AJUSTAR";

  return {
    title: cleanTitle,
    thumbText: cleanThumb,
    chars,
    mobilePreview,
    score,
    band,
    sharedWords,
    thumbWordCount,
    issues,
    good,
  };
}

/**
 * Extrai títulos candidatos do bloco de texto livre gerado pela aba Títulos / Skill 4.
 * Reconhece linhas numeradas ("1. ...", "2) ...", "- **Título:** ...") e limpa rótulos de ângulo.
 */
export function extractCandidateTitles(rawTitlesText: string): string[] {
  if (!rawTitlesText || !rawTitlesText.trim()) return [];
  const lines = rawTitlesText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const candidates: string[] = [];
  for (const line of lines) {
    // Ignora cabeçalhos/separadores/observações genéricas
    if (/^[-=]{3,}$/.test(line)) continue;
    if (/^(#|observa|dica|nota|regras|estrat)/i.test(foldAccents(line))) continue;

    // Prioriza linhas numeradas ou bullets
    const bulletMatch = line.match(/^(?:\d+[.)\-:]|\*|-|•)\s+(.+)$/);
    let cleaned = bulletMatch ? bulletMatch[1].trim() : "";

    // Se a linha for curta o suficiente e não houver numeração no texto inteiro, aceita depois
    if (!cleaned) continue;

    // Remove marcação markdown **...**
    cleaned = cleaned.replace(/\*\*/g, "").trim();

    // Remove prefixos de ângulo tipo "[SEO Semântico]: ..." ou "(Busca Direta) - ..." ou "SEO: ..."
    cleaned = cleaned
      .replace(/^\[[^\]]{2,35}\]\s*[:\-–—]?\s*/i, "")
      .replace(/^\([^)]{2,35}\)\s*[:\-–—]?\s*/i, "")
      .replace(/^(?:op[cç][aã]o\s*\d+|t[ií]tulo\s*\d*|seo(?:\s+sem[aâ]ntico)?|curiosidade|hype(?:\s*\/\s*curiosidade)?|busca\s+direta|autoridade)\s*[:\-–—]\s*/i, "")
      .trim();

    // Remove sufixo de ângulo entre parênteses/colchetes no final (ex.: "(SEO • 54 chars)")
    cleaned = cleaned
      .replace(/\s*[\[(](?:seo|curiosidade|hype|busca direta|\d+\s*caract)[^\])]*[\])]\s*$/i, "")
      .replace(/^["“'«]+|["”'»]+$/g, "")
      .trim();

    if (cleaned.length >= 10 && cleaned.length <= 140) {
      candidates.push(cleaned);
    }
  }

  // Fallback: se o usuário colou 1 título por linha sem numeração
  if (candidates.length === 0) {
    for (const line of lines) {
      const c = line.replace(/\*\*/g, "").replace(/^["“]+|["”]+$/g, "").trim();
      if (c.length >= 10 && c.length <= 120) {
        candidates.push(c);
      }
    }
  }

  return Array.from(new Set(candidates)).slice(0, 8);
}
