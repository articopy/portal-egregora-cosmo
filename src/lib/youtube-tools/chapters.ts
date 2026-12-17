import { extractContentKeywords, tokenizePtBr } from "./text-ptbr";
import {
  formatYoutubeTimestamp,
  parseTimestamp,
  TranscriptCue,
} from "./transcript-parser";

export interface ChapterEntry {
  startSeconds: number;
  label: string;
  title: string;
  durationSeconds?: number;
  excerpt?: string;
}

export interface ChapterValidationIssue {
  code:
    | "empty"
    | "too_few"
    | "missing_zero"
    | "not_ascending"
    | "too_short"
    | "empty_title";
  message: string;
  lineIndex?: number;
}

export interface ChapterValidationResult {
  valid: boolean;
  chapters: ChapterEntry[];
  checks: {
    startsAtZero: boolean;
    hasAtLeastThree: boolean;
    allMinTenSeconds: boolean;
    strictlyAscending: boolean;
  };
  issues: ChapterValidationIssue[];
}

const MIN_CHAPTER_SECONDS = 10;
const MIN_CHAPTER_COUNT = 3;

/**
 * Extrai capítulos de um bloco de texto estilo YouTube (`00:00 Introdução`, `02:15 - Tema`, etc.).
 */
export function parseChaptersBlock(rawText: string): ChapterEntry[] {
  if (!rawText || !rawText.trim()) return [];
  const entries: ChapterEntry[] = [];
  const lines = rawText.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(
      /^[\-*•]?\s*\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*(?:[-–—|:]\s*)?(.*)$/
    );
    if (!match) continue;
    const startSeconds = parseTimestamp(match[1]);
    if (startSeconds < 0) continue;
    const title = match[2].trim();
    entries.push({
      startSeconds,
      label: formatYoutubeTimestamp(startSeconds, true),
      title,
    });
  }

  return entries;
}

/**
 * Valida estritamente um bloco ou lista de capítulos contra as regras oficiais do YouTube:
 * 1. Deve começar em 00:00
 * 2. Deve ter pelo menos 3 capítulos
 * 3. Cada capítulo deve ter pelo menos 10 segundos de duração (ordem crescente)
 */
export function validateChapters(
  input: string | ChapterEntry[],
  totalDurationSeconds?: number
): ChapterValidationResult {
  const rawList = typeof input === "string" ? parseChaptersBlock(input) : input;
  const issues: ChapterValidationIssue[] = [];

  if (rawList.length === 0) {
    return {
      valid: false,
      chapters: [],
      checks: {
        startsAtZero: false,
        hasAtLeastThree: false,
        allMinTenSeconds: false,
        strictlyAscending: false,
      },
      issues: [
        {
          code: "empty",
          message: "Nenhum capítulo no formato 00:00 Título encontrado.",
        },
      ],
    };
  }

  const chapters: ChapterEntry[] = rawList.map((entry, idx) => {
    const next = rawList[idx + 1];
    const durationSeconds = next
      ? next.startSeconds - entry.startSeconds
      : totalDurationSeconds && totalDurationSeconds > entry.startSeconds
        ? totalDurationSeconds - entry.startSeconds
        : undefined;
    return {
      ...entry,
      label: formatYoutubeTimestamp(entry.startSeconds, true),
      durationSeconds,
    };
  });

  const startsAtZero = chapters[0].startSeconds === 0;
  if (!startsAtZero) {
    issues.push({
      code: "missing_zero",
      lineIndex: 0,
      message: `O primeiro capítulo está em ${chapters[0].label} — o YouTube exige iniciar exatamente em 00:00.`,
    });
  }

  const hasAtLeastThree = chapters.length >= MIN_CHAPTER_COUNT;
  if (!hasAtLeastThree) {
    issues.push({
      code: "too_few",
      message: `Apenas ${chapters.length} capítulo(s) — o YouTube exige no mínimo ${MIN_CHAPTER_COUNT} para renderizar na barra de progresso.`,
    });
  }

  let strictlyAscending = true;
  let allMinTenSeconds = true;

  for (let i = 0; i < chapters.length; i++) {
    const c = chapters[i];
    if (!c.title || c.title.trim().length < 2) {
      issues.push({
        code: "empty_title",
        lineIndex: i,
        message: `Capítulo ${c.label} está sem título.`,
      });
    }

    if (i > 0) {
      const diff = c.startSeconds - chapters[i - 1].startSeconds;
      if (diff <= 0) {
        strictlyAscending = false;
        allMinTenSeconds = false;
        issues.push({
          code: "not_ascending",
          lineIndex: i,
          message: `Capítulo ${c.label} não está em ordem crescente após ${chapters[i - 1].label}.`,
        });
      } else if (diff < MIN_CHAPTER_SECONDS) {
        allMinTenSeconds = false;
        issues.push({
          code: "too_short",
          lineIndex: i - 1,
          message: `Capítulo ${chapters[i - 1].label} ("${chapters[i - 1].title || "..."}") tem apenas ${Math.round(diff)}s — mínimo do YouTube é ${MIN_CHAPTER_SECONDS}s.`,
        });
      }
    }
  }

  if (
    totalDurationSeconds &&
    chapters.length > 0 &&
    totalDurationSeconds - chapters[chapters.length - 1].startSeconds < MIN_CHAPTER_SECONDS
  ) {
    allMinTenSeconds = false;
    const last = chapters[chapters.length - 1];
    issues.push({
      code: "too_short",
      lineIndex: chapters.length - 1,
      message: `Último capítulo (${last.label}) tem menos de ${MIN_CHAPTER_SECONDS}s até o fim do vídeo.`,
    });
  }

  const hasEmptyTitles = issues.some((i) => i.code === "empty_title");
  const valid =
    startsAtZero &&
    hasAtLeastThree &&
    strictlyAscending &&
    allMinTenSeconds &&
    !hasEmptyTitles;

  return {
    valid,
    chapters,
    checks: {
      startsAtZero,
      hasAtLeastThree,
      allMinTenSeconds,
      strictlyAscending,
    },
    issues,
  };
}

