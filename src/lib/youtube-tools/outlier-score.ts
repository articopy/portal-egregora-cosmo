import { classifyHookFormula } from "./hooks-ptbr";

export interface RawChannelVideo {
  youtube_video_id: string;
  channel_id: string;
  channel_title: string;
  title: string;
  views: number;
  likes?: number;
  comments?: number;
  duration_seconds?: number;
  is_short?: boolean;
  published_at?: string | null;
  url?: string;
}

export interface RankedOutlierVideo {
  youtube_video_id: string;
  channel_id: string;
  channel_title: string;
  title: string;
  views: number;
  channel_median: number;
  multiple: number;
  formula_id: string | null;
  formula_name: string;
  duration_seconds: number;
  is_short: boolean;
  published_at: string | null;
  url: string;
}

export interface SkippedThinChannel {
  channel_id: string;
  channel_title: string;
  videos_found: number;
}

export interface OutlierAnalysisResult {
  total_videos_analyzed: number;
  channels_analyzed: number;
  min_multiple: number;
  outliers: RankedOutlierVideo[];
  skipped_thin_channels: SkippedThinChannel[];
  formula_distribution: Array<{ formula_name: string; count: number }>;
}

const MIN_VIDEOS_PER_CHANNEL = 4;

/** Calcula mediana exata de uma lista numérica. */
export function computeMedian(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

/**
 * Portagem TypeScript de `swipe.py` (/yt-viral):
 * Ranqueia vídeos públicos pelo múltiplo sobre a MEDIANA DO PRÓPRIO CANAL (`views / mediana`),
 * eliminando o viés de tamanho de canal e descartando canais com < 4 vídeos coletados.
 */
export function rankOutliers(
  videos: RawChannelVideo[],
  options?: {
    minMultiple?: number;
    includeShorts?: boolean;
    limit?: number;
  }
): OutlierAnalysisResult {
  const minMultiple = Math.max(1.1, options?.minMultiple ?? 2.0);
  const includeShorts = options?.includeShorts ?? false;
  const limit = Math.max(5, Math.min(60, options?.limit ?? 25));

  const filtered = includeShorts ? videos : videos.filter((v) => !v.is_short);

  const byChannel = new Map<string, RawChannelVideo[]>();
  for (const v of filtered) {
    const key = v.channel_id || v.channel_title || "desconhecido";
    const list = byChannel.get(key) || [];
    list.push(v);
    byChannel.set(key, list);
  }

  const ranked: RankedOutlierVideo[] = [];
  const skipped: SkippedThinChannel[] = [];

  for (const [channelKey, vids] of byChannel.entries()) {
    const channelTitle = vids[0]?.channel_title || channelKey;
    if (vids.length < MIN_VIDEOS_PER_CHANNEL) {
      skipped.push({
        channel_id: vids[0]?.channel_id || channelKey,
        channel_title: channelTitle,
        videos_found: vids.length,
      });
      continue;
    }

    const viewList = vids.map((v) => Math.max(0, Number(v.views) || 0));
    const median = computeMedian(viewList);
    if (median <= 0) continue;

    for (const v of vids) {
      const views = Math.max(0, Number(v.views) || 0);
      const multiple = Number((views / median).toFixed(2));
      if (multiple < minMultiple) continue;

      const classified = classifyHookFormula(v.title);
      ranked.push({
        youtube_video_id: v.youtube_video_id,
        channel_id: v.channel_id || channelKey,
        channel_title: channelTitle,
        title: v.title,
        views,
        channel_median: Math.round(median),
        multiple,
        formula_id: classified.formulaId,
        formula_name: classified.formulaName,
        duration_seconds: Number(v.duration_seconds || 0),
        is_short: Boolean(v.is_short),
        published_at: v.published_at || null,
        url: v.url || `https://www.youtube.com/watch?v=${v.youtube_video_id}`,
      });
    }
  }

  ranked.sort((a, b) => b.multiple - a.multiple || b.views - a.views);
  const topOutliers = ranked.slice(0, limit);

  const formulaCounts = new Map<string, number>();
  for (const item of topOutliers) {
    formulaCounts.set(item.formula_name, (formulaCounts.get(item.formula_name) || 0) + 1);
  }

  const formulaDistribution = Array.from(formulaCounts.entries())
    .map(([formula_name, count]) => ({ formula_name, count }))
    .sort((a, b) => b.count - a.count);

  return {
    total_videos_analyzed: filtered.length,
    channels_analyzed: byChannel.size - skipped.length,
    min_multiple: minMultiple,
    outliers: topOutliers,
    skipped_thin_channels: skipped,
    formula_distribution: formulaDistribution,
  };
}
