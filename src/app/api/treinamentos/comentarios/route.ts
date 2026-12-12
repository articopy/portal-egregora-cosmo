import { NextRequest, NextResponse } from "next/server";
import { execute, newId, queryOne } from "@/lib/db";
import { sendDoubtSubmittedNotification, sendDoubtAnsweredNotification } from "@/lib/services/email";
import { requireUser, isUserAdmin } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const { user, error: authError } = await requireUser(req);
  if (authError || !user) return authError!;

  try {
    const body = await req.json();
    const admin = isUserAdmin(user);
    const finalAutorRole = admin ? "admin" : "creator";
    let finalAutorNome = body.autor_nome || user.nome || (admin ? "Administração" : "Criador");
    let finalAutorId: string | null = body.autor_id || user.condomino_id || null;
    let finalAutorEmail: string | null = user.email || null;

    const {
      aula_id,
      comentario,
      resposta_de_id,
      aula_titulo,
      modulo_titulo,
      duvida_original_texto,
      criador_original_email,
      criador_original_nome,
    } = body;

    if (!aula_id || !comentario || !String(comentario).trim()) {
      return NextResponse.json({ error: "Aula e Comentário são obrigatórios" }, { status: 400 });
    }

    if (finalAutorRole !== "admin" && finalAutorEmail) {
      const condByEmail = await queryOne<any>(
        `SELECT id, nome_comercial, email FROM condominos WHERE LOWER(email) = LOWER(?) LIMIT 1`,
        [finalAutorEmail.trim()]
      );
      if (condByEmail) {
        finalAutorNome = condByEmail.nome_comercial;
        finalAutorId = condByEmail.id;
        finalAutorEmail = condByEmail.email;
      }
    }

    const id = newId();
    await execute(
      `INSERT INTO treinamento_comentarios
         (id, aula_id, autor_id, autor_nome, autor_role, comentario, resposta_de_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        aula_id,
        finalAutorId,
        finalAutorNome,
        finalAutorRole,
        String(comentario).trim(),
        resposta_de_id || null,
      ]
    );

    const newComment = await queryOne<any>(
      `SELECT * FROM treinamento_comentarios WHERE id = ? LIMIT 1`,
      [id]
    );

    if (resposta_de_id) {
      let targetEmail = criador_original_email;
      let targetName = criador_original_nome || "Criador";
      let originalQuestion = duvida_original_texto || "";

      const parentComment = await queryOne<any>(
        `SELECT * FROM treinamento_comentarios WHERE id = ? LIMIT 1`,
        [resposta_de_id]
      );

      if (parentComment) {
        originalQuestion = parentComment.comentario || originalQuestion;
        targetName = parentComment.autor_nome || targetName;

        if (parentComment.autor_id) {
          const cond = await queryOne<any>(
            `SELECT email, nome_comercial FROM condominos WHERE id = ? LIMIT 1`,
            [parentComment.autor_id]
          );
          if (cond) {
            if (cond.email) targetEmail = cond.email;
            if (cond.nome_comercial) targetName = cond.nome_comercial;
          }
        }
      }

      if (targetEmail) {
        sendDoubtAnsweredNotification({
          creatorName: targetName,
          creatorEmail: targetEmail,
          aulaTitulo: aula_titulo || "Videoaula",
          moduloTitulo: modulo_titulo,
          duvidaTexto: originalQuestion,
          respostaTexto: String(comentario).trim(),
          adminName: finalAutorNome || "Administração Cosmo Alma TV",
        }).catch((e) => console.error("Erro ao notificar resposta ao criador:", e));
      }
    } else {
      sendDoubtSubmittedNotification({
        creatorName: finalAutorNome,
        creatorEmail: finalAutorEmail || undefined,
        aulaTitulo: aula_titulo || "Videoaula",
        moduloTitulo: modulo_titulo,
        duvidaTexto: String(comentario).trim(),
      }).catch((e) => console.error("Erro ao disparar notificações de dúvida:", e));
    }

    return NextResponse.json({ success: true, comment: newComment });
  } catch (err: any) {
    console.error("Erro na rota de comentários:", err);
    return NextResponse.json({ error: err.message || "Erro interno" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { user, error: authError } = await requireUser(req);
  if (authError || !user) return authError!;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "ID do comentário é obrigatório." }, { status: 400 });
    }

    const comment = await queryOne<any>(
      `SELECT * FROM treinamento_comentarios WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!comment) {
      return NextResponse.json({ error: "Comentário não encontrado." }, { status: 404 });
    }

    const admin = isUserAdmin(user);
    const isOwner = user.condomino_id && comment.autor_id === user.condomino_id;
    if (!admin && !isOwner) {
      return NextResponse.json({ error: "Acesso proibido." }, { status: 403 });
    }

    await execute(`DELETE FROM treinamento_comentarios WHERE id = ?`, [id]);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Erro interno" }, { status: 500 });
  }
}
