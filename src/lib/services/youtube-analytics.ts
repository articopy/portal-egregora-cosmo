import crypto from "crypto";
import { execute, newId, query, queryOne, toMysqlDatetime } from "@/lib/db";

const PRIMARY_TOKEN_ID = "primary_channel";
const OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/yt-analytics.readonly",
  "https://www.googleapis.com/auth/youtube.readonly",
].join(" ");

function getEncryptionKey(): Buffer {
  const secret = (process.env.AUTH_SECRET || "egregora-dev-only-secret-change-in-production-00000000").trim();
  return crypto.createHash("sha256").update(`yt-oauth:${secret}`).digest();
}

export function encryptSecret(plainText: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptSecret(encoded: string): string {
  const parts = String(encoded || "").split(".");
  if (parts.length !== 3) throw new Error("Token criptografado em formato inválido.");
  const [ivB64, tagB64, dataB64] = parts;
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(ivB64, "base64")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function getGoogleOAuthConfig(requestOrigin?: string) {
  const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || "").trim();
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    requestOrigin ||
    "https://portal.cosmoalmatv.com.br"
  ).replace(/\/+$/, "");
  const redirectUri = `${baseUrl}/api/admin/youtube/oauth/callback`;
  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
  };
}

export function buildGoogleOAuthConsentUrl(state: string, requestOrigin?: string): string {
  const cfg = getGoogleOAuthConfig(requestOrigin);
  if (!cfg.configured) {
    throw new Error(
      "GOOGLE_OAUTH_CLIENT_ID e GOOGLE_OAUTH_CLIENT_SECRET não configurados no servidor."
    );
  }
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", cfg.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", OAUTH_SCOPES);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeGoogleOAuthCode(params: {
  code: string;
  connectedByEmail: string;
  requestOrigin?: string;
}) {
  const cfg = getGoogleOAuthConfig(params.requestOrigin);
  if (!cfg.configured) {
    throw new Error("Credenciais OAuth do Google ausentes.");
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: params.code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
    }),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      `Falha ao trocar código OAuth (${tokenRes.status}): ${
        tokenData.error_description || tokenData.error || "erro desconhecido"
      }`
    );
  }

  const accessToken = String(tokenData.access_token);
  let refreshToken = String(tokenData.refresh_token || "");

  // Se o Google não reenviou refresh_token (reautorização), preserva o anterior se existir
  if (!refreshToken) {
    const existing = await queryOne<any>(
      `SELECT refresh_token_enc FROM youtube_oauth_tokens WHERE id = ? LIMIT 1`,
      [PRIMARY_TOKEN_ID]
    );
    if (existing?.refresh_token_enc) {
      refreshToken = decryptSecret(existing.refresh_token_enc);
    }
  }
  if (!refreshToken) {
    throw new Error(
      "Google não retornou refresh_token. Remova o acesso anterior em myaccount.google.com/permissions e reconecte."
    );
  }

  // Descobre o canal autorizado
  let channelId: string | null = null;
  let channelTitle: string | null = null;
  try {
    const chRes = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (chRes.ok) {
      const chData = await chRes.json();
      const first = chData?.items?.[0];
      if (first) {
        channelId = String(first.id || "");
        channelTitle = String(first.snippet?.title || "");
      }
    }
  } catch {
    // non-fatal
  }

  const expiresInSec = Number(tokenData.expires_in || 3500);
  const expiresAt = new Date(Date.now() + expiresInSec * 1000);
  const nowSql = toMysqlDatetime(new Date());

  await execute(
    `INSERT INTO youtube_oauth_tokens
     (id, channel_id, channel_title, access_token_enc, refresh_token_enc, scope, expires_at, connected_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       channel_id = VALUES(channel_id),
       channel_title = VALUES(channel_title),
       access_token_enc = VALUES(access_token_enc),
       refresh_token_enc = VALUES(refresh_token_enc),
       scope = VALUES(scope),
       expires_at = VALUES(expires_at),
       connected_by = VALUES(connected_by),
       updated_at = VALUES(updated_at)`,
    [
      PRIMARY_TOKEN_ID,
      channelId,
      channelTitle,
      encryptSecret(accessToken),
      encryptSecret(refreshToken),
      String(tokenData.scope || OAUTH_SCOPES),
      toMysqlDatetime(expiresAt),
      params.connectedByEmail,
      nowSql,
      nowSql,
    ]
  );

  return { channelId, channelTitle };
}

