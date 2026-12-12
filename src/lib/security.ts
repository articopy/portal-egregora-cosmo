import dns from "dns/promises";
import net from "net";

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 127) return true; // Loopback 127.0.0.0/8
    if (a === 169 && b === 254) return true; // Link-local / Cloud Metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918 172.16.0.0/12
    if (a === 192 && b === 168) return true; // RFC1918 192.168.0.0/16
    if (a >= 224) return true; // Multicast / Reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
    if (lower.startsWith("fe80") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
      return true; // Link-local
    }
    if (lower.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(lower.replace("::ffff:", ""));
    }
    return false;
  }

  return true;
}

/**
 * Valida se uma URL externa é segura contra ataques SSRF (bloqueia loopback, redes privadas e metadados).
 */
export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  const formatted = trimmed.startsWith("http://") || trimmed.startsWith("https://")
    ? trimmed
    : `https://${trimmed}`;

  const parsed = new URL(formatted);
  if (parsed.protocol !== "https:") {
    throw new Error("Apenas URLs HTTPS públicas são permitidas.");
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Host interno não permitido.");
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error("Endereço IP privado ou reservado não permitido.");
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error("Não foi possível resolver o domínio informado.");
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error("Domínio resolve para endereço IP privado ou reservado.");
    }
  }

  return parsed;
}

/**
 * Faz download de texto externo com proteção anti-SSRF, timeout e limite máximo de bytes.
 */
export async function safeFetchExternalHtml(rawUrl: string, maxBytes = 512 * 1024, timeoutMs = 5000): Promise<string> {
  const safeUrl = await assertSafeExternalUrl(rawUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(safeUrl.toString(), {
      method: "GET",
      redirect: "error",
      signal: controller.signal,
      headers: {
        "User-Agent": "CosmoAlmaTV-Bot/1.0",
        Accept: "text/html,text/plain;q=0.9,*/*;q=0.1",
      },
    });

    if (!response.ok) return "";

    const contentLength = Number(response.headers.get("content-length") || "0");
    if (contentLength > maxBytes) {
      throw new Error("Resposta excede o limite de tamanho permitido.");
    }

    const reader = response.body?.getReader();
    if (!reader) return "";

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          reader.cancel().catch(() => {});
          break;
        }
        chunks.push(value);
      }
    }

    return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
  } finally {
    clearTimeout(timer);
  }
}

export function isTestEndpointAllowed(): boolean {
  if (process.env.ALLOW_TEST_ENDPOINTS === "true") return true;
  return process.env.NODE_ENV !== "production";
}
