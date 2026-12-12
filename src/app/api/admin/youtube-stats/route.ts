import { NextResponse } from "next/server";
import { fetchChannelStats } from "@/lib/services/youtube";
import { queryOne } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { error } = await requireUser(request);
  if (error) return error;

  try {
    let channelId = "UCEI3LDmVQceZpC0zagt398Q";

    const row = await queryOne<{ value: string }>(
      `SELECT \`value\` FROM portal_configs WHERE \`key\` = 'youtube_channel_id' LIMIT 1`
    );

    if (row?.value) {
      channelId = row.value.trim();
    }

    const stats = await fetchChannelStats(channelId);
    return NextResponse.json(stats);
  } catch (err: any) {
    console.error("[YouTube Stats API] Error:", err);
    return NextResponse.json(
      { error: err.message || "Erro desconhecido ao obter estatísticas do YouTube." },
      { status: 500 }
    );
  }
}
