import { execute, newId, query, queryOne, toBool, toMysqlDatetime } from "@/lib/db";
import { checkSemanticDuplicity, SIMILARITY_BLOCK_THRESHOLD } from "../dedup";
import { llmOrchestrator } from "../gemini-orchestrator";
import {
  CreatorDna,
  Skill1Output,
  Skill2GenerateGridOutput,
  Skill2GenerateGridOutputSchema,
  Skill2ReviewPitchOutput,
  Skill2ReviewPitchOutputSchema,
} from "../schemas";
import { loadMergedCreatorDna, loadSkillPrompt } from "../vault-loader";

export interface GeneratedCycleResult {
  cycleId: string;
  competencia: string;
  condominoId: string;
  totalPautas: number;
  longCount: number;
  shortCount: number;
  flaggedForReviewCount: number;
  dnaCompliance: Skill2GenerateGridOutput["dna_compliance"];
  runId: string;
  model: string;
}

/**
 * Executa a Skill 2 em modo `generate_monthly_slate`:
 * Gera exatamente 4 Vídeos Longos + 12 Shorts inéditos, valida anti-duplicidade semântica (>= 0.75)
 * e persiste o ciclo + pautas em `editorial_cycles` e `pautas_v2`.
 */
export async function runSkill2GenerateMonthlyGrid(params: {
  condominoId: string;
  competencia: string;
  createdByEmail: string;
  dna: CreatorDna;
  skill1Report: Skill1Output;
  availableLongVideos: Array<{ youtube_video_id: string; title: string; views: number }>;
}): Promise<GeneratedCycleResult> {
  const nowSql = toMysqlDatetime(new Date());

  // Cria ou reutiliza ciclo da competência para o criador
  let existingCycle = await queryOne<any>(
    `SELECT id, status FROM editorial_cycles WHERE condomino_id = ? AND competencia = ? LIMIT 1`,
    [params.condominoId, params.competencia]
  );

  let cycleId: string;
  if (existingCycle) {
    cycleId = existingCycle.id;
    // Arquiva rascunhos antigos não gravados ao regenerar ciclo
    await execute(
      `UPDATE pautas_v2 SET status = 'archived', updated_at = ?
       WHERE cycle_id = ? AND status IN ('ai_draft', 'production_review')`,
      [nowSql, cycleId]
    );
    await execute(
      `UPDATE editorial_cycles SET status = 'in_review', updated_at = ? WHERE id = ?`,
      [nowSql, cycleId]
    );
  } else {
    cycleId = newId();
    await execute(
      `INSERT INTO editorial_cycles (id, condomino_id, competencia, status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, 'draft', ?, ?, ?)`,
      [cycleId, params.condominoId, params.competencia, params.createdByEmail, nowSql, nowSql]
    );
  }

  const systemPrompt = loadSkillPrompt(
    "skill-2-curadoria-triagem",
    "Você é o Agente de Curadoria Editorial e Governança de DNA do Portal Egrégora (Cosmo Alma TV)."
  );

  const validVideoIds = new Set(params.availableLongVideos.map((v) => v.youtube_video_id));
  const longCatalogText =
    params.availableLongVideos.length > 0
      ? params.availableLongVideos
          .slice(0, 20)
          .map((v) => `- ID: "${v.youtube_video_id}" | Título: "${v.title}" (${v.views} views)`)
          .join("\n")
      : `- ID: "CATALOGO_PENDENTE" | Título: "Vídeo Principal da Playlist ${params.dna.nome_programa}"`;

  const userPrompt = `MODO: generate_monthly_slate
Competência: ${params.competencia}

=== DNA EDITORIAL DO CRIADOR ===
- Programa: ${params.dna.nome_programa}
- Apresentador(a): ${params.dna.apresentador || ""}
- Nicho: ${params.dna.nicho}
- Tom de Voz: ${params.dna.tom_de_voz}
- Público-Alvo: ${params.dna.publico_alvo}
- Pilares: ${params.dna.pilares.join(" | ")}
- Linhas Vermelhas (PROIBIDO VIOLAR): ${params.dna.linhas_vermelhas.join(" | ")}
${params.dna.notas_reunioes ? `\n=== NOTAS DE REUNIÕES & TENDÊNCIAS ===\n${params.dna.notas_reunioes}\n` : ""}

=== RELATÓRIO DA SKILL 1 (MÉTRICAS & ANTI-DUPLICIDADE) ===
Resumo do canal: ${params.skill1Report.channel_health_summary}
Temas BLOQUEADOS (NÃO REPETIR):
${params.skill1Report.blocked_topics_or_angles.map((b) => `- ${b.topic} (${b.reason})`).join("\n") || "- Nenhum bloqueio extra"}

Oportunidades de Vídeos Longos:
${params.skill1Report.long_form_opportunities.map((o, i) => `${i + 1}. ${o.theme_angle} — ${o.metric_rationale}`).join("\n")}

=== VÍDEOS LONGOS DISPONÍVEIS PARA REFERÊNCIA CRUZADA NOS SHORTS ===
${longCatalogText}

=== CONTRATO JSON OBRIGATÓRIO (EXATAMENTE 4 LONGOS + 12 SHORTS) ===
Retorne ESTRITAMENTE JSON válido:
{
  "dna_compliance": { "passed": true, "notes": "Explicação curta de aderência ao DNA e linhas vermelhas" },
  "long_form_pautas": [
    // EXATAMENTE 4 itens: semana 1, semana 2, semana 3, semana 4
    {
      "semana": 1,
      "titulo": "Título principal magnético",
      "titulos_alternativos": [
        { "tipo": "SEO Semântico", "titulo": "..." },
        { "tipo": "Hype / Curiosidade", "titulo": "..." },
        { "tipo": "Busca Direta", "titulo": "..." }
      ],
      "sinopse": "Resumo de 2-3 frases com a promessa central do episódio",
      "gancho_inicial": "Texto exato do gancho dos primeiros 30s (Framework 3A)",
      "justificativa_viral": "Por que prende audiência e impulsiona Watch Time"
    }
  ],
  "shorts_pautas": [
    // EXATAMENTE 12 itens: 3 na semana 1, 3 na semana 2, 3 na semana 3, 3 na semana 4
    {
      "semana": 1,
      "titulo": "Título do Short inédito (<60s)",
      "titulos_alternativos": [
        { "tipo": "SEO Semântico", "titulo": "..." },
        { "tipo": "Hype / Curiosidade", "titulo": "..." },
        { "tipo": "Busca Direta", "titulo": "..." }
      ],
      "sinopse": "Ideia inédita (não é recorte frio) que cria curiosidade complementar ao vídeo longo",
      "gancho_inicial": "Frase de impacto dos primeiros 3 segundos",
      "justificativa_viral": "Por que gera retenção e cliques para o vídeo longo",
      "referenced_youtube_video_id": "EXATO ID de um vídeo longo da lista acima",
      "cta_para_video_longo": "Chamada natural convidando a assistir o vídeo completo referenciado"
    }
  ]
}
REGRAS INEGOCIÁVEIS:
1. EXATAMENTE 4 itens em long_form_pautas (semanas 1, 2, 3, 4) e EXATAMENTE 12 itens em shorts_pautas (3 por semana).
2. TODOS os Shorts devem ter referenced_youtube_video_id preenchido com um ID real da lista acima.
3. PROIBIDO mencionar, sugerir ou gerar texto/design de thumbnail ou capa.`;

  const res = await llmOrchestrator.generateStructuredJSON({
    agentName: "skill-2-curadoria-grade",
    systemPrompt,
    userPrompt,
    schema: Skill2GenerateGridOutputSchema,
    preferredTier: "pro",
    condominoId: params.condominoId,
    editorialCycleId: cycleId,
    inputSummary: `Skill2 Grade Mensal ${params.dna.nome_programa} (${params.competencia})`,
    forCreator: true,
    temperature: 0.7,
    maxOutputTokens: 12000,
  });

  const grid = res.data;
  const fallbackRefId = params.availableLongVideos[0]?.youtube_video_id || "CATALOGO_PENDENTE";
  const batchVectors: Array<{ id: string; title: string; embedding: number[] | null }> = [];
  let flaggedForReviewCount = 0;

  // Persiste os 4 Vídeos Longos
  for (let idx = 0; idx < grid.long_form_pautas.length; idx++) {
    const item = grid.long_form_pautas[idx];
    const pautaId = newId();
    const dedup = await checkSemanticDuplicity({
      condominoId: params.condominoId,
      candidateText: `${item.titulo}\n${item.sinopse}`,
      extraExistingVectors: batchVectors,
    });

    if (dedup.embedding) {
      batchVectors.push({ id: pautaId, title: item.titulo, embedding: dedup.embedding });
    }

    const status = dedup.isDuplicate ? "production_review" : "ai_draft";
    if (dedup.isDuplicate) flaggedForReviewCount++;

    const copilotFeedback = dedup.isDuplicate
      ? {
          alerta_duplicidade: true,
          similarity_score: dedup.maxSimilarity,
          closest_match: dedup.closestMatch,
          nota: `Similaridade semântica de ${Math.round(dedup.maxSimilarity * 100)}% detectada. Revisar ângulo antes de liberar ao criador.`,
        }
      : { alerta_duplicidade: false, method: dedup.method };

    await execute(
      `INSERT INTO pautas_v2
       (id, cycle_id, condomino_id, formato, semana, titulo, titulos_alternativos_json, sinopse,
        gancho_inicial, justificativa_viral, referenced_youtube_video_id, similarity_score,
        embedding_json, status, copilot_feedback_json, created_at, updated_at)
       VALUES (?, ?, ?, 'long_4_month', ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
      [
        pautaId,
        cycleId,
        params.condominoId,
        item.semana || idx + 1,
        item.titulo.slice(0, 500),
        JSON.stringify(item.titulos_alternativos),
        item.sinopse,
        item.gancho_inicial,
        item.justificativa_viral,
        dedup.maxSimilarity,
        dedup.embedding ? JSON.stringify(dedup.embedding) : null,
        status,
        JSON.stringify(copilotFeedback),
        nowSql,
        nowSql,
      ]
    );
  }

  // Persiste os 12 Shorts Inéditos
  for (let idx = 0; idx < grid.shorts_pautas.length; idx++) {
    const item = grid.shorts_pautas[idx];
    const pautaId = newId();
    const validRefId =
      validVideoIds.size > 0 && validVideoIds.has(item.referenced_youtube_video_id)
        ? item.referenced_youtube_video_id
        : params.availableLongVideos[idx % Math.max(1, params.availableLongVideos.length)]?.youtube_video_id ||
          fallbackRefId;

    const dedup = await checkSemanticDuplicity({
      condominoId: params.condominoId,
      candidateText: `${item.titulo}\n${item.sinopse}`,
      extraExistingVectors: batchVectors,
    });

    if (dedup.embedding) {
      batchVectors.push({ id: pautaId, title: item.titulo, embedding: dedup.embedding });
    }

    const status = dedup.isDuplicate ? "production_review" : "ai_draft";
    if (dedup.isDuplicate) flaggedForReviewCount++;

    const copilotFeedback = {
      alerta_duplicidade: dedup.isDuplicate,
      similarity_score: dedup.maxSimilarity,
      closest_match: dedup.closestMatch,
      cta_para_video_longo: item.cta_para_video_longo,
      method: dedup.method,
    };

    await execute(
      `INSERT INTO pautas_v2
       (id, cycle_id, condomino_id, formato, semana, titulo, titulos_alternativos_json, sinopse,
        gancho_inicial, justificativa_viral, referenced_youtube_video_id, similarity_score,
        embedding_json, status, copilot_feedback_json, created_at, updated_at)
       VALUES (?, ?, ?, 'short_12_month', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        pautaId,
        cycleId,
        params.condominoId,
        item.semana || Math.floor(idx / 3) + 1,
        item.titulo.slice(0, 500),
        JSON.stringify(item.titulos_alternativos || []),
        `${item.sinopse}\n\nCTA sugerido: ${item.cta_para_video_longo}`,
        item.gancho_inicial,
        item.justificativa_viral,
        validRefId,
        dedup.maxSimilarity,
        dedup.embedding ? JSON.stringify(dedup.embedding) : null,
        status,
        JSON.stringify(copilotFeedback),
        nowSql,
        nowSql,
      ]
    );
  }

  await execute(
    `UPDATE editorial_cycles SET status = 'in_review', updated_at = ? WHERE id = ?`,
    [nowSql, cycleId]
  );

  return {
    cycleId,
    competencia: params.competencia,
    condominoId: params.condominoId,
    totalPautas: grid.long_form_pautas.length + grid.shorts_pautas.length,
    longCount: grid.long_form_pautas.length,
    shortCount: grid.shorts_pautas.length,
    flaggedForReviewCount,
    dnaCompliance: grid.dna_compliance,
    runId: res.runId,
    model: res.model,
  };
}

