import { execute, newId, query, toMysqlDatetime } from "@/lib/db";
import { sendEmail, formatCompetenciaPtBr } from "@/lib/services/email";
import { llmOrchestrator } from "../gemini-orchestrator";
import { Skill5DiretoriaOutput, Skill5DiretoriaOutputSchema } from "../schemas";
import { loadSkillPrompt } from "../vault-loader";

export interface ExecutiveKpiSnapshot {
  competencia: string;
  condominos: {
    total: number;
    ativos_adimplentes: number;
    pendente_pagamento: number;
    suspensos_inadimplencia: number;
    bloqueados_assiduidade: number;
    aguardando_assinatura: number;
    lista_inadimplentes: string[];
  };
  pautas_v2: {
    ciclos_gerados: number;
    ciclos_publicados: number;
    total_pautas: number;
    em_revisao_producao: number;
    aprovadas: number;
    gravadas: number;
    criadores_sem_ciclo: string[];
  };
  edicao: {
    brutos_disponiveis: number;
    em_edicao: number;
    ajustes_revisao: number;
    pronto_publicacao: number;
    publicados_mes: number;
  };
  financeiro_mes: {
    entradas_pagas: number;
    saidas_pagas: number;
    saldo_mes: number;
  };
  ia_custos_30d: {
    execucoes: number;
    custo_usd: number;
  };
}

export async function collectExecutiveKpiSnapshot(competencia: string): Promise<ExecutiveKpiSnapshot> {
  const condominos = await query<any>(
    `SELECT id, nome_comercial, status FROM condominos ORDER BY nome_comercial ASC`
  );
  const cycles = await query<any>(
    `SELECT condomino_id, status FROM editorial_cycles WHERE competencia = ?`,
    [competencia]
  );
  const pautas = await query<any>(
    `SELECT p.status FROM pautas_v2 p
     JOIN editorial_cycles ec ON ec.id = p.cycle_id
     WHERE ec.competencia = ? AND p.status <> 'archived'`,
    [competencia]
  );
  const demandas = await query<any>(
    `SELECT status FROM demandas_edicao WHERE mes_competencia = ?`,
    [competencia]
  );
  const transacoes = await query<any>(
    `SELECT tipo, valor, status FROM transacoes_financeiras WHERE mes_referencia = ?`,
    [competencia]
  );
  const agentStats = await query<any>(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(estimated_cost_usd), 0) AS cost
     FROM agent_runs
     WHERE created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)`
  );

  const cycleCreatorIds = new Set(cycles.map((c: any) => c.condomino_id));
  const activeCreatorsWithoutCycle = condominos
    .filter(
      (c: any) =>
        (c.status === "ATIVO_ADIMPLENTE" || c.status === "ATIVO_PENDENTE_PAGAMENTO") &&
        !cycleCreatorIds.has(c.id)
    )
    .map((c: any) => String(c.nome_comercial));

  const entradasPagas = transacoes
    .filter((t: any) => t.tipo === "ENTRADA" && t.status === "PAGO")
    .reduce((acc: number, t: any) => acc + Number(t.valor || 0), 0);
  const saidasPagas = transacoes
    .filter((t: any) => t.tipo === "SAIDA" && t.status === "PAGO")
    .reduce((acc: number, t: any) => acc + Number(t.valor || 0), 0);

  return {
    competencia,
    condominos: {
      total: condominos.length,
      ativos_adimplentes: condominos.filter((c: any) => c.status === "ATIVO_ADIMPLENTE").length,
      pendente_pagamento: condominos.filter((c: any) => c.status === "ATIVO_PENDENTE_PAGAMENTO").length,
      suspensos_inadimplencia: condominos.filter((c: any) => c.status === "SUSPENSO_INADIMPLENCIA").length,
      bloqueados_assiduidade: condominos.filter((c: any) => c.status === "BLOQUEADO_ASSIDUIDADE").length,
      aguardando_assinatura: condominos.filter((c: any) => c.status === "AGUARDANDO_ASSINATURA").length,
      lista_inadimplentes: condominos
        .filter((c: any) => c.status === "SUSPENSO_INADIMPLENCIA")
        .map((c: any) => String(c.nome_comercial)),
    },
    pautas_v2: {
      ciclos_gerados: cycles.length,
      ciclos_publicados: cycles.filter((c: any) => c.status === "published_to_creator").length,
      total_pautas: pautas.length,
      em_revisao_producao: pautas.filter((p: any) => p.status === "production_review").length,
      aprovadas: pautas.filter((p: any) => p.status === "approved").length,
      gravadas: pautas.filter((p: any) => p.status === "recorded").length,
      criadores_sem_ciclo: activeCreatorsWithoutCycle,
    },
    edicao: {
      brutos_disponiveis: demandas.filter((d: any) => d.status === "BRUTOS_DISPONIVEIS").length,
      em_edicao: demandas.filter((d: any) => d.status === "EM_EDICAO").length,
      ajustes_revisao: demandas.filter((d: any) => d.status === "AJUSTES_REVISAO").length,
      pronto_publicacao: demandas.filter((d: any) => d.status === "PRONTO_PUBLICACAO").length,
      publicados_mes: demandas.filter((d: any) => d.status === "PUBLICADO").length,
    },
    financeiro_mes: {
      entradas_pagas: Number(entradasPagas.toFixed(2)),
      saidas_pagas: Number(saidasPagas.toFixed(2)),
      saldo_mes: Number((entradasPagas - saidasPagas).toFixed(2)),
    },
    ia_custos_30d: {
      execucoes: Number(agentStats?.[0]?.cnt || 0),
      custo_usd: Number(Number(agentStats?.[0]?.cost || 0).toFixed(4)),
    },
  };
}

/**
 * Executa a Skill 5 (Agente Operacional & Diretoria) e salva em `executive_briefings`.
 */
export async function runSkill5ExecutiveBriefing(params: {
  competencia: string;
  createdByEmail: string;
}) {
  const snapshot = await collectExecutiveKpiSnapshot(params.competencia);
  const mesLabel = formatCompetenciaPtBr(params.competencia);

  const systemPrompt = loadSkillPrompt(
    "skill-5-diretoria-operacional",
    "Você é o Diretor de Operações Analítico (COO) da Cosmo Alma TV reportando aos sócios."
  );

  const userPrompt = `Gere o Briefing Executivo dos Sócios para a competência ${mesLabel} (${params.competencia}) usando EXCLUSIVAMENTE os indicadores reais abaixo:

