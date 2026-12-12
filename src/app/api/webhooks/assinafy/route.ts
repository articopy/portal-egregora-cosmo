import { NextResponse } from "next/server";
import { execute, queryOne } from "@/lib/db";
import { createCustomer, createSubscription } from "@/lib/services/asaas";
import { sendCreatorSignedNotification } from "@/lib/services/email";
import { verifyWebhookSecret } from "@/lib/webhook-auth";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  if (!rateLimit(`webhook-assinafy:${getClientIp(request)}`, 60, 60_000)) {
    return NextResponse.json({ detail: "Limite de requisições excedido." }, { status: 429 });
  }
  if (!verifyWebhookSecret(request)) {
    return NextResponse.json({ detail: "Não autorizado." }, { status: 401 });
  }

  try {
    const payload = await request.json().catch(() => ({}));
    const event = payload?.event || "";
    const docObj = payload?.object || {};
    const docToken = docObj?.id || payload?.id || "";

    // Eventos de teste/ping ou outros eventos que não são "document_ready" retornam 200 OK
    // para não falhar o botão "Testar Webhook" nem pausar a fila na Assinafy
    if (event !== "document_ready") {
      return NextResponse.json(
        {
          status: "ignored",
          message: `Evento "${event || "ping"}" recebido com sucesso. Apenas "document_ready" dispara ativação.`,
        },
        { status: 200 }
      );
    }

    if (!docToken) {
      return NextResponse.json(
        { status: "ignored", detail: "ID do documento não informado no payload." },
        { status: 200 }
      );
    }

    let condomino = await queryOne<any>(
      `SELECT * FROM condominos WHERE zapsign_doc_id = ? LIMIT 1`,
      [docToken]
    );

    if (!condomino) {
      const signers = docObj.assignment?.signers || [];
      for (const signer of signers) {
        if (signer.full_name) {
          const matched = await queryOne<any>(
            `SELECT * FROM condominos WHERE LOWER(nome_completo) = LOWER(?) LIMIT 1`,
            [String(signer.full_name).trim()]
          );
          if (matched) {
            condomino = matched;
            await execute(`UPDATE condominos SET zapsign_doc_id = ? WHERE id = ?`, [
              docToken,
              condomino.id,
            ]);
            break;
          }
        }
      }
    }

    if (!condomino) {
      return NextResponse.json(
        { status: "ignored", detail: "Condômino não encontrado para o ID de documento do Assinafy informado." },
        { status: 200 }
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
      console.error("[Assinafy Webhook] Error during Asaas provisioning:", asaasErr);
      return NextResponse.json(
        { detail: `Erro no processamento pós-assinatura (Asaas): ${asaasErr.message}` },
        { status: 500 }
      );
    }
  } catch (err: any) {
    console.error("[Assinafy Webhook] Fatal crash:", err);
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
