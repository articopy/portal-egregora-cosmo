import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { execute, query } from "@/lib/db";
import { createCustomer, createSubscription, getAsaasApiKey, getAsaasApiUrl } from "@/lib/services/asaas";

export async function POST(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const apiKey = getAsaasApiKey();
    const apiUrl = getAsaasApiUrl();

    if (!apiKey) {
      return NextResponse.json({ detail: "Chave da API Asaas não encontrada no servidor." }, { status: 500 });
    }

    let body: any = {};
    try {
      body = await request.json();
    } catch {}

    const dryRun = body?.dryRun === true;
    const targetCondominoId = body?.condominoId;

    const sql = targetCondominoId
      ? `SELECT id, nome_completo, nome_comercial, email, cnpj_cpf, telefone, status, asaas_id
         FROM condominos WHERE status <> 'INATIVO' AND id = ?`
      : `SELECT id, nome_completo, nome_comercial, email, cnpj_cpf, telefone, status, asaas_id
         FROM condominos WHERE status <> 'INATIVO'`;

    const condominos = await query<any>(sql, targetCondominoId ? [targetCondominoId] : []);

    if (condominos.length === 0) {
      return NextResponse.json({ message: "Nenhum condômino elegível para migração encontrado." });
    }

    const results: any[] = [];

    for (const c of condominos) {
      const logItem: any = {
        id: c.id,
        nome_comercial: c.nome_comercial,
        nome_completo: c.nome_completo,
        email: c.email,
        old_asaas_id: c.asaas_id,
      };

      if (dryRun) {
        logItem.action = "SIMULADO (dry-run)";
        results.push(logItem);
        continue;
      }

      try {
        const newCustomerId = await createCustomer(
          c.nome_completo,
          c.email,
          c.cnpj_cpf,
          c.telefone || undefined
        );
        const newSubId = await createSubscription(newCustomerId, 100.0);

        await execute(`UPDATE condominos SET asaas_id = ? WHERE id = ?`, [newCustomerId, c.id]);
        logItem.status = "SUCESSO";
        logItem.new_customer_id = newCustomerId;
        logItem.new_subscription_id = newSubId;
      } catch (err: any) {
        logItem.status = "ERRO_CRIACAO_ASAAS";
        logItem.error = err.message || "Erro desconhecido ao chamar API Asaas";
      }

      results.push(logItem);
    }

    const sucessos = results.filter((r) => r.status === "SUCESSO").length;
    const erros = results.filter((r) => r.status && r.status.startsWith("ERRO")).length;

    return NextResponse.json({
      success: erros === 0,
      total: results.length,
      sucessos,
      erros,
      apiUrl,
      dryRun,
      results,
    });
  } catch (err: any) {
    console.error("Erro na rota migrar-asaas-pj:", err);
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}