${JSON.stringify(snapshot, null, 2)}

=== CONTRATO JSON OBRIGATÓRIO ===
Retorne ESTRITAMENTE JSON válido:
{
  "titulo": "Briefing Executivo Cosmo Alma TV — ${mesLabel}",
  "resumo_executivo_markdown": "Síntese em Markdown claro com seções: ### Visão Geral, ### Saúde da Grade Editorial, ### Esteira de Edição e ### Financeiro & Adimplência",
  "saude_geral": "Saudável | Atenção | Crítico",
  "alertas_criticos": [
    { "area": "Financeiro | Pautas | Edição | Assiduidade", "severidade": "alta | media | baixa", "descricao": "Descrição objetiva com números reais do snapshot" }
  ],
  "plano_acao": [
    { "prioridade": "Alta | Média | Baixa", "acao": "Ação prática imediata", "tela_portal": "/gestao-pautas | /gestao-editores | /financeiro | /admin" }
  ]
}`;

  const res = await llmOrchestrator.generateStructuredJSON({
    agentName: "skill-5-diretoria-operacional",
    systemPrompt,
    userPrompt,
    schema: Skill5DiretoriaOutputSchema,
    preferredTier: "flash",
    inputSummary: `Skill5 Briefing Executivo (${params.competencia})`,
    forCreator: false,
    temperature: 0.4,
  });

  const briefingId = newId();
  const nowSql = toMysqlDatetime(new Date());
  await execute(
    `INSERT INTO executive_briefings
     (id, competencia, titulo, resumo_markdown, indicadores_json, alertas_json, acoes_json, agent_run_id, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      briefingId,
      params.competencia,
      res.data.titulo.slice(0, 255),
      res.data.resumo_executivo_markdown,
      JSON.stringify({ ...snapshot, saude_geral: res.data.saude_geral }),
      JSON.stringify(res.data.alertas_criticos),
      JSON.stringify(res.data.plano_acao),
      res.runId,
      params.createdByEmail,
      nowSql,
    ]
  );

  return {
    id: briefingId,
    competencia: params.competencia,
    snapshot,
    output: res.data as Skill5DiretoriaOutput,
    runId: res.runId,
    model: res.model,
  };
}