export async function getYoutubeOAuthStatus(requestOrigin?: string) {
  const cfg = getGoogleOAuthConfig(requestOrigin);
  const row = await queryOne<any>(
    `SELECT channel_id, channel_title, scope, expires_at, connected_by, updated_at
     FROM youtube_oauth_tokens WHERE id = ? LIMIT 1`,
    [PRIMARY_TOKEN_ID]
  );

  const countRow = await queryOne<any>(
    `SELECT COUNT(*) AS cnt, MAX(synced_at) AS last_synced FROM youtube_video_analytics`
  );

  return {
    configured: cfg.configured,
    redirectUri: cfg.redirectUri,
    connected: Boolean(row),
    channelId: row?.channel_id || null,
    channelTitle: row?.channel_title || null,
    connectedBy: row?.connected_by || null,
    updatedAt: row?.updated_at || null,
    syncedVideosCount: Number(countRow?.cnt || 0),
    lastAnalyticsSyncedAt: countRow?.last_synced || null,
  };
}

export async function disconnectYoutubeOAuth() {
  await execute(`DELETE FROM youtube_oauth_tokens WHERE id = ?`, [PRIMARY_TOKEN_ID]);
}

export async function getValidYoutubeOAuthAccessToken(): Promise<string> {
  const row = await queryOne<any>(
    `SELECT * FROM youtube_oauth_tokens WHERE id = ? LIMIT 1`,
    [PRIMARY_TOKEN_ID]
  );
  if (!row) {
    throw new Error("Canal YouTube ainda não conectado via OAuth 2.0.");
  }

  const expiresAtMs = row.expires_at ? new Date(row.expires_at).getTime() : 0;
  if (expiresAtMs > Date.now() + 120_000) {
    return decryptSecret(row.access_token_enc);
  }

  // Refresh token flow
  const cfg = getGoogleOAuthConfig();
  if (!cfg.configured) {
    throw new Error("GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET ausentes para renovar token.");
  }

  const refreshToken = decryptSecret(row.refresh_token_enc);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(
      `Falha ao renovar token YouTube OAuth (${res.status}): ${
        data.error_description || data.error || "reconecte o canal"
      }`
    );
  }

  const newAccess = String(data.access_token);
  const newExpires = new Date(Date.now() + Number(data.expires_in || 3500) * 1000);
  await execute(
    `UPDATE youtube_oauth_tokens
     SET access_token_enc = ?, expires_at = ?, updated_at = ?
     WHERE id = ?`,
    [encryptSecret(newAccess), toMysqlDatetime(newExpires), toMysqlDatetime(new Date()), PRIMARY_TOKEN_ID]
  );

  return newAccess;
}

/**
 * Sincroniza métricas privadas do YouTube Analytics API v2 para vídeos já catalogados
 * em `youtube_videos_catalog` (Watch Time, Retenção Média, Retenção 30s e Inscritos Ganhos).
 */
