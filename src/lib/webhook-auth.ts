import { timingSafeEqual } from "crypto";

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/**
 * Valida o segredo compartilhado de um webhook.
 *
 * Configure WEBHOOK_SECRET no servidor e cadastre o mesmo valor no provedor:
 *  - Asaas: campo "Token de autenticação" (enviado no header `asaas-access-token`)
 *  - ZapSign/Assinafy: adicione `?secret=SEU_SEGREDO` na URL do webhook
 *    (ou envie o header `x-webhook-secret`).
 *
 * Retorna true quando o segredo confere. Se WEBHOOK_SECRET não estiver definido,
 * aceita a requisição (para não quebrar integrações existentes) e registra um aviso;
 * em produção defina WEBHOOK_SECRET_REQUIRED=true para rejeitar nesse caso.
 */
export function verifyWebhookSecret(request: Request): boolean {
  const expected = process.env.WEBHOOK_SECRET;
  if (!expected) {
    console.warn("[Webhook] WEBHOOK_SECRET não configurado: requisição aceita sem validação.");
    return process.env.WEBHOOK_SECRET_REQUIRED !== "true";
  }

  const url = new URL(request.url);
  const provided =
    request.headers.get("asaas-access-token") ||
    request.headers.get("x-webhook-secret") ||
    url.searchParams.get("secret") ||
    "";

  return provided.length > 0 && safeEqual(provided, expected);
}
