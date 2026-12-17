/**
 * Parser unificado de transcrições com timecode (.srt, .vtt, [MM:SS], JSON Whisper).
 * Portagem limpa em TypeScript da camada de leitura de `deadair.py` / `chapters.py`.
 */

export interface TranscriptCue {
  start: number;
  end: number;
  text: string;
}

export type TranscriptFormat = "srt" | "vtt" | "bracketed" | "json" | "plain";

/** Converte timestamp "HH:MM:SS,mmm", "MM:SS.mmm" ou "MM:SS" em segundos. */
export function parseTimestamp(raw: string): number {
  const clean = String(raw || "")
    .trim()
    .replace(",", ".");
  const parts = clean.split(":").map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return -1;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return -1;
}

/** Formata segundos no padrão YouTube ("00:00", "04:15" ou "1:02:10"). */
export function formatYoutubeTimestamp(seconds: number, padMinutes = true): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const sStr = String(s).padStart(2, "0");
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${sStr}`;
  }
  const mStr = padMinutes ? String(m).padStart(2, "0") : String(m);
  return `${mStr}:${sStr}`;
}

/** Detecta o formato da transcrição e extrai cues temporizados quando existirem. */
export function parseTimedTranscript(rawContent: string): {
  format: TranscriptFormat;
  cues: TranscriptCue[];
  plainText: string;
  durationSeconds: number;
} {
  const raw = String(rawContent || "").replace(/^\uFEFF/, "").trim();
  if (!raw) {
    return { format: "plain", cues: [], plainText: "", durationSeconds: 0 };
  }

  // 1. JSON (ex.: Whisper segments)
  if (raw.startsWith("{") || raw.startsWith("[")) {
    try {
      const parsed = JSON.parse(raw);
      const segs = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.segments)
          ? parsed.segments
          : [];
      const cues: TranscriptCue[] = segs
        .map((s: any) => ({
          start: Number(s?.start ?? 0),
          end: Number(s?.end ?? 0),
          text: String(s?.text || "").trim(),
        }))
        .filter((c: TranscriptCue) => c.text.length > 0 && c.end >= c.start);
      if (cues.length > 0) {
        return {
          format: "json",
          cues,
          plainText: cues.map((c) => c.text).join(" "),
          durationSeconds: cues[cues.length - 1].end,
        };
      }
    } catch {
      // Segue para parsers de texto
    }
  }

  // 2. SRT / VTT (`00:00:01,000 --> 00:00:04,200` ou `00:01.000 --> 00:04.200`)
  const lines = raw.split(/\r?\n/);
  const isVtt = /^WEBVTT/i.test(lines[0] || "");
  const srtVttCues: Array<{ start: number; end: number; lines: string[] }> = [];
  let current: { start: number; end: number; lines: string[] } | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const arrow = trimmed.match(
      /^(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)/
    );
    if (arrow) {
      const start = parseTimestamp(arrow[1]);
      const end = parseTimestamp(arrow[2]);
      if (start >= 0 && end >= start) {
        current = { start, end, lines: [] };
        srtVttCues.push(current);
      }
      continue;
    }

    if (!trimmed) {
      current = null;
      continue;
    }

    if (current) {
      // Ignora tags VTT simples (<v Speaker>, <i>, etc.) e números isolados de índice SRT
      if (/^\d+$/.test(trimmed)) continue;
      const cleanLine = trimmed.replace(/<[^>]+>/g, "").trim();
      if (cleanLine) current.lines.push(cleanLine);
    }
  }

  const normalizedSrtVtt: TranscriptCue[] = srtVttCues
    .map((c) => ({ start: c.start, end: c.end, text: c.lines.join(" ").trim() }))
    .filter((c) => c.text.length > 0);

  if (normalizedSrtVtt.length > 0) {
    return {
      format: isVtt ? "vtt" : "srt",
      cues: normalizedSrtVtt,
      plainText: normalizedSrtVtt.map((c) => c.text).join("\n"),
      durationSeconds: normalizedSrtVtt[normalizedSrtVtt.length - 1].end,
    };
  }

  // 3. Formato com timestamps inline `[00:12]` ou `00:12 Texto...`
  const bracketed: Array<{ start: number; text: string }> = [];
  for (const line of lines) {
    const m = line.trim().match(/^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[-–—]?\s*(.+)$/);
    if (m) {
      const start = parseTimestamp(m[1]);
      const text = m[2].trim();
      if (start >= 0 && text.length > 0) {
        bracketed.push({ start, text });
      }
    }
  }

  if (bracketed.length >= 3) {
    const cues: TranscriptCue[] = bracketed.map((item, idx) => {
      const nextStart = bracketed[idx + 1]?.start;
      const end =
        typeof nextStart === "number" && nextStart > item.start
          ? nextStart
          : item.start + Math.max(4, Math.round(item.text.split(/\s+/).length / 2.5));
      return { start: item.start, end, text: item.text };
    });
    return {
      format: "bracketed",
      cues,
      plainText: cues.map((c) => c.text).join("\n"),
      durationSeconds: cues[cues.length - 1].end,
    };
  }

  // 4. Texto plano sem timecodes
  return {
    format: "plain",
    cues: [],
    plainText: raw,
    durationSeconds: 0,
  };
}
