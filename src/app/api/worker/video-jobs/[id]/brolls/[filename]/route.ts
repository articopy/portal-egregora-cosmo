import { NextResponse } from "next/server";
import { requireVideoWorkerAuth } from "@/lib/worker-auth";
import { readBrollImage } from "@/lib/broll-storage";

/**
 * GET /api/worker/video-jobs/[id]/brolls/[filename]
 * Endpoint autenticado por VIDEO_WORKER_SECRET para o container `video-worker`
 * baixar imagens B-Roll aprovadas na fase `render_only`.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; filename: string }> }
) {
  const { error } = requireVideoWorkerAuth(request);
  if (error) return error;

  const { id, filename } = await params;
  const file = readBrollImage(id, filename);
  if (!file) {
    return NextResponse.json({ detail: "Imagem B-Roll não encontrada." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${file.safeFilename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