export interface CopilotPitchResult {
  pautaId: string;
  cycleId: string;
  status: "approved" | "production_review";
  viaRapida: boolean;
  similarityScore: number;
  closestMatch: { source: string; id: string; title: string; similarity: number } | null;
  copilot: Skill2ReviewPitchOutput;
  runId: string;
  model: string;
}

/**
 * Executa a Skill 2 em modo Copiloto (`review_creator_pitch`) para ideia original ou edição do criador:
 * - Via Rápida: se não violar linhas vermelhas E similaridade < 0.75 → `approved` (notifica Produção).
 * - Via de Ajuste: se similaridade >= 0.75 OU risco de linha vermelha → `production_review`.
 */
export async function runSkill2CopilotPitch(params: {
  condominoId: string;
  competencia: string;
  formato: "long_4_month" | "short_12_month";
  semana: number;
  tituloProposto: string;
  ideiaOuSinopse: string;
  referencedYoutubeVideoId?: string | null;
  pautaIdToUpdate?: string | null;
  actorEmail: string;
}): Promise<CopilotPitchResult> {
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

  // Garante ciclo na competência
  let cycle = await queryOne<any>(
    `SELECT id FROM editorial_cycles WHERE condomino_id = ? AND competencia = ? LIMIT 1`,
    [params.condominoId, params.competencia]
  );
  const nowSql = toMysqlDatetime(new Date());
  let cycleId: string;
  if (cycle) {
    cycleId = cycle.id;
  } else {
    cycleId = newId();
    await execute(
      `INSERT INTO editorial_cycles (id, condomino_id, competencia, status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, 'published_to_creator', ?, ?, ?)`,
      [cycleId, params.condominoId, params.competencia, params.actorEmail, nowSql, nowSql]
    );
  }

  const catalogLongs = await query<any>(
    `SELECT youtube_video_id, title, views FROM youtube_videos_catalog
     WHERE condomino_id = ? AND is_short = 0
     ORDER BY views DESC, published_at DESC LIMIT 20`,
    [params.condominoId]
  );

  // Checagem anti-duplicidade semântica em Node.js
  const dedup = await checkSemanticDuplicity({
    condominoId: params.condominoId,
    candidateText: `${params.tituloProposto}\n${params.ideiaOuSinopse}`,
    excludePautaId: params.pautaIdToUpdate || null,
  });

  const systemPrompt = loadSkillPrompt(
    "skill-2-curadoria-triagem",
    "Você é o Copiloto Editorial da Cosmo Alma TV. Ajude o criador a potencializar sua ideia respeitando seu DNA e linhas vermelhas."
  );

  const longVideosList =
    catalogLongs.length > 0
      ? catalogLongs.map((v) => `- ID: "${v.youtube_video_id}" | "${v.title}" (${v.views} views)`).join("\n")
      : "(Catálogo ainda não sincronizado)";

  const userPrompt = `MODO: review_creator_pitch (Copiloto de Ideia Original do Criador)

=== DNA DO CRIADOR ===
- Programa: ${dna.nome_programa}
- Nicho: ${dna.nicho}
- Tom de Voz: ${dna.tom_de_voz}
- Pilares: ${dna.pilares.join(" | ")}
- Linhas Vermelhas (RIGOROSO): ${dna.linhas_vermelhas.join(" | ")}

=== IDEIA ENVIADA PELO CRIADOR ===
- Formato: ${params.formato === "short_12_month" ? "Short Inédito (<60s)" : "Vídeo Longo"}
- Título proposto: "${params.tituloProposto}"
- Ideia / Sinopse: "${params.ideiaOuSinopse}"
- Vídeo longo referenciado escolhido: ${params.referencedYoutubeVideoId || "Nenhum informado"}

=== RESULTADO DA CHECAGEM ANTI-DUPLICIDADE ===
- Maior similaridade encontrada: ${(dedup.maxSimilarity * 100).toFixed(1)}% (Limite de bloqueio: ${SIMILARITY_BLOCK_THRESHOLD * 100}%)
- Item mais próximo: ${dedup.closestMatch ? `"${dedup.closestMatch.title}" (${dedup.closestMatch.source})` : "Nenhum conflito"}

=== VÍDEOS LONGOS DO CATÁLOGO (para referência cruzada em Shorts) ===
${longVideosList}

=== CONTRATO JSON OBRIGATÓRIO ===
Retorne ESTRITAMENTE JSON válido:
{
  "violates_red_lines": false,
  "red_line_reason": null,
  "dna_compliance": { "passed": true, "notes": "Feedback acolhedor e objetivo sobre aderência ao DNA" },
  "titulo_recomendado": "Título principal lapidado preservando a ideia do criador",
  "titulos_alternativos": [
    { "tipo": "SEO Semântico", "titulo": "..." },
    { "tipo": "Hype / Curiosidade", "titulo": "..." },
    { "tipo": "Busca Direta", "titulo": "..." }
  ],
  "sinopse_aprimorada": "Sinopse clara e magnética preservando a autoria do criador",
  "gancho_inicial": "Gancho pronto para abertura",
  "justificativa_viral": "Por que esse recorte gera curiosidade e retenção",
  "referenced_youtube_video_id": ${params.formato === "short_12_month" ? '"EXATO ID de um vídeo longo acima (obrigatório para Short)"' : "null"},
  "sugestoes_melhoria": [
    { "campo": "Gancho / Ângulo / CTA", "sugestao": "Melhoria prática", "motivo": "Razão estratégica" }
  ]
}
REGRAS:
1. Só marque violates_red_lines = true se houver violação real e objetiva das linhas vermelhas.
2. NUNCA mencione, sugira ou gere texto/arte de thumbnail ou capa.`;

  const res = await llmOrchestrator.generateStructuredJSON({
    agentName: "skill-2-copiloto-pitch",
    systemPrompt,
    userPrompt,
    schema: Skill2ReviewPitchOutputSchema,
    preferredTier: "flash",
    condominoId: params.condominoId,
    editorialCycleId: cycleId,
    inputSummary: `Copiloto Pitch (${params.formato}): ${params.tituloProposto.slice(0, 120)}`,
    forCreator: true,
    temperature: 0.65,
  });

  const copilot = res.data;

  // Regra Via Rápida vs Via de Ajuste
  const viaRapida = !copilot.violates_red_lines && !dedup.isDuplicate;
  const finalStatus: "approved" | "production_review" = viaRapida ? "approved" : "production_review";

  // Garante vídeo referenciado em Shorts
  let finalRefId = params.referencedYoutubeVideoId || copilot.referenced_youtube_video_id || null;
  if (params.formato === "short_12_month" && !finalRefId) {
    finalRefId = catalogLongs[0]?.youtube_video_id || "CATALOGO_PENDENTE";
  }

  const feedbackRecord = {
    via_rapida: viaRapida,
    violates_red_lines: copilot.violates_red_lines,
    red_line_reason: copilot.red_line_reason,
    dna_compliance: copilot.dna_compliance,
    sugestoes_melhoria: copilot.sugestoes_melhoria,
    closest_match: dedup.closestMatch,
    similarity_score: dedup.maxSimilarity,
    dedup_method: dedup.method,
    titulo_original_criador: params.tituloProposto,
  };

  let pautaId = params.pautaIdToUpdate || "";
  if (pautaId) {
    await execute(
      `UPDATE pautas_v2
       SET titulo = ?, titulos_alternativos_json = ?, sinopse = ?, gancho_inicial = ?,
           justificativa_viral = ?, referenced_youtube_video_id = ?, similarity_score = ?,
           embedding_json = ?, status = ?, copilot_feedback_json = ?, updated_at = ?
       WHERE id = ? AND condomino_id = ?`,
      [
        copilot.titulo_recomendado.slice(0, 500),
        JSON.stringify(copilot.titulos_alternativos),
        copilot.sinopse_aprimorada,
        copilot.gancho_inicial,
        copilot.justificativa_viral,
        finalRefId,
        dedup.maxSimilarity,
        dedup.embedding ? JSON.stringify(dedup.embedding) : null,
        finalStatus,
        JSON.stringify(feedbackRecord),
        nowSql,
        pautaId,
        params.condominoId,
      ]
    );
  } else {
    pautaId = newId();
    await execute(
      `INSERT INTO pautas_v2
       (id, cycle_id, condomino_id, formato, semana, titulo, titulos_alternativos_json, sinopse,
        gancho_inicial, justificativa_viral, referenced_youtube_video_id, similarity_score,
        embedding_json, status, copilot_feedback_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        pautaId,
        cycleId,
        params.condominoId,
        params.formato,
        Math.max(1, Math.min(4, params.semana || 1)),
        copilot.titulo_recomendado.slice(0, 500),
        JSON.stringify(copilot.titulos_alternativos),
        copilot.sinopse_aprimorada,
        copilot.gancho_inicial,
        copilot.justificativa_viral,
        finalRefId,
        dedup.maxSimilarity,
        dedup.embedding ? JSON.stringify(dedup.embedding) : null,
        finalStatus,
        JSON.stringify(feedbackRecord),
        nowSql,
        nowSql,
      ]
    );
  }

  // Registra em system_logs para ciência da Produção na Via Rápida ou alerta de revisão
  await execute(
    `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
     VALUES (?, 'PAUTAS_V2', ?, ?, ?)`,
    [
      newId(),
      viaRapida
        ? `[Via Rápida] Criador "${condomino.nome_comercial}" aprovou ideia autoral "${copilot.titulo_recomendado}" (similaridade ${(dedup.maxSimilarity * 100).toFixed(0)}%).`
        : `[Revisão Produção] Ideia de "${condomino.nome_comercial}" ("${params.tituloProposto}") encaminhada para revisão (similaridade ${(dedup.maxSimilarity * 100).toFixed(0)}%, linha vermelha: ${copilot.violates_red_lines ? "sim" : "não"}).`,
      params.actorEmail,
      nowSql,
    ]
  ).catch(() => {});

  return {
    pautaId,
    cycleId,
    status: finalStatus,
    viaRapida,
    similarityScore: dedup.maxSimilarity,
    closestMatch: dedup.closestMatch,
    copilot,
    runId: res.runId,
    model: res.model,
  };
}
