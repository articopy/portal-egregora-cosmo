import { NextResponse } from "next/server";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { buildPautaV2Export } from "@/lib/agents/skills/skill3-roteiro-crossref";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; pautaId: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ detail: "Sessão inválida ou expirada." }, { status: 401 });
  }

  try {
    const { id, pautaId } = await params;
    const condomino = await queryOne<any>(
      `SELECT id, nome_comercial, email FROM condominos WHERE id = ? LIMIT 1`,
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
      return NextResponse.json({ detail: "Acesso proibido." }, { status: 403 });
    }

    const pauta = await queryOne<any>(
      `SELECT * FROM pautas_v2 WHERE id = ? AND condomino_id = ? LIMIT 1`,
      [pautaId, id]
    );
    if (!pauta) {
      return NextResponse.json({ detail: "Pauta não encontrada." }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const rawFmt = (searchParams.get("format") || "md").toLowerCase();
    const format: "md" | "txt" | "docx" =
      rawFmt === "docx" ? "docx" : rawFmt === "txt" ? "txt" : "md";

    const exported = buildPautaV2Export(pauta, condomino.nome_comercial, format);
    const body =
      typeof exported.content === "string"
        ? exported.content
        : new Uint8Array(exported.content);

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": exported.contentType,
        "Content-Disposition": `attachment; filename="${exported.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    console.error("[GET /api/condominos/[id]/pautas-v2/[pautaId]/export]", err);
    return NextResponse.json({ detail: err.message || "Falha ao exportar roteiro." }, { status: 500 });
  }
}