export async function syncYoutubeAnalyticsMetrics(params?: {
  condominoId?: string | null;
  periodDays?: number;
}) {
  const accessToken = await getValidYoutubeOAuthAccessToken();
  const periodDays = Math.max(7, Math.min(365, params?.periodDays || 90));
  const endDate = new Date();
  const startDate = new Date(endDate.getTime() - periodDays * 86400_000);
  const fmtDate = (d: Date) => d.toISOString().slice(0, 10);

  const catalogVideos = await query<{
    youtube_video_id: string;
    condomino_id: string;
    duration_seconds: number;
  }>(
    `SELECT youtube_video_id, condomino_id, duration_seconds
     FROM youtube_videos_catalog
     ${params?.condominoId ? "WHERE condomino_id = ?" : ""}
     ORDER BY published_at DESC
     LIMIT 150`,
    params?.condominoId ? [params.condominoId] : []
  );

  if (catalogVideos.length === 0) {
    return { syncedVideos: 0, periodDays, message: "Nenhum vídeo no catálogo para sincronizar métricas." };
  }

  const videoMap = new Map(catalogVideos.map((v) => [v.youtube_video_id, v]));
  const ids = catalogVideos.map((v) => v.youtube_video_id);
  const nowSql = toMysqlDatetime(new Date());
  let syncedVideos = 0;

  // Lotes de até 50 vídeos por query no YouTube Analytics API
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const url = new URL("https://youtubeanalytics.googleapis.com/v2/reports");
    url.searchParams.set("ids", "channel==MINE");
    url.searchParams.set("startDate", fmtDate(startDate));
    url.searchParams.set("endDate", fmtDate(endDate));
    url.searchParams.set(
      "metrics",
      "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained"
    );
    url.searchParams.set("dimensions", "video");
    url.searchParams.set("filters", `video==${batch.join(",")}`);

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        `YouTube Analytics API erro (${res.status}): ${
          data?.error?.message || "Verifique se a YouTube Analytics API está ativada no Google Cloud."
        }`
      );
    }

    const rows: any[][] = Array.isArray(data.rows) ? data.rows : [];
    for (const row of rows) {
      const [vid, , minutesWatched, avgDur, avgPct, subsGained] = row;
      const meta = videoMap.get(String(vid));
      if (!meta) continue;

      await execute(
        `INSERT INTO youtube_video_analytics
         (id, youtube_video_id, condomino_id, estimated_minutes_watched, average_view_duration_sec,
          average_view_percentage, subscribers_gained, period_days, synced_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           condomino_id = VALUES(condomino_id),
           estimated_minutes_watched = VALUES(estimated_minutes_watched),
           average_view_duration_sec = VALUES(average_view_duration_sec),
           average_view_percentage = VALUES(average_view_percentage),
           subscribers_gained = VALUES(subscribers_gained),
           period_days = VALUES(period_days),
           synced_at = VALUES(synced_at)`,
        [
          newId(),
          String(vid),
          meta.condomino_id,
          Number(minutesWatched || 0),
          Number(avgDur || 0),
          Number(avgPct || 0),
          Number(subsGained || 0),
          periodDays,
          nowSql,
        ]
      );
      syncedVideos++;
    }
  }

  // Amostragem de retenção aos 30 segundos para os 8 vídeos longos mais recentes
  const recentLongs = catalogVideos.filter((v) => v.duration_seconds >= 90).slice(0, 8);
  for (const vid of recentLongs) {
    try {
      const rUrl = new URL("https://youtubeanalytics.googleapis.com/v2/reports");
      rUrl.searchParams.set("ids", "channel==MINE");
      rUrl.searchParams.set("startDate", fmtDate(startDate));
      rUrl.searchParams.set("endDate", fmtDate(endDate));
      rUrl.searchParams.set("metrics", "audienceWatchRatio");
      rUrl.searchParams.set("dimensions", "elapsedVideoTimeRatio");
      rUrl.searchParams.set("filters", `video==${vid.youtube_video_id};audienceType==ORGANIC`);

      const rRes = await fetch(rUrl.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!rRes.ok) continue;
      const rData = await rRes.json().catch(() => ({}));
      const curve: any[][] = Array.isArray(rData.rows) ? rData.rows : [];
      if (curve.length === 0) continue;

      // Encontra o ponto mais próximo de 30s (ratio = 30 / duration_seconds)
      const targetRatio = Math.min(0.95, 30 / Math.max(30, vid.duration_seconds));
      let bestPoint = curve[0];
      let bestDiff = Math.abs(Number(curve[0][0]) - targetRatio);
      for (const pt of curve) {
        const diff = Math.abs(Number(pt[0]) - targetRatio);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestPoint = pt;
        }
      }
      const retention30sPct = Number((Number(bestPoint[1] || 0) * 100).toFixed(1));
      await execute(
        `UPDATE youtube_video_analytics SET retention_30s_pct = ? WHERE youtube_video_id = ?`,
        [retention30sPct, vid.youtube_video_id]
      );
    } catch {
      // ignora silenciosamente vídeos sem curva orgânica suficiente
    }
  }

  return { syncedVideos, periodDays };
}

export interface CosmicChecklistItem {
  id: string;
  metric: string;
  valueLabel: string;
  severity: "ok" | "warning" | "critical";
  diagnosis: string;
  action: string;
}

/**
 * Motor Heurístico de Evolução Cósmica (performance-criador-code-1782188237718.md):
 * Cruza métricas privadas (OAuth YouTube Analytics) quando disponíveis e dados do catálogo.
 */
