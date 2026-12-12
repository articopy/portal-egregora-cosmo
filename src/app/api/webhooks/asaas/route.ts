import { NextResponse } from "next/server";
import { execute, newId, query, queryOne, toBool, toMysqlDatetime } from "@/lib/db";
import { sendCreatorWelcomeAndTrainingNotification } from "@/lib/services/email";
import { verifyWebhookSecret } from "@/lib/webhook-auth";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  if (!rateLimit(`webhook-asaas:${getClientIp(request)}`, 60, 60_000)) {
    return NextResponse.json({ detail: "Limite de requisições excedido." }, { status: 429 });
  }
  if (!verifyWebhookSecret(request)) {
    return NextResponse.json({ detail: "Não autorizado." }, { status: 401 });
  }

  try {
    const payload = await request.json();
    const event = payload.event;
    const payment = payload.payment || {};
    const customerId = payment.customer;

    if (!customerId) {
      return NextResponse.json(
        { status: "ignored", detail: "Identificador do cliente não encontrado no pagamento." },
        { status: 200 }
      );
    }

    const condomino = await queryOne<any>(
      `SELECT * FROM condominos WHERE asaas_id = ? LIMIT 1`,
      [customerId]
    );

    if (!condomino) {
      return NextResponse.json(
        { status: "ignored", detail: "Condômino não encontrado para o cliente Asaas especificado." },
        { status: 200 }
      );
    }

    if (event === "PAYMENT_RECEIVED" || event === "PAYMENT_CONFIRMED") {
      const shouldSendWelcome = !toBool(condomino.boas_vindas_enviada);
      if (shouldSendWelcome) {
        await execute(
          `UPDATE condominos SET status = 'ATIVO_ADIMPLENTE', boas_vindas_enviada = 1, boas_vindas_enviada_em = ? WHERE id = ?`,
          [toMysqlDatetime(new Date()), condomino.id]
        );

        (async () => {
          try {
            const mandatoryModules = await query<any>(
              `SELECT * FROM treinamento_modulos WHERE ativo = 1 AND obrigatorio = 1 ORDER BY ordem ASC`
            );
            await sendCreatorWelcomeAndTrainingNotification({
              creator: condomino,
              mandatoryModules,
            });
          } catch (mailErr) {
            console.error("[Asaas Webhook] Erro ao enviar e-mail de boas-vindas:", mailErr);
          }
        })();
      } else {
        await execute(`UPDATE condominos SET status = 'ATIVO_ADIMPLENTE' WHERE id = ?`, [
          condomino.id,
        ]);
      }

      const paymentId = payment.id || "";
      const valorPago = Number(payment.value) || 100.0;
      const today = new Date();
      const mes_referencia = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

      try {
        const creatorDisplayName =
          condomino.nome_comercial && condomino.nome_completo && condomino.nome_comercial !== condomino.nome_completo
            ? `${condomino.nome_comercial} (${condomino.nome_completo})`
            : condomino.nome_comercial || condomino.nome_completo || "Criador";

        if (paymentId) {
          const existingTx = await queryOne<any>(
            `SELECT id FROM transacoes_financeiras WHERE asaas_id = ? OR LOWER(descricao) LIKE ? LIMIT 1`,
            [paymentId, `%${String(paymentId).toLowerCase()}%`]
          );

          if (!existingTx) {
            await execute(
              `INSERT INTO transacoes_financeiras
                 (id, tipo, descricao, valor, categoria, status, origem, asaas_id, mes_referencia, data_transacao)
               VALUES (?, 'ENTRADA', ?, ?, 'Cota Condominial', 'PENDENTE_APROVACAO', 'ASAAS', ?, ?, ?)`,
              [
                newId(),
                `Cota Condominial - ${creatorDisplayName} (Ref Asaas: ${paymentId})`,
                valorPago,
                paymentId,
                mes_referencia,
                today.toISOString().split("T")[0],
              ]
            );
          }
        }
      } catch (txErr) {
        console.error("Failed to record condomino payment in transacoes_financeiras:", txErr);
      }

      return NextResponse.json({
        status: "success",
        message: `Condômino ${condomino.nome_comercial} ativado como adimplente e transação enviada para aprovação.`,
      });
    } else if (event === "PAYMENT_OVERDUE") {
      await execute(`UPDATE condominos SET status = 'SUSPENSO_INADIMPLENCIA' WHERE id = ?`, [
        condomino.id,
      ]);

      return NextResponse.json({
        status: "success",
        message: `Condômino ${condomino.nome_comercial} suspenso por inadimplência.`,
      });
    }

    return NextResponse.json({
      status: "ignored",
      message: `Evento ${event} não requer ação.`,
    });
  } catch (err: any) {
    console.error("Webhook processing error:", err);
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
