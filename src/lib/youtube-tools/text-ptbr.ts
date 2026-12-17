/**
 * Utilitários de normalização e léxico PT-BR calibrados para a Cosmo Alma TV.
 * Compatível com target ES2017 (sem depender de Unicode property escapes `\p{L}`).
 */

/** Remove acentos (diacríticos) preservando letras base em minúsculas. */
export function foldAccents(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Extrai tokens PT-BR preservando acentos (para exibição e contagem de palavras). */
export function tokenizePtBr(text: string): string[] {
  const matches = String(text || "")
    .toLowerCase()
    .match(/[a-z0-9à-öø-ÿ]+(?:['-][a-z0-9à-öø-ÿ]+)*/g);
  return matches ? matches : [];
}

/** Extrai tokens normalizados sem acento (para comparação de duplicidade/stopwords/SEO). */
export function tokenizeFolded(text: string): string[] {
  const matches = foldAccents(text).match(/[a-z0-9]+/g);
  return matches ? matches : [];
}

/** Stopwords PT-BR (+ comuns de inglês para casos bilíngues) normalizadas sem acento. */
export const PTBR_STOPWORDS = new Set<string>([
  "a", "o", "as", "os", "um", "uma", "uns", "umas",
  "de", "do", "da", "dos", "das", "em", "no", "na", "nos", "nas",
  "por", "pelo", "pela", "pelos", "pelas", "para", "pra", "pro",
  "com", "sem", "sob", "sobre", "entre", "ate", "apos", "ante",
  "e", "ou", "mas", "porem", "contudo", "todavia", "nem", "se", "que",
  "qual", "quais", "quem", "onde", "quando", "como", "porque", "porques",
  "eh", "e", "sao", "foi", "era", "eram", "ser", "estar", "esta", "estao",
  "tem", "têm", "tinha", "ter", "vai", "vao", "ir", "faz", "fazer",
  "isso", "isto", "aquilo", "esse", "essa", "esses", "essas",
  "este", "esta", "estes", "estas", "aquele", "aquela", "aqui", "ali", "la",
  "seu", "sua", "seus", "suas", "meu", "minha", "meus", "minhas",
  "nosso", "nossa", "nossos", "nossas", "teu", "tua",
  "voce", "voces", "eu", "ele", "ela", "eles", "elas", "nos", "me", "te", "lhe",
  "mais", "menos", "muito", "muita", "muitos", "muitas", "pouco", "todo", "toda",
  "todos", "todas", "tudo", "nada", "algo", "alguem", "ninguem", "cada",
  "ja", "ainda", "agora", "hoje", "sempre", "nunca", "tambem", "so", "somente",
  "apenas", "bem", "mal", "sim", "nao", "ao", "aos", "a", "as",
  // Inglês básico caso algum título tenha termo importado
  "the", "an", "of", "for", "to", "in", "on", "and", "or", "is", "are", "with", "your", "you",
]);

/**
 * Palavras vagas/genéricas que enfraquecem títulos e ganchos.
 * Calibrado para Cosmo Alma TV: NÃO penalizamos vocabulário legítimo do nicho
 * (como "oculto", "misterio", "cosmos", "alma", "espiritual", "quantico").
 */
export const PTBR_VAGUE_WORDS = new Set<string>([
  "incrivel", "inacreditavel", "insano", "insana", "loucura", "maluco",
  "enorme", "gigante", "gigantesco", "massivo", "absoluto", "supremo",
  "definitivo", "perfeito", "perfeita", "maravilhoso", "maravilhosa",
  "espetacular", "extraordinario", "surreal", "epico", "epica",
  "revolucionario", "revolucionaria", "bombastico", "imperdivel",
  "chocante", "impressionante", "sensacional", "melhor", "tudo",
  // Inglês fallback
  "amazing", "incredible", "insane", "crazy", "ultimate", "mindblowing", "epic",
]);

/**
 * Muletas/enchimentos típicos de abertura fraca em vídeos no YouTube (PT-BR).
 */
export const PTBR_HOOK_FILLERS = new Set<string>([
  "ola", "oi", "fala", "pessoal", "galera", "gente", "amigos",
  "bem", "vindo", "vinda", "vindos", "vindas",
  "canal", "video", "inscreva", "inscrevam", "like", "curta", "sininho",
  "basicamente", "literalmente", "realmente", "tipo", "entao", "bom",
  "hoje", "vamos", "falar", "conversar", "aqui",
]);

/** Palavras-chave significativas (sem stopwords, >= 3 caracteres) para comparação temática. */
export function extractContentKeywords(text: string, minLength = 3): Set<string> {
  const tokens = tokenizeFolded(text);
  const out = new Set<string>();
  for (const tok of tokens) {
    if (tok.length >= minLength && !PTBR_STOPWORDS.has(tok)) {
      out.add(tok);
    }
  }
  return out;
}
