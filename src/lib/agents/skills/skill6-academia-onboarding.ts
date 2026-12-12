import { query, queryOne, toBool } from "@/lib/db";
import { computeCosmicEvolutionChecklist } from "@/lib/services/youtube-analytics";
import { llmOrchestrator } from "../gemini-orchestrator";
import { Skill6AcademiaOutput, Skill6AcademiaOutputSchema } from "../schemas";
import { loadSkillPrompt } from "../vault-loader";

export interface Skill6ExecutionResult {
  condominoId: string;
  totalAulas: number;
  concluidasCount: number;
  pendentesCount: number;
  output: Skill6AcademiaOutput;
  source: "llm" | "deterministic_fallback";
}

/**
 * Executa a Skill 6 (Agente Mentor de Academia & Onboarding):
 * Cruza o checklist de performance da playlist com as aulas ainda não concluídas
 * na Academia Cosmo e recomenda até 3 aulas prioritárias.
 */
export async function runSkill6AcademyRecommendations(
  condominoId: string
): Promise<Skill6ExecutionResult> {
  const condomino = await queryOne<any>(
    `SELECT id, nome_comercial, nome_completo, status FROM condominos WHERE id = ? LIMIT 1`,
    [condominoId]
  );
  if (!condomino) throw new Error("Condômino não encontrado.");

  const aulas = await query<any>(
    `SELECT a.id, a.titulo, a.descricao, a.duracao_minutos, m.titulo AS modulo_titulo, m.obrigatorio
     FROM treinamento_aulas a
     JOIN treinamento_modulos m ON m.id = a.modulo_id
     WHERE m.ativo = 1
     ORDER BY m.obrigatorio DESC, m.ordem ASC, a.ordem ASC`
  );

  const progresso = await query<any>(
    `SELECT aula_id, concluido FROM treinamento_progresso WHERE condomino_id = ?`,
    [condominoId]
  );
  const doneSet = new Set(progresso.filter((p) => toBool(p.concluido)).map((p) => p.aula_id));
  const pendingAulas = aulas.filter((a) => !doneSet.has(a.id));

  if (pendingAulas.length === 0) {
    return {
      condominoId,
      totalAulas: aulas.length,
      concluidasCount: doneSet.size,
      pendentesCount: 0,
      source: "deterministic_fallback",
      output: {
        mensagem_mentor: `Parabéns, ${condomino.nome_comercial}! Você já concluiu todas as aulas disponíveis na Academia Cosmo. Continue aplicando os frameworks de retenção nos seus próximos roteiros!`,
        recomendacoes: [],
      },
    };
  }

  const cosmic = await computeCosmicEvolutionChecklist(condominoId).catch(() => null);

  // Fallback determinístico pronto caso a IA não esteja disponível
  const deterministicFallback: Skill6AcademiaOutput = {
    mensagem_mentor: `Selecionamos as próximas aulas prioritárias da Academia Cosmo para acelerar a retenção e constância do canal ${condomino.nome_comercial}.`,
    recomendacoes: pendingAulas.slice(0, 3).map((a) => ({
      aula_id: a.id,
      aula_titulo: a.titulo,
      modulo_titulo: a.modulo_titulo,
      motivo_personalizado: toBool(a.obrigatorio)
        ? "Aula de trilha obrigatória para alinhamento editorial e regularidade no condomínio."
        : "Conteúdo prático recomendado para elevar a retenção e a entrega dos próximos episódios.",
      prioridade: toBool(a.obrigatorio) ? "Essencial" : "Recomendada",
    })),
  };

  try {
    const systemPrompt = loadSkillPrompt(
      "skill-6-academia-onboarding",
      "Você é o Mentor de Evolução da Academia Cosmo (Cosmo Alma TV)."
    );

    const pendingText = pendingAulas
      .slice(0, 20)
      .map(
        (a) =>
          `- aula_id: "${a.id}" | Módulo: "${a.modulo_titulo}"${toBool(a.obrigatorio) ? " [OBRIGATÓRIO]" : ""} | Aula: "${a.titulo}" (${a.duracao_minutos || 0} min) — ${(a.descricao || "").slice(0, 140)}`
      )
      .join("\n");

    const checklistText = cosmic
      ? `Saúde da playlist: ${cosmic.healthStatus}\n` +
        cosmic.checklist
          .map((c) => `- ${c.metric} (${c.valueLabel}): ${c.diagnosis}`)
          .join("\n")
      : "Sem métricas detalhadas sincronizadas ainda.";

    const userPrompt = `Recomende até 3 aulas prioritárias para o criador "${condomino.nome_comercial}" (status: ${condomino.status}).

=== DIAGNÓSTICO DE PERFORMANCE ATUAL ===
${checklistText}

=== AULAS PENDENTES NA ACADEMIA COSMO ===
${pendingText}

=== CONTRATO JSON OBRIGATÓRIO ===
Retorne ESTRITAMENTE JSON válido:
{
  "mensagem_mentor": "Mensagem acolhedora de 2 frases conectando o momento do canal às aulas escolhidas",
  "recomendacoes": [
    {
      "aula_id": "EXATO aula_id da lista acima",
      "aula_titulo": "Título exato da aula",
      "modulo_titulo": "Nome do módulo",
      "motivo_personalizado": "Por que assistir esta aula agora vai ajudar na retenção/ritmo do criador",
      "prioridade": "Essencial | Recomendada | Complementar"
    }
  ]
}
REGRAS: Use APENAS aula_ids da lista acima. NUNCA mencione criação de thumbnail pelo criador.`;

    const res = await llmOrchestrator.generateStructuredJSON({
      agentName: "skill-6-academia-onboarding",
      systemPrompt,
      userPrompt,
      schema: Skill6AcademiaOutputSchema,
      preferredTier: "flash",
      condominoId,
      inputSummary: `Skill6 Academia Mentor: ${condomino.nome_comercial} (${pendingAulas.length} pendentes)`,
      forCreator: true,
      temperature: 0.55,
    });

    // Filtra garantindo que apenas aula_ids reais existam
    const validIds = new Set(pendingAulas.map((a) => a.id));
    const filteredRecs = res.data.recomendacoes.filter((r) => validIds.has(r.aula_id));

    return {
      condominoId,
      totalAulas: aulas.length,
      concluidasCount: doneSet.size,
      pendentesCount: pendingAulas.length,
      source: "llm",
      output:
        filteredRecs.length > 0
          ? { ...res.data, recomendacoes: filteredRecs }
          : deterministicFallback,
    };
  } catch (err) {
    console.warn("[Skill6] Fallback determinístico ativado:", (err as Error).message);
    return {
      condominoId,
      totalAulas: aulas.length,
      concluidasCount: doneSet.size,
      pendentesCount: pendingAulas.length,
      source: "deterministic_fallback",
      output: deterministicFallback,
    };
  }
}
