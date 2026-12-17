import { classifyHookFormula } from "./hooks-ptbr";
import {
  foldAccents,
  PTBR_HOOK_FILLERS,
  PTBR_VAGUE_WORDS,
  tokenizeFolded,
} from "./text-ptbr";

export type HookPropertyKey =
  | "especificidade"
  | "enderecamento"
  | "tensao"
  | "curiosidade"
  | "brevidade";

export interface HookScoreResult {
  hook: string;
  wordCount: number;
  properties: Record<HookPropertyKey, number>;
  verdict: number;
  band: "FORTE" | "AJUSTÁVEL" | "FRACO";
  formulaId: string | null;
  formulaName: string;
  matchedPatterns: number;
  weakestProperty: HookPropertyKey;
  weakestLabel: string;
  fixTip: string;
}

const CONCRETE_RE =
  /\b(\d[\d.,]*\s?(%|x|k|m|s|h|min)?|r\$\s?\d|\d+\s?(segundos?|minutos?|horas?|dias?|noites?|semanas?|meses?|anos?|passos?|sinais?|chaves?|casas?))\b/gi;
const YOU_RE = /\b(voce|voces|seu|sua|seus|suas|teu|tua|te|contigo)\b/gi;
const STAKE_RE =
  /\b(perder|perdendo|repete|repetindo|travad[oa]|trava|bloqueio|bloquead[oa]|sabota|sabotando|custa|custo|risco|dor|ferida|cansad[oa]|ansiedade|culpa|pare|nunca|erro|armadilha|alerta|muda|mudar|cura|liberta)\b/gi;
const CURIOSITY_RE =
  /\b(por que|como|qual|o que|ate|antes|mas|porem|ninguem|quase|exceto|motivo|verdadeir[oa]|raiz|ocult[oa]|segredo|sinal|por tras|na verdade)\b/gi;
const SELF_CLOSING_RE = /\b(porque na verdade|ou seja|o que significa que|a resposta e que)\b/i;

const PROPERTY_LABELS: Record<HookPropertyKey, string> = {
  especificidade: "Especificidade",
  enderecamento: "Endereçamento (Você)",
  tensao: "Tensão / Valor",
  curiosidade: "Curiosidade",
  brevidade: "Brevidade",
};

const FIX_TIPS: Record<HookPropertyKey, string> = {
  especificidade:
    "Troque adjetivos genéricos por algo concreto: um número, signo, casa, livro ou situação real do cotidiano.",
  enderecamento:
    "Fale diretamente com o espectador ('você' ou 'seu/sua') logo nas 6 primeiras palavras.",
  tensao:
    "Nomeie o custo emocional ou prático de continuar repetindo esse padrão (o que está em jogo).",
  curiosidade:
    "Abra uma lacuna sem entregá-la na mesma frase — corte a parte que já responde à pergunta.",
  brevidade:
    "Mire entre 10 e 28 palavras (aprox. 5 a 12 segundos falados). Leia em voz alta sem perder o fôlego.",
};

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * Portagem PT-BR de `hookscore.py`:
 * Avalia um gancho falado em 5 propriedades (0–100) e calcula o veredito com peso
 * 60% média + 40% elo mais fraco (evitando que 4 notas altas mascarem 1 ponto morto).
 *
 * Heurística de revisão editorial — nota baixa é sinal para lapidar antes de gravar.
 */
export function evaluateHook(hookText: string): HookScoreResult {
  const clean = String(hookText || "").trim();
  const folded = foldAccents(clean);
  const tokens = tokenizeFolded(clean);
  const wordCount = tokens.length;

  if (wordCount === 0) {
    return {
      hook: "",
      wordCount: 0,
      properties: {
        especificidade: 0,
        enderecamento: 0,
        tensao: 0,
        curiosidade: 0,
        brevidade: 0,
      },
      verdict: 0,
      band: "FRACO",
      formulaId: null,
      formulaName: "Sem fórmula clara",
      matchedPatterns: 0,
      weakestProperty: "brevidade",
      weakestLabel: PROPERTY_LABELS.brevidade,
      fixTip: "Escreva uma frase direta de abertura (10 a 28 palavras) confirmando o tema do vídeo.",
    };
  }

  // 1. Especificidade
  const concreteHits = (folded.match(CONCRETE_RE) || []).length;
  const vagueHits = tokens.filter((t) => PTBR_VAGUE_WORDS.has(t)).length;
  const fillerHits = tokens.filter((t) => PTBR_HOOK_FILLERS.has(t)).length;
  const properNounsMid = clean
    .split(/\s+/)
    .slice(1)
    .filter((w) => /^[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]{2,}/.test(w.replace(/^["'(«]+/, ""))).length;
  const especificidade = clampScore(
    36 + concreteHits * 22 + Math.min(20, properNounsMid * 7) - vagueHits * 15 - fillerHits * 7
  );

  // 2. Endereçamento direto ("você", "seu/sua")
  const youHits = (folded.match(YOU_RE) || []).length;
  const firstSix = tokens.slice(0, 6).join(" ");
  const hasYouEarly = YOU_RE.test(firstSix);
  YOU_RE.lastIndex = 0;
  const enderecamento = clampScore(26 + youHits * 20 + (hasYouEarly ? 28 : 0));

  // 3. Tensão / O que está em jogo
  const stakeHits = (folded.match(STAKE_RE) || []).length;
  const hasConcrete = concreteHits > 0;
  const tensao = clampScore(26 + stakeHits * 22 + (hasConcrete ? 12 : 0));

  // 4. Lacuna de Curiosidade
  const curiosityHits = (folded.match(CURIOSITY_RE) || []).length;
  const hasQuestion = clean.includes("?");
  const resolvesSelf = SELF_CLOSING_RE.test(folded);
  const curiosidade = clampScore(
    28 + curiosityHits * 16 + (hasQuestion ? 18 : 0) - (resolvesSelf ? 18 : 0)
  );

  // 5. Brevidade (10 a 28 palavras em PT-BR ≈ 5–12s falados naturalmente)
  let brevidade = 100;
  if (wordCount < 10) {
    brevidade = clampScore(100 - (10 - wordCount) * 10);
  } else if (wordCount > 28) {
    brevidade = clampScore(100 - (wordCount - 28) * 5.5);
  }

  const properties: Record<HookPropertyKey, number> = {
    especificidade,
    enderecamento,
    tensao,
    curiosidade,
    brevidade,
  };

  const keys = Object.keys(properties) as HookPropertyKey[];
  const values = keys.map((k) => properties[k]);
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  const weakestValue = Math.min(...values);
  const weakestProperty = keys.find((k) => properties[k] === weakestValue) || "especificidade";

  const verdict = clampScore(0.6 * mean + 0.4 * weakestValue);
  const band: HookScoreResult["band"] =
    verdict >= 72 ? "FORTE" : verdict >= 55 ? "AJUSTÁVEL" : "FRACO";

  const classified = classifyHookFormula(clean);

  return {
    hook: clean,
    wordCount,
    properties,
    verdict,
    band,
    formulaId: classified.formulaId,
    formulaName: classified.formulaName,
    matchedPatterns: classified.matchedPatterns,
    weakestProperty,
    weakestLabel: PROPERTY_LABELS[weakestProperty],
    fixTip: FIX_TIPS[weakestProperty],
  };
}
