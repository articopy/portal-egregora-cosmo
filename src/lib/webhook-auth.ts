import { timingSafeEqual } from "crypto";

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/**
 * Valida o segredo compartilhado de um webhook em modo fail-closed em produção.
 *
 * Configure WEBHOOK_SECRET no servidor e cadastre o mesmo valor no provedor:
 *  - Asaas: campo "Token de autenticação" (header `asaas-access-token`)
 *  - ZapSign/Assinafy: header `x-webhook-secret` ou `?secret=SEU_SEGREDO` na URL do webhook.
 */
export function verifyWebhookSecret(request: Request): boolean {
  const expected = (process.env.WEBHOOK_SECRET || "").trim();
  if (!expected) {
    if (process.env.NODE_ENV === "production" || process.env.WEBHOOK_SECRET_REQUIRED === "true") {
      console.error("[Webhook] WEBHOOK_SECRET ausente em produção: requisição rejeitada (fail-closed).");
      return false;
    }
    console.warn("[Webhook] WEBHOOK_SECRET não configurado (apenas desenvolvimento): aceitando requisição.");
    return true;
  }

  const url = new URL(request.url);
  const authHeader = request.headers.get("authorization") || "";
  const bearerSecret = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const provided =
    request.headers.get("asaas-access-token") ||
    request.headers.get("x-webhook-secret") ||
    bearerSecret ||
    url.searchParams.get("secret") ||
    "";

  return provided.length > 0 && safeEqual(provided, expected);
}
