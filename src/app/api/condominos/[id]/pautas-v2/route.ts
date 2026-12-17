import { NextResponse } from "next/server";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { sanitizeNoThumbnailOutput } from "@/lib/agents/gemini-orchestrator";

function defaultCompetencia(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function parseJsonSafe<T>(val: any, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "object") return val as T;
  try {
    return JSON.parse(String(val)) as T;
  } catch {
    return fallback;
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ detail: "Sessão inválida ou expirada." }, { status: 401 });
  }

  try {
    const { id } = await params;
    const condomino = await queryOne<any>(
      `SELECT id, nome_comercial, nome_completo, email, drive_folder_url FROM condominos WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!condomino) {
      return NextResponse.json({ detail: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwner =
      user.condomino_id === condomino.id ||
      String(condomino.email || "").toLowerCase() === String(user.email || "").toLowerCase();
    if (!isAdmin && !isOwner) {
      return NextResponse.json({ detail: "Acesso proibido a estas pautas." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const competencia = (searchParams.get("competencia") || defaultCompetencia()).trim();

    const cycle = await queryOne<any>(
      `SELECT id, competencia, status, approved_by, created_at, updated_at
       FROM editorial_cycles
       WHERE condomino_id = ? AND competencia = ?
       LIMIT 1`,
      [id, competencia]
    );

    // Criador vê pautas aprovadas, gravadas ou suas próprias em revisão (não vê ai_draft interno antes da publicação)
    const statusClause = isAdmin
      ? "p.status <> 'archived'"
      : "p.status IN ('approved', 'recorded', 'production_review', 'creator_review')";

    let pautas: any[] = [];
    if (cycle) {
      const rows = await query<any>(
        `SELECT p.id, p.cycle_id, p.condomino_id, p.formato, p.semana, p.titulo,
                p.titulos_alternativos_json, p.sinopse, p.gancho_inicial, p.justificativa_viral,
                p.referenced_youtube_video_id, p.similarity_score, p.status,
                p.copilot_feedback_json, p.roteiro_markdown, p.teleprompter_text,
                p.demanda_edicao_id, p.created_at, p.updated_at,
                y.title AS referenced_video_title,
                d.status AS demanda_edicao_status
         FROM pautas_v2 p
         LEFT JOIN youtube_videos_catalog y
           ON y.condomino_id = p.condomino_id AND y.youtube_video_id = p.referenced_youtube_video_id
         LEFT JOIN demandas_edicao d
           ON d.id = p.demanda_edicao_id
         WHERE p.cycle_id = ? AND ${statusClause}
         ORDER BY p.semana ASC, p.created_at ASC`,
        [cycle.id]
      );

      pautas = rows.map((p) => {
        const clean = {
          ...p,
          titulos_alternativos: parseJsonSafe(p.titulos_alternativos_json, []),
          copilot_feedback: parseJsonSafe(p.copilot_feedback_json, null),
        };
        delete clean.titulos_alternativos_json;
        delete clean.copilot_feedback_json;
        return sanitizeNoThumbnailOutput(clean);
      });
    }

    const availableLongVideos = await query<any>(
      `SELECT youtube_video_id, title, views, published_at
       FROM youtube_videos_catalog
       WHERE condomino_id = ? AND is_short = 0
       ORDER BY views DESC, published_at DESC
       LIMIT 25`,
      [id]
    );

    const availableCyclesRaw = await query<any>(
      `SELECT ec.id, ec.competencia, ec.status,
              COUNT(p.id) AS total_pautas,
              SUM(CASE WHEN p.formato = 'long_4_month' THEN 1 ELSE 0 END) AS longs_count,
              SUM(CASE WHEN p.formato = 'short_12_month' THEN 1 ELSE 0 END) AS shorts_count,
              SUM(CASE WHEN p.status = 'approved' THEN 1 ELSE 0 END) AS ready_count,
              SUM(CASE WHEN p.status = 'recorded' THEN 1 ELSE 0 END) AS recorded_count,
              SUM(CASE WHEN d.status = 'PUBLICADO' THEN 1 ELSE 0 END) AS published_count
       FROM editorial_cycles ec
       LEFT JOIN pautas_v2 p ON p.cycle_id = ec.id AND ${statusClause}
       LEFT JOIN demandas_edicao d ON d.id = p.demanda_edicao_id
       WHERE ec.condomino_id = ?
       GROUP BY ec.id, ec.competencia, ec.status
       ORDER BY ec.competencia DESC
       LIMIT 12`,
      [id]
    );

    const availableCycles = availableCyclesRaw.map((c) => ({
      id: c.id,
      competencia: c.competencia,
      status: c.status,
      total_pautas: Number(c.total_pautas || 0),
      longs_count: Number(c.longs_count || 0),
      shorts_count: Number(c.shorts_count || 0),
      ready_count: Number(c.ready_count || 0),
      recorded_count: Number(c.recorded_count || 0),
      published_count: Number(c.published_count || 0),
    }));

    return NextResponse.json({
      competencia,
      cycle: cycle || null,
      availableCycles,
      driveFolderUrl: condomino.drive_folder_url || null,
      longs: pautas.filter((p) => p.formato === "long_4_month"),
      shorts: pautas.filter((p) => p.formato === "short_12_month"),
      availableLongVideos,
    });
  } catch (err: any) {
    console.error("[GET /api/condominos/[id]/pautas-v2]", err);
    return NextResponse.json({ detail: err.message || "Erro ao carregar pautas do criador." }, { status: 500 });
  }
}
