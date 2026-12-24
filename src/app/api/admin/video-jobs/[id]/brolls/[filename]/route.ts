import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { readBrollImage } from "@/lib/broll-storage";

/**
 * GET /api/admin/video-jobs/[id]/brolls/[filename]
 * Serve a imagem B-Roll protegida para prévia no Storyboard Admin.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; filename: string }> }
) {
  const { error } = await requireAdmin(request);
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
      "Content-Disposition": `inline; filename="${file.safeFilename}"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
