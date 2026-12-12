import { execute, queryOne, toMysqlDatetime } from "@/lib/db";
import { generateScriptDocxBuffer } from "@/lib/services/roteiros-ia";
import { llmOrchestrator } from "../gemini-orchestrator";
import { Skill3Output, Skill3OutputSchema } from "../schemas";
import { loadMergedCreatorDna, loadSkillPrompt } from "../vault-loader";

export interface Skill3ExecutionResult {
  pautaId: string;
  output: Skill3Output;
  runId: string;
  model: string;
}

/**
 * Executa a Skill 3 (Roteiro & Referência Cruzada) para uma pauta específica de `pautas_v2`.
 * - Vídeo Longo (`long_4_month`): 4 blocos estruturados + teleprompter limpo.
 * - Short Inédito (`short_12_month`): < 60s inédito com CTA explícito referenciando o vídeo longo.
 * - Zero menções ou campos de thumbnail.
 */
export async function runSkill3GenerateScript(params: {
  condominoId: string;
  pautaId: string;
}): Promise<Skill3ExecutionResult> {
  const pauta = await queryOne<any>(
    `SELECT * FROM pautas_v2 WHERE id = ? AND condomino_id = ? LIMIT 1`,
    [params.pautaId, params.condominoId]
  );
  if (!pauta) {
    throw new Error("Pauta não encontrada para este criador.");
  }

  const condomino = await queryOne<any>(
    `SELECT id, nome_completo, nome_comercial, perfil_editorial FROM condominos WHERE id = ? LIMIT 1`,
    [params.condominoId]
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

  let refVideo: { youtube_video_id: string; title: string } | null = null;
  if (pauta.referenced_youtube_video_id) {
    const found = await queryOne<any>(
      `SELECT youtube_video_id, title FROM youtube_videos_catalog
       WHERE condomino_id = ? AND youtube_video_id = ? LIMIT 1`,
      [params.condominoId, pauta.referenced_youtube_video_id]
    );
    if (found) {
      refVideo = { youtube_video_id: found.youtube_video_id, title: found.title };
    } else if (pauta.referenced_youtube_video_id !== "CATALOGO_PENDENTE") {
      refVideo = {
        youtube_video_id: pauta.referenced_youtube_video_id,
        title: `Vídeo publicado (${pauta.referenced_youtube_video_id})`,
      };
    }
  }

  const isShort = pauta.formato === "short_12_month";
  const systemPrompt = loadSkillPrompt(
    "skill-3-roteiro-crossref",
    "Você é o Agente de Roteirização e Referência Cruzada do Portal Egrégora (Cosmo Alma TV)."
  );

  const userPrompt = `Desenvolva o roteiro completo para gravação respeitando a voz autoral do apresentador.

=== DNA EDITORIAL DO CRIADOR ===
- Programa: ${dna.nome_programa}
- Apresentador(a): ${dna.apresentador || condomino.nome_completo}
- Nicho: ${dna.nicho}
- Tom de Voz: ${dna.tom_de_voz}
- Público-Alvo: ${dna.publico_alvo}
- Pilares: ${dna.pilares.join(" | ")}
- Linhas Vermelhas (PROIBIDO): ${dna.linhas_vermelhas.join(" | ")}

=== DADOS DA PAUTA ===
- Formato: ${isShort ? "SHORT INÉDITO (máximo 60 segundos — 35s a 55s)" : "VÍDEO LONGO (4 Blocos, foco em 10 a 18 minutos / Watch Time)"}
- Título de Trabalho: "${pauta.titulo}"
- Sinopse: "${pauta.sinopse}"
- Gancho Inicial sugerido: "${pauta.gancho_inicial || ""}"
- Justificativa Viral: "${pauta.justificativa_viral || ""}"
${refVideo ? `- VÍDEO LONGO DO CANAL REFERENCIADO (OBRIGATÓRIO CITAR NO CTA): "${refVideo.title}" (ID: ${refVideo.youtube_video_id})` : ""}

=== CONTRATO JSON OBRIGATÓRIO ===
Retorne ESTRITAMENTE JSON válido:
{
  "titulo": "${pauta.titulo.replace(/"/g, '\\"')}",
  "duracao_estimada": "${isShort ? "45 a 55 segundos" : "12 a 16 minutos"}",
  "referenced_youtube_video_id": ${refVideo ? `"${refVideo.youtube_video_id}"` : "null"},
  "roteiro_markdown": "${
    isShort
      ? "Markdown limpo com: ## Gancho (00:00-00:04), ## Desenvolvimento Inédito (00:05-00:42), ## CTA para o Vídeo Longo (00:43-00:55)"
      : "Markdown completo estruturado em 4 blocos claros: ## Bloco 1: Gancho (00:00–00:45), ## Bloco 2: Contextualização, ## Bloco 3: Desenvolvimento (com subtópicos e quebras de ritmo), ## Bloco 4: Fechamento & CTA"
  }",
  "teleprompter_text": "Texto corrido pronto para leitura em voz alta no teleprompter, natural e sem marcações de Markdown ou colchetes técnicos.",
  "nota_liberdade_criativa": "Breve nota acolhedora lembrando que o criador tem total liberdade para adaptar falas ao seu ritmo natural."
}
REGRAS INEGOCIÁVEIS:
1. PROIBIDO incluir sugestões, texto ou design de thumbnail/capa.
2. ${isShort ? "O Short deve trazer conteúdo INÉDITO e terminar direcionando explicitamente o público para o vídeo longo referenciado." : "O vídeo longo deve ter profundidade, ritmo fluido e excelente retenção."}`;

  const res = await llmOrchestrator.generateStructuredJSON({
    agentName: "skill-3-roteiro-crossref",
    systemPrompt,
    userPrompt,
    schema: Skill3OutputSchema,
    preferredTier: "flash",
    condominoId: params.condominoId,
    editorialCycleId: pauta.cycle_id,
    inputSummary: `Skill3 Roteiro (${pauta.formato}): ${String(pauta.titulo).slice(0, 120)}`,
    forCreator: true,
    temperature: 0.72,
    maxOutputTokens: 8192,
  });

  const fullMarkdown = [
    `# ${res.data.titulo}`,
    `**Formato:** ${isShort ? "Short Inédito (< 60s)" : "Vídeo Longo (4 Blocos)"} | **Duração estimada:** ${res.data.duracao_estimada}`,
    refVideo ? `**Vídeo do Canal Referenciado:** ${refVideo.title} (\`${refVideo.youtube_video_id}\`)` : null,
    "",
    res.data.roteiro_markdown,
    "",
    "---",
    `> **Nota de Liberdade Criativa:** ${res.data.nota_liberdade_criativa}`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  await execute(
    `UPDATE pautas_v2
     SET roteiro_markdown = ?, teleprompter_text = ?, updated_at = ?
     WHERE id = ? AND condomino_id = ?`,
    [fullMarkdown, res.data.teleprompter_text, toMysqlDatetime(new Date()), params.pautaId, params.condominoId]
  );

  return {
    pautaId: params.pautaId,
    output: { ...res.data, roteiro_markdown: fullMarkdown },
    runId: res.runId,
    model: res.model,
  };
}

/**
 * Exporta o roteiro de `pautas_v2` em `.md`, `.txt` (teleprompter) ou `.docx`.
 */
export function buildPautaV2Export(
  pauta: {
    titulo: string;
    roteiro_markdown?: string | null;
    teleprompter_text?: string | null;
    sinopse?: string | null;
    gancho_inicial?: string | null;
    referenced_youtube_video_id?: string | null;
  },
  creatorName: string,
  format: "md" | "txt" | "docx"
): { content: Buffer | string; contentType: string; filename: string } {
  const safeSlug = String(pauta.titulo || "roteiro")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "roteiro";

  const markdown =
    pauta.roteiro_markdown ||
    `# ${pauta.titulo}\n\n## Sinopse\n${pauta.sinopse || ""}\n\n## Gancho Inicial\n${pauta.gancho_inicial || ""}`;
  const teleprompter = pauta.teleprompter_text || `${pauta.titulo}\n\n${pauta.gancho_inicial || ""}\n\n${pauta.sinopse || ""}`;

  if (format === "md") {
    return {
      content: markdown,
      contentType: "text/markdown; charset=utf-8",
      filename: `${safeSlug}.md`,
    };
  }

  if (format === "txt") {
    return {
      content: teleprompter,
      contentType: "text/plain; charset=utf-8",
      filename: `${safeSlug}-teleprompter.txt`,
    };
  }

  const docxBuffer = generateScriptDocxBuffer({
    titulo: pauta.titulo,
    conteudo_blocos_markdown: markdown,
    texto_teleprompter: teleprompter,
    shorts_spin_off: pauta.referenced_youtube_video_id
      ? `Vídeo referenciado no canal: https://youtube.com/watch?v=${pauta.referenced_youtube_video_id}`
      : "",
    criadorNome: creatorName,
  });

  return {
    content: docxBuffer,
    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    filename: `${safeSlug}.docx`,
  };
}
