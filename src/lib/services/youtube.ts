export async function fetchWeeklyUploadsCount(playlistId: string, weekStartDateStr: string): Promise<number> {
  const apiKey = (process.env.YOUTUBE_API_KEY || "").trim();
  if (!apiKey) {
    console.warn(`[YouTube Mock] Fetching uploads for playlist ${playlistId}. Returning mock count.`);
    if (playlistId.includes("inactive") || playlistId.includes("block")) {
      return 0;
    }
    return 2;
  }

  let targetPlaylistId = playlistId;
  if (playlistId.startsWith("UC")) {
    targetPlaylistId = "UU" + playlistId.substring(2);
  }

  const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
  url.searchParams.append("key", apiKey);
  url.searchParams.append("playlistId", targetPlaylistId);
  url.searchParams.append("part", "snippet");
  url.searchParams.append("maxResults", "50");

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);

  try {
    const response = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timeoutId);
    if (response.ok) {
      const data = await response.json();
      const items = data.items || [];
      
      // Filter items added to the playlist after the week start date
      const weekStartDate = new Date(weekStartDateStr);
      const weeklyItems = items.filter((item: any) => {
        const publishedAt = new Date(item.snippet?.publishedAt);
        return publishedAt >= weekStartDate;
      });

      return weeklyItems.length;
    } else {
      const errText = await response.text();
      console.error(`YouTube API Error: ${errText}`);
      throw new Error(`YouTube API Error: ${errText}`);
    }
  } catch (error) {
    clearTimeout(timeoutId);
    console.error(`YouTube fetch exception:`, error);
    throw error;
  }
}

export async function fetchChannelStats(channelId: string): Promise<{
  subscriberCount: number;
  viewCount: number;
  videoCount: number;
  title: string;
  thumbnail: string;
  isMock: boolean;
  apiError?: string;
}> {
  const apiKey = (process.env.YOUTUBE_API_KEY || "").trim();
  if (!apiKey) {
    console.warn(`[YouTube Mock] Fetching stats for channel ${channelId}. Returning mock values.`);
    return {
      subscriberCount: 1820,
      viewCount: 51364,
      videoCount: 60,
      title: "Cosmo Alma TV (Simulado)",
      thumbnail: "",
      isMock: true,
    };
  }

  const url = new URL("https://www.googleapis.com/youtube/v3/channels");
  url.searchParams.append("key", apiKey);
  url.searchParams.append("id", channelId);
  url.searchParams.append("part", "statistics,snippet");

  const statsController = new AbortController();
  const statsTimeoutId = setTimeout(() => statsController.abort(), 4000);

  try {
    const response = await fetch(url.toString(), { signal: statsController.signal });
    clearTimeout(statsTimeoutId);
    if (response.ok) {
      const data = await response.json();
      const channel = data.items?.[0];
      if (!channel) {
        throw new Error("Canal não encontrado no YouTube.");
      }
      const stats = channel.statistics || {};
      return {
        subscriberCount: parseInt(stats.subscriberCount) || 1820,
        viewCount: parseInt(stats.viewCount) || 51364,
        videoCount: parseInt(stats.videoCount) || 60,
        title: channel.snippet?.title || "Cosmo Alma TV",
        thumbnail: channel.snippet?.thumbnails?.default?.url || "",
        isMock: false,
      };
    } else {
      const errText = await response.text();
      let parsedMsg = errText;
      try {
        const parsedJson = JSON.parse(errText);
        parsedMsg = parsedJson.error?.message || errText;
      } catch (_) {}
      throw new Error(`Erro na API do YouTube: ${parsedMsg}`);
    }
  } catch (err: any) {
    clearTimeout(statsTimeoutId);
    console.error("YouTube stats fetch exception:", err);
    return {
      subscriberCount: 1820,
      viewCount: 51364,
      videoCount: 60,
      title: "Cosmo Alma TV (Fallback)",
      thumbnail: "",
      isMock: true,
      apiError: err.message || "Erro desconhecido",
    };
  }
}

