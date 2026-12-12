import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { sendExecutiveBriefingToPartners } from "@/lib/agents/skills/skill5-diretoria-operacional";

/**
 * POST /api/admin/agents/diretoria-briefing/[id]/send
 * Dispara o Briefing Executivo por e-mail para todos os sócios ativos (ou e-mail de teste opcional).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const testEmail = String(body?.testEmail || "").trim();
    const overrideRecipients = testEmail && testEmail.includes("@") ? [testEmail] : undefined;

    const result = await sendExecutiveBriefingToPartners(id, overrideRecipients);
    return NextResponse.json({
      status: "ok",
      ...result,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/agents/diretoria-briefing/[id]/send]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao enviar Briefing Executivo por e-mail." },
      { status: 500 }
    );
  }
}
