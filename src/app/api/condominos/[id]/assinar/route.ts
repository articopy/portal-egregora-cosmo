import { NextResponse } from "next/server";
import { execute, queryOne } from "@/lib/db";
import { createCustomer, createSubscription } from "@/lib/services/asaas";
import { requireAdmin } from "@/lib/auth";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError } = await requireAdmin(request);
  if (authError) return authError;

  try {
    const { id } = await params;
    const condomino = await queryOne<any>(`SELECT * FROM condominos WHERE id = ? LIMIT 1`, [id]);

    if (!condomino) {
      return NextResponse.json({ detail: "Condômino não encontrado." }, { status: 404 });
    }

    if (condomino.status !== "AGUARDANDO_ASSINATURA") {
      return NextResponse.json(
        { detail: `Contrato não pode ser assinado no status atual: ${condomino.status}` },
        { status: 400 }
      );
    }

    try {
      const asaasCustomerId = await createCustomer(
        condomino.nome_completo,
        condomino.email,
        condomino.cnpj_cpf,
        condomino.telefone
      );
      await createSubscription(asaasCustomerId, 100.0);

      await execute(
        `UPDATE condominos SET asaas_id = ?, status = 'ATIVO_PENDENTE_PAGAMENTO' WHERE id = ?`,
        [asaasCustomerId, id]
      );

      const updatedCondomino = await queryOne<any>(`SELECT * FROM condominos WHERE id = ? LIMIT 1`, [id]);
      return NextResponse.json(updatedCondomino);
    } catch (e: any) {
      console.error("Asaas integration error:", e);
      return NextResponse.json(
        { detail: `Erro na integração com o Asaas: ${e.message}` },
        { status: 500 }
      );
    }
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
