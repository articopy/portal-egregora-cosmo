import { NextResponse } from "next/server";
import { queryOne, toBool } from "@/lib/db";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

export async function GET(request: Request) {
  if (!rateLimit(`convite-validar:${getClientIp(request)}`, 15, 60_000)) {
    return NextResponse.json(
      { valid: false, reason: "Muitas tentativas. Aguarde um minuto e tente novamente." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token");

    if (!token || typeof token !== "string" || token.trim().length === 0) {
      return NextResponse.json({ valid: false, reason: "Token de convite não informado." }, { status: 400 });
    }

    const cleanToken = token.trim();
    const convite = await queryOne<any>(
      `SELECT * FROM convites_onboarding WHERE token = ? LIMIT 1`,
      [cleanToken]
    );

    if (!convite) {
      return NextResponse.json(
        { valid: false, reason: "Convite de onboarding não encontrado ou inválido." },
        { status: 404 }
      );
    }

    if (toBool(convite.usado)) {
      return NextResponse.json(
        { valid: false, reason: "Este convite já foi utilizado anteriormente para cadastro." },
        { status: 400 }
      );
    }

    if (new Date() > new Date(convite.expira_em)) {
      return NextResponse.json(
        {
          valid: false,
          reason: "Este convite de onboarding expirou. Solicite um novo convite à administração da Cosmo Alma TV.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      valid: true,
      email: convite.email || null,
      nome_destinatario: convite.nome_destinatario || null,
      expira_em: convite.expira_em,
    });
  } catch (err: any) {
    console.error("Erro ao validar convite:", err);
    return NextResponse.json({ valid: false, reason: "Erro interno ao validar convite." }, { status: 500 });
  }
}
