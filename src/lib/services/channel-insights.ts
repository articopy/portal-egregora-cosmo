import { execute, newId, parseJson, query, queryOne, toBool, toIsoString, toMysqlDatetime } from "@/lib/db";
import { syncCreatorYoutubeCatalog } from "@/lib/agents/skills/skill1-metrics-dedup";
import {
  CosmicChecklistResult,
  evaluateCosmicChecklistFromRows,
  getYoutubeOAuthStatus,
  syncYoutubeAnalyticsMetrics,
} from "@/lib/services/youtube-analytics";

export type InsightsPeriodDays = 30 | 90 | 180;
export type TrafficLightStatus = "VERDE" | "AMARELO" | "VERMELHO";
export type ActionTag = "EMBALAGEM" | "POTENCIAL_SHORTS" | "GANCHO_ROTEIRO" | "CONVERSAO";
export type InterventionCategory = "CAPA_TITULO" | "ROTEIRO" | "EDICAO" | "SEO" | "SHORTS";

export const VALID_ACTION_TAGS: ActionTag[] = [
  "EMBALAGEM",
  "POTENCIAL_SHORTS",
  "GANCHO_ROTEIRO",
  "CONVERSAO",
];

export const VALID_INTERVENTION_CATEGORIES: InterventionCategory[] = [
  "CAPA_TITULO",
  "ROTEIRO",
  "EDICAO",
  "SEO",
  "SHORTS",
];

export const STATIC_CREATOR_PILARES = {
  retencao: {
    status: "PROBLEMA",
    titulo: "Gargalo da Retenção Inicial (Os Primeiros 15 Segundos)",
    problema:
      "Os vídeos recebem cliques pelas capas do canal, mas o algoritmo desacelera a entrega quando identifica fuga nos primeiros segundos. Introduções muito lentas, saudações formais ('olá pessoal'), respiros longos ou começos excessivamente conceituais reduzem a retenção inicial e derrubam o alcance orgânico.",
    solucao: "Aplicar rigorosamente o Framework 3A nos Primeiros 15 Segundos de Roteiro e Gravação:",
    acoes: [
      "0s a 5s (Atenção): Abra com a frase mais impactante, pergunta intrigante ou o clímax do episódio sem enrolação.",
      "5s a 10s (Autoridade): Diga de forma direta por que você tem a chave desse conhecimento.",
      "10s a 15s (Agenda/Promessa): Estabeleça exatamente o que o espectador vai descobrir se ficar até o final.",
      "Corte cirúrgico de pausas: Remova qualquer silêncio, pigarro ou pausa dramática antes do 15º segundo.",
    ],
    exemplo:
      "Em vez de: 'Hoje vamos refletir sobre este tema...', use: 'Existe um padrão silencioso que trava a maioria das pessoas neste ciclo, e nos próximos minutos eu vou te mostrar como virar essa chave.'",
  },
  shorts: {
    status: "PROBLEMA",
    titulo: "Estratégia de Shorts & Cortes Magnéticos (Topo de Funil)",
    problema:
      "Vídeos curtos sem um gancho magnético imediato ou desvinculados do episódio longo não geram inscritos nem transferem audiência para a playlist principal na Cosmo Alma TV.",
    solucao: "Transformar os momentos de pico de retenção dos episódios longos em Shorts magnéticos:",
    acoes: [
      "Identifique os 2 momentos mais impactantes do episódio e recorte trechos verticais de 30 a 50 segundos.",
      "Inicie o Short direto no meio da frase impactante (looping ou gancho instantâneo).",
      "Vincule o Short obrigatoriamente ao vídeo longo no YouTube Studio (ferramenta 'Vídeo Relacionado').",
      "Inclua uma chamada para ação clara: 'Veja a análise completa na playlist oficial do canal'.",
    ],
    exemplo:
      "Corte de 45 segundos extraindo a revelação central do episódio, encerrando com uma pergunta provocativa e link direto para o episódio completo.",
  },
};

export interface PlaylistOverviewRow {
  condominoId: string;
  playlistId: string | null;
  programa: string;
  criadorNome: string;
  statusOperacional: string;
  semaforo: TrafficLightStatus;
  semaforoMotivo: string;
  checklist: {
    passed: number;
    total: number;
    pct: number;
    healthStatus: CosmicChecklistResult["healthStatus"];
  };
  dataSource: "oauth" | "catalog_fallback";
  retentionPct: number | null;
  retentionDeltaPts: number | null;
  retentionRelativeDeltaPct: number | null;
  retention30sPct: number | null;
  watchHours: number;
  watchHoursDeltaPct: number | null;
  views: number;
  viewsDeltaPct: number | null;
  subscribersGained: number;
  videosCount: number;
  actionsCount: number;
  packagingAlertsCount: number;
  interventionsCount: number;
  lastSyncedAt: string | null;
}

export interface ActionQueueItem {
  id: string;
  tag: ActionTag;
  priority: number;
  condominoId: string;
  playlistId: string | null;
  programa: string;
  criadorNome: string;
  videoId: string;
  videoTitle: string;
  thumbnailUrl: string;
  publishedAt: string | null;
  isShort: boolean;
  metricBadge: string;
  playlistBenchmark: string;
  suggestedAction: string;
  targetToolHref: string;
  targetToolLabel: string;
  metrics: {
    views: number;
    avgViewPct: number | null;
    retention30sPct: number | null;
    subscribersGained: number;
    subsPer1kViews: number;
    watchHours: number;
  };
}

export interface InterventionBaseline {
  scope: "video" | "playlist";
  avg_view_percentage: number | null;
  retention_30s_pct: number | null;
  views: number;
  watch_hours: number;
  subscribers_gained: number;
  captured_at: string;
}

export interface InterventionItem {
  id: string;
  condominoId: string;
  playlistId: string | null;
  videoId: string | null;
  videoTitle: string | null;
  categoria: InterventionCategory;
  descricao: string;
  metricaBaseline: InterventionBaseline | null;
  currentMetrics: {
    avg_view_percentage: number | null;
    retention_30s_pct: number | null;
    views: number;
    watch_hours: number;
    subscribers_gained: number;
  } | null;
  deltaSinceAction: {
    retentionPts: number | null;
    viewsDiff: number | null;
    watchHoursDiff: number | null;
  } | null;
  autorId: string;
  autorNome: string | null;
  autorEmail: string | null;
  createdAt: string;
}

