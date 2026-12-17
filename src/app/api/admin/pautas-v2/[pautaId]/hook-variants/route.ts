import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { runHookVariantsLab } from "@/lib/agents/skills/hook-variants-lab";

/**
 * POST /api/admin/pautas-v2/[pautaId]/hook-variants
 * Gera 5 variações de gancho (21 fórmulas PT-BR) ranqueadas pelo `hookscore`.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ pautaId: string }> }
) {
  const { error, user } = await requireAdmin(request);
  if (error) return error;

  const rlKey = `admin-hook-lab:${user?.email || getClientIp(request)}`;
  if (!rateLimit(rlKey, 20, 60_000)) {
    return NextResponse.json(
      { detail: "Muitas gerações de gancho seguidas. Aguarde 1 minuto." },
      { status: 429 }
    );
  }

  try {
    const { pautaId } = await params;
    const body = await request.json().catch(() => ({}));
    const currentHookOverride =
      typeof body?.currentHook === "string" ? body.currentHook : null;

    const result = await runHookVariantsLab({
      pautaId,
      currentHookOverride,
    });

    return NextResponse.json({ status: "ok", ...result });
  } catch (err: any) {
    console.error("[POST /api/admin/pautas-v2/[pautaId]/hook-variants]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao gerar variações de gancho." },
      { status: 500 }
    );
  }
}
