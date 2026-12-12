import { NextResponse } from "next/server";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { runSkill6AcademyRecommendations } from "@/lib/agents/skills/skill6-academia-onboarding";

/**
 * GET /api/condominos/[id]/academia-recomendacoes
 * Executa a Skill 6 (Mentor de Academia & Onboarding) para recomendar
 * até 3 aulas pendentes na Academia Cosmo com base no diagnóstico do criador.
 * (Regra: nunca sugere criação de thumbnail ao criador.)
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json(
        { detail: "Acesso não autorizado. Sessão inválida ou expirada." },
        { status: 401 }
      );
    }

    const { id } = await params;
    const condomino = await queryOne<any>(
      `SELECT id, email FROM condominos WHERE id = ? LIMIT 1`,
      [id]
    );

    if (!condomino) {
      return NextResponse.json({ detail: "Condômino não encontrado." }, { status: 404 });
    }

    const isAdmin = isUserAdmin(user);
    const isOwnRecord = condomino.email?.toLowerCase() === user.email?.toLowerCase();
    if (!isAdmin && !isOwnRecord) {
      return NextResponse.json(
        { detail: "Acesso proibido. Você não tem permissão para consultar estas recomendações." },
        { status: 403 }
      );
    }

    const rlKey = `skill6:${id}:${getClientIp(request)}`;
    if (!rateLimit(rlKey, 12, 60_000)) {
      return NextResponse.json(
        { detail: "Muitas atualizações seguidas. Aguarde alguns segundos." },
        { status: 429 }
      );
    }

    const result = await runSkill6AcademyRecommendations(id);
    return NextResponse.json({
      status: "ok",
      ...result,
    });
  } catch (err: any) {
    console.error("[GET /api/condominos/[id]/academia-recomendacoes]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao gerar recomendações da Academia Cosmo." },
      { status: 500 }
    );
  }
}