export interface InsightsOverviewResponse {
  periodDays: InsightsPeriodDays;
  kpis: {
    totalPlaylists: number;
    healthyCount: number;
    scriptAlertCount: number;
    packagingQueueCount: number;
    totalActionItems: number;
  };
  playlists: PlaylistOverviewRow[];
  oauthStatus: {
    configured: boolean;
    connected: boolean;
    channelTitle: string | null;
    lastAnalyticsSyncedAt: string | null;
    syncedVideosCount: number;
  };
  lastSyncedAt: string | null;
}

export interface ActionQueueResponse {
  periodDays: InsightsPeriodDays;
  tag: string;
  countsByTag: Record<ActionTag | "ALL", number>;
  items: ActionQueueItem[];
}

export interface PlaylistDrilldownResponse {
  periodDays: InsightsPeriodDays;
  header: PlaylistOverviewRow;
  mirrorData: {
    youtube_id: string | null;
    nome_canal: string;
    playlist: {
      id: string | null;
      title: string;
      totalViews: number;
      totalVideos: number;
      mediaViews: number;
      totalLikes: number;
      totalComments: number;
      topVideo: {
        id: string;
        title: string;
        thumbnailUrl: string;
        viewCount: number;
        likeCount: number;
        publishedAt: string | null;
      } | null;
      recentVideos: Array<{
        id: string;
        title: string;
        thumbnailUrl: string;
        viewCount: number;
        likeCount: number;
        publishedAt: string | null;
      }>;
    };
    cosmicChecklist: CosmicChecklistResult;
    pilares: typeof STATIC_CREATOR_PILARES;
    pilaresSource: "static_cache";
  };
  videos: Array<{
    videoId: string;
    title: string;
    publishedAt: string | null;
    isShort: boolean;
    views: number;
    avgViewPct: number | null;
    retention30sPct: number | null;
    watchHours: number;
    subscribersGained: number;
  }>;
  operationalAlerts: ActionQueueItem[];
  interventions: InterventionItem[];
}

export function parsePeriodParam(raw?: string | null): InsightsPeriodDays {
  const s = String(raw || "90d").toLowerCase().trim();
  if (s === "30" || s === "30d") return 30;
  if (s === "180" || s === "180d") return 180;
  return 90;
}

function ytThumbUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;
}

function extractProgramName(condomino: any): string {
  const perfil = parseJson<Record<string, any> | null>(condomino.perfil_editorial, null);
  const fromDna = typeof perfil?.nome_programa === "string" ? perfil.nome_programa.trim() : "";
  if (fromDna) return fromDna;
  return String(condomino.nome_comercial || condomino.nome_completo || "Programa sem nome").trim();
}

