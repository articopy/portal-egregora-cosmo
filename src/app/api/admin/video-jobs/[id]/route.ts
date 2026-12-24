import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { formatVideoJobRow } from "@/lib/video-assets";

/**
 * GET /api/admin/video-jobs/[id]
 * Retorna detalhes completos do job, resumo de cortes, capítulos e player preview do Drive.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { id } = await params;
    const row = await queryOne<any>(`SELECT * FROM video_edit_jobs WHERE id = ? LIMIT 1`, [id]);
    if (!row) {
      return NextResponse.json({ detail: "Job de edição não encontrado." }, { status: 404 });
    }

    return NextResponse.json({
      job: {
        ...formatVideoJobRow(row),
        transcript_txt: row.transcript_txt || "",
        transcript_srt: row.transcript_srt || "",
      },
    });
  } catch (err: any) {
    console.error("[GET /api/admin/video-jobs/[id]]", err);
    return NextResponse.json({ detail: err.message || "Falha ao carregar job." }, { status: 500 });
  }
}
