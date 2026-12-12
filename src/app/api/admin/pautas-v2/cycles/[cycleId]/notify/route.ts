import { NextResponse } from "next/server";
import { requireAdmin, isEmailAdmin } from "@/lib/auth";
import { execute, newId, query, queryOne, toMysqlDatetime } from "@/lib/db";
import {
  buildEditorialCycleWhatsAppMessage,
  sendEditorialCycleEmail,
} from "@/lib/services/email";

function buildWhatsappUrl(phone: string | null | undefined, text: string): string {
  const digits = String(phone || "").replace(/\D/g, "");
  const normalized = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
  if (normalized.length >= 12) {
    return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

async function loadCycleBundle(cycleId: string) {
  const cycle = await queryOne<any>(
    `SELECT ec.*, c.nome_comercial, c.nome_completo, c.email AS creator_email, c.telefone AS creator_phone
     FROM editorial_cycles ec
     JOIN condominos c ON c.id = ec.condomino_id
     WHERE ec.id = ? LIMIT 1`,
    [cycleId]
  );
  if (!cycle) return null;

  const pautas = await query<any>(
    `SELECT p.formato, p.semana, p.titulo, p.sinopse, p.gancho_inicial,
            p.referenced_youtube_video_id, p.status, y.title AS referenced_video_title
     FROM pautas_v2 p
     LEFT JOIN youtube_videos_catalog y
       ON y.condomino_id = p.condomino_id AND y.youtube_video_id = p.referenced_youtube_video_id
     WHERE p.cycle_id = ? AND p.status IN ('approved', 'recorded')
     ORDER BY p.formato ASC, p.semana ASC, p.created_at ASC`,
    [cycleId]
  );

  // Se ainda não há pautas aprovadas, inclui rascunhos na prévia para que a gestão consiga visualizar o formato
  const previewPautas =
    pautas.length > 0
      ? pautas
      : await query<any>(
          `SELECT p.formato, p.semana, p.titulo, p.sinopse, p.gancho_inicial,
                  p.referenced_youtube_video_id, p.status, y.title AS referenced_video_title
           FROM pautas_v2 p
           LEFT JOIN youtube_videos_catalog y
             ON y.condomino_id = p.condomino_id AND y.youtube_video_id = p.referenced_youtube_video_id
           WHERE p.cycle_id = ? AND p.status <> 'archived'
           ORDER BY p.formato ASC, p.semana ASC, p.created_at ASC`,
          [cycleId]
        );

  const creatorName = cycle.nome_comercial || cycle.nome_completo || "Criador";
  const whatsappText = buildEditorialCycleWhatsAppMessage({
    creatorName,
    creatorEmail: cycle.creator_email || "",
    competencia: cycle.competencia,
    pautas: previewPautas,
  });

  return {
    cycle,
    creatorName,
    approvedPautas: pautas,
    previewPautas,
    whatsappText,
    whatsappUrl: buildWhatsappUrl(cycle.creator_phone, whatsappText),
  };
}

/**
 * GET: Retorna prévia da mensagem formatada para WhatsApp + metadados de envio sem disparar e-mail.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ cycleId: string }> }
) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { cycleId } = await params;
    const bundle = await loadCycleBundle(cycleId);
    if (!bundle) {
      return NextResponse.json({ detail: "Ciclo editorial não encontrado." }, { status: 404 });
    }

    return NextResponse.json({
      cycleId,
      competencia: bundle.cycle.competencia,
      creatorName: bundle.creatorName,
      creatorEmail: bundle.cycle.creator_email,
      creatorPhone: bundle.cycle.creator_phone || null,
      approvedCount: bundle.approvedPautas.length,
      totalPreviewCount: bundle.previewPautas.length,
      whatsappText: bundle.whatsappText,
      whatsappUrl: bundle.whatsappUrl,
    });
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || "Erro ao montar prévia de notificação." }, { status: 500 });
  }
}

/**
 * POST: Garante acesso do criador em `auth_users` e dispara o E-mail Executivo da Grade Editorial.
 * Opcionalmente aceita `testRecipientEmail` para enviar cópia de teste ao gestor.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ cycleId: string }> }
) {
  const { user, error } = await requireAdmin(request);
  if (error || !user) return error!;

  try {
    const { cycleId } = await params;
    const body = await request.json().catch(() => ({}));
    const testRecipientEmail =
      typeof body?.testRecipientEmail === "string" && body.testRecipientEmail.includes("@")
        ? body.testRecipientEmail.trim().toLowerCase()
        : null;

    const bundle = await loadCycleBundle(cycleId);
    if (!bundle) {
      return NextResponse.json({ detail: "Ciclo editorial não encontrado." }, { status: 404 });
    }

    const pautasToSend = bundle.approvedPautas.length > 0 ? bundle.approvedPautas : bundle.previewPautas;
    if (pautasToSend.length === 0) {
      return NextResponse.json(
        { detail: "Este ciclo ainda não possui pautas para enviar." },
        { status: 400 }
      );
    }

    const targetEmail = testRecipientEmail || String(bundle.cycle.creator_email || "").trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes("@")) {
      return NextResponse.json(
        { detail: "E-mail do criador não está preenchido no cadastro." },
        { status: 400 }
      );
    }

    // Garante que o criador tem acesso ativo em auth_users
    if (!testRecipientEmail) {
      const existingAuth = await queryOne<any>(
        `SELECT id, role, condomino_id, ativo FROM auth_users WHERE LOWER(email) = ? LIMIT 1`,
        [targetEmail]
      );
      if (existingAuth) {
        if (!existingAuth.ativo || (!existingAuth.condomino_id && existingAuth.role === "creator")) {
          await execute(
            `UPDATE auth_users SET ativo = 1, condomino_id = COALESCE(condomino_id, ?) WHERE id = ?`,
            [bundle.cycle.condomino_id, existingAuth.id]
          );
        }
      } else {
        await execute(
          `INSERT INTO auth_users (id, email, nome, password_hash, role, condomino_id, ativo)
           VALUES (?, ?, ?, NULL, ?, ?, 1)`,
          [
            newId(),
            targetEmail,
            bundle.creatorName,
            isEmailAdmin(targetEmail) ? "admin" : "creator",
            bundle.cycle.condomino_id,
          ]
        );
      }
    }

    const sendRes = await sendEditorialCycleEmail({
      creatorName: bundle.creatorName,
      creatorEmail: targetEmail,
      competencia: bundle.cycle.competencia,
      pautas: pautasToSend,
    });

    const nowSql = toMysqlDatetime(new Date());
    await execute(
      `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
       VALUES (?, 'PAUTAS_V2', ?, ?, ?)`,
      [
        newId(),
        `[Notificação E-mail] Grade ${bundle.cycle.competencia} de "${bundle.creatorName}" enviada para ${targetEmail} (${pautasToSend.length} pautas • msgId: ${sendRes?.messageId || "ok"}).`,
        user.email,
        nowSql,
      ]
    ).catch(() => {});

    return NextResponse.json({
      status: "ok",
      emailSent: true,
      recipient: targetEmail,
      messageId: sendRes?.messageId || null,
      pautasCount: pautasToSend.length,
      whatsappText: bundle.whatsappText,
      whatsappUrl: bundle.whatsappUrl,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/pautas-v2/cycles/[cycleId]/notify]", err);
    return NextResponse.json(
      { detail: `Falha no envio SMTP: ${err.message || "erro desconhecido"}` },
      { status: 500 }
    );
  }
}
