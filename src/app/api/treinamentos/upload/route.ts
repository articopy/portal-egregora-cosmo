import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { saveTrainingMaterial } from "@/lib/storage";

export async function POST(req: NextRequest) {
  const { error: authError } = await requireAdmin(req);
  if (authError) return authError;

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "Nenhum arquivo enviado." }, { status: 400 });
    }

    const saved = await saveTrainingMaterial(file);

    return NextResponse.json({
      success: true,
      nome: saved.originalName,
      url: saved.url,
      tipo: saved.tipo,
      size: saved.size,
    });
  } catch (err: any) {
    console.error("[Upload Treinamento] Erro:", err);
    const status = err?.message?.includes("não permitida") || err?.message?.includes("limite") || err?.message?.includes("formato")
      ? 400
      : 500;
    return NextResponse.json({ error: err.message || "Erro interno de upload" }, { status });
  }
}
