import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { readTrainingMaterial } from "@/lib/storage";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ filename: string }> }
) {
  const { error } = await requireUser(request);
  if (error) return error;

  try {
    const { filename } = await params;
    const decoded = decodeURIComponent(filename || "");
    const file = readTrainingMaterial(decoded);

    if (!file) {
      return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
    }

    return new Response(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `inline; filename="${file.safeFilename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err: any) {
    console.error("[Treinamentos Arquivos GET] Erro:", err);
    return NextResponse.json({ error: "Erro interno ao ler arquivo." }, { status: 500 });
  }
}