export async function computeCosmicEvolutionChecklist(condominoId: string): Promise<{
  healthStatus: "Excelente" | "Ajuste Necessário" | "Atenção Crítica";
  hasOAuthMetrics: boolean;
  summary: {
    totalWatchHours: number;
    avgRetentionPct: number | null;
    avgRetention30sPct: number | null;
    avgCtrPct: number | null;
    subscribersGained: number;
    analyzedVideos: number;
  };
  checklist: CosmicChecklistItem[];
}> {
  const rows = await query<any>(
    `SELECT a.*, y.title, y.views, y.likes, y.comments, y.is_short
     FROM youtube_video_analytics a
     LEFT JOIN youtube_videos_catalog y
       ON y.youtube_video_id = a.youtube_video_id AND y.condomino_id = a.condomino_id
     WHERE a.condomino_id = ?`,
    [condominoId]
  );

  const checklist: CosmicChecklistItem[] = [];

  if (rows.length === 0) {
    // Fallback inteligente usando métricas públicas já coletadas em youtube_videos_catalog
    const cat = await query<any>(
      `SELECT title, views, likes, comments, is_short FROM youtube_videos_catalog
       WHERE condomino_id = ? ORDER BY published_at DESC LIMIT 20`,
      [condominoId]
    );

    const totalViews = cat.reduce((acc, r) => acc + Number(r.views || 0), 0);
    const totalLikes = cat.reduce((acc, r) => acc + Number(r.likes || 0), 0);
    const totalComments = cat.reduce((acc, r) => acc + Number(r.comments || 0), 0);
    const likeRate = totalViews > 0 ? (totalLikes / totalViews) * 100 : 0;

    checklist.push({
      id: "oauth-pending",
      metric: "YouTube Analytics Privado (Retenção 30s & Watch Time)",
      valueLabel: "Aguardando OAuth do Canal",
      severity: "warning",
      diagnosis: "As métricas privadas de retenção aos 30s e Watch Time serão liberadas assim que a gestão conectar o YouTube Analytics OAuth 2.0.",
      action: "Enquanto isso, mantenha o Gancho Magnético nos primeiros 30 segundos (Framework 3A) sem vinhetas longas.",
    });

    if (cat.length > 0) {
      checklist.push({
        id: "engagement-rate",
        metric: "Engajamento de Curtidas (Dados Públicos)",
        valueLabel: `${likeRate.toFixed(1)}% (${totalLikes} likes / ${totalComments} coment.)`,
        severity: likeRate >= 4 ? "ok" : "warning",
        diagnosis:
          likeRate >= 4
            ? "Ótima ressonância emocional com a audiência da Cosmo Alma TV."
            : "Engajamento moderado — há espaço para aumentar interação nos comentários.",
        action:
          likeRate >= 4
            ? "Continue incentivando comentários reflexivos no Bloco 4 do roteiro para fortalecer o algoritmo."
            : "Faça uma pergunta aberta e pessoal logo na metade do vídeo e reforce no fechamento.",
      });
    }

    return {
      healthStatus: likeRate >= 4 ? "Excelente" : "Ajuste Necessário",
      hasOAuthMetrics: false,
      summary: {
        totalWatchHours: 0,
        avgRetentionPct: null,
        avgRetention30sPct: null,
        avgCtrPct: null,
        subscribersGained: 0,
        analyzedVideos: cat.length,
      },
      checklist,
    };
  }

  const totalMinutes = rows.reduce((s, r) => s + Number(r.estimated_minutes_watched || 0), 0);
  const totalWatchHours = Number((totalMinutes / 60).toFixed(1));
  const subscribersGained = rows.reduce((s, r) => s + Number(r.subscribers_gained || 0), 0);

  const avgRetentionPct = Number(
    (rows.reduce((s, r) => s + Number(r.average_view_percentage || 0), 0) / rows.length).toFixed(1)
  );

  const with30s = rows.filter((r) => r.retention_30s_pct !== null && r.retention_30s_pct !== undefined);
  const avgRetention30sPct =
    with30s.length > 0
      ? Number(
          (with30s.reduce((s, r) => s + Number(r.retention_30s_pct), 0) / with30s.length).toFixed(1)
        )
      : null;

  const withCtr = rows.filter((r) => r.impression_ctr_pct !== null && r.impression_ctr_pct !== undefined);
  const avgCtrPct =
    withCtr.length > 0
      ? Number(
          (withCtr.reduce((s, r) => s + Number(r.impression_ctr_pct), 0) / withCtr.length).toFixed(1)
        )
      : null;

  let criticals = 0;
  let warnings = 0;

  // Regra 1: Evasão nos primeiros 30 segundos (< 60%)
  if (avgRetention30sPct !== null) {
    if (avgRetention30sPct < 60) {
      criticals++;
      checklist.push({
        id: "retention-30s",
        metric: "Retenção nos Primeiros 30s (Gancho Inicial)",
        valueLabel: `${avgRetention30sPct}% (meta ≥ 60%)`,
        severity: "critical",
        diagnosis: "Evasão elevada na abertura — o gancho inicial está perdendo audiência antes da tese central.",
        action: "Elimine introduções genéricas e vinhetas longas; comece no segundo 01 aplicando o Gancho Magnético (Framework 3A) já preparado nos roteiros V2.",
      });
    } else {
      checklist.push({
        id: "retention-30s",
        metric: "Retenção nos Primeiros 30s (Gancho Inicial)",
        valueLabel: `${avgRetention30sPct}% (Excelente)`,
        severity: "ok",
        diagnosis: "Abertura magnética prendendo bem a audiência inicial.",
        action: "Mantenha esse padrão de abertura direta e use os melhores ganchos como modelo nos próximos Shorts.",
      });
    }
  }

  // Regra 2: Retenção Geral (< 35% crítico, < 45% alerta)
  if (avgRetentionPct < 35) {
    criticals++;
    checklist.push({
      id: "retention-avg",
      metric: "Retenção Média da Playlist",
      valueLabel: `${avgRetentionPct}% (meta ≥ 45%)`,
      severity: "critical",
      diagnosis: "Queda de ritmo ao longo do desenvolvimento do vídeo.",
      action: "Solicite quebras de padrão visuais a cada 45 segundos (B-rolls, zooms suaves, mudanças de plano) e divida o Bloco 3 do roteiro em subtópicos numerados.",
    });
  } else if (avgRetentionPct < 45) {
    warnings++;
    checklist.push({
      id: "retention-avg",
      metric: "Retenção Média da Playlist",
      valueLabel: `${avgRetentionPct}% (Ajuste)`,
      severity: "warning",
      diagnosis: "Retenção razoável, com espaço para ganhar mais horas de exibição (Watch Time).",
      action: "Reforce loops abertos entre os blocos do roteiro (antecipando o ponto mais forte do final).",
    });
  } else {
    checklist.push({
      id: "retention-avg",
      metric: "Retenção Média da Playlist",
      valueLabel: `${avgRetentionPct}% (Forte)`,
      severity: "ok",
      diagnosis: "Ritmo narrativo consistente e ótima retenção de audiência.",
      action: "Continue conectando os 12 Shorts mensais aos vídeos longos de maior retenção para multiplicar o Watch Time.",
    });
  }

  // Regra 3: CTR (< 4%) — Nota de governança: ação foca em título/alinhamento com a Gestão (sem pedir ao criador para fazer thumbnail)
  if (avgCtrPct !== null) {
    if (avgCtrPct < 4) {
      warnings++;
      checklist.push({
        id: "ctr",
        metric: "Taxa de Clique (CTR)",
        valueLabel: `${avgCtrPct}% (meta ≥ 4%)`,
        severity: "warning",
        diagnosis: "Baixo apelo inicial de busca ou desalinhamento entre a promessa do título e o público-alvo.",
        action: "Priorize os ângulos 'Hype / Curiosidade' e 'Busca Direta' gerados pela Skill 2 e alinhe com a Gestão a embalagem final do título.",
      });
    } else {
      checklist.push({
        id: "ctr",
        metric: "Taxa de Clique (CTR)",
        valueLabel: `${avgCtrPct}% (Acima da meta)`,
        severity: "ok",
        diagnosis: "Excelente atratividade dos temas e títulos da playlist.",
        action: "Reaproveite os pilares temáticos de maior CTR nos próximos ciclos mensais.",
      });
    }
  }

  // Regra 4: Contribuição para Watch Time (meta 4.000h)
  checklist.push({
    id: "watch-time",
    metric: "Watch Time Consolidado (90 dias)",
    valueLabel: `${totalWatchHours}h • +${subscribersGained} inscritos`,
    severity: totalWatchHours >= 50 ? "ok" : "warning",
    diagnosis: `Sua playlist contribuiu com ${totalWatchHours} horas de exibição e ${subscribersGained} novos inscritos nos últimos 90 dias.`,
    action: "Mantenha a cadência de 4 Longos + 12 Shorts inéditos por mês para acelerar a meta coletiva das 4.000 horas.",
  });

  const healthStatus: "Excelente" | "Ajuste Necessário" | "Atenção Crítica" =
    criticals > 0 ? "Atenção Crítica" : warnings > 0 ? "Ajuste Necessário" : "Excelente";

  return {
    healthStatus,
    hasOAuthMetrics: true,
    summary: {
      totalWatchHours,
      avgRetentionPct,
      avgRetention30sPct,
      avgCtrPct,
      subscribersGained,
      analyzedVideos: rows.length,
    },
    checklist,
  };
}
