import crypto from "crypto";
import { execute, newId, queryOne, toBool, toMysqlDatetime } from "@/lib/db";
import { getClientIp } from "@/lib/rate-limit";

export const SESSION_COOKIE_NAME = "egregora_session";
const SESSION_TTL_DAYS = 7;
const MAGIC_LINK_TTL_MINUTES = 15;
const CONTRACT_TOKEN_TTL_SECONDS = 60 * 60 * 24; // 24h

export interface AuthUser {
  id: string;
  email: string;
  nome: string | null;
  role: "admin" | "producao" | "creator";
  condomino_id: string | null;
}

export function getAdminEmails(): string[] {
  const envAdmins = process.env.ADMIN_EMAILS
    ? process.env.ADMIN_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)
    : [];
  const defaultAdmins = [
    "admin@portal.cosmoalmatv.com.br",
    "alexandre.p@portal.cosmoalmatv.com.br",
    "marcos.caram@portal.cosmoalmatv.com.br",
    "carlos.falcon@portal.cosmoalmatv.com.br",
    "articopyagencia@gmail.com",
    "marcos.caram@gmail.com",
    "alexandre.tjk@gmail.com",
  ];
  return Array.from(new Set([...defaultAdmins, ...envAdmins]));
}

export const adminEmails = getAdminEmails();

export function isEmailAdmin(email?: string | null): boolean {
  if (!email) return false;
  return getAdminEmails().includes(email.trim().toLowerCase());
}

export function isUserAdmin(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  return user.role === "admin" || user.role === "producao" || isEmailAdmin(user.email);
}

function getAuthSecret(): string {
  const secret = (process.env.AUTH_SECRET || "").trim();
  if (secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET ausente ou curto (mínimo 32 caracteres) em produção.");
  }
  return "egregora-dev-only-secret-change-in-production-00000000";
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.startsWith("scrypt$")) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const cookies = cookieHeader.split(";");
  for (const part of cookies) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function extractSessionToken(request: Request): string | null {
  const cookieToken = parseCookieHeader(request.headers.get("cookie"), SESSION_COOKIE_NAME);
  if (cookieToken) return cookieToken;

  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length >= 32) return bearer;
  }
  return null;
}

export function buildSessionCookie(rawToken: string, maxAgeSeconds = SESSION_TTL_DAYS * 86400): string {
  const isProd = process.env.NODE_ENV === "production";
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isProd) parts.push("Secure");
  return parts.join("; ");
}

export function buildClearSessionCookie(): string {
  const isProd = process.env.NODE_ENV === "production";
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isProd) parts.push("Secure");
  return parts.join("; ");
}

