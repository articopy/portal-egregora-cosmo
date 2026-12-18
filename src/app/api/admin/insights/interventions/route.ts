import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createInterventionLog } from "@/lib/services/channel-insights";

const CreateInterventionSchema = z.object({
  condominoId: z.string().min(1, "Informe a playlist / programa."),
  videoId: z.string().max(64).optional().nullable(),
  categoria: z.enum(["CAPA_TITULO", "ROTEIRO", "EDICAO", "SEO", "SHORTS"]),
  descricao: z.string().trim().min(4, "Descreva a intervenção (mínimo 4 caracteres).").max(2000),
});

export async function POST(request: Request) {
  const { user, error } = await requireAdmin(request);
  if (error || !user) return error!;

  try {
    const body = await request.json().catch(() => null);
    const parsed = CreateInterventionSchema.safeParse(body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Dados inválidos para registrar intervenção.";
      return NextResponse.json({ detail: msg }, { status: 400 });
    }

    const created = await createInterventionLog({
      condominoId: parsed.data.condominoId,
      videoId: parsed.data.videoId || null,
      categoria: parsed.data.categoria,
      descricao: parsed.data.descricao,
      autorId: user.id,
      autorNome: user.nome,
      autorEmail: user.email,
    });

    return NextResponse.json({ status: "ok", intervention: created }, { status: 201 });
  } catch (err: any) {
    console.error("[POST /api/admin/insights/interventions]", err);
    return NextResponse.json(
      { detail: err?.message || "Falha ao registrar intervenção." },
      { status: 500 }
    );
  }
}
