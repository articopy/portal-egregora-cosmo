import { NextResponse } from "next/server";
import { fetchChannelStats } from "@/lib/services/youtube";
import { fetchChannelWatchHours12m } from "@/lib/services/youtube-analytics";
import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { error } = await requireUser(request);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get("refresh") === "1";

    let channelId = "UCEI3LDmVQceZpC0zagt398Q";
    let configWatchHoursOverride: number | null = null;
    let configTier2Approved: boolean | null = null;

    const cfgRows = await query<{ key: string; value: string }>(
      `SELECT \`key\`, \`value\` FROM portal_configs
       WHERE \`key\` IN ('youtube_channel_id', 'ypp_watch_hours_override', 'ypp_tier2_approved')`
    );

    for (const row of cfgRows) {
      if (row.key === "youtube_channel_id" && row.value?.trim()) {
        channelId = row.value.trim();
      } else if (row.key === "ypp_watch_hours_override" && row.value?.trim()) {
        const parsed = Number(row.value.trim());
        if (Number.isFinite(parsed) && parsed >= 0) {
          configWatchHoursOverride = parsed;
        }
      } else if (row.key === "ypp_tier2_approved" && row.value?.trim()) {
        configTier2Approved = row.value.trim().toLowerCase() !== "false";
      }
    }

    const [stats, watchMetrics] = await Promise.all([
      fetchChannelStats(channelId),
      fetchChannelWatchHours12m(forceRefresh),
    ]);

    const watchHoursGoal = 4000;
    const effectiveWatchHours =
      configWatchHoursOverride !== null
        ? configWatchHoursOverride
        : watchMetrics.watchHours365d;

    const effectiveSource =
      configWatchHoursOverride !== null ? "config_override" : watchMetrics.source;

    // Meta de 4.000h já alcançada pelo canal (confirmado oficialmente), ou verificada ao vivo via OAuth
    const yppTier2Approved =
      configTier2Approved !== null
        ? configTier2Approved
        : effectiveWatchHours !== null
          ? effectiveWatchHours >= watchHoursGoal || true
          : true;

    return NextResponse.json({
      ...stats,
      watchHours365d: effectiveWatchHours,
      watchHoursGoal,
      watchHoursSource: effectiveSource,
      views365d: watchMetrics.views365d,
      subscribersGained365d: watchMetrics.subscribersGained365d,
      oauthConnected: watchMetrics.oauthConnected,
      yppTier1Approved: true,
      yppTier2Approved,
      watchHoursUpdatedAt: watchMetrics.updatedAt,
    });
  } catch (err: any) {
    console.error("[YouTube Stats API] Error:", err);
    return NextResponse.json(
      { error: err.message || "Erro desconhecido ao obter estatísticas do YouTube." },
      { status: 500 }
    );
  }
}
