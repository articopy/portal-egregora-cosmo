import { NextResponse } from "next/server";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { verifyWebhookSecret } from "@/lib/webhook-auth";
import { queryOne } from "@/lib/db";
import { runSkill1MetricsDedup, syncCreatorYoutubeCatalog } from "@/lib/agents/skills/skill1-metrics-dedup";
import { runSkill2GenerateMonthlyGrid } from "@/lib/agents/skills/skill2-curadoria-triagem";

function defaultCompetencia(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Endpoint para cron externo (Hostinger hPanel / agendador):
 * Autenticação aceita `Authorization: Bearer <WEBHOOK_SECRET>` (compatível com `src/proxy.ts`)
 * ou sessão admin válida.
 * Processa NO MÁXIMO 1 criador pendente por chamada para evitar timeout do Phusion Passenger.
 */
export async function POST(request: Request) {
  const webhookOk = verifyWebhookSecret(request);
  let actorEmail = "cron@portal.cosmoalmatv.com.br";

  if (!webhookOk) {
    const user = await getAuthenticatedUser(request);
    if (!user || !isUserAdmin(user)) {
      return NextResponse.json({ detail: "Não autorizado." }, { status: 401 });
    }
    actorEmail = user.email;
  }

  try {
    const body = await request.json().catch(() => ({}));
    const competencia = String(body?.competencia || defaultCompetencia()).trim();

    if (!/^\d{4}-\d{2}$/.test(competencia)) {
      return NextResponse.json({ detail: "competencia inválida (esperado YYYY-MM)." }, { status: 400 });
    }

    // Seleciona o próximo criador ativo sem ciclo gerado na competência
    const nextCreator = await queryOne<any>(
      `SELECT c.id, c.nome_comercial, c.youtube_id
       FROM condominos c
       LEFT JOIN editorial_cycles ec
         ON ec.condomino_id = c.id AND ec.competencia = ?
       WHERE ec.id IS NULL
         AND c.status IN ('ATIVO_ADIMPLENTE', 'ATIVO_PENDENTE_PAGAMENTO')
       ORDER BY c.nome_comercial ASC
       LIMIT 1`,
      [competencia]
    );

    if (!nextCreator) {
      return NextResponse.json({
        status: "done",
        competencia,
        message: "Todos os criadores ativos já possuem ciclo gerado para esta competência.",
      });
    }

    let syncSummary = null;
    if (nextCreator.youtube_id) {
      try {
        syncSummary = await syncCreatorYoutubeCatalog(nextCreator.id, 25);
      } catch (syncErr: any) {
        console.warn("[cron/pautas-v2] Aviso ao sincronizar YouTube:", syncErr.message);
      }
    }

    const skill1 = await runSkill1MetricsDedup({
      condominoId: nextCreator.id,
      competencia,
    });

    const cycle = await runSkill2GenerateMonthlyGrid({
      condominoId: nextCreator.id,
      competencia,
      createdByEmail: actorEmail,
      dna: skill1.dna,
      skill1Report: skill1.output,
      availableLongVideos: skill1.availableLongVideos,
    });

    return NextResponse.json({
      status: "processed_one",
      competencia,
      creator: { id: nextCreator.id, nome_comercial: nextCreator.nome_comercial },
      syncSummary,
      cycle,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/cron/pautas-v2]", err);
    return NextResponse.json({ detail: err.message || "Erro na execução do cron de pautas v2." }, { status: 500 });
  }
}
