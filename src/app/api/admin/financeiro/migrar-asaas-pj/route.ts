import { NextResponse } from "next/server";
import { getAuthenticatedUser, isUserAdmin } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { createCustomer, createSubscription, getAsaasApiKey, getAsaasApiUrl } from "@/lib/services/asaas";

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ detail: "Acesso não autorizado. Sessão inválida ou expirada." }, { status: 401 });
    }

    if (!isUserAdmin(user)) {
      return NextResponse.json({ detail: "Acesso proibido. Apenas administradores podem executar a migração do Asaas." }, { status: 403 });
    }

    const apiKey = getAsaasApiKey();
    const apiUrl = getAsaasApiUrl();

    if (!apiKey) {
      return NextResponse.json({ detail: "Chave da API Asaas não encontrada no servidor." }, { status: 500 });
    }

    let body: any = {};
    try {
      body = await request.json();
    } catch (_) {}

    const dryRun = body?.dryRun === true;
    const targetCondominoId = body?.condominoId;

    let query = supabase
      .from("condominos")
      .select("id, nome_completo, nome_comercial, email, cnpj_cpf, telefone, status, asaas_id")
      .neq("status", "INATIVO");

    if (targetCondominoId) {
      query = query.eq("id", targetCondominoId);
    }

    const { data: condominos, error: fetchErr } = await query;

    if (fetchErr) {
      return NextResponse.json({ detail: `Erro ao listar condôminos: ${fetchErr.message}` }, { status: 500 });
    }

    if (!condominos || condominos.length === 0) {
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
        // 1. Criar novo cliente na conta PJ do Asaas
        const newCustomerId = await createCustomer(
          c.nome_completo,
          c.email,
          c.cnpj_cpf,
          c.telefone || undefined
        );

        // 2. Criar nova assinatura mensal de R$ 100 na conta PJ
        const newSubId = await createSubscription(newCustomerId, 100.0);

        // 3. Atualizar no banco Supabase com o novo asaas_id
        const { error: updErr } = await supabase
          .from("condominos")
          .update({ asaas_id: newCustomerId })
          .eq("id", c.id);

        if (updErr) {
          logItem.status = "ERRO_UPDATE_BANCO";
          logItem.error = updErr.message;
          logItem.new_customer_id = newCustomerId;
          logItem.new_subscription_id = newSubId;
        } else {
          logItem.status = "SUCESSO";
          logItem.new_customer_id = newCustomerId;
          logItem.new_subscription_id = newSubId;
        }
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
