import { NextResponse } from "next/server";
import { createMagicLinkToken } from "@/lib/auth";
import { sendMagicLinkEmail } from "@/lib/services/email";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!rateLimit(`auth-magic-link:${ip}`, 5, 60_000)) {
    return NextResponse.json(
      { detail: "Muitas solicitações de acesso. Aguarde um minuto e tente novamente." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const rawNext = typeof body.next === "string" ? body.next.trim() : "";
    const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ detail: "Informe um endereço de e-mail válido." }, { status: 400 });
    }

    const result = await createMagicLinkToken(email, request);

    if (result) {
      const origin = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/+$/, "");
      const nextQuery = safeNext ? `&next=${encodeURIComponent(safeNext)}` : "";
      const magicLinkUrl = `${origin}/api/auth/verify?token=${encodeURIComponent(result.token)}${nextQuery}`;

      try {
        await sendMagicLinkEmail({
          email,
          userName: result.userName,
          magicLinkUrl,
        });
      } catch (mailErr) {
        console.error("[Auth Magic Link] Erro ao enviar e-mail:", mailErr);
        return NextResponse.json(
          { detail: "Falha ao enviar o e-mail de acesso. Tente novamente ou contate o suporte." },
          { status: 500 }
        );
      }
    }

    // Resposta genérica para impedir enumeração de e-mails cadastrados
    return NextResponse.json({
      success: true,
      message: "Se este e-mail estiver cadastrado no Portal Egrégora, enviamos um link seguro de acesso. Verifique sua caixa de entrada e spam.",
    });
  } catch (err: any) {
    console.error("[Auth Magic Link] Erro:", err?.code || "", err?.message || err);
    if (err?.code === "MYSQL_ENV_MISSING") {
      return NextResponse.json(
        { detail: "Banco de dados MySQL não configurado no servidor (defina MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD e MYSQL_DATABASE)." },
        { status: 500 }
      );
    }
    return NextResponse.json({ detail: "Erro interno ao gerar link de acesso." }, { status: 500 });
  }
}