export async function createSession(userId: string, request: Request): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400 * 1000);
  const ip = getClientIp(request).slice(0, 64);
  const ua = (request.headers.get("user-agent") || "").slice(0, 512);

  await execute(
    `INSERT INTO auth_sessions (id, user_id, token_hash, ip_address, user_agent, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [newId(), userId, tokenHash, ip, ua, toMysqlDatetime(expiresAt)]
  );

  await execute(
    `UPDATE auth_users SET last_login_at = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?`,
    [toMysqlDatetime(new Date()), userId]
  );

  return rawToken;
}

export async function revokeSession(rawToken: string | null): Promise<void> {
  if (!rawToken) return;
  const tokenHash = sha256Hex(rawToken);
  await execute(
    `UPDATE auth_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`,
    [toMysqlDatetime(new Date()), tokenHash]
  );
}

/**
 * Valida a sessão do usuário diretamente no MySQL a partir do cookie HttpOnly (ou Bearer).
 */
export async function getAuthenticatedUser(request: Request): Promise<AuthUser | null> {
  const rawToken = extractSessionToken(request);
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);

  try {
    const row = await queryOne<any>(
      `SELECT u.id, u.email, u.nome, u.role, u.condomino_id, u.ativo
       FROM auth_sessions s
       INNER JOIN auth_users u ON u.id = s.user_id
       WHERE s.token_hash = ?
         AND s.revoked_at IS NULL
         AND s.expires_at > UTC_TIMESTAMP(3)
       LIMIT 1`,
      [tokenHash]
    );

    if (!row || !toBool(row.ativo)) {
      return null;
    }

    return {
      id: row.id,
      email: row.email,
      nome: row.nome || null,
      role: row.role,
      condomino_id: row.condomino_id || null,
    };
  } catch (err) {
    console.error("[Auth] Falha ao validar sessão no MySQL:", err);
    return null;
  }
}

export async function requireUser(request: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return {
      user: null,
      error: Response.json({ detail: "Não autenticado. Faça login para continuar." }, { status: 401 }),
    };
  }
  return { user, error: null };
}

export async function requireAdmin(request: Request) {
  const { user, error } = await requireUser(request);
  if (error || !user) return { user: null, error: error! };
  if (!isUserAdmin(user)) {
    return {
      user: null,
      error: Response.json({ detail: "Acesso restrito a administradores." }, { status: 403 }),
    };
  }
  return { user, error: null };
}

/**
 * Gera token de uso único para Magic Link (válido por 15 minutos).
 * Só gera token se o e-mail pertencer a um admin ou condômino cadastrado.
 */
export async function createMagicLinkToken(
  rawEmail: string,
  request: Request
): Promise<{ token: string; userName: string } | null> {
  const email = rawEmail.trim().toLowerCase();

  let user = await queryOne<any>(
    `SELECT id, email, nome, role, condomino_id, ativo FROM auth_users WHERE LOWER(email) = ? LIMIT 1`,
    [email]
  );

  // Se ainda não existe em auth_users, verifica se é um condômino ou admin autorizado
  if (!user) {
    const condomino = await queryOne<any>(
      `SELECT id, nome_comercial, nome_completo, email FROM condominos WHERE LOWER(email) = ? LIMIT 1`,
      [email]
    );

    if (condomino) {
      const uid = newId();
      const role = isEmailAdmin(email) ? "admin" : "creator";
      const nome = condomino.nome_comercial || condomino.nome_completo;
      await execute(
        `INSERT INTO auth_users (id, email, nome, role, condomino_id, ativo) VALUES (?, ?, ?, ?, ?, 1)`,
        [uid, email, nome, role, condomino.id]
      );
      user = { id: uid, email, nome, role, condomino_id: condomino.id, ativo: 1 };
    } else if (isEmailAdmin(email)) {
      const uid = newId();
      const nome = email.split("@")[0];
      await execute(
        `INSERT INTO auth_users (id, email, nome, role, ativo) VALUES (?, ?, ?, 'admin', 1)`,
        [uid, email, nome]
      );
      user = { id: uid, email, nome, role: "admin", condomino_id: null, ativo: 1 };
    } else {
      return null;
    }
  }

  if (!toBool(user.ativo)) return null;

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MINUTES * 60 * 1000);
  const ip = getClientIp(request).slice(0, 64);

  await execute(
    `INSERT INTO auth_magic_links (id, email, token_hash, expires_at, ip_address)
     VALUES (?, ?, ?, ?, ?)`,
    [newId(), email, tokenHash, toMysqlDatetime(expiresAt), ip]
  );

  return { token: rawToken, userName: user.nome || email.split("@")[0] };
}

export async function consumeMagicLinkToken(rawToken: string): Promise<AuthUser | null> {
  if (!rawToken || rawToken.length < 32) return null;
  const tokenHash = sha256Hex(rawToken);

  const link = await queryOne<any>(
    `SELECT id, email FROM auth_magic_links
     WHERE token_hash = ?
       AND used_at IS NULL
       AND expires_at > UTC_TIMESTAMP(3)
     LIMIT 1`,
    [tokenHash]
  );

  if (!link) return null;

  const updateRes = await execute(
    `UPDATE auth_magic_links SET used_at = ? WHERE id = ? AND used_at IS NULL`,
    [toMysqlDatetime(new Date()), link.id]
  );
  if (updateRes.affectedRows === 0) return null;

  const user = await queryOne<any>(
    `SELECT id, email, nome, role, condomino_id, ativo FROM auth_users WHERE LOWER(email) = ? LIMIT 1`,
    [String(link.email).toLowerCase()]
  );

  if (!user || !toBool(user.ativo)) return null;

  return {
    id: user.id,
    email: user.email,
    nome: user.nome || null,
    role: user.role,
    condomino_id: user.condomino_id || null,
  };
}

/**
 * Token assinado por HMAC-SHA256 para permitir download seguro do contrato logo após o onboarding
 * sem expor o endpoint publicamente a terceiros.
 */
export function createContractDownloadToken(condominoId: string): string {
  const exp = Math.floor(Date.now() / 1000) + CONTRACT_TOKEN_TTL_SECONDS;
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(`contract:${condominoId}:${exp}`)
    .digest("hex");
  return `${exp}.${sig}`;
}

export function verifyContractDownloadToken(condominoId: string, token: string | null): boolean {
  if (!token || !token.includes(".")) return false;
  const [expStr, sig] = token.split(".");
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;

  try {
    const expected = crypto
      .createHmac("sha256", getAuthSecret())
      .update(`contract:${condominoId}:${exp}`)
      .digest("hex");
    const a = Buffer.from(sig, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length || a.length === 0) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
