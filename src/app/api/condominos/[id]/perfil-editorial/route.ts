import { NextResponse } from "next/server";
import { execute, parseJson, queryOne } from "@/lib/db";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
    }

    const { id } = await params;
    const condomino = await queryOne<any>(
      `SELECT id, nome_comercial, email, perfil_editorial, youtube_id FROM condominos WHERE id = ? LIMIT 1`,
      [id]
    );

    if (!condomino) {
      return NextResponse.json({ error: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json({ error: "Acesso proibido." }, { status: 403 });
    }

    const pe = parseJson<any>(condomino.perfil_editorial, {});
    const defaultNomePrograma = pe?.nome_programa || condomino.nome_comercial || "";

    return NextResponse.json({
      success: true,
      perfil_editorial: {
        nome_programa: defaultNomePrograma,
        nicho: pe?.nicho || "",
        tom_de_voz: pe?.tom_de_voz || "",
        pilares: pe?.pilares || [],
        publico_alvo: pe?.publico_alvo || "",
        linhas_vermelhas: pe?.linhas_vermelhas || "",
        logo_url: pe?.logo_url || "",
      },
    });
  } catch (error: any) {
    console.error("[Perfil Editorial API] Erro no GET:", error);
    return NextResponse.json({ error: "Erro interno do servidor." }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    const condomino = await queryOne<any>(
      `SELECT id, email, perfil_editorial FROM condominos WHERE id = ? LIMIT 1`,
      [id]
    );

    if (!condomino) {
      return NextResponse.json({ error: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json({ error: "Acesso proibido." }, { status: 403 });
    }

    const currentPe = parseJson<any>(condomino.perfil_editorial, {});
    const perfil = {
      nome_programa: (body.nome_programa ?? currentPe?.nome_programa ?? "").trim(),
      nicho: (body.nicho ?? currentPe?.nicho ?? "").trim(),
      tom_de_voz: (body.tom_de_voz ?? currentPe?.tom_de_voz ?? "").trim(),
      pilares: Array.isArray(body.pilares)
        ? body.pilares.map((p: any) => String(p).trim()).filter(Boolean)
        : currentPe?.pilares || [],
      publico_alvo: (body.publico_alvo ?? currentPe?.publico_alvo ?? "").trim(),
      linhas_vermelhas: (body.linhas_vermelhas ?? currentPe?.linhas_vermelhas ?? "").trim(),
      logo_url: body.logo_url !== undefined ? body.logo_url : currentPe?.logo_url || "",
    };

    await execute(`UPDATE condominos SET perfil_editorial = ? WHERE id = ?`, [
      JSON.stringify(perfil),
      id,
    ]);

    return NextResponse.json({
      success: true,
      perfil_editorial: perfil,
    });
  } catch (error: any) {
    console.error("[Perfil Editorial API] Erro no PUT:", error);
    return NextResponse.json({ error: "Erro interno ao salvar DNA Editorial." }, { status: 500 });
  }
}
