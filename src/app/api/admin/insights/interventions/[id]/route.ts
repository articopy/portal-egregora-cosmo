import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { deleteInterventionLog } from "@/lib/services/channel-insights";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { id } = await params;
    const deleted = await deleteInterventionLog(id);
    if (!deleted) {
      return NextResponse.json({ detail: "Registro de intervenção não encontrado." }, { status: 404 });
    }
    return NextResponse.json({ status: "ok", deletedId: id });
  } catch (err: any) {
    console.error("[DELETE /api/admin/insights/interventions/[id]]", err);
    return NextResponse.json(
      { detail: err?.message || "Falha ao excluir intervenção." },
      { status: 500 }
    );
  }
}
