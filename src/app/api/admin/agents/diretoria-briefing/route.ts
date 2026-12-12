import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  collectExecutiveKpiSnapshot,
  runSkill5ExecutiveBriefing,
} from "@/lib/agents/skills/skill5-diretoria-operacional";

function defaultCompetencia(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function safeJsonParse(raw: any, fallback: any) {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * GET /api/admin/agents/diretoria-briefing?competencia=YYYY-MM
 * Retorna o snapshot de KPIs ao vivo + histórico dos últimos 15 briefings gerados pela Skill 5.
 */
export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const url = new URL(request.url);
    const competencia = (url.searchParams.get("competencia") || defaultCompetencia()).trim();

    const [snapshot, rows] = await Promise.all([
      collectExecutiveKpiSnapshot(competencia),
      query<any>(
        `SELECT id, competencia, titulo, resumo_markdown, indicadores_json, alertas_json,
                acoes_json, enviado_socios_em, agent_run_id, created_by, created_at
         FROM executive_briefings
         ORDER BY created_at DESC
         LIMIT 15`
      ),
    ]);

    const briefings = rows.map((r) => ({
      id: r.id,
      competencia: r.competencia,
      titulo: r.titulo,
      resumo_markdown: r.resumo_markdown,
      indicadores: safeJsonParse(r.indicadores_json, {}),
      alertas: safeJsonParse(r.alertas_json, []),
      acoes: safeJsonParse(r.acoes_json, []),
      enviado_socios_em: r.enviado_socios_em,
      agent_run_id: r.agent_run_id,
      created_by: r.created_by,
      created_at: r.created_at,
    }));

    return NextResponse.json({
      competencia,
      snapshot,
      briefings,
    });
  } catch (err: any) {
    console.error("[GET /api/admin/agents/diretoria-briefing]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao carregar briefings executivos." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/agents/diretoria-briefing
 * Gera e persiste um novo Briefing Executivo dos Sócios via Skill 5.
 */
export async function POST(request: Request) {
  const { error, user } = await requireAdmin(request);
  if (error) return error;

  const rlKey = `skill5:${user?.email || getClientIp(request)}`;
  if (!rateLimit(rlKey, 10, 60_000)) {
    return NextResponse.json(
      { detail: "Limite de geração de briefings atingido. Aguarde 1 minuto." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const competencia = String(body?.competencia || defaultCompetencia()).trim();

    const result = await runSkill5ExecutiveBriefing({
      competencia,
      createdByEmail: user?.email || "admin@portal.cosmoalmatv.com.br",
    });

    return NextResponse.json({
      status: "ok",
      ...result,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/agents/diretoria-briefing]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao gerar Briefing Executivo (Skill 5)." },
      { status: 500 }
    );
  }
}
