import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { execute, queryOne, toMysqlDatetime } from "@/lib/db";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  fetchEnrichedPlaylistVideos,
  resolveYoutubeReferenceChannel,
} from "@/lib/services/youtube";
import { llmOrchestrator } from "@/lib/agents/gemini-orchestrator";
import { loadMergedCreatorDna } from "@/lib/agents/vault-loader";
import { rankOutliers, RawChannelVideo } from "@/lib/youtube-tools";

const MAX_REFERENCE_CHANNELS = 5;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas

const AdaptedOutlierSchema = z.object({
  titulo: z.string().min(6).max(160),
  sinopse: z.string().min(20).max(1200),
  gancho_inicial: z.string().min(10).max(400),
  angulo_editorial: z.string().min(8).max(300),
});

let outlierCacheTableReady = false;
async function ensureOutlierCacheTable() {
  if (outlierCacheTableReady) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS \`youtube_outlier_cache\` (
      \`channel_key\` VARCHAR(160) NOT NULL,
      \`channel_id\` VARCHAR(128) NOT NULL,
      \`channel_title\` VARCHAR(255) NOT NULL,
      \`uploads_playlist_id\` VARCHAR(128) NOT NULL,
      \`videos_json\` LONGTEXT NOT NULL,
      \`videos_count\` INT NOT NULL DEFAULT 0,
      \`fetched_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`channel_key\`),
      KEY \`idx_outlier_cache_fetched\` (\`fetched_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  outlierCacheTableReady = true;
}

function getConfigKey(condominoId?: string | null): string {
  return condominoId && condominoId.trim()
    ? `outlier_channels:${condominoId.trim()}`
    : "outlier_channels:global";
}

async function readSavedChannels(condominoId?: string | null): Promise<{
  channels: string[];
  scope: "creator" | "global";
}> {
  if (condominoId) {
    const creatorRow = await queryOne<{ value: string }>(
      `SELECT \`value\` FROM portal_configs WHERE \`key\` = ? LIMIT 1`,
      [getConfigKey(condominoId)]
    );
    if (creatorRow?.value) {
      try {
        const parsed = JSON.parse(creatorRow.value);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return {
            channels: parsed.map((s) => String(s).trim()).filter(Boolean).slice(0, MAX_REFERENCE_CHANNELS),
            scope: "creator",
          };
        }
      } catch {
        // fallback para global
      }
    }
  }

  const globalRow = await queryOne<{ value: string }>(
    `SELECT \`value\` FROM portal_configs WHERE \`key\` = 'outlier_channels:global' LIMIT 1`
  );
  if (globalRow?.value) {
    try {
      const parsed = JSON.parse(globalRow.value);
      if (Array.isArray(parsed)) {
        return {
          channels: parsed.map((s) => String(s).trim()).filter(Boolean).slice(0, MAX_REFERENCE_CHANNELS),
          scope: "global",
        };
      }
    } catch {
      // ignore
    }
  }

  return { channels: [], scope: condominoId ? "creator" : "global" };
}

/**
 * GET /api/admin/pautas-v2/outliers?condominoId=...
 * Retorna os canais de referência salvos (por criador, com fallback global).
 */