/**
 * Portagem PT-BR de `chapters.py`:
 * Encontra fronteiras naturais de capítulos a partir de cues temporizados (.srt/.vtt)
 * pontuando pausas reais + mudança de vocabulário (Jaccard distance) entre blocos.
 */
export function detectChapterBoundaries(
  cues: TranscriptCue[],
  targetChapters = 7
): {
  valid: boolean;
  durationSeconds: number;
  chapters: ChapterEntry[];
} {
  if (!cues || cues.length < 6) {
    return { valid: false, durationSeconds: cues?.[cues.length - 1]?.end || 0, chapters: [] };
  }

  const durationSeconds = cues[cues.length - 1].end;
  const clampedTarget = Math.max(3, Math.min(12, targetChapters));
  const minSpacing = Math.max(
    MIN_CHAPTER_SECONDS,
    Math.min(45, Math.floor(durationSeconds / (clampedTarget * 2.2)))
  );

  const candidates: Array<{ score: number; start: number; cueIndex: number }> = [];
  for (let i = 1; i < cues.length; i++) {
    const gap = Math.max(0, cues[i].start - cues[i - 1].end);
    const beforeText = cues
      .slice(Math.max(0, i - 12), i)
      .map((c) => c.text)
      .join(" ");
    const afterText = cues
      .slice(i, Math.min(cues.length, i + 12))
      .map((c) => c.text)
      .join(" ");

    const kb = extractContentKeywords(beforeText, 4);
    const ka = extractContentKeywords(afterText, 4);
    const unionSize = new Set([...kb, ...ka]).size;
    let intersectionSize = 0;
    for (const w of kb) {
      if (ka.has(w)) intersectionSize++;
    }
    const shift = unionSize > 0 ? 1 - intersectionSize / unionSize : 0;
    const score = Math.min(gap, 4) * 1.6 + shift * 3.2;
    candidates.push({ score, start: cues[i].start, cueIndex: i });
  }

  candidates.sort((a, b) => b.score - a.score);

  const picked: number[] = [0];
  for (const cand of candidates) {
    if (picked.length >= clampedTarget) break;
    const farEnough = picked.every((p) => Math.abs(cand.start - p) >= minSpacing);
    const beforeEnd = durationSeconds - cand.start >= MIN_CHAPTER_SECONDS;
    if (farEnough && beforeEnd) {
      picked.push(cand.start);
    }
  }
  picked.sort((a, b) => a - b);

  // Se o vídeo for curto/contínuo e picked ficou < 3, distribui pontos uniformes respeitando >= 10s
  if (picked.length < MIN_CHAPTER_COUNT && durationSeconds >= 35) {
    const step = Math.floor(durationSeconds / MIN_CHAPTER_COUNT);
    picked.length = 0;
    for (let k = 0; k < MIN_CHAPTER_COUNT; k++) {
      picked.push(k * step);
    }
  }

  const chapters: ChapterEntry[] = picked.map((start, idx) => {
    const end = idx + 1 < picked.length ? picked[idx + 1] : durationSeconds;
    const sectionText = cues
      .filter((c) => c.start >= start && c.start < end)
      .map((c) => c.text)
      .join(" ");

    // Palavras mais frequentes como rascunho temático inicial (para retitular com Gemini)
    const tokens = tokenizePtBr(sectionText).filter((w) => w.length >= 4);
    const freq = new Map<string, number>();
    const kwSet = extractContentKeywords(sectionText, 4);
    for (const tok of tokens) {
      const folded = tok.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (kwSet.has(folded)) {
        freq.set(tok, (freq.get(tok) || 0) + 1);
      }
    }
    const topWords = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([w]) => w.charAt(0).toUpperCase() + w.slice(1));

    const draftTitle =
      idx === 0
        ? topWords.length > 0
          ? `Abertura: ${topWords.slice(0, 2).join(" e ")}`
          : "Introdução"
        : topWords.join(" • ") || `Parte ${idx + 1}`;

    return {
      startSeconds: Math.round(start),
      label: formatYoutubeTimestamp(start, true),
      title: draftTitle,
      durationSeconds: Math.round(end - start),
      excerpt: sectionText.slice(0, 320).trim(),
    };
  });

  const validation = validateChapters(chapters, durationSeconds);
  return {
    valid: validation.valid,
    durationSeconds: Math.round(durationSeconds),
    chapters: validation.chapters,
  };
}

/** Formata a lista de capítulos pronta para colar na descrição do YouTube Studio. */
export function formatChaptersBlock(chapters: ChapterEntry[]): string {
  return chapters
    .map((c) => `${formatYoutubeTimestamp(c.startSeconds, true)} ${c.title.trim()}`)
    .join("\n");
}
