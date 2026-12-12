import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { disconnectYoutubeOAuth, getYoutubeOAuthStatus } from "@/lib/services/youtube-analytics";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const status = await getYoutubeOAuthStatus(new URL(request.url).origin);
    return NextResponse.json(status);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Erro ao consultar status OAuth." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    await disconnectYoutubeOAuth();
    return NextResponse.json({ status: "disconnected" });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Erro ao desconectar OAuth." }, { status: 500 });
  }
}