export interface EnrichedYoutubeVideo {
  youtube_video_id: string;
  title: string;
  description: string;
  published_at: string | null;
  duration_seconds: number;
  is_short: boolean;
  views: number;
  likes: number;
  comments: number;
}

/**
 * Converte duração ISO 8601 do YouTube (ex: PT1M23S, PT45S, PT1H02M10S) em segundos.
 */
export function parseIsoDurationToSeconds(iso: string | null | undefined): number {
  if (!iso) return 0;
  const match = String(iso).match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const hours = parseInt(match[1] || "0", 10);
  const minutes = parseInt(match[2] || "0", 10);
  const seconds = parseInt(match[3] || "0", 10);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Coleta vídeos da playlist/canal do criador via `playlistItems` e enriquece em lotes de até 50 IDs
 * usando `videos?part=snippet,contentDetails,statistics` para preencher duração, is_short e métricas.
 */
export async function fetchEnrichedPlaylistVideos(
  playlistOrChannelId: string,
  maxPages = 3
): Promise<EnrichedYoutubeVideo[]> {
  const apiKey = (process.env.YOUTUBE_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("YOUTUBE_API_KEY não configurada no servidor.");
  }

  let targetPlaylistId = (playlistOrChannelId || "").trim();
  if (!targetPlaylistId) {
    throw new Error("ID da playlist/canal do YouTube não configurado para este criador.");
  }
  if (targetPlaylistId.startsWith("UC")) {
    targetPlaylistId = "UU" + targetPlaylistId.substring(2);
  }

  const videoIds: string[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < maxPages; page++) {
    const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
    url.searchParams.set("key", apiKey);
    url.searchParams.set("playlistId", targetPlaylistId);
    url.searchParams.set("part", "snippet,contentDetails");
    url.searchParams.set("maxResults", "50");
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const res = await fetch(url.toString());
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`YouTube playlistItems erro (${res.status}): ${errText.slice(0, 300)}`);
    }
    const data = await res.json();
    const items = Array.isArray(data.items) ? data.items : [];
    for (const item of items) {
      const vid = item?.contentDetails?.videoId || item?.snippet?.resourceId?.videoId;
      if (vid && !videoIds.includes(vid)) {
        videoIds.push(vid);
      }
    }
    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }

  if (videoIds.length === 0) return [];

  const enriched: EnrichedYoutubeVideo[] = [];

  for (let i = 0; i < videoIds.length; i += 50) {
    const chunk = videoIds.slice(i, i + 50);
    const vUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
    vUrl.searchParams.set("key", apiKey);
    vUrl.searchParams.set("id", chunk.join(","));
    vUrl.searchParams.set("part", "snippet,contentDetails,statistics");

    const vRes = await fetch(vUrl.toString());
    if (!vRes.ok) {
      const errText = await vRes.text();
      throw new Error(`YouTube videos erro (${vRes.status}): ${errText.slice(0, 300)}`);
    }
    const vData = await vRes.json();
    const vItems = Array.isArray(vData.items) ? vData.items : [];

    for (const item of vItems) {
      const title = String(item?.snippet?.title || "").trim();
      if (!title || title === "Deleted video" || title === "Private video") continue;
      const durationSeconds = parseIsoDurationToSeconds(item?.contentDetails?.duration);
      const description = String(item?.snippet?.description || "");
      const hasShortsTag = /#shorts\b/i.test(`${title} ${description}`);
      // YouTube Shorts clássicos <= 60s (ou marcados #shorts até 180s)
      const isShort = (durationSeconds > 0 && durationSeconds <= 65) || (hasShortsTag && durationSeconds <= 180);

      enriched.push({
        youtube_video_id: String(item.id),
        title: title.slice(0, 500),
        description: description.slice(0, 4000),
        published_at: item?.snippet?.publishedAt || null,
        duration_seconds: durationSeconds,
        is_short: isShort,
        views: parseInt(item?.statistics?.viewCount || "0", 10) || 0,
        likes: parseInt(item?.statistics?.likeCount || "0", 10) || 0,
        comments: parseInt(item?.statistics?.commentCount || "0", 10) || 0,
      });
    }
  }

  return enriched;
}

