import { NextResponse } from "next/server";
import { createCustomer, createSubscription, getAsaasApiKey, getAsaasApiUrl } from "@/lib/services/asaas";
import { requireAdmin } from "@/lib/auth";
import { isTestEndpointAllowed } from "@/lib/security";

export async function POST(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;
  if (!isTestEndpointAllowed()) {
    return NextResponse.json(
      { success: false, error: "Endpoint de teste desabilitado em produção (defina ALLOW_TEST_ENDPOINTS=true se necessário)." },
      { status: 403 }
    );
  }
  try {
    const testData = {
      nome: "Condômino Teste Asaas Sandbox",
      email: "teste-asaas@cosmoalmatv.com.br",
      cnpj_cpf: "005.635.977-20"
    };

    // 1. Create client in Asaas
    let customerId: string;
    try {
      customerId = await createCustomer(
        testData.nome,
        testData.email,
        testData.cnpj_cpf
      );
    } catch (e: any) {
      console.error("[Test Asaas] Error creating customer:", e);
      return NextResponse.json({
        success: false,
        error: `Erro ao cadastrar cliente no Asaas: ${e.message}`
      }, { status: 500 });
    }

    // 2. Create subscription in Asaas
    let subscriptionId: string;
    try {
      subscriptionId = await createSubscription(customerId, 100.0);
    } catch (e: any) {
      console.error("[Test Asaas] Error creating subscription:", e);
      return NextResponse.json({
        success: false,
        error: `Erro ao criar assinatura no Asaas: ${e.message}`
      }, { status: 500 });
    }

    const apiKey = getAsaasApiKey();
    const apiUrl = getAsaasApiUrl();
    const isMock = !apiKey;
    const isProduction = apiUrl.includes("api.asaas.com");
    const mode = isMock 
      ? "Simulação (Chave de API ausente)" 
      : (isProduction ? "Asaas Produção" : "Asaas Sandbox");

    return NextResponse.json({
      success: true,
      mode,
      customer_id: customerId,
      subscription_id: subscriptionId,
      message: `Integração Asaas testada com sucesso! Cliente e Assinatura criados no modo: ${mode}.`
    });
  } catch (err: any) {
    console.error("[Test Asaas] Endpoint error:", err);
    return NextResponse.json({
      success: false,
      error: err.message || "Erro desconhecido ao testar Asaas."
    }, { status: 500 });
  }
}
