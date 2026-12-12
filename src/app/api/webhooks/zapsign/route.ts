import { NextResponse } from "next/server";
import { execute, queryOne } from "@/lib/db";
import { createCustomer, createSubscription } from "@/lib/services/asaas";
import { sendCreatorSignedNotification } from "@/lib/services/email";
import { verifyWebhookSecret } from "@/lib/webhook-auth";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  if (!rateLimit(`webhook-zapsign:${getClientIp(request)}`, 60, 60_000)) {
    return NextResponse.json({ detail: "Limite de requisições excedido." }, { status: 429 });
  }
  if (!verifyWebhookSecret(request)) {
    return NextResponse.json({ detail: "Não autorizado." }, { status: 401 });
  }

  try {
    const payload = await request.json();
    const event = payload.event;
    const docToken = payload.token;

    if (!docToken) {
      return NextResponse.json({ detail: "Token do documento não informado no payload." }, { status: 400 });
    }

    if (event !== "doc_signed") {
      return NextResponse.json({
        status: "ignored",
        message: `Evento "${event}" não requer ativação. Apenas "doc_signed" é processado.`,
      });
    }

    const condomino = await queryOne<any>(
      `SELECT * FROM condominos WHERE zapsign_doc_id = ? LIMIT 1`,
      [docToken]
    );

    if (!condomino) {
      return NextResponse.json(
        { detail: "Condômino não encontrado para o token do ZapSign informado." },
        { status: 404 }
      );
    }

    if (condomino.status !== "AGUARDANDO_ASSINATURA") {
      return NextResponse.json({
        status: "ignored",
        message: `Condômino já está no status: ${condomino.status}`,
      });
    }

    try {
      const asaasCustomerId = await createCustomer(
        condomino.nome_completo,
        condomino.email,
        condomino.cnpj_cpf,
        condomino.telefone
      );
      await createSubscription(asaasCustomerId, 100.0);

      await execute(
        `UPDATE condominos SET asaas_id = ?, status = 'ATIVO_PENDENTE_PAGAMENTO' WHERE id = ?`,
        [asaasCustomerId, condomino.id]
      );

      try {
        await sendCreatorSignedNotification({ ...condomino, asaas_id: asaasCustomerId });
      } catch (mailErr) {
        console.error("Failed to send creator signed email notification:", mailErr);
      }

      return NextResponse.json({
        status: "success",
        message: `Assinatura criada no Asaas para ${condomino.nome_comercial} com sucesso.`,
      });
    } catch (asaasErr: any) {
      console.error("[ZapSign Webhook] Error during Asaas provisioning:", asaasErr);
      return NextResponse.json(
        { detail: `Erro no processamento pós-assinatura (Asaas): ${asaasErr.message}` },
        { status: 500 }
      );
    }
  } catch (err: any) {
    console.error("[ZapSign Webhook] Fatal crash:", err);
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