export interface ResolvedReferenceChannel {
  channelKey: string;
  channelId: string;
  channelTitle: string;
  uploadsPlaylistId: string;
}

/**
 * Resolve um identificador público do YouTube (@handle, URL de canal, UC..., ou Playlist PL...)
 * para uso no Radar de Outliers usando apenas a YouTube Data API v3 oficial (1 unidade de quota).
 */
export async function resolveYoutubeReferenceChannel(
  rawInput: string
): Promise<ResolvedReferenceChannel> {
  const apiKey = (process.env.YOUTUBE_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("YOUTUBE_API_KEY não configurada no servidor.");
  }

  const trimmed = String(rawInput || "").trim();
  if (!trimmed) {
    throw new Error("Informe um @handle, URL de canal ou ID do YouTube.");
  }

  // Extrai handle, channelId ou playlistId de URL ou texto direto
  let handle: string | null = null;
  let channelId: string | null = null;
  let playlistId: string | null = null;

  const listMatch = trimmed.match(/[?&]list=([A-Za-z0-9_-]{10,})/);
  if (listMatch) {
    playlistId = listMatch[1];
  } else if (/^(PL|UU)[A-Za-z0-9_-]{10,}$/.test(trimmed)) {
    playlistId = trimmed;
  }

  const channelUrlMatch = trimmed.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{10,})/i);
  if (channelUrlMatch) {
    channelId = channelUrlMatch[1];
  } else if (/^UC[A-Za-z0-9_-]{10,}$/.test(trimmed)) {
    channelId = trimmed;
  }

  const handleUrlMatch = trimmed.match(/youtube\.com\/@([A-Za-z0-9._-]{2,60})/i);
  if (handleUrlMatch) {
    handle = handleUrlMatch[1];
  } else if (/^@?[A-Za-z0-9._-]{2,60}$/.test(trimmed) && !channelId && !playlistId) {
    handle = trimmed.replace(/^@/, "");
  }

  if (playlistId && !channelId && !handle) {
    return {
      channelKey: `pl:${playlistId}`,
      channelId: playlistId,
      channelTitle: `Playlist ${playlistId.slice(0, 12)}`,
      uploadsPlaylistId: playlistId,
    };
  }

  const url = new URL("https://www.googleapis.com/youtube/v3/channels");
  url.searchParams.set("key", apiKey);
  url.searchParams.set("part", "snippet,contentDetails");
  if (channelId) {
    url.searchParams.set("id", channelId);
  } else if (handle) {
    url.searchParams.set("forHandle", handle);
  } else {
    throw new Error(
      `Formato não reconhecido ("${trimmed.slice(0, 40)}"). Use @handle, link do canal YouTube, ID UC... ou playlist PL...`
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`YouTube channels erro (${res.status}): ${errText.slice(0, 220)}`);
    }
    const data = await res.json();
    const item = data?.items?.[0];
    if (!item?.id) {
      throw new Error(`Canal "${trimmed}" não encontrado na YouTube Data API.`);
    }
    const resolvedId = String(item.id);
    const uploads =
      item?.contentDetails?.relatedPlaylists?.uploads ||
      (resolvedId.startsWith("UC") ? "UU" + resolvedId.slice(2) : resolvedId);
    return {
      channelKey: `ch:${resolvedId}`,
      channelId: resolvedId,
      channelTitle: String(item?.snippet?.title || trimmed).slice(0, 200),
      uploadsPlaylistId: String(uploads),
    };
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err?.name === "AbortError") {
      throw new Error(`Tempo limite esgotado ao resolver canal "${trimmed}".`);
    }
    throw err;
  }
}
