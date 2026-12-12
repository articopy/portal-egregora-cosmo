import { NextResponse } from "next/server";
import { runWeeklyYoutubeAudit } from "@/lib/services/cron";
import { requireAdmin } from "@/lib/auth";

export async function POST(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    let overrides = null;
    try {
      const body = await request.json();
      overrides = body?.overrides || null;
    } catch {
      // Body may be empty
    }

    const result = await runWeeklyYoutubeAudit(overrides);
    return NextResponse.json(result);
  } catch (err: any) {
    console.error("Cron YouTube execution error:", err);
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
