import { z } from "zod";
import { queryOne } from "@/lib/db";
import {
  llmOrchestrator,
  sanitizeNoThumbnailOutput,
} from "../gemini-orchestrator";
import { loadMergedCreatorDna } from "../vault-loader";
import {
  evaluateHook,
  HOOK_FORMULAS_PTBR,
  HOOK_RULES_PTBR,
  HookScoreResult,
} from "@/lib/youtube-tools";

const HookVariantsLlmSchema = z.object({
  variants: z
    .array(
      z.object({
        formula_name: z.string().min(2).max(80),
        hook_text: z.string().min(12).max(400),
        rationale: z.string().min(6).max(260),
      })
    )
    .min(3)
    .max(6),
});

export interface ScoredHookVariant {
  formula_suggested: string;
  hook_text: string;
  rationale: string;
  evaluation: HookScoreResult;
}

export interface HookVariantsLabResult {
  pautaId: string;
  currentHook: string;
  currentEvaluation: HookScoreResult | null;
  variants: ScoredHookVariant[];
  model: string;
  runId: string;
}

/**
 * Gera 5 variações de gancho falado usando o catálogo das 21 fórmulas PT-BR,
 * respeitando 100% o DNA Editorial e as Linhas Vermelhas do criador,
 * com sanitização estrita anti-thumbnail (`forCreator: true`) e telemetria em `agent_runs`.
 */
export async function runHookVariantsLab(params: {
  pautaId: string;
  condominoId?: string | null;
  currentHookOverride?: string | null;
}): Promise<HookVariantsLabResult> {
  const pauta = params.condominoId
    ? await queryOne<any>(
        `SELECT * FROM pautas_v2 WHERE id = ? AND condomino_id = ? LIMIT 1`,
        [params.pautaId, params.condominoId]
      )
    : await queryOne<any>(`SELECT * FROM pautas_v2 WHERE id = ? LIMIT 1`, [
        params.pautaId,
      ]);

  if (!pauta) {
    throw new Error("Pauta não encontrada.");
  }

  const condomino = await queryOne<any>(
    `SELECT id, nome_completo, nome_comercial, perfil_editorial FROM condominos WHERE id = ? LIMIT 1`,
    [pauta.condomino_id]
  );
  if (!condomino) {
    throw new Error("Condômino não encontrado.");
  }

  const dna = loadMergedCreatorDna({
    condominoId: condomino.id,
    nomeComercial: condomino.nome_comercial,
    nomeCompleto: condomino.nome_completo,
    dbPerfilEditorial: condomino.perfil_editorial,
  });

  const isShort = pauta.formato === "short_12_month";
  const currentHook = String(
    params.currentHookOverride ?? pauta.gancho_inicial ?? ""
  ).trim();
  const currentEvaluation = currentHook ? evaluateHook(currentHook) : null;

  const formulasCatalog = HOOK_FORMULAS_PTBR.map(
    (f, i) => `${i + 1}. ${f.name}: ${f.shape} (Ex.: "${f.example}")`
  ).join("\n");

  const systemPrompt = `Você é o Especialista em Retenção nos Primeiros 15 Segundos da Cosmo Alma TV.
Sua missão é criar 5 opções distintas de gancho falado (abertura na câmera) para uma pauta, usando 5 fórmulas diferentes do catálogo abaixo.

REGRAS INEGOCIÁVEIS:
${HOOK_RULES_PTBR.map((r, i) => `${i + 1}. ${r}`).join("\n")}
5. Fale diretamente com o espectador ("você" / "seu") nos primeiros termos sempre que soar natural ao tom do apresentador.
6. Mire entre ${isShort ? "10 e 20 palavras (3 a 7 segundos falados)" : "12 e 26 palavras (5 a 11 segundos falados)"}.
7. NUNCA invente estatísticas falsas nem quebre as Linhas Vermelhas do criador.
8. PROIBIDO mencionar, sugerir ou gerar texto/design de thumbnail ou capa.`;

  const userPrompt = `=== DNA EDITORIAL DO CRIADOR ===
- Programa: ${dna.nome_programa}
- Apresentador(a): ${dna.apresentador || condomino.nome_completo}
- Nicho: ${dna.nicho}
- Tom de Voz: ${dna.tom_de_voz}
- Público-Alvo: ${dna.publico_alvo}
- Linhas Vermelhas (PROIBIDO): ${dna.linhas_vermelhas.join(" | ") || "Nenhuma restrição extra"}

=== DADOS DA PAUTA ===
- Formato: ${isShort ? "YouTube Short Inédito (<60s)" : "Vídeo Longo (Watch Time)"}
- Título de Trabalho: "${pauta.titulo}"
- Sinopse: "${pauta.sinopse}"
${currentHook ? `- Gancho atual: "${currentHook}" (Nota heurística atual: ${currentEvaluation?.verdict ?? 0}/100 — ponto mais fraco: ${currentEvaluation?.weakestLabel || "N/A"})` : ""}

=== CATÁLOGO DAS 21 FÓRMULAS ===
${formulasCatalog}

=== CONTRATO JSON OBRIGATÓRIO ===
Escolha as 5 fórmulas que mais combinam com este tema e com a voz do apresentador e retorne ESTRITAMENTE JSON válido:
{
  "variants": [
    {
      "formula_name": "Nome da fórmula escolhida",
      "hook_text": "Frase exata falada na abertura (pronta para ler na câmera, natural e sem aspas extras)",
      "rationale": "1 frase curta explicando por que este gancho prende a audiência"
    }
  ]
}`;

  const res = await llmOrchestrator.generateStructuredJSON({
    agentName: "hook-variants-lab",
    systemPrompt,
    userPrompt,
    schema: HookVariantsLlmSchema,
    preferredTier: "flash",
    condominoId: pauta.condomino_id,
    editorialCycleId: pauta.cycle_id,
    inputSummary: `Laboratório de Ganchos (${pauta.formato}): ${String(pauta.titulo).slice(0, 100)}`,
    forCreator: true, // Guardrail estrito anti-thumbnail
    temperature: 0.78,
    maxOutputTokens: 2400,
  });

  const cleanVariants = sanitizeNoThumbnailOutput(res.data.variants);
  const scored: ScoredHookVariant[] = cleanVariants
    .map((v) => ({
      formula_suggested: v.formula_name.trim(),
      hook_text: v.hook_text.trim(),
      rationale: v.rationale.trim(),
      evaluation: evaluateHook(v.hook_text.trim()),
    }))
    .sort((a, b) => b.evaluation.verdict - a.evaluation.verdict);

  return {
    pautaId: pauta.id,
    currentHook,
    currentEvaluation,
    variants: scored,
    model: res.model,
    runId: res.runId,
  };
}
