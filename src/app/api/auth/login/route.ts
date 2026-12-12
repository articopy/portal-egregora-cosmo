import { NextResponse } from "next/server";
import { execute, queryOne, toBool, toMysqlDatetime } from "@/lib/db";
import { buildSessionCookie, createSession, isUserAdmin, verifyPassword } from "@/lib/auth";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

function mapSafeAuthError(err: any): string {
  const code = err?.code || "";
  const msg = String(err?.message || "");

  if (code === "MYSQL_ENV_MISSING") {
    return "Banco de dados MySQL não configurado no servidor. Defina MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD e MYSQL_DATABASE nas variáveis de ambiente.";
  }
  if (code === "ECONNREFUSED" || code === "ETIMEDOUT" || code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return "Não foi possível conectar ao servidor MySQL. Verifique MYSQL_HOST e MYSQL_PORT.";
  }
  if (code === "ER_ACCESS_DENIED_ERROR") {
    return "Acesso negado ao MySQL. Verifique MYSQL_USER e MYSQL_PASSWORD.";
  }
  if (code === "ER_BAD_DB_ERROR") {
    return "Banco de dados informado em MYSQL_DATABASE não encontrado no MySQL.";
  }
  if (code === "ER_NO_SUCH_TABLE") {
    return "Tabelas do banco ainda não foram criadas. Importe database/mysql_schema.sql ou execute npm run db:init.";
  }
  if (msg.includes("AUTH_SECRET")) {
    return "Variável AUTH_SECRET ausente ou curta (mínimo 32 caracteres) no servidor.";
  }
  return `Erro interno ao autenticar${code ? ` (${code})` : ""}. Verifique os logs do servidor (passenger.log).`;
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!rateLimit(`auth-login:${ip}`, 10, 60_000)) {
    return NextResponse.json(
      { detail: "Muitas tentativas de login. Aguarde um minuto e tente novamente." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json({ detail: "E-mail e senha são obrigatórios." }, { status: 400 });
    }

    const user = await queryOne<any>(
      `SELECT id, email, nome, password_hash, role, condomino_id, ativo, failed_login_attempts, locked_until
       FROM auth_users
       WHERE LOWER(email) = ?
       LIMIT 1`,
      [email]
    );

    if (!user || !toBool(user.ativo)) {
      return NextResponse.json({ detail: "Credenciais inválidas." }, { status: 401 });
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      return NextResponse.json(
        { detail: "Conta temporariamente bloqueada por excesso de tentativas. Tente novamente mais tarde." },
        { status: 429 }
      );
    }

    if (!user.password_hash) {
      return NextResponse.json(
        {
          detail:
            "Esta conta ainda não possui senha cadastrada no MySQL. Use a aba 'CRIADOR (EMAIL)' para entrar por link mágico ou defina a senha via ADMIN_INITIAL_PASSWORD / npm run db:seed-admin.",
        },
        { status: 401 }
      );
    }

    if (!verifyPassword(password, user.password_hash)) {
      const nextAttempts = Number(user.failed_login_attempts || 0) + 1;
      const lockedUntil =
        nextAttempts >= MAX_FAILED_ATTEMPTS
          ? toMysqlDatetime(new Date(Date.now() + LOCK_MINUTES * 60 * 1000))
          : null;

      await execute(
        `UPDATE auth_users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?`,
        [nextAttempts, lockedUntil, user.id]
      );

      return NextResponse.json({ detail: "Credenciais inválidas." }, { status: 401 });
    }

    const sessionToken = await createSession(user.id, request);
    const authUser = {
      id: user.id,
      email: user.email,
      nome: user.nome || null,
      role: user.role,
      condomino_id: user.condomino_id || null,
    };

    const response = NextResponse.json({
      success: true,
      user: { ...authUser, isAdmin: isUserAdmin(authUser) },
    });
    response.headers.set("Set-Cookie", buildSessionCookie(sessionToken));
    return response;
  } catch (err: any) {
    console.error("[Auth Login] Erro:", err?.code || "", err?.message || err);
    return NextResponse.json({ detail: mapSafeAuthError(err) }, { status: 500 });
  }
}