export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const url = new URL(request.url);
    const condominoId = url.searchParams.get("condominoId")?.trim() || null;
    const saved = await readSavedChannels(condominoId);
    return NextResponse.json({
      status: "ok",
      channels: saved.channels,
      scope: saved.scope,
      maxChannels: MAX_REFERENCE_CHANNELS,
    });
  } catch (err: any) {
    console.error("[GET /api/admin/pautas-v2/outliers]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao carregar canais de referência." },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/admin/pautas-v2/outliers
 * Salva até 5 canais de referência (@handle, URL ou ID) para um criador ou para o canal global.
 */
export async function PUT(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const condominoId = body?.condominoId ? String(body.condominoId).trim() : null;
    const scopeGlobal = Boolean(body?.global);
    const rawList = Array.isArray(body?.channels) ? body.channels : [];
    const cleaned = Array.from(
      new Set(
        rawList
          .map((item: any) => String(item || "").trim())
          .filter((s: string) => s.length >= 2 && s.length <= 200)
      )
    ).slice(0, MAX_REFERENCE_CHANNELS);

    const key = scopeGlobal ? "outlier_channels:global" : getConfigKey(condominoId);
    await execute(
      `INSERT INTO portal_configs (\`key\`, \`value\`, updated_at)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`), updated_at = VALUES(updated_at)`,
      [key, JSON.stringify(cleaned), toMysqlDatetime(new Date())]
    );

    return NextResponse.json({
      status: "ok",
      key,
      channels: cleaned,
    });
  } catch (err: any) {
    console.error("[PUT /api/admin/pautas-v2/outliers]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao salvar canais de referência." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/pautas-v2/outliers
 * - action="scan": varre até 5 canais públicos de referência (com cache 24h no MySQL),
 *   calcula múltiplo sobre a mediana de cada canal e retorna outliers ranqueados.
 * - action="adapt": traduz 1 outlier escolhido em rascunho autoral no DNA do criador.
 */
export async function POST(request: Request) {
  const { error, user } = await requireAdmin(request);
  if (error) return error;

  const rlKey = `admin-outliers:${user?.email || getClientIp(request)}`;
  if (!rateLimit(rlKey, 15, 60_000)) {
    return NextResponse.json(
      { detail: "Muitas consultas ao Radar de Outliers seguidas. Aguarde 1 minuto." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const action = body?.action === "adapt" ? "adapt" : "scan";

    // =========================================================================
    // MODO ADAPT: Transforma um outlier de referência em rascunho no DNA do criador
    // =========================================================================
    if (action === "adapt") {
      const condominoId = String(body?.condominoId || "").trim();
      const outlierTitle = String(body?.outlierTitle || "").trim();
      const outlierChannel = String(body?.outlierChannel || "").trim();
      const outlierFormula = String(body?.outlierFormula || "").trim();
      const outlierMultiple = Number(body?.outlierMultiple || 0);
      const formato = body?.formato === "short_12_month" ? "short_12_month" : "long_4_month";

      if (!condominoId || !outlierTitle) {
        return NextResponse.json(
          { detail: "condominoId e outlierTitle são obrigatórios para adaptar." },
          { status: 400 }
        );
      }

      const condomino = await queryOne<any>(
        `SELECT id, nome_completo, nome_comercial, perfil_editorial FROM condominos WHERE id = ? LIMIT 1`,
        [condominoId]
      );
      if (!condomino) {
        return NextResponse.json({ detail: "Condômino não encontrado." }, { status: 404 });
      }

      const dna = loadMergedCreatorDna({
        condominoId: condomino.id,
        nomeComercial: condomino.nome_comercial,
        nomeCompleto: condomino.nome_completo,
        dbPerfilEditorial: condomino.perfil_editorial,
      });

      const res = await llmOrchestrator.generateStructuredJSON({
        agentName: "radar-outliers-adapt",
        systemPrompt:
          "Você é o Estrategista Editorial da Cosmo Alma TV. Recebe um vídeo outlier do mercado (referência estrutural de demanda) e cria uma PAUTA 100% ORIGINAL E AUTORAL na voz e nas regras do criador — NUNCA copie o título literal nem infrinja linhas vermelhas. PROIBIDO mencionar thumbnails.",
        userPrompt: `=== DNA EDITORIAL DO CRIADOR ===
- Programa: ${dna.nome_programa}
- Apresentador(a): ${dna.apresentador || condomino.nome_completo}
- Nicho: ${dna.nicho}
- Tom de Voz: ${dna.tom_de_voz}
- Público-Alvo: ${dna.publico_alvo}
- Pilares: ${dna.pilares.join(" | ")}
- Linhas Vermelhas (PROIBIDO): ${dna.linhas_vermelhas.join(" | ")}

=== SINAL EXTERNO (OUTLIER DE REFERÊNCIA) ===
- Título de referência: "${outlierTitle}"
- Canal de referência: ${outlierChannel || "Nicho"}
- Performance relativa: ${outlierMultiple ? `${outlierMultiple}x acima da mediana do canal` : "Outlier"}
- Padrão estrutural detectado: ${outlierFormula || "N/A"}
- Formato desejado na Cosmo Alma TV: ${formato === "short_12_month" ? "Short Inédito (<60s)" : "Vídeo Longo (Watch Time)"}

=== CONTRATO JSON OBRIGATÓRIO ===
Retorne ESTRITAMENTE JSON válido:
{
  "titulo": "Título autoral (<70 chars) adaptado ao nicho e voz do criador, sem plágio",
  "sinopse": "Sinopse clara de 2 a 3 frases explicando a promessa e o recorte único deste episódio",
  "gancho_inicial": "Frase exata de abertura (12 a 24 palavras, falando direto com 'você')",
  "angulo_editorial": "1 frase explicando qual dor/curiosidade do outlier foi aproveitada com a identidade do programa"
}`,
        schema: AdaptedOutlierSchema,
        preferredTier: "flash",
        condominoId,
        inputSummary: `Adaptar Outlier (${outlierMultiple}x) p/ ${dna.nome_programa}`,
        forCreator: true,
        temperature: 0.75,
        maxOutputTokens: 1600,
      });

      return NextResponse.json({
        status: "ok",
        adapted: res.data,
        model: res.model,
        runId: res.runId,
      });
    }

    // =========================================================================
    // MODO SCAN: Coleta até 5 canais (cache 24h) + cálculo determinístico de outliers
    // =========================================================================
    await ensureOutlierCacheTable();

    const condominoId = body?.condominoId ? String(body.condominoId).trim() : null;
    const minMultiple = Math.max(1.2, Math.min(10, Number(body?.minMultiple) || 2.0));
    const includeShorts = Boolean(body?.includeShorts);
    const forceRefresh = Boolean(body?.forceRefresh);

    let channelInputs: string[] = Array.isArray(body?.channels)
      ? body.channels
          .map((s: any) => String(s || "").trim())
          .filter(Boolean)
          .slice(0, MAX_REFERENCE_CHANNELS)
      : [];

    if (channelInputs.length === 0) {
      const saved = await readSavedChannels(condominoId);
      channelInputs = saved.channels;
    }

    if (channelInputs.length === 0) {
      return NextResponse.json(
        {
          detail:
            "Adicione pelo menos 1 canal de referência (@handle, URL do YouTube ou ID UC...) antes de escanear.",
        },
        { status: 400 }
      );
    }

    const allVideos: RawChannelVideo[] = [];
    const channelReports: Array<{
      input: string;
      channelTitle: string;
      videosCount: number;
      fromCache: boolean;
      error?: string;
    }> = [];

    const now = Date.now();
    const nowSql = toMysqlDatetime(new Date(now));

    const results = await Promise.allSettled(
      channelInputs.map(async (input) => {
        const resolved = await resolveYoutubeReferenceChannel(input);

        // Verifica cache 24h no MySQL
        if (!forceRefresh) {
          const cached = await queryOne<any>(
            `SELECT channel_id, channel_title, videos_json, fetched_at
             FROM youtube_outlier_cache
             WHERE channel_key = ? LIMIT 1`,
            [resolved.channelKey]
          );
          if (cached?.fetched_at) {
            const ageMs = now - new Date(cached.fetched_at).getTime();
            if (ageMs < CACHE_TTL_MS && cached.videos_json) {
              const parsedVideos = JSON.parse(cached.videos_json) as RawChannelVideo[];
              return {
                input,
                channelTitle: cached.channel_title || resolved.channelTitle,
                videos: parsedVideos,
                fromCache: true,
              };
            }
          }
        }

        // Busca 1 página (até 50 vídeos) via YouTube Data API v3 (apenas ~2 unidades de quota)
        const enriched = await fetchEnrichedPlaylistVideos(resolved.uploadsPlaylistId, 1);
        const mapped: RawChannelVideo[] = enriched.map((v) => ({
          youtube_video_id: v.youtube_video_id,
          channel_id: resolved.channelId,
          channel_title: resolved.channelTitle,
          title: v.title,
          views: v.views,
          likes: v.likes,
          comments: v.comments,
          duration_seconds: v.duration_seconds,
          is_short: v.is_short,
          published_at: v.published_at,
          url: `https://www.youtube.com/watch?v=${v.youtube_video_id}`,
        }));

        await execute(
          `INSERT INTO youtube_outlier_cache
           (channel_key, channel_id, channel_title, uploads_playlist_id, videos_json, videos_count, fetched_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             channel_id = VALUES(channel_id),
             channel_title = VALUES(channel_title),
             uploads_playlist_id = VALUES(uploads_playlist_id),
             videos_json = VALUES(videos_json),
             videos_count = VALUES(videos_count),
             fetched_at = VALUES(fetched_at)`,
          [
            resolved.channelKey,
            resolved.channelId,
            resolved.channelTitle,
            resolved.uploadsPlaylistId,
            JSON.stringify(mapped),
            mapped.length,
            nowSql,
          ]
        );

        return {
          input,
          channelTitle: resolved.channelTitle,
          videos: mapped,
          fromCache: false,
        };
      })
    );

    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      const input = channelInputs[i];
      if (r.status === "fulfilled") {
        allVideos.push(...r.value.videos);
        channelReports.push({
          input,
          channelTitle: r.value.channelTitle,
          videosCount: r.value.videos.length,
          fromCache: r.value.fromCache,
        });
      } else {
        channelReports.push({
          input,
          channelTitle: input,
          videosCount: 0,
          fromCache: false,
          error: r.reason?.message || "Erro ao consultar canal",
        });
      }
    }

    const analysis = rankOutliers(allVideos, {
      minMultiple,
      includeShorts,
      limit: 30,
    });

    return NextResponse.json({
      status: "ok",
      channelsReport: channelReports,
      analysis,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/pautas-v2/outliers]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao executar Radar de Outliers." },
      { status: 500 }
    );
  }
}