function pctChange(curr: number, prev: number | null | undefined): number | null {
  if (prev === null || prev === undefined || !Number.isFinite(prev) || prev <= 0) return null;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

interface InternalVideoMetric {
  condominoId: string;
  videoId: string;
  title: string;
  publishedAt: string | null;
  publishedMs: number | null;
  isShort: boolean;
  durationSeconds: number;
  views: number;
  likes: number;
  comments: number;
  hasAnalytics: boolean;
  minutesWatched: number;
  watchHours: number;
  avgViewPct: number | null;
  retention30sPct: number | null;
  impressionCtrPct: number | null;
  subscribersGained: number;
  subsPer1kViews: number;
  syncedAt: string | null;
}

interface ComputedBundle {
  playlists: PlaylistOverviewRow[];
  actions: ActionQueueItem[];
  videosByCreator: Map<string, InternalVideoMetric[]>;
  checklistsByCreator: Map<string, CosmicChecklistResult>;
  condominosById: Map<string, any>;
  lastSyncedAt: string | null;
}

async function computeAllPlaylistsBundle(
  periodDays: InsightsPeriodDays,
  onlyCondominoId?: string | null
): Promise<ComputedBundle> {
  const condFilterSql = onlyCondominoId ? `WHERE id = ?` : ``;
  const condParams = onlyCondominoId ? [onlyCondominoId] : [];
  const subFilterSql = onlyCondominoId ? `WHERE condomino_id = ?` : ``;

  const [condominos, catalogRows, analyticsRows, snapshotRows, intervCountRows] = await Promise.all([
    query<any>(
      `SELECT id, nome_completo, nome_comercial, status, youtube_id, perfil_editorial
       FROM condominos
       ${condFilterSql}
       ORDER BY nome_comercial ASC`,
      condParams
    ),
    query<any>(
      `SELECT condomino_id, youtube_video_id, title, published_at, duration_seconds, is_short,
              views, likes, comments, synced_at
       FROM youtube_videos_catalog
       ${subFilterSql}
       ORDER BY published_at DESC`,
      condParams
    ),
    query<any>(
      `SELECT condomino_id, youtube_video_id, estimated_minutes_watched, average_view_duration_sec,
              average_view_percentage, retention_30s_pct, impression_ctr_pct, subscribers_gained,
              period_days, synced_at
       FROM youtube_video_analytics
       ${subFilterSql}`,
      condParams
    ),
    query<any>(
      `SELECT condomino_id, period_days, window_type, source, views, estimated_minutes_watched,
              average_view_percentage, retention_30s_pct, subscribers_gained, videos_count, synced_at
       FROM youtube_playlist_period_snapshots
       ${subFilterSql}`,
      condParams
    ),
    query<any>(
      `SELECT condomino_id, COUNT(*) AS cnt
       FROM gestao_intervencoes_log
       ${subFilterSql}
       GROUP BY condomino_id`,
      condParams
    ),
  ]);

  const condominosById = new Map<string, any>();
  for (const c of condominos) condominosById.set(c.id, c);

  const intervCountMap = new Map<string, number>();
  for (const r of intervCountRows) {
    intervCountMap.set(String(r.condomino_id), Number(r.cnt || 0));
  }

  const analyticsByVideo = new Map<string, any>();
  const analyticsByCreator = new Map<string, any[]>();
  for (const a of analyticsRows) {
    const cid = String(a.condomino_id || "");
    const vid = String(a.youtube_video_id);
    analyticsByVideo.set(`${cid}:${vid}`, a);
    if (!analyticsByCreator.has(cid)) analyticsByCreator.set(cid, []);
    analyticsByCreator.get(cid)!.push(a);
  }

  const catalogByCreator = new Map<string, any[]>();
  for (const y of catalogRows) {
    const cid = String(y.condomino_id);
    if (!catalogByCreator.has(cid)) catalogByCreator.set(cid, []);
    catalogByCreator.get(cid)!.push(y);
  }

  // Agrupa snapshots por condômino (priorizando period_days exato; fallback para 90d)
  const snapByCreator = new Map<string, { current?: any; previous?: any }>();
  for (const s of snapshotRows) {
    const cid = String(s.condomino_id);
    const pDays = Number(s.period_days || 90);
    if (pDays !== periodDays && pDays !== 90) continue;
    const entry = snapByCreator.get(cid) || {};
    const key = s.window_type === "previous" ? "previous" : "current";
    const existing = entry[key];
    // Prefere o snapshot do periodDays exato
    if (!existing || Number(existing.period_days) !== periodDays) {
      entry[key] = s;
    }
    snapByCreator.set(cid, entry);
  }

  const nowMs = Date.now();
  const currStartMs = nowMs - periodDays * 86400_000;
  const prevStartMs = nowMs - 2 * periodDays * 86400_000;

  const playlists: PlaylistOverviewRow[] = [];
  const allActions: ActionQueueItem[] = [];
  const videosByCreator = new Map<string, InternalVideoMetric[]>();
  const checklistsByCreator = new Map<string, CosmicChecklistResult>();
  let globalLastSyncMs = 0;

  for (const c of condominos) {
    const cid = String(c.id);
    const catList = catalogByCreator.get(cid) || [];
    const anaList = analyticsByCreator.get(cid) || [];
    const hasYoutubeId = Boolean(String(c.youtube_id || "").trim());
    const isActive =
      String(c.status || "").startsWith("ATIVO") || String(c.status || "") === "BLOQUEADO_ASSIDUIDADE";

    // No painel macro, exibe todos que têm playlist vinculada, vídeos catalogados ou estão ativos
    if (!onlyCondominoId && !hasYoutubeId && catList.length === 0 && !isActive) {
      continue;
    }

    const programa = extractProgramName(c);
    const criadorNome = String(c.nome_comercial || c.nome_completo || "").trim();
    const playlistId = String(c.youtube_id || "").trim() || null;

    // Mescla catálogo + analytics por vídeo
    const mergedVideos: InternalVideoMetric[] = [];
    const seenVideoIds = new Set<string>();
    let creatorLastSyncMs = 0;

    for (const y of catList) {
      const vid = String(y.youtube_video_id);
      seenVideoIds.add(vid);
      const a = analyticsByVideo.get(`${cid}:${vid}`);
      const pubIso = toIsoString(y.published_at);
      const pubMs = pubIso ? new Date(pubIso).getTime() : null;
      const syncIso = toIsoString(a?.synced_at || y.synced_at);
      const syncMs = syncIso ? new Date(syncIso).getTime() : 0;
      if (syncMs > creatorLastSyncMs) creatorLastSyncMs = syncMs;

      const views = Number(y.views || 0);
      const minutesWatched = Number(a?.estimated_minutes_watched || 0);
      const subsGained = Number(a?.subscribers_gained || 0);
      const avgPct =
        a && a.average_view_percentage !== null && a.average_view_percentage !== undefined
          ? Number(a.average_view_percentage)
          : null;
      const ret30 =
        a && a.retention_30s_pct !== null && a.retention_30s_pct !== undefined
          ? Number(a.retention_30s_pct)
          : null;

      mergedVideos.push({
        condominoId: cid,
        videoId: vid,
        title: String(y.title || "Sem título"),
        publishedAt: pubIso,
        publishedMs: Number.isFinite(pubMs as number) ? pubMs : null,
        isShort: toBool(y.is_short),
        durationSeconds: Number(y.duration_seconds || 0),
        views,
        likes: Number(y.likes || 0),
        comments: Number(y.comments || 0),
        hasAnalytics: Boolean(a),
        minutesWatched,
        watchHours: Number((minutesWatched / 60).toFixed(1)),
        avgViewPct: avgPct !== null ? Number(avgPct.toFixed(1)) : null,
        retention30sPct: ret30 !== null ? Number(ret30.toFixed(1)) : null,
        impressionCtrPct:
          a?.impression_ctr_pct !== null && a?.impression_ctr_pct !== undefined
            ? Number(a.impression_ctr_pct)
            : null,
        subscribersGained: subsGained,
        subsPer1kViews: views > 0 ? Number(((subsGained / views) * 1000).toFixed(2)) : 0,
        syncedAt: syncIso,
      });
    }

    videosByCreator.set(cid, mergedVideos);
    if (creatorLastSyncMs > globalLastSyncMs) globalLastSyncMs = creatorLastSyncMs;

    // Monta rows enriquecidas para o Checklist compartilhado
    const enrichedAnalyticsRows = anaList.map((a) => {
      const y = catList.find((item) => item.youtube_video_id === a.youtube_video_id);
      return {
        ...a,
        views: y?.views ?? 0,
        likes: y?.likes ?? 0,
        comments: y?.comments ?? 0,
        is_short: y?.is_short ?? 0,
        published_at: y?.published_at ?? null,
      };
    });

    const checklist = evaluateCosmicChecklistFromRows({
      analyticsRows: enrichedAnalyticsRows,
      catalogRows: catList,
      periodDays,
    });
    checklistsByCreator.set(cid, checklist);

    // Métricas atuais e anteriores (preferindo snapshots OAuth; fallback sobre catálogo por janela de publicação)
    const snaps = snapByCreator.get(cid);
    const hasOAuthSnap = Boolean(snaps?.current && snaps.current.source === "oauth");
    const hasOAuthData = hasOAuthSnap || anaList.length > 0;

    const videosInCurrWindow = mergedVideos.filter(
      (v) => v.publishedMs !== null && v.publishedMs >= currStartMs
    );
    const videosInPrevWindow = mergedVideos.filter(
      (v) => v.publishedMs !== null && v.publishedMs >= prevStartMs && v.publishedMs < currStartMs
    );

    let currViews = 0;
    let prevViews: number | null = null;
    let currWatchHours = 0;
    let prevWatchHours: number | null = null;
    let currRetention: number | null = null;
    let prevRetention: number | null = null;
    let currSubs = 0;

    if (hasOAuthSnap && snaps?.current) {
      currViews = Number(snaps.current.views || 0);
      currWatchHours = Number((Number(snaps.current.estimated_minutes_watched || 0) / 60).toFixed(1));
      currRetention =
        snaps.current.average_view_percentage !== null &&
        snaps.current.average_view_percentage !== undefined
          ? Number(Number(snaps.current.average_view_percentage).toFixed(1))
          : checklist.summary.avgRetentionPct;
      currSubs = Number(snaps.current.subscribers_gained || 0);

      if (snaps.previous) {
        prevViews = Number(snaps.previous.views || 0);
        prevWatchHours = Number(
          (Number(snaps.previous.estimated_minutes_watched || 0) / 60).toFixed(1)
        );
        prevRetention =
          snaps.previous.average_view_percentage !== null &&
          snaps.previous.average_view_percentage !== undefined
            ? Number(Number(snaps.previous.average_view_percentage).toFixed(1))
            : null;
      }
      const sMs = snaps.current.synced_at ? new Date(snaps.current.synced_at).getTime() : 0;
      if (sMs > creatorLastSyncMs) creatorLastSyncMs = sMs;
      if (sMs > globalLastSyncMs) globalLastSyncMs = sMs;
    } else if (hasOAuthData) {
      currWatchHours = checklist.summary.totalWatchHours;
      currRetention = checklist.summary.avgRetentionPct;
      currSubs = checklist.summary.subscribersGained;
      const sourceForViews = videosInCurrWindow.length > 0 ? videosInCurrWindow : mergedVideos;
      currViews = sourceForViews.reduce((acc, v) => acc + v.views, 0);
      if (videosInPrevWindow.length > 0) {
        prevViews = videosInPrevWindow.reduce((acc, v) => acc + v.views, 0);
      }
    } else {
      // Fallback 100% catálogo público (quando OAuth ainda não foi sincronizado)
      const activeWindow = videosInCurrWindow.length > 0 ? videosInCurrWindow : mergedVideos;
      currViews = activeWindow.reduce((acc, v) => acc + v.views, 0);
      if (videosInPrevWindow.length > 0) {
        prevViews = videosInPrevWindow.reduce((acc, v) => acc + v.views, 0);
      }
      if (snaps?.current && snaps.current.source === "catalog_fallback") {
        currViews = Number(snaps.current.views || currViews);
        if (snaps.previous) prevViews = Number(snaps.previous.views || 0);
      }
    }

    const retentionDeltaPts =
      currRetention !== null && prevRetention !== null
        ? Number((currRetention - prevRetention).toFixed(1))
        : null;
    const retentionRelativeDeltaPct =
      currRetention !== null && prevRetention !== null && prevRetention > 0
        ? Number((((currRetention - prevRetention) / prevRetention) * 100).toFixed(1))
        : null;
    const watchHoursDeltaPct = pctChange(currWatchHours, prevWatchHours);
    const viewsDeltaPct = pctChange(currViews, prevViews);

    // Regra de Semáforo da Playlist (Seção 4 da Especificação)
    const hasSevereRetentionDrop =
      retentionRelativeDeltaPct !== null && retentionRelativeDeltaPct < -10;
    let semaforo: TrafficLightStatus = "VERDE";
    let semaforoMotivo = `Checklist ${checklist.score.passed}/${checklist.score.total} (${checklist.score.pct}%) dentro da meta`;

    if (checklist.score.pct < 60 || hasSevereRetentionDrop) {
      semaforo = "VERMELHO";
      semaforoMotivo = hasSevereRetentionDrop
        ? `Queda de retenção de ${Math.abs(retentionRelativeDeltaPct!)}% vs. período anterior`
        : `Checklist abaixo de 60% (${checklist.score.passed}/${checklist.score.total})`;
    } else if (checklist.score.pct < 80) {
      semaforo = "AMARELO";
      semaforoMotivo = `Checklist em atenção (${checklist.score.passed}/${checklist.score.total} — ${checklist.score.pct}%)`;
    }

    // Motor Determinístico da Fila de Ações da Produção (por vídeo comparado à própria playlist)
    const candidateVideos =
      videosInCurrWindow.length >= 2
        ? videosInCurrWindow
        : mergedVideos.slice(0, 30);

    const analyzedVideos = candidateVideos.filter((v) => v.hasAnalytics && v.avgViewPct !== null);
    const playlistActions: ActionQueueItem[] = [];

    if (analyzedVideos.length >= 2) {
      const playlistAvgViewPct =
        analyzedVideos.reduce((s, v) => s + (v.avgViewPct || 0), 0) / analyzedVideos.length;
      const playlistAvgViews =
        analyzedVideos.reduce((s, v) => s + v.views, 0) / analyzedVideos.length;

      const longAnalyzed = analyzedVideos.filter((v) => !v.isShort && (v.avgViewPct || 0) > 0);
      const top25Threshold = percentile(
        longAnalyzed.map((v) => v.avgViewPct || 0),
        75
      );

      const with30s = analyzedVideos.filter((v) => v.retention30sPct !== null);
      const playlistAvgRet30 =
        with30s.length >= 2
          ? with30s.reduce((s, v) => s + (v.retention30sPct || 0), 0) / with30s.length
          : null;

      const withViewsForConv = analyzedVideos.filter((v) => v.views >= 20);
      const playlistAvgSubsPer1k =
        withViewsForConv.length >= 2
          ? withViewsForConv.reduce((s, v) => s + v.subsPer1kViews, 0) / withViewsForConv.length
          : 0;

      // 1. EMBALAGEM: retenção > 110% da média E views < 75% da média
      if (playlistAvgViewPct > 0 && playlistAvgViews > 0) {
        for (const v of analyzedVideos) {
          if (
            (v.avgViewPct || 0) > playlistAvgViewPct * 1.1 &&
            v.views < playlistAvgViews * 0.75
          ) {
            const viewsDiffPct = Math.round(((playlistAvgViews - v.views) / playlistAvgViews) * 100);
            playlistActions.push({
              id: `EMBALAGEM:${cid}:${v.videoId}`,
              tag: "EMBALAGEM",
              priority: 1,
              condominoId: cid,
              playlistId,
              programa,
              criadorNome,
              videoId: v.videoId,
              videoTitle: v.title,
              thumbnailUrl: ytThumbUrl(v.videoId),
              publishedAt: v.publishedAt,
              isShort: v.isShort,
              metricBadge: `Retenção ${v.avgViewPct}% • ${v.views.toLocaleString("pt-BR")} views (-${viewsDiffPct}%)`,
              playlistBenchmark: `Média da playlist: ${playlistAvgViewPct.toFixed(1)}% retenção • ${Math.round(playlistAvgViews).toLocaleString("pt-BR")} views`,
              suggestedAction:
                "Retenção acima da média com baixo alcance. Priorizar Teste A/B de thumbnail e revisão de título/SEO.",
              targetToolHref: "/otimizador-youtube",
              targetToolLabel: "Abrir no Otimizador YT",
              metrics: {
                views: v.views,
                avgViewPct: v.avgViewPct,
                retention30sPct: v.retention30sPct,
                subscribersGained: v.subscribersGained,
                subsPer1kViews: v.subsPer1kViews,
                watchHours: v.watchHours,
              },
            });
          }
        }
      }

      // 2. POTENCIAL_SHORTS: vídeos longos no Top 25% de retenção (limitado aos top 3 por playlist)
      if (longAnalyzed.length >= 2 && top25Threshold > 0) {
        const topShortsCandidates = longAnalyzed
          .filter((v) => (v.avgViewPct || 0) >= top25Threshold)
          .sort((a, b) => (b.avgViewPct || 0) - (a.avgViewPct || 0))
          .slice(0, 3);

        for (const v of topShortsCandidates) {
          playlistActions.push({
            id: `POTENCIAL_SHORTS:${cid}:${v.videoId}`,
            tag: "POTENCIAL_SHORTS",
            priority: 2,
            condominoId: cid,
            playlistId,
            programa,
            criadorNome,
            videoId: v.videoId,
            videoTitle: v.title,
            thumbnailUrl: ytThumbUrl(v.videoId),
            publishedAt: v.publishedAt,
            isShort: false,
            metricBadge: `Top 25% Retenção (${v.avgViewPct}%) • ${v.watchHours}h Watch Time`,
            playlistBenchmark: `Corte Top 25% da playlist: ≥ ${top25Threshold.toFixed(1)}%`,
            suggestedAction:
              "Vídeo no Top 25% de retenção da playlist. Priorizar corte ou Short inédito direcionando para este episódio.",
            targetToolHref: "/gestao-pautas",
            targetToolLabel: "Pautar Short em Pautas V2",
            metrics: {
              views: v.views,
              avgViewPct: v.avgViewPct,
              retention30sPct: v.retention30sPct,
              subscribersGained: v.subscribersGained,
              subsPer1kViews: v.subsPer1kViews,
              watchHours: v.watchHours,
            },
          });
        }
      }

      // 3. GANCHO_ROTEIRO: retenção 30s < 85% da média da playlist (ou fallback retenção geral < 80%)
      for (const v of analyzedVideos) {
        if (
          playlistAvgRet30 !== null &&
          v.retention30sPct !== null &&
          v.retention30sPct < playlistAvgRet30 * 0.85
        ) {
          playlistActions.push({
            id: `GANCHO_ROTEIRO:${cid}:${v.videoId}`,
            tag: "GANCHO_ROTEIRO",
            priority: 1,
            condominoId: cid,
            playlistId,
            programa,
            criadorNome,
            videoId: v.videoId,
            videoTitle: v.title,
            thumbnailUrl: ytThumbUrl(v.videoId),
            publishedAt: v.publishedAt,
            isShort: v.isShort,
            metricBadge: `Retenção 30s: ${v.retention30sPct}%`,
            playlistBenchmark: `Média 30s da playlist: ${playlistAvgRet30.toFixed(1)}%`,
            suggestedAction:
              "Queda acentuada nos primeiros 30s. Alinhar gancho de abertura (Framework 3A) na próxima revisão de pauta.",
            targetToolHref: "/gestao-pautas",
            targetToolLabel: "Revisar Gancho em Pautas",
            metrics: {
              views: v.views,
              avgViewPct: v.avgViewPct,
              retention30sPct: v.retention30sPct,
              subscribersGained: v.subscribersGained,
              subsPer1kViews: v.subsPer1kViews,
              watchHours: v.watchHours,
            },
          });
        } else if (
          playlistAvgRet30 === null &&
          playlistAvgViewPct > 0 &&
          (v.avgViewPct || 0) > 0 &&
          (v.avgViewPct || 0) < playlistAvgViewPct * 0.8
        ) {
          playlistActions.push({
            id: `GANCHO_ROTEIRO:${cid}:${v.videoId}`,
            tag: "GANCHO_ROTEIRO",
            priority: 2,
            condominoId: cid,
            playlistId,
            programa,
            criadorNome,
            videoId: v.videoId,
            videoTitle: v.title,
            thumbnailUrl: ytThumbUrl(v.videoId),
            publishedAt: v.publishedAt,
            isShort: v.isShort,
            metricBadge: `Retenção ${v.avgViewPct}% (-${Math.round(((playlistAvgViewPct - (v.avgViewPct || 0)) / playlistAvgViewPct) * 100)}%)`,
            playlistBenchmark: `Média da playlist: ${playlistAvgViewPct.toFixed(1)}%`,
            suggestedAction:
              "Retenção abaixo do ritmo habitual da playlist. Avaliar abertura, cortes de edição e dinâmicas de roteiro.",
            targetToolHref: "/gestao-pautas",
            targetToolLabel: "Revisar Gancho em Pautas",
            metrics: {
              views: v.views,
              avgViewPct: v.avgViewPct,
              retention30sPct: v.retention30sPct,
              subscribersGained: v.subscribersGained,
              subsPer1kViews: v.subsPer1kViews,
              watchHours: v.watchHours,
            },
          });
        }
      }

      // 4. CONVERSAO: subsPer1kViews < 70% da média E views > média da playlist
      if (playlistAvgSubsPer1k > 0 && playlistAvgViews > 0) {
        for (const v of withViewsForConv) {
          if (v.views > playlistAvgViews && v.subsPer1kViews < playlistAvgSubsPer1k * 0.7) {
            playlistActions.push({
              id: `CONVERSAO:${cid}:${v.videoId}`,
              tag: "CONVERSAO",
              priority: 3,
              condominoId: cid,
              playlistId,
              programa,
              criadorNome,
              videoId: v.videoId,
              videoTitle: v.title,
              thumbnailUrl: ytThumbUrl(v.videoId),
              publishedAt: v.publishedAt,
              isShort: v.isShort,
              metricBadge: `${v.subsPer1kViews.toFixed(1)} inscr./1k views • ${v.views.toLocaleString("pt-BR")} views`,
              playlistBenchmark: `Média da playlist: ${playlistAvgSubsPer1k.toFixed(1)} inscr./1k views`,
              suggestedAction:
                "Bom alcance, mas baixa conversão em inscritos. Reforçar CTA e tela final na edição.",
              targetToolHref: "/gestao-editores",
              targetToolLabel: "Alinhar em Editores",
              metrics: {
                views: v.views,
                avgViewPct: v.avgViewPct,
                retention30sPct: v.retention30sPct,
                subscribersGained: v.subscribersGained,
                subsPer1kViews: v.subsPer1kViews,
                watchHours: v.watchHours,
              },
            });
          }
        }
      }
    }

    const packagingAlertsCount = playlistActions.filter((a) => a.tag === "EMBALAGEM").length;
    allActions.push(...playlistActions);

    playlists.push({
      condominoId: cid,
      playlistId,
      programa,
      criadorNome,
      statusOperacional: String(c.status || ""),
      semaforo,
      semaforoMotivo,
      checklist: {
        passed: checklist.score.passed,
        total: checklist.score.total,
        pct: checklist.score.pct,
        healthStatus: checklist.healthStatus,
      },
      dataSource: hasOAuthData ? "oauth" : "catalog_fallback",
      retentionPct: currRetention,
      retentionDeltaPts,
      retentionRelativeDeltaPct,
      retention30sPct: checklist.summary.avgRetention30sPct,
      watchHours: currWatchHours,
      watchHoursDeltaPct,
      views: currViews,
      viewsDeltaPct,
      subscribersGained: currSubs,
      videosCount: videosInCurrWindow.length > 0 ? videosInCurrWindow.length : mergedVideos.length,
      actionsCount: playlistActions.length,
      packagingAlertsCount,
      interventionsCount: intervCountMap.get(cid) || 0,
      lastSyncedAt: creatorLastSyncMs > 0 ? new Date(creatorLastSyncMs).toISOString() : null,
    });
  }

  // Ordenação natural: Críticos primeiro, depois Atenção, depois OK (desempate por Watch Time / Views)
  const rankSemaforo: Record<TrafficLightStatus, number> = {
    VERMELHO: 0,
    AMARELO: 1,
    VERDE: 2,
  };
  playlists.sort((a, b) => {
    const r = rankSemaforo[a.semaforo] - rankSemaforo[b.semaforo];
    if (r !== 0) return r;
    if (b.watchHours !== a.watchHours) return b.watchHours - a.watchHours;
    return b.views - a.views;
  });

  allActions.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return (b.metrics.avgViewPct || 0) - (a.metrics.avgViewPct || 0);
  });

  return {
    playlists,
    actions: allActions,
    videosByCreator,
    checklistsByCreator,
    condominosById,
    lastSyncedAt: globalLastSyncMs > 0 ? new Date(globalLastSyncMs).toISOString() : null,
  };
}

