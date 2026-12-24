import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { runSkill4SeoPackaging } from "@/lib/agents/skills/skill4-seo-geo-embalagem";

/**
 * POST /api/admin/agents/seo-packaging
 * Executa a Skill 4 (SEO/GEO & Embalagem YouTube — Uso Exclusivo Gestão)
 * a partir de uma pauta de `pautas_v2` (+ transcrição Descript e links opcionais).
 */
export async function POST(request: Request) {
  const { error, user } = await requireAdmin(request);
  if (error) return error;

  const rlKey = `skill4:${user?.email || getClientIp(request)}`;
  if (!rateLimit(rlKey, 15, 60_000)) {
    return NextResponse.json(
      { detail: "Muitas solicitações de embalagem SEO/GEO seguidas. Aguarde 1 minuto." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const pautaId = String(body?.pautaId || "").trim();
    const demandaId = String(body?.demandaId || "").trim();
    if (!pautaId && !demandaId) {
      return NextResponse.json(
        { detail: "Campo obrigatório: pautaId ou demandaId." },
        { status: 400 }
      );
    }

    const transcriptText = body?.transcriptText ? String(body.transcriptText) : null;
    const extraLinksText = body?.extraLinksText ? String(body.extraLinksText) : null;
    const clientApiKey = request.headers.get("x-gemini-api-key");

    const result = await runSkill4SeoPackaging({
      pautaId: pautaId || null,
      demandaId: demandaId || null,
      transcriptText,
      extraLinksText,
      extraApiKeys: clientApiKey ? [clientApiKey] : undefined,
    });

    return NextResponse.json({
      status: "ok",
      ...result,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/agents/seo-packaging]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao executar Skill 4 (SEO/GEO Embalagem)." },
      { status: 500 }
    );
  }
}
