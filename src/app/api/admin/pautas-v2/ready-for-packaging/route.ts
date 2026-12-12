import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";

/**
 * GET /api/admin/pautas-v2/ready-for-packaging
 * Lista pautas gravadas (`recorded`) e aprovadas (`approved`) para embalagem SEO/GEO
 * direta no Otimizador YouTube (Skill 4 — Uso Exclusivo Gestão).
 */
export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const url = new URL(request.url);
    const condominoId = url.searchParams.get("condominoId")?.trim() || null;

    const params: any[] = [];
    let whereExtra = "";
    if (condominoId) {
      whereExtra = " AND p.condomino_id = ?";
      params.push(condominoId);
    }

    const rows = await query<any>(
      `SELECT p.id, p.cycle_id, p.condomino_id, p.formato, p.ordem_no_ciclo, p.titulo,
              p.sinopse, p.gancho_inicial, p.status, p.data_sugerida, p.updated_at,
              LEFT(COALESCE(p.roteiro_markdown, ''), 2000) AS roteiro_preview,
              (p.roteiro_markdown IS NOT NULL AND CHAR_LENGTH(p.roteiro_markdown) > 0) AS has_roteiro,
              c.nome_comercial, c.nome_completo,
              ec.competencia
       FROM pautas_v2 p
       JOIN condominos c ON c.id = p.condomino_id
       JOIN editorial_cycles ec ON ec.id = p.cycle_id
       WHERE p.status IN ('recorded', 'approved')${whereExtra}
       ORDER BY (p.status = 'recorded') DESC, ec.competencia DESC, p.updated_at DESC
       LIMIT 50`,
      params
    );

    return NextResponse.json({
      items: rows.map((r) => ({
        ...r,
        has_roteiro: Boolean(r.has_roteiro),
      })),
    });
  } catch (err: any) {
    console.error("[GET /api/admin/pautas-v2/ready-for-packaging]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao listar pautas prontas para embalagem." },
      { status: 500 }
    );
  }
}