/**
 * Dispara o Briefing Executivo por e-mail para todos os sócios ativos (`socios.notificar_email = 1`).
 */
export async function sendExecutiveBriefingToPartners(briefingId: string, overrideRecipients?: string[]) {
  const rows = await query<any>(`SELECT * FROM executive_briefings WHERE id = ? LIMIT 1`, [briefingId]);
  const briefing = rows[0];
  if (!briefing) throw new Error("Briefing executivo não encontrado.");

  let recipients: string[] = [];
  if (overrideRecipients && overrideRecipients.length > 0) {
    recipients = overrideRecipients;
  } else {
    const socios = await query<any>(
      `SELECT email FROM socios WHERE ativo = 1 AND notificar_email = 1`
    );
    recipients = socios.map((s: any) => String(s.email || "").trim()).filter((e) => e.includes("@"));
  }

  if (recipients.length === 0) {
    throw new Error("Nenhum sócio ativo com notificação por e-mail habilitada encontrado.");
  }

  const alertas = typeof briefing.alertas_json === "string"
    ? JSON.parse(briefing.alertas_json || "[]")
    : briefing.alertas_json || [];
  const acoes = typeof briefing.acoes_json === "string"
    ? JSON.parse(briefing.acoes_json || "[]")
    : briefing.acoes_json || [];

  const html = `
    <div style="font-family: Inter, Arial, sans-serif; background:#111622; color:#FFFFFF; padding:24px; border-radius:12px;">
      <h2 style="color:#E2B042; margin-top:0;">📊 ${briefing.titulo}</h2>
      <div style="background:#1A1D29; border:1px solid #2D3142; border-radius:10px; padding:16px; margin:16px 0; white-space:pre-line; line-height:1.6; font-size:14px; color:#ECE8F5;">
        ${String(briefing.resumo_markdown || "").replace(/</g, "&lt;")}
      </div>
      ${alertas.length > 0 ? `
        <h3 style="color:#E53E3E; font-size:14px;">⚠️ Alertas Prioritários</h3>
        <ul style="font-size:13px; color:#FCA5A5; line-height:1.6;">
          ${alertas.map((a: any) => `<li><strong>[${String(a.area).toUpperCase()} — ${a.severidade}]</strong> ${String(a.descricao).replace(/</g, "&lt;")}</li>`).join("")}
        </ul>
      ` : ""}
      ${acoes.length > 0 ? `
        <h3 style="color:#38A169; font-size:14px;">✅ Plano de Ação Recomendado</h3>
        <ol style="font-size:13px; color:#D1FAE5; line-height:1.6;">
          ${acoes.map((a: any) => `<li><strong>[${a.prioridade}]</strong> ${String(a.acao).replace(/</g, "&lt;")} <em>(${a.tela_portal})</em></li>`).join("")}
        </ol>
      ` : ""}
      <p style="margin-top:20px; text-align:center;">
        <a href="https://portal.cosmoalmatv.com.br/gestao-pautas" style="background:#E2B042; color:#111622; padding:12px 22px; border-radius:8px; text-decoration:none; font-weight:bold;">
          Abrir Central de Agentes no Portal
        </a>
      </p>
    </div>
  `;

  const res = await sendEmail({
    to: recipients,
    subject: `📊 ${briefing.titulo} — Portal Egrégora`,
    html,
  });

  await execute(
    `UPDATE executive_briefings SET enviado_socios_em = ? WHERE id = ?`,
    [toMysqlDatetime(new Date()), briefingId]
  );

  return { recipients, messageId: res?.messageId || null };
}