export async function getInsightsOverview(
  periodDays: InsightsPeriodDays
): Promise<InsightsOverviewResponse> {
  const [bundle, oauthStatus] = await Promise.all([
    computeAllPlaylistsBundle(periodDays),
    getYoutubeOAuthStatus().catch(() => ({
      configured: false,
      connected: false,
      channelTitle: null,
      lastAnalyticsSyncedAt: null,
      syncedVideosCount: 0,
    })),
  ]);

  const healthyCount = bundle.playlists.filter((p) => p.semaforo === "VERDE").length;
  const scriptAlertCount = bundle.playlists.filter((p) => p.semaforo === "VERMELHO").length;
  const packagingQueueCount = bundle.actions.filter((a) => a.tag === "EMBALAGEM").length;

  return {
    periodDays,
    kpis: {
      totalPlaylists: bundle.playlists.length,
      healthyCount,
      scriptAlertCount,
      packagingQueueCount,
      totalActionItems: bundle.actions.length,
    },
    playlists: bundle.playlists,
    oauthStatus: {
      configured: oauthStatus.configured,
      connected: oauthStatus.connected,
      channelTitle: oauthStatus.channelTitle,
      lastAnalyticsSyncedAt: toIsoString(oauthStatus.lastAnalyticsSyncedAt),
      syncedVideosCount: oauthStatus.syncedVideosCount,
    },
    lastSyncedAt: bundle.lastSyncedAt || toIsoString(oauthStatus.lastAnalyticsSyncedAt),
  };
}

