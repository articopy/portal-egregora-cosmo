import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { generateScriptDocxBuffer } from "@/lib/services/roteiros-ia";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; roteiroId: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
    }

    const { id, roteiroId } = await params;
    const { searchParams } = new URL(request.url);
    const format = (searchParams.get("format") || "md").toLowerCase();

    const condomino = await queryOne<any>(
      `SELECT nome_comercial, email FROM condominos WHERE id = ? LIMIT 1`,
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

    const roteiro = await queryOne<any>(
      `SELECT * FROM roteiros_criador WHERE id = ? AND condomino_id = ? LIMIT 1`,
      [roteiroId, id]
    );
    if (!roteiro) {
      return NextResponse.json({ error: "Roteiro não encontrado." }, { status: 404 });
    }

    const safeFilename = (roteiro.titulo || "roteiro")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .toLowerCase();

    if (format === "txt") {
      const text = roteiro.texto_teleprompter || roteiro.conteudo_blocos_markdown;
      return new NextResponse(text, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeFilename}_teleprompter.txt"`,
        },
      });
    }

    if (format === "md") {
      const mdContent = `# ${roteiro.titulo}\n\n${roteiro.conteudo_blocos_markdown}\n\n---\n### 📱 Shorts Spin-Off\n${
        roteiro.shorts_spin_off || "Nenhuma dica cadastrada."
      }`;
      return new NextResponse(mdContent, {
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeFilename}.md"`,
        },
      });
    }

    if (format === "docx") {
      const docxBuffer = generateScriptDocxBuffer({
        titulo: roteiro.titulo,
        conteudo_blocos_markdown: roteiro.conteudo_blocos_markdown,
        texto_teleprompter: roteiro.texto_teleprompter,
        shorts_spin_off: roteiro.shorts_spin_off,
        criadorNome: condomino.nome_comercial,
      });

      return new NextResponse(new Uint8Array(docxBuffer), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="${safeFilename}.docx"`,
        },
      });
    }

    return NextResponse.json({ error: 'Formato inválido. Use "txt", "md" ou "docx".' }, { status: 400 });
  } catch (error: any) {
    console.error("[Export Roteiro API] Erro:", error);
    return NextResponse.json({ error: "Erro interno ao exportar arquivo." }, { status: 500 });
  }
}
