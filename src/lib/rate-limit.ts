/**
 * Limitador de taxa simples em memória (janela fixa), por chave (ex.: IP).
 * Adequado a uma única instância Node (Hostinger). Em múltiplas instâncias,
 * cada uma mantém seu próprio contador.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

/** Retorna true se a requisição está dentro do limite; false se excedeu. */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();

  // Limpeza ocasional para não crescer indefinidamente
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }

  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  b.count += 1;
  return b.count <= limit;
}