export async function getInsightsActionQueue(params: {
  periodDays: InsightsPeriodDays;
  tag?: string | null;
  condominoId?: string | null;
}): Promise<ActionQueueResponse> {
  const bundle = await computeAllPlaylistsBundle(params.periodDays, params.condominoId || null);
  const rawTag = String(params.tag || "ALL").toUpperCase().trim();
  const normalizedTag = rawTag === "EDICAO_RITMO" ? "GANCHO_ROTEIRO" : rawTag;

  const countsByTag: Record<ActionTag | "ALL", number> = {
    ALL: bundle.actions.length,
    EMBALAGEM: 0,
    POTENCIAL_SHORTS: 0,
    GANCHO_ROTEIRO: 0,
    CONVERSAO: 0,
  };
  for (const item of bundle.actions) {
    countsByTag[item.tag] = (countsByTag[item.tag] || 0) + 1;
  }

  const items =
    normalizedTag === "ALL"
      ? bundle.actions
      : bundle.actions.filter((a) => a.tag === normalizedTag);

  return {
    periodDays: params.periodDays,
    tag: normalizedTag,
    countsByTag,
    items,
  };
}

export async function resolveCondominoByIdOrPlaylist(idOrPlaylistId: string): Promise<any | null> {
  const key = String(idOrPlaylistId || "").trim();
  if (!key) return null;
  return queryOne<any>(
    `SELECT id, nome_completo, nome_comercial, status, youtube_id, perfil_editorial
     FROM condominos
     WHERE id = ? OR youtube_id = ?
     LIMIT 1`,
    [key, key]
  );
}

