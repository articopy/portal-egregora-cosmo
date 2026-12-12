import { execute, newId, query, queryOne, toBool, toMysqlDatetime } from "@/lib/db";
import { fetchEnrichedPlaylistVideos } from "@/lib/services/youtube";
import { generateSafeEmbedding } from "../dedup";
import { llmOrchestrator } from "../gemini-orchestrator";
import { CreatorDna, Skill1Output, Skill1OutputSchema } from "../schemas";
import { loadMergedCreatorDna, loadSkillPrompt } from "../vault-loader";

export interface SyncCatalogResult {
  condominoId: string;
  nomeComercial: string;
  playlistId: string;
  fetchedVideos: number;
  upsertedVideos: number;
  newlyEmbedded: number;
  totalCatalogVideos: number;
  longVideosCount: number;
  shortVideosCount: number;
}

/**
 * Sincroniza o catálogo do YouTube de 1 criador para `youtube_videos_catalog`
 * e gera embeddings apenas para vídeos novos ou ainda sem `embedding_json` (economia de tokens).
 */
export async function syncCreatorYoutubeCatalog(
  condominoId: string,
  maxNewEmbeddings = 40
): Promise<SyncCatalogResult> {
  const condomino = await queryOne<any>(
    `SELECT id, nome_comercial, youtube_id FROM condominos WHERE id = ? LIMIT 1`,
    [condominoId]
  );

  if (!condomino) {
    throw new Error("Condômino não encontrado.");
  }

  const playlistId = String(condomino.youtube_id || "").trim();
  if (!playlistId) {
    throw new Error(`O criador "${condomino.nome_comercial}" ainda não possui ID de playlist/canal YouTube cadastrado.`);
  }

  const videos = await fetchEnrichedPlaylistVideos(playlistId, 3);
  const nowSql = toMysqlDatetime(new Date());
  let upserted = 0;

  for (const v of videos) {
    const publishedSql = v.published_at ? toMysqlDatetime(new Date(v.published_at)) : null;
    await execute(
      `INSERT INTO youtube_videos_catalog
       (id, condomino_id, youtube_video_id, title, description, published_at, duration_seconds, is_short, views, likes, comments, synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         title = VALUES(title),
         description = VALUES(description),
         published_at = VALUES(published_at),
         duration_seconds = VALUES(duration_seconds),
         is_short = VALUES(is_short),
         views = VALUES(views),
         likes = VALUES(likes),
         comments = VALUES(comments),
         synced_at = VALUES(synced_at)`,
      [
        newId(),
        condominoId,
        v.youtube_video_id,
        v.title,
        v.description,
        publishedSql,
        v.duration_seconds,
        v.is_short ? 1 : 0,
        v.views,
        v.likes,
        v.comments,
        nowSql,
      ]
    );
    upserted++;
  }

  // Gera embeddings apenas para registros sem embedding_json (em lote limitado para não estourar timeout Hostinger)
  const missingEmb = await query<{ id: string; title: string; description: string | null }>(
    `SELECT id, title, description
     FROM youtube_videos_catalog
     WHERE condomino_id = ? AND (embedding_json IS NULL OR embedding_json = '')
     ORDER BY published_at DESC
     LIMIT ?`,
    [condominoId, maxNewEmbeddings]
  );

  let newlyEmbedded = 0;
  for (const row of missingEmb) {
    const textForEmb = `${row.title}\n${(row.description || "").slice(0, 600)}`.trim();
    const vec = await generateSafeEmbedding(textForEmb);
    if (vec) {
      await execute(
        `UPDATE youtube_videos_catalog SET embedding_json = ? WHERE id = ?`,
        [JSON.stringify(vec), row.id]
      );
      newlyEmbedded++;
    }
  }

  const counts = await queryOne<any>(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN is_short = 0 THEN 1 ELSE 0 END) AS longs,
       SUM(CASE WHEN is_short = 1 THEN 1 ELSE 0 END) AS shorts
     FROM youtube_videos_catalog
     WHERE condomino_id = ?`,
    [condominoId]
  );

  return {
    condominoId,
    nomeComercial: condomino.nome_comercial,
    playlistId,
    fetchedVideos: videos.length,
    upsertedVideos: upserted,
    newlyEmbedded,
    totalCatalogVideos: Number(counts?.total || 0),
    longVideosCount: Number(counts?.longs || 0),
    shortVideosCount: Number(counts?.shorts || 0),
  };
}

export interface Skill1ExecutionResult {
  output: Skill1Output;
  dna: CreatorDna;
  availableLongVideos: Array<{ youtube_video_id: string; title: string; views: number }>;
  runId: string;
  model: string;
}

/**
 * Executa a Skill 1 (Métricas YouTube & Anti-Duplicidade) sobre o catálogo já sincronizado no MySQL.
 */
export async function runSkill1MetricsDedup(params: {
  condominoId: string;
  competencia: string;
  editorialCycleId?: string | null;
}): Promise<Skill1ExecutionResult> {
  const condomino = await queryOne<any>(
    `SELECT id, nome_completo, nome_comercial, youtube_id, perfil_editorial
     FROM condominos WHERE id = ? LIMIT 1`,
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

  // Context Budgeting: envia os 40 vídeos mais relevantes enriquecidos com métricas privadas OAuth (quando sincronizadas)
  const catalogRows = await query<any>(
    `SELECT y.youtube_video_id, y.title, y.published_at, y.duration_seconds, y.is_short,
            y.views, y.likes, y.comments,
            a.estimated_minutes_watched, a.average_view_percentage, a.retention_30s_pct,
            a.impression_ctr_pct, a.subscribers_gained
     FROM youtube_videos_catalog y
     LEFT JOIN youtube_video_analytics a ON a.youtube_video_id = y.youtube_video_id
     WHERE y.condomino_id = ?
     ORDER BY y.published_at DESC, y.views DESC
     LIMIT 40`,
    [params.condominoId]
  );

  const recentPautas = await query<any>(
    `SELECT id, titulo, formato, status
     FROM pautas_v2
     WHERE condomino_id = ? AND status <> 'archived'
     ORDER BY created_at DESC
     LIMIT 30`,
    [params.condominoId]
  );

  const longVideos = catalogRows
    .filter((v) => !toBool(v.is_short))
    .map((v) => ({
      youtube_video_id: String(v.youtube_video_id),
      title: String(v.title),
      views: Number(v.views || 0),
    }));

  const fallbackLongList =
    longVideos.length > 0
      ? longVideos
      : catalogRows.map((v) => ({
          youtube_video_id: String(v.youtube_video_id),
          title: String(v.title),
          views: Number(v.views || 0),
        }));

  const systemPrompt = loadSkillPrompt(
    "skill-1-metricas-dedup",
    "Você é o Agente de Inteligência de Métricas YouTube e Anti-Duplicidade do Portal Egrégora (Cosmo Alma TV)."
  );

  const compactCatalogText =
    catalogRows.length > 0
      ? catalogRows
          .map((v) => {
            const extraMetrics = [
              v.estimated_minutes_watched ? `${(Number(v.estimated_minutes_watched) / 60).toFixed(1)}h watch` : null,
              v.average_view_percentage ? `ret ${Number(v.average_view_percentage).toFixed(0)}%` : null,
              v.retention_30s_pct ? `ret30s ${Number(v.retention_30s_pct).toFixed(0)}%` : null,
              v.impression_ctr_pct ? `CTR ${Number(v.impression_ctr_pct).toFixed(1)}%` : null,
            ]
              .filter(Boolean)
              .join(" | ");
            return `- [${v.youtube_video_id}] (${toBool(v.is_short) ? "SHORT" : "LONGO"} | ${v.duration_seconds}s | ${v.views} views | ${v.likes} likes${extraMetrics ? ` | ${extraMetrics}` : ""}) ${v.title}`;
          })
          .join("\n")
      : "(Nenhum vídeo sincronizado ainda no catálogo deste criador — use os pilares do DNA e marque referenced_youtube_video_id como 'CATALOGO_PENDENTE' apenas se não houver vídeos.)";

  const recentPautasText =
    recentPautas.length > 0
      ? recentPautas.map((p) => `- [${p.formato} | ${p.status}] ${p.titulo}`).join("\n")
      : "(Nenhuma pauta anterior registrada em pautas_v2.)";

  const userPrompt = `Analise o criador abaixo para a competência ${params.competencia} e retorne um relatório estratégico de oportunidades inéditas e referências cruzadas.

=== DNA EDITORIAL DO CRIADOR ===
- Programa: ${dna.nome_programa}
- Apresentador(a): ${dna.apresentador || condomino.nome_completo}
- Nicho: ${dna.nicho}
- Tom de Voz: ${dna.tom_de_voz}
- Público-Alvo: ${dna.publico_alvo}
- Pilares: ${dna.pilares.join(" | ")}
- Linhas Vermelhas (PROIBIDO): ${dna.linhas_vermelhas.join(" | ")}
${dna.notas_reunioes ? `\n=== NOTAS DE REUNIÕES & TENDÊNCIAS (OBSIDIAN) ===\n${dna.notas_reunioes}\n` : ""}

=== CATÁLOGO PUBLICADO NO YOUTUBE (${catalogRows.length} vídeos recentes) ===
${compactCatalogText}

=== PAUTAS RECENTES NO PORTAL ===
${recentPautasText}

=== CONTRATO JSON OBRIGATÓRIO ===
Retorne ESTRITAMENTE um objeto JSON válido com:
{
  "blocked_topics_or_angles": [
    { "topic": "Tema já saturado ou publicado", "reason": "Motivo objetivo da trava anti-repetição" }
  ],
  "long_form_opportunities": [
    { "theme_angle": "Ângulo inédito de alto Watch Time (gere entre 4 e 6 oportunidades)", "metric_rationale": "Por que tende a reter audiência e crescer o canal", "avoids_repetition_check": true }
  ],
  "shorts_reference_candidates": [
    {
      "referenced_youtube_video_id": "EXATO youtube_video_id da lista acima (ou CATALOGO_PENDENTE se lista vazia)",
      "referenced_video_title": "Título do vídeo longo referenciado",
      "fresh_angle_idea": "Ângulo inédito de Short (<60s) que puxa tráfego para esse vídeo longo",
      "target_week": 1
    }
  ],
  "channel_health_summary": "Resumo objetivo em 2-3 frases sobre o momento da playlist e foco do mês."
}
IMPORTANTE: forneça pelo menos 4 itens em long_form_opportunities e até 12 candidatos variados em shorts_reference_candidates distribuídos nas semanas 1 a 4. NUNCA mencione ou sugira thumbnails.`;

  const res = await llmOrchestrator.generateStructuredJSON({
    agentName: "skill-1-metricas-dedup",
    systemPrompt,
    userPrompt,
    schema: Skill1OutputSchema,
    preferredTier: "flash",
    condominoId: params.condominoId,
    editorialCycleId: params.editorialCycleId || null,
    inputSummary: `Skill1 ${dna.nome_programa} (${params.competencia}) — ${catalogRows.length} vídeos no catálogo`,
    forCreator: false,
    temperature: 0.5,
  });

  return {
    output: res.data,
    dna,
    availableLongVideos: fallbackLongList.slice(0, 25),
    runId: res.runId,
    model: res.model,
  };
}
