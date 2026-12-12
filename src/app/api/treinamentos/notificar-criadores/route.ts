import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import {
  sendNewTrainingNotification,
  sendIndividualTrainingReminderNotification,
} from "@/lib/services/email";
import { requireAdmin } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const { error: authError } = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const { condominoId, moduloId, moduloData, aulasData, adminName } = body;

    if (condominoId) {
      const condomino = await queryOne<any>(`SELECT * FROM condominos WHERE id = ? LIMIT 1`, [
        condominoId,
      ]);

      if (!condomino) {
        return NextResponse.json({ error: "Condômino não encontrado" }, { status: 404 });
      }
      if (!condomino.email || !condomino.email.includes("@")) {
        return NextResponse.json(
          { error: `O condômino ${condomino.nome_comercial} não possui um e-mail válido cadastrado.` },
          { status: 400 }
        );
      }

      if (moduloId || moduloData) {
        let modulo = moduloData;
        if (!modulo && moduloId) {
          modulo = await queryOne<any>(
            `SELECT * FROM treinamento_modulos WHERE id = ? LIMIT 1`,
            [moduloId]
          );
        }

        let aulas = aulasData;
        if (!aulas && modulo?.id) {
          aulas = await query<any>(
            `SELECT * FROM treinamento_aulas WHERE modulo_id = ? ORDER BY ordem ASC`,
            [modulo.id]
          );
        }

        if (modulo) {
          await sendNewTrainingNotification({
            modulo,
            aulas: aulas || [],
            recipients: [condomino.email],
          });

          return NextResponse.json({
            success: true,
            message: `Notificação da trilha "${modulo.titulo}" enviada para ${condomino.nome_comercial} (${condomino.email}) com sucesso!`,
          });
        }
      }

      const mandatoryModules = await query<any>(
        `SELECT * FROM treinamento_modulos WHERE ativo = 1 AND obrigatorio = 1 ORDER BY ordem ASC`
      );

      const userProgress = await query<{ aula_id: string }>(
        `SELECT aula_id FROM treinamento_progresso WHERE condomino_id = ? AND concluido = 1`,
        [condomino.id]
      );
      const completedAulaIds = new Set(userProgress.map((p) => p.aula_id));

      let allMandatoryAulas: any[] = [];
      if (mandatoryModules.length > 0) {
        const placeholders = mandatoryModules.map(() => "?").join(",");
        allMandatoryAulas = await query<any>(
          `SELECT * FROM treinamento_aulas WHERE modulo_id IN (${placeholders})`,
          mandatoryModules.map((m) => m.id)
        );
      }

      const pendingModules = mandatoryModules.filter((mod) => {
        const modAulas = allMandatoryAulas.filter((a) => a.modulo_id === mod.id);
        if (modAulas.length === 0) return false;
        return modAulas.some((a) => !completedAulaIds.has(a.id));
      });

      await sendIndividualTrainingReminderNotification({
        creator: condomino,
        pendingModules: pendingModules.length > 0 ? pendingModules : mandatoryModules,
        adminName,
      });

      return NextResponse.json({
        success: true,
        message: `Lembrete de treinamento enviado com sucesso para ${condomino.nome_comercial} (${condomino.email})!`,
      });
    }

    if (!moduloId && !moduloData) {
      return NextResponse.json({ error: "Módulo não informado para envio em massa" }, { status: 400 });
    }

    let modulo = moduloData;
    if (!modulo && moduloId) {
      modulo = await queryOne<any>(`SELECT * FROM treinamento_modulos WHERE id = ? LIMIT 1`, [
        moduloId,
      ]);
    }
    if (!modulo) {
      return NextResponse.json({ error: "Módulo não encontrado" }, { status: 404 });
    }

    let aulas = aulasData;
    if (!aulas && modulo.id) {
      aulas = await query<any>(
        `SELECT * FROM treinamento_aulas WHERE modulo_id = ? ORDER BY ordem ASC`,
        [modulo.id]
      );
    }

    const condominos = await query<{ email: string }>(
      `SELECT email FROM condominos`
    );

    let recipientEmails = condominos
      .map((c) => c.email?.trim())
      .filter((email): email is string => Boolean(email && email.includes("@")));

    if (recipientEmails.length === 0) {
      recipientEmails = (process.env.ADMIN_EMAILS || "")
        .split(",")
        .map((e) => e.trim())
        .filter(Boolean);
    }

    if (recipientEmails.length === 0) {
      return NextResponse.json(
        { error: "Nenhum e-mail de criador encontrado para envio." },
        { status: 400 }
      );
    }

    await sendNewTrainingNotification({
      modulo,
      aulas: aulas || [],
      recipients: recipientEmails,
    });

    return NextResponse.json({
      success: true,
      message: `Notificação enviada com sucesso para ${recipientEmails.length} destinatário(s).`,
      count: recipientEmails.length,
      recipients: recipientEmails,
    });
  } catch (err: any) {
    console.error("Erro ao notificar criadores sobre treinamento:", err);
    return NextResponse.json({ error: err.message || "Erro interno ao disparar e-mails" }, { status: 500 });
  }
}