export async function getPlaylistInsightsDrilldown(
  idOrPlaylistId: string,
  periodDays: InsightsPeriodDays
): Promise<PlaylistDrilldownResponse | null> {
  const condomino = await resolveCondominoByIdOrPlaylist(idOrPlaylistId);
  if (!condomino) return null;

  const [bundle, rawInterventions] = await Promise.all([
    computeAllPlaylistsBundle(periodDays, condomino.id),
    query<any>(
      `SELECT id, condomino_id, playlist_id, video_id, video_title, categoria, descricao,
              metrica_baseline, autor_id, autor_nome, autor_email, created_at
       FROM gestao_intervencoes_log
       WHERE condomino_id = ?
       ORDER BY created_at DESC
       LIMIT 100`,
      [condomino.id]
    ),
  ]);

  const header = bundle.playlists[0];
  if (!header) return null;

  const videos = bundle.videosByCreator.get(condomino.id) || [];
  const checklist = bundle.checklistsByCreator.get(condomino.id)!;

  // Monta estrutura espelho exata consumida pelos 3 componentes da Área do Criador
  const totalVideos = videos.length;
  const totalViews = videos.reduce((acc, v) => acc + v.views, 0);
  const totalLikes = videos.reduce((acc, v) => acc + v.likes, 0);
  const totalComments = videos.reduce((acc, v) => acc + v.comments, 0);
  const mediaViews = totalVideos > 0 ? Math.round(totalViews / totalVideos) : 0;

  const sortedByViews = [...videos].sort((a, b) => b.views - a.views);
  const best = sortedByViews[0] || null;
  const topVideo = best
    ? {
        id: best.videoId,
        title: best.title,
        thumbnailUrl: ytThumbUrl(best.videoId),
        viewCount: best.views,
        likeCount: best.likes,
        publishedAt: best.publishedAt,
      }
    : null;

  const recentVideos = videos.slice(0, 4).map((v) => ({
    id: v.videoId,
    title: v.title,
    thumbnailUrl: ytThumbUrl(v.videoId),
    viewCount: v.views,
    likeCount: v.likes,
    publishedAt: v.publishedAt,
  }));

  const videoLookup = new Map(videos.map((v) => [v.videoId, v]));

  const interventions: InterventionItem[] = rawInterventions.map((row) => {
    const baseline = parseJson<InterventionBaseline | null>(row.metrica_baseline, null);
    let currentMetrics: InterventionItem["currentMetrics"] = null;

    if (row.video_id && videoLookup.has(String(row.video_id))) {
      const v = videoLookup.get(String(row.video_id))!;
      currentMetrics = {
        avg_view_percentage: v.avgViewPct,
        retention_30s_pct: v.retention30sPct,
        views: v.views,
        watch_hours: v.watchHours,
        subscribers_gained: v.subscribersGained,
      };
    } else {
      currentMetrics = {
        avg_view_percentage: header.retentionPct,
        retention_30s_pct: header.retention30sPct,
        views: header.views,
        watch_hours: header.watchHours,
        subscribers_gained: header.subscribersGained,
      };
    }

    let deltaSinceAction: InterventionItem["deltaSinceAction"] = null;
    if (baseline && currentMetrics) {
      const retentionPts =
        baseline.avg_view_percentage !== null && currentMetrics.avg_view_percentage !== null
          ? Number((currentMetrics.avg_view_percentage - baseline.avg_view_percentage).toFixed(1))
          : null;
      const viewsDiff = currentMetrics.views - Number(baseline.views || 0);
      const watchHoursDiff = Number(
        (currentMetrics.watch_hours - Number(baseline.watch_hours || 0)).toFixed(1)
      );
      deltaSinceAction = { retentionPts, viewsDiff, watchHoursDiff };
    }

    return {
      id: String(row.id),
      condominoId: String(row.condomino_id),
      playlistId: row.playlist_id ? String(row.playlist_id) : null,
      videoId: row.video_id ? String(row.video_id) : null,
      videoTitle: row.video_title ? String(row.video_title) : null,
      categoria: String(row.categoria) as InterventionCategory,
      descricao: String(row.descricao),
      metricaBaseline: baseline,
      currentMetrics,
      deltaSinceAction,
      autorId: String(row.autor_id),
      autorNome: row.autor_nome ? String(row.autor_nome) : null,
      autorEmail: row.autor_email ? String(row.autor_email) : null,
      createdAt: toIsoString(row.created_at) || new Date().toISOString(),
    };
  });

  return {
    periodDays,
    header,
    mirrorData: {
      youtube_id: header.playlistId,
      nome_canal: header.criadorNome,
      playlist: {
        id: header.playlistId,
        title: header.programa,
        totalViews,
        totalVideos,
        mediaViews,
        totalLikes,
        totalComments,
        topVideo,
        recentVideos,
      },
      cosmicChecklist: checklist,
      pilares: STATIC_CREATOR_PILARES,
      pilaresSource: "static_cache",
    },
    videos: videos.slice(0, 60).map((v) => ({
      videoId: v.videoId,
      title: v.title,
      publishedAt: v.publishedAt,
      isShort: v.isShort,
      views: v.views,
      avgViewPct: v.avgViewPct,
      retention30sPct: v.retention30sPct,
      watchHours: v.watchHours,
      subscribersGained: v.subscribersGained,
    })),
    operationalAlerts: bundle.actions,
    interventions,
  };
}

