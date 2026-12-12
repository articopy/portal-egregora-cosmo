import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";
import { getAgentRunsSummary } from "@/lib/agents/gemini-orchestrator";

export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const condominoId = (searchParams.get("condominoId") || "").trim() || null;
    const limit = Math.max(1, Math.min(100, Number(searchParams.get("limit") || "40")));

    const summary = await getAgentRunsSummary(condominoId);
    const runs = await query<any>(
      `SELECT ar.id, ar.agent_name, ar.condomino_id, ar.editorial_cycle_id, ar.model,
              ar.prompt_tokens, ar.completion_tokens, ar.estimated_cost_usd,
              ar.latency_ms, ar.status, ar.error_message, ar.input_summary, ar.created_at,
              c.nome_comercial
       FROM agent_runs ar
       LEFT JOIN condominos c ON c.id = ar.condomino_id
       ${condominoId ? "WHERE ar.condomino_id = ?" : ""}
       ORDER BY ar.created_at DESC
       LIMIT ?`,
      condominoId ? [condominoId, limit] : [limit]
    );

    return NextResponse.json({ summary, runs });
  } catch (err: any) {
    console.error("[GET /api/admin/pautas-v2/agent-runs]", err);
    return NextResponse.json({ detail: err.message || "Erro ao consultar telemetria de agentes." }, { status: 500 });
  }
}
