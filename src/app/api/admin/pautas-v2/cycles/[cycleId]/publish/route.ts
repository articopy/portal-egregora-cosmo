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

async function ensureCreatorAuthAccess(condomino: {
  id: string;
  email: string;
  nome_completo?: string | null;
  nome_comercial?: string | null;
}) {
  const email = String(condomino.email || "").trim().toLowerCase();
  if (!email) return;

  const existing = await queryOne<any>(
    `SELECT id, role, condomino_id, ativo FROM auth_users WHERE LOWER(email) = ? LIMIT 1`,
    [email]
  );

  if (existing) {
    if (!existing.ativo || (!existing.condomino_id && existing.role === "creator")) {
      await execute(
        `UPDATE auth_users SET ativo = 1, condomino_id = COALESCE(condomino_id, ?) WHERE id = ?`,
        [condomino.id, existing.id]
      );
    }
    return;
  }

  const role = isEmailAdmin(email) ? "admin" : "creator";
  await execute(
    `INSERT INTO auth_users (id, email, nome, password_hash, role, condomino_id, ativo)
     VALUES (?, ?, ?, NULL, ?, ?, 1)`,
    [
      newId(),
      email,
      condomino.nome_comercial || condomino.nome_completo || email.split("@")[0],
      role,
      condomino.id,
    ]
  );
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ cycleId: string }> }
) {
  const { user, error } = await requireAdmin(request);
  if (error || !user) return error!;

  try {
    const { cycleId } = await params;
    const body = await request.json().catch(() => ({}));
    const notifyCreator = body?.notifyCreator !== false;

    const cycle = await queryOne<any>(
      `SELECT ec.*, c.nome_comercial, c.nome_completo, c.email AS creator_email, c.telefone AS creator_phone
       FROM editorial_cycles ec
       JOIN condominos c ON c.id = ec.condomino_id
       WHERE ec.id = ? LIMIT 1`,
      [cycleId]
    );

    if (!cycle) {
      return NextResponse.json({ detail: "Ciclo editorial não encontrado." }, { status: 404 });
    }

    const nowSql = toMysqlDatetime(new Date());

    // Garante que o criador tem acesso ativo na tabela auth_users
    await ensureCreatorAuthAccess({
      id: cycle.condomino_id,
      email: cycle.creator_email,
      nome_completo: cycle.nome_completo,
      nome_comercial: cycle.nome_comercial,
    });

    const forceApproveReview = Boolean(body?.forceApproveReview);
    const statusFilter = forceApproveReview
      ? "status IN ('ai_draft', 'production_review')"
      : "status = 'ai_draft'";

    const upd = await execute(
      `UPDATE pautas_v2 SET status = 'approved', updated_at = ?
       WHERE cycle_id = ? AND ${statusFilter}`,
      [nowSql, cycleId]
    );

    await execute(
      `UPDATE editorial_cycles
       SET status = 'published_to_creator', approved_by = ?, updated_at = ?
       WHERE id = ?`,
      [user.email, nowSql, cycleId]
    );

    const approvedPautas = await query<any>(
      `SELECT p.formato, p.semana, p.titulo, p.sinopse, p.gancho_inicial,
              p.referenced_youtube_video_id, y.title AS referenced_video_title
       FROM pautas_v2 p
       LEFT JOIN youtube_videos_catalog y
         ON y.condomino_id = p.condomino_id AND y.youtube_video_id = p.referenced_youtube_video_id
       WHERE p.cycle_id = ? AND p.status IN ('approved', 'recorded')
       ORDER BY p.formato ASC, p.semana ASC, p.created_at ASC`,
      [cycleId]
    );

    const creatorDisplayName = cycle.nome_comercial || cycle.nome_completo || "Criador";
    const whatsappText = buildEditorialCycleWhatsAppMessage({
      creatorName: creatorDisplayName,
      creatorEmail: cycle.creator_email || "",
      competencia: cycle.competencia,
      pautas: approvedPautas,
    });
    const whatsappUrl = buildWhatsappUrl(cycle.creator_phone, whatsappText);

    let emailSent = false;
    let messageId: string | null = null;
    let emailError: string | null = null;

    if (notifyCreator && cycle.creator_email) {
      try {
        const res = await sendEditorialCycleEmail({
          creatorName: creatorDisplayName,
          creatorEmail: cycle.creator_email,
          competencia: cycle.competencia,
          pautas: approvedPautas,
        });
        emailSent = Boolean(res?.success || res?.messageId);
        messageId = res?.messageId || null;
      } catch (mailErr: any) {
        emailError = mailErr?.message || "Erro desconhecido no envio SMTP.";
        console.error("[publish cycle] Falha ao enviar e-mail ao criador:", mailErr);
      }
    }

    await execute(
      `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
       VALUES (?, 'PAUTAS_V2', ?, ?, ?)`,
      [
        newId(),
        `Ciclo ${cycle.competencia} de "${creatorDisplayName}" publicado (${approvedPautas.length} pautas). E-mail: ${
          emailSent ? `ENVIADO (${cycle.creator_email})` : `NÃO ENVIADO (${emailError || "desativado"})`
        }.`,
        user.email,
        nowSql,
      ]
    ).catch(() => {});

    return NextResponse.json({
      status: "ok",
      cycleId,
      competencia: cycle.competencia,
      promotedCount: upd.affectedRows,
      totalApproved: approvedPautas.length,
      creatorEmail: cycle.creator_email,
      creatorPhone: cycle.creator_phone || null,
      emailSent,
      messageId,
      emailError,
      whatsappText,
      whatsappUrl,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/pautas-v2/cycles/[cycleId]/publish]", err);
    return NextResponse.json({ detail: err.message || "Falha ao publicar ciclo editorial." }, { status: 500 });
  }
}