export async function createInterventionLog(params: {
  condominoId: string;
  videoId?: string | null;
  categoria: InterventionCategory;
  descricao: string;
  autorId: string;
  autorNome?: string | null;
  autorEmail?: string | null;
}): Promise<InterventionItem> {
  const condomino = await resolveCondominoByIdOrPlaylist(params.condominoId);
  if (!condomino) {
    throw new Error("Playlist / Condômino não encontrado.");
  }

  const videoIdClean = params.videoId ? String(params.videoId).trim() : null;
  let videoTitle: string | null = null;
  let baseline: InterventionBaseline;
  const nowIso = new Date().toISOString();

  if (videoIdClean) {
    const videoRow = await queryOne<any>(
      `SELECT y.title, y.views, a.estimated_minutes_watched, a.average_view_percentage,
              a.retention_30s_pct, a.subscribers_gained
       FROM youtube_videos_catalog y
       LEFT JOIN youtube_video_analytics a
         ON a.youtube_video_id = y.youtube_video_id AND a.condomino_id = y.condomino_id
       WHERE y.condomino_id = ? AND y.youtube_video_id = ?
       LIMIT 1`,
      [condomino.id, videoIdClean]
    );
    videoTitle = videoRow?.title ? String(videoRow.title) : null;
    baseline = {
      scope: "video",
      avg_view_percentage:
        videoRow?.average_view_percentage !== null && videoRow?.average_view_percentage !== undefined
          ? Number(Number(videoRow.average_view_percentage).toFixed(1))
          : null,
      retention_30s_pct:
        videoRow?.retention_30s_pct !== null && videoRow?.retention_30s_pct !== undefined
          ? Number(Number(videoRow.retention_30s_pct).toFixed(1))
          : null,
      views: Number(videoRow?.views || 0),
      watch_hours: Number((Number(videoRow?.estimated_minutes_watched || 0) / 60).toFixed(1)),
      subscribers_gained: Number(videoRow?.subscribers_gained || 0),
      captured_at: nowIso,
    };
  } else {
    const bundle = await computeAllPlaylistsBundle(90, condomino.id);
    const pl = bundle.playlists[0];
    baseline = {
      scope: "playlist",
      avg_view_percentage: pl?.retentionPct ?? null,
      retention_30s_pct: pl?.retention30sPct ?? null,
      views: pl?.views ?? 0,
      watch_hours: pl?.watchHours ?? 0,
      subscribers_gained: pl?.subscribersGained ?? 0,
      captured_at: nowIso,
    };
  }

  const id = newId();
  const nowSql = toMysqlDatetime(new Date());

  await execute(
    `INSERT INTO gestao_intervencoes_log
     (id, condomino_id, playlist_id, video_id, video_title, categoria, descricao,
      metrica_baseline, autor_id, autor_nome, autor_email, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      condomino.id,
      condomino.youtube_id || null,
      videoIdClean,
      videoTitle,
      params.categoria,
      params.descricao.trim(),
      JSON.stringify(baseline),
      params.autorId,
      params.autorNome || null,
      params.autorEmail || null,
      nowSql,
    ]
  );

  return {
    id,
    condominoId: String(condomino.id),
    playlistId: condomino.youtube_id ? String(condomino.youtube_id) : null,
    videoId: videoIdClean,
    videoTitle,
    categoria: params.categoria,
    descricao: params.descricao.trim(),
    metricaBaseline: baseline,
    currentMetrics: {
      avg_view_percentage: baseline.avg_view_percentage,
      retention_30s_pct: baseline.retention_30s_pct,
      views: baseline.views,
      watch_hours: baseline.watch_hours,
      subscribers_gained: baseline.subscribers_gained,
    },
    deltaSinceAction: {
      retentionPts: baseline.avg_view_percentage !== null ? 0 : null,
      viewsDiff: 0,
      watchHoursDiff: 0,
    },
    autorId: params.autorId,
    autorNome: params.autorNome || null,
    autorEmail: params.autorEmail || null,
    createdAt: nowIso,
  };
}

export async function deleteInterventionLog(interventionId: string): Promise<boolean> {
  const res = await execute(`DELETE FROM gestao_intervencoes_log WHERE id = ?`, [interventionId]);
  return res.affectedRows > 0;
}

/**
 * Sincronização otimizada para o Painel de Insights (respeitando limites do Phusion Passenger):
 * 1. Atualiza catálogo YouTube Data API sem gastar tokens/tempo com embeddings (`maxNewEmbeddings = 0`).
 * 2. Se YouTube OAuth 2.0 estiver conectado, sincroniza métricas privadas + snapshots current/previous.
 * 3. Caso contrário, grava snapshots `catalog_fallback` para comparação imediata de views.
 */
export async function syncInsightsData(params: {
  condominoId?: string | null;
  periodDays: InsightsPeriodDays;
  force?: boolean;
}) {
  const { periodDays } = params;
  const targets = params.condominoId
    ? await query<any>(
        `SELECT id, nome_comercial, youtube_id FROM condominos WHERE id = ? AND youtube_id IS NOT NULL AND youtube_id <> ''`,
        [params.condominoId]
      )
    : await query<any>(
        `SELECT id, nome_comercial, youtube_id FROM condominos WHERE youtube_id IS NOT NULL AND youtube_id <> '' ORDER BY nome_comercial ASC LIMIT 20`
      );

  const catalogSummary: Array<{ condominoId: string; nome: string; videos: number; error?: string }> = [];

  for (const t of targets) {
    try {
      // maxNewEmbeddings = 0 → rápido e zero custo Gemini durante sync de Insights
      const res = await syncCreatorYoutubeCatalog(t.id, 0);
      catalogSummary.push({
        condominoId: t.id,
        nome: t.nome_comercial,
        videos: res.upsertedVideos,
      });
    } catch (err: any) {
      catalogSummary.push({
        condominoId: t.id,
        nome: t.nome_comercial,
        videos: 0,
        error: err?.message || "Falha ao sincronizar catálogo",
      });
    }
  }

  let analyticsSynced = false;
  let analyticsVideosCount = 0;
  let analyticsMessage: string | null = null;

  const oauthStatus = await getYoutubeOAuthStatus().catch(() => ({ connected: false }));
  if (oauthStatus.connected) {
    try {
      const aRes = await syncYoutubeAnalyticsMetrics({
        condominoId: params.condominoId || null,
        periodDays,
      });
      analyticsSynced = true;
      analyticsVideosCount = aRes.syncedVideos;
    } catch (err: any) {
      analyticsMessage = err?.message || "Falha ao sincronizar YouTube Analytics OAuth.";
    }
  } else {
    analyticsMessage =
      "YouTube Analytics OAuth não conectado. Sincronizado catálogo público (views e engajamento).";
  }

  // Fallback snapshots de catálogo para criadores sem snapshot OAuth na janela solicitada
  const nowMs = Date.now();
  const currStartMs = nowMs - periodDays * 86400_000;
  const prevStartMs = nowMs - 2 * periodDays * 86400_000;
  const nowSql = toMysqlDatetime(new Date());

  if (!analyticsSynced) {
    for (const t of targets) {
      const vids = await query<any>(
        `SELECT views, published_at FROM youtube_videos_catalog WHERE condomino_id = ?`,
        [t.id]
      );
      let currViews = 0;
      let currCount = 0;
      let prevViews = 0;
      let prevCount = 0;
      for (const v of vids) {
        const ms = v.published_at ? new Date(v.published_at).getTime() : 0;
        if (ms >= currStartMs) {
          currViews += Number(v.views || 0);
          currCount++;
        } else if (ms >= prevStartMs && ms < currStartMs) {
          prevViews += Number(v.views || 0);
          prevCount++;
        }
      }

      for (const w of [
        { type: "current", views: currViews, count: currCount },
        { type: "previous", views: prevViews, count: prevCount },
      ] as const) {
        await execute(
          `INSERT INTO youtube_playlist_period_snapshots
           (id, condomino_id, period_days, window_type, source, views, estimated_minutes_watched,
            average_view_percentage, retention_30s_pct, subscribers_gained, videos_count, synced_at)
           VALUES (?, ?, ?, ?, 'catalog_fallback', ?, 0, NULL, NULL, 0, ?, ?)
           ON DUPLICATE KEY UPDATE
             views = IF(source = 'oauth', views, VALUES(views)),
             videos_count = IF(source = 'oauth', videos_count, VALUES(videos_count)),
             synced_at = IF(source = 'oauth', synced_at, VALUES(synced_at))`,
          [newId(), t.id, periodDays, w.type, w.views, w.count, nowSql]
        );
      }
    }
  }

  return {
    periodDays,
    syncedCreatorsCount: catalogSummary.filter((c) => !c.error).length,
    catalogSummary,
    analyticsSynced,
    analyticsVideosCount,
    analyticsMessage,
  };
}
