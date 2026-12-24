import fs from "fs";
import path from "path";
import { execute, newId, query, queryOne, toMysqlDatetime } from "@/lib/db";
import { z } from "zod";

export interface LLMGenerateOptions<TSchema extends z.ZodTypeAny> {
  agentName: string;
  systemPrompt: string;
  userPrompt: string;
  schema: TSchema;
  preferredTier?: "pro" | "flash";
  condominoId?: string | null;
  editorialCycleId?: string | null;
  inputSummary?: string;
  forCreator?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  extraApiKeys?: string[];
}

export interface LLMGenerateResult<T> {
  data: T;
  model: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  runId: string;
}

export interface LLMProvider {
  generateStructuredJSON<TSchema extends z.ZodTypeAny>(
    options: LLMGenerateOptions<TSchema>
  ): Promise<LLMGenerateResult<z.infer<TSchema>>>;
  embedText(text: string): Promise<{ values: number[]; model: string }>;
}

interface ModelConfig {
  pro: string;
  flash: string;
  fallback: string;
  embedding: string;
  loadedAt: number;
}

const MODEL_CONFIG_TTL_MS = 60_000;

declare global {
  var __egregoraGeminiModelConfig: ModelConfig | undefined;
}

// Estimativa conservadora por 1M tokens (USD) para telemetria em agent_runs
const MODEL_PRICING_PER_1M: Record<string, { input: number; output: number }> = {
  "gemini-pro-latest": { input: 1.25, output: 10.0 },
  "gemini-3.1-pro": { input: 1.25, output: 10.0 },
  "gemini-2.5-pro": { input: 1.25, output: 10.0 },
  "gemini-3.5-flash": { input: 0.3, output: 2.5 },
  "gemini-flash-latest": { input: 0.3, output: 2.5 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  "gemini-3.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-flash-lite-latest": { input: 0.1, output: 0.4 },
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
};

function estimateCostUsd(model: string, promptTokens: number, completionTokens: number): number {
  const key = Object.keys(MODEL_PRICING_PER_1M).find((k) => model.includes(k)) || "gemini-2.5-flash";
  const rate = MODEL_PRICING_PER_1M[key];
  const cost = (promptTokens / 1_000_000) * rate.input + (completionTokens / 1_000_000) * rate.output;
  return Number(cost.toFixed(6));
}

function cleanApiKeyValue(raw?: string | null): string {
  let val = String(raw || "").trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function readEnvVarFromDisk(varName: string): string {
  try {
    const cwd = process.cwd();
    const candidateFiles = [
      path.join(cwd, ".env"),
      path.join(cwd, ".env.production"),
      path.join(cwd, ".env.local"),
      path.join(cwd, "env.production"),
    ];
    const re = new RegExp(`^\\s*${varName}\\s*=\\s*(.*)$`, "m");
    for (const filePath of candidateFiles) {
      if (!fs.existsSync(filePath)) continue;
      const content = fs.readFileSync(filePath, "utf8");
      const match = content.match(re);
      if (match && match[1]) {
        const cleaned = cleanApiKeyValue(match[1]);
        if (cleaned) return cleaned;
      }
    }
  } catch {
    // non-fatal
  }
  return "";
}

export function getServerGeminiApiKeys(): string[] {
  const keys: string[] = [];
  const pautasDedicated = cleanApiKeyValue(process.env.PAUTAS_GEMINI_API_KEY);
  const primary = cleanApiKeyValue(process.env.GEMINI_API_KEY);
  const fallback = cleanApiKeyValue(process.env.GEMINI_API_KEY_FALLBACK);
  const multi = cleanApiKeyValue(process.env.GEMINI_API_KEYS);

  if (pautasDedicated) keys.push(pautasDedicated);
  if (primary) keys.push(primary);
  if (fallback) keys.push(fallback);
  if (multi) {
    for (const k of multi.split(",").map((s) => cleanApiKeyValue(s)).filter(Boolean)) {
      keys.push(k);
    }
  }

  // Também anexa chaves distintas dos arquivos .env em disco como fallback
  // (protege contra Passenger sem env injetado ou chave antiga/expirada no hPanel)
  for (const envName of ["PAUTAS_GEMINI_API_KEY", "GEMINI_API_KEY", "GEMINI_API_KEY_FALLBACK"]) {
    const fromFile = readEnvVarFromDisk(envName);
    if (fromFile) keys.push(fromFile);
  }
  const multiFromFile = readEnvVarFromDisk("GEMINI_API_KEYS");
  if (multiFromFile) {
    for (const k of multiFromFile.split(",").map((s) => cleanApiKeyValue(s)).filter(Boolean)) {
      keys.push(k);
    }
  }

  return Array.from(new Set(keys));
}

export function resolveGeminiApiKeys(clientKeyRaw?: string | null): {
  keys: string[];
  serverKeys: string[];
  clientKey: string;
} {
  const clientKey = cleanApiKeyValue(clientKeyRaw);
  const serverKeys = getServerGeminiApiKeys();
  const keys = Array.from(new Set([clientKey, ...serverKeys].filter(Boolean)));
  return { keys, serverKeys, clientKey };
}

function getGeminiApiKeys(extraApiKeys?: string[]): string[] {
  const serverKeys = getServerGeminiApiKeys();
  const extras = (extraApiKeys || []).map((k) => cleanApiKeyValue(k)).filter(Boolean);
  return Array.from(new Set([...serverKeys, ...extras]));
}

export function isVertexExpressApiKey(_apiKey: string): boolean {
  return process.env.GEMINI_USE_VERTEX === "true";
}

export function buildGeminiGenerateUrl(model: string, apiKey: string): string {
  const cleanModel = encodeURIComponent(model);
  const cleanKey = encodeURIComponent(apiKey);
  if (isVertexExpressApiKey(apiKey)) {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${cleanModel}:generateContent?key=${cleanKey}`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${cleanKey}`;
}

export async function getGeminiModelConfig(): Promise<ModelConfig> {
  const now = Date.now();
  if (
    globalThis.__egregoraGeminiModelConfig &&
    now - globalThis.__egregoraGeminiModelConfig.loadedAt < MODEL_CONFIG_TTL_MS
  ) {
    return globalThis.__egregoraGeminiModelConfig;
  }

  let dbMap: Record<string, string> = {};
  try {
    const rows = await query<{ key: string; value: string }>(
      `SELECT \`key\`, \`value\` FROM portal_configs WHERE \`key\` IN ('gemini_model_pro','gemini_model_flash','gemini_model_fallback','gemini_model_embedding')`
    );
    for (const row of rows) {
      if (row.value?.trim()) dbMap[row.key] = row.value.trim();
    }
  } catch {
    // Fallback silencioso para env vars caso tabela ainda não esteja acessível
  }

  const cfg: ModelConfig = {
    pro: dbMap.gemini_model_pro || (process.env.GEMINI_MODEL_PRO || "gemini-pro-latest").trim(),
    flash: dbMap.gemini_model_flash || (process.env.GEMINI_MODEL_FLASH || "gemini-3.5-flash").trim(),
    fallback:
      dbMap.gemini_model_fallback ||
      (process.env.GEMINI_MODEL_FALLBACK || "gemini-3.5-flash-lite").trim(),
    embedding:
      dbMap.gemini_model_embedding ||
      (process.env.GEMINI_MODEL_EMBEDDING || "gemini-embedding-001").trim(),
    loadedAt: now,
  };

  globalThis.__egregoraGeminiModelConfig = cfg;
  return cfg;
}

/**
 * Guardrail estrito da Regra de Negócio #5:
 * Remove menções ou sugestões de thumbnail/capa em qualquer payload voltado ao criador.
 */
export function sanitizeNoThumbnailOutput<T>(value: T): T {
  const THUMB_KEY_RE = /thumbnail|miniatura|capa_video|texto_capa/i;
  const THUMB_SENTENCE_RE = /[^.!?\n]*\b(thumbnail|thumbnails|miniatura|miniaturas|texto de capa|arte da capa)\b[^.!?\n]*[.!?]?/gi;

  const walk = (node: any): any => {
    if (typeof node === "string") {
      return node.replace(THUMB_SENTENCE_RE, "").replace(/\s{2,}/g, " ").trim();
    }
    if (Array.isArray(node)) {
      return node.map(walk);
    }
    if (node && typeof node === "object") {
      const cleaned: Record<string, any> = {};
      for (const [k, v] of Object.entries(node)) {
        if (THUMB_KEY_RE.test(k)) continue;
        cleaned[k] = walk(v);
      }
      return cleaned;
    }
    return node;
  };

  return walk(value) as T;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiGenerateRaw(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  maxOutputTokens: number;
}): Promise<{
  ok: boolean;
  status: number;
  text: string;
  promptTokens: number;
  completionTokens: number;
  errorMessage?: string;
}> {
  const url = buildGeminiGenerateUrl(params.model, params.apiKey);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 55_000);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: params.systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: params.userPrompt }] }],
        generationConfig: {
          temperature: params.temperature,
          maxOutputTokens: params.maxOutputTokens,
          responseMimeType: "application/json",
        },
      }),
    });

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        text: "",
        promptTokens: 0,
        completionTokens: 0,
        errorMessage: payload?.error?.message || `HTTP ${res.status}`,
      };
    }

    const text =
      payload?.candidates?.[0]?.content?.parts
        ?.filter((p: any) => !p?.thought)
        ?.map((p: any) => p?.text || "")
        .join("") || "";
    const usage = payload?.usageMetadata || {};

    return {
      ok: true,
      status: res.status,
      text,
      promptTokens: Number(usage.promptTokenCount || 0),
      completionTokens: Number(usage.candidatesTokenCount || 0),
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      text: "",
      promptTokens: 0,
      completionTokens: 0,
      errorMessage: err?.name === "AbortError" ? "Timeout ao chamar API Gemini (55s)." : err?.message || "Erro de rede Gemini",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

class GeminiOrchestratorProvider implements LLMProvider {
  async generateStructuredJSON<TSchema extends z.ZodTypeAny>(
    options: LLMGenerateOptions<TSchema>
  ): Promise<LLMGenerateResult<z.infer<TSchema>>> {
    const apiKeys = getGeminiApiKeys(options.extraApiKeys);
    if (apiKeys.length === 0) {
      throw new Error("GEMINI_API_KEY não configurada no servidor.");
    }

    const cfg = await getGeminiModelConfig();
    const modelChain = Array.from(
      new Set(
        options.preferredTier === "pro"
          ? [cfg.pro, cfg.flash, cfg.fallback, "gemini-flash-latest", "gemini-flash-lite-latest"]
          : [cfg.flash, cfg.fallback, "gemini-flash-latest", "gemini-flash-lite-latest"]
      )
    );

    const runId = newId();
    const startedAt = Date.now();
    const inputSummary = (options.inputSummary || options.userPrompt).slice(0, 1000);

    try {
      await execute(
        `INSERT INTO agent_runs
         (id, agent_name, condomino_id, editorial_cycle_id, model, status, input_summary, created_at)
         VALUES (?, ?, ?, ?, ?, 'running', ?, ?)`,
        [
          runId,
          options.agentName,
          options.condominoId || null,
          options.editorialCycleId || null,
          modelChain[0],
          inputSummary,
          toMysqlDatetime(new Date()),
        ]
      );
    } catch (logErr) {
      console.warn("[Orchestrator] Falha ao abrir registro em agent_runs:", (logErr as Error).message);
    }

    let totalPromptTokens = 0;
    let totalCompletionTokens = 0;
    let lastError = "Falha desconhecida ao executar modelo Gemini.";
    const temperature = options.temperature ?? 0.65;
    const maxOutputTokens = options.maxOutputTokens ?? 8192;

    try {
      for (const model of modelChain) {
        for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
          const apiKey = apiKeys[keyIdx];
          let currentPrompt = options.userPrompt;
          let schemaRetryUsed = false;

          for (let attempt = 0; attempt < 2; attempt++) {
            const call = await callGeminiGenerateRaw({
              apiKey,
              model,
              systemPrompt: options.systemPrompt,
              userPrompt: currentPrompt,
              temperature,
              maxOutputTokens,
            });

            totalPromptTokens += call.promptTokens;
            totalCompletionTokens += call.completionTokens;

            if (!call.ok) {
              lastError = `[${model}] HTTP ${call.status}: ${call.errorMessage}`;
              // 429 ou 503: backoff curto e retry 1x antes de trocar chave/modelo
              if ((call.status === 429 || call.status === 503) && attempt === 0) {
                await sleep(1200);
                continue;
              }
              // 404 (modelo descontinuado/indisponível): sai do loop de chaves e cai pro próximo modelo
              if (call.status === 404) {
                keyIdx = apiKeys.length;
                break;
              }
              // 401/403/429/503 após retry: tenta próxima chave ou próximo modelo
              break;
            }

            // Parse JSON + validação Zod com 1 retry de autocorreção
            try {
              const jsonStr = extractJsonText(call.text);
              const parsedRaw = JSON.parse(jsonStr);
              const validation = options.schema.safeParse(parsedRaw);

              if (validation.success) {
                const finalData = options.forCreator
                  ? sanitizeNoThumbnailOutput(validation.data)
                  : validation.data;
                const latencyMs = Date.now() - startedAt;
                const costUsd = estimateCostUsd(model, totalPromptTokens, totalCompletionTokens);

                await execute(
                  `UPDATE agent_runs
                   SET model = ?, prompt_tokens = ?, completion_tokens = ?, estimated_cost_usd = ?,
                       latency_ms = ?, status = 'success', output_json = ?
                   WHERE id = ?`,
                  [
                    model,
                    totalPromptTokens,
                    totalCompletionTokens,
                    costUsd,
                    latencyMs,
                    JSON.stringify(finalData).slice(0, 65000),
                    runId,
                  ]
                ).catch(() => {});

                return {
                  data: finalData,
                  model,
                  promptTokens: totalPromptTokens,
                  completionTokens: totalCompletionTokens,
                  estimatedCostUsd: costUsd,
                  latencyMs,
                  runId,
                };
              }

              const issuesText = validation.error.issues
                .slice(0, 12)
                .map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`)
                .join("; ");
              lastError = `[${model}] Schema Zod inválido: ${issuesText}`;

              if (!schemaRetryUsed) {
                schemaRetryUsed = true;
                currentPrompt = `${options.userPrompt}\n\n[CORREÇÃO OBRIGATÓRIA DE FORMATO JSON]\nSua resposta anterior falhou na validação de contrato JSON pelos seguintes motivos:\n${issuesText}\nRetorne APENAS o JSON corrigido, completo e estritamente válido.`;
                continue;
              }
              break;
            } catch (parseErr: any) {
              lastError = `[${model}] JSON malformado: ${parseErr?.message}`;
              if (!schemaRetryUsed) {
                schemaRetryUsed = true;
                currentPrompt = `${options.userPrompt}\n\n[CORREÇÃO OBRIGATÓRIA]\nSua resposta anterior não pôde ser interpretada como JSON válido (${parseErr?.message}). Retorne SOMENTE um objeto JSON puro, sem texto fora das chaves.`;
                continue;
              }
              break;
            }
          }
        }
      }

      throw new Error(lastError);
    } catch (finalErr: any) {
      const latencyMs = Date.now() - startedAt;
      const costUsd = estimateCostUsd(modelChain[0], totalPromptTokens, totalCompletionTokens);
      await execute(
        `UPDATE agent_runs
         SET prompt_tokens = ?, completion_tokens = ?, estimated_cost_usd = ?,
             latency_ms = ?, status = 'error', error_message = ?
         WHERE id = ?`,
        [
          totalPromptTokens,
          totalCompletionTokens,
          costUsd,
          latencyMs,
          String(finalErr?.message || lastError).slice(0, 2000),
          runId,
        ]
      ).catch(() => {});
      throw finalErr;
    }
  }

  async embedText(text: string): Promise<{ values: number[]; model: string }> {
    const apiKeys = getGeminiApiKeys();
    if (apiKeys.length === 0) {
      throw new Error("GEMINI_API_KEY não configurada para geração de embeddings.");
    }

    const cfg = await getGeminiModelConfig();
    const embeddingModels = Array.from(
      new Set([cfg.embedding, "gemini-embedding-001", "gemini-embedding-2"])
    );
    const cleanText = String(text || "").trim().slice(0, 4000);
    if (!cleanText) {
      throw new Error("Texto vazio para geração de embedding.");
    }

    let lastError = "Falha ao gerar embedding.";

    for (const model of embeddingModels) {
      for (const apiKey of apiKeys) {
        const isVertex = isVertexExpressApiKey(apiKey);
        const url = isVertex
          ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(
              model
            )}:predict?key=${encodeURIComponent(apiKey)}`
          : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
              model
            )}:embedContent?key=${encodeURIComponent(apiKey)}`;

        const payload = isVertex
          ? { instances: [{ content: cleanText }] }
          : {
              model: `models/${model}`,
              content: { parts: [{ text: cleanText }] },
            };

        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await fetch(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => ({}));
            const values = isVertex
              ? data?.predictions?.[0]?.embeddings?.values
              : data?.embedding?.values;
            if (res.ok && Array.isArray(values) && values.length > 0) {
              return { values: values as number[], model };
            }
            lastError = `[${model}] HTTP ${res.status}: ${data?.error?.message || "Erro embedding"}`;
            if ((res.status === 429 || res.status === 503) && attempt === 0) {
              await sleep(1000);
              continue;
            }
            break;
          } catch (err: any) {
            lastError = `[${model}] ${err?.message || "Erro rede embedding"}`;
            break;
          }
        }
      }
    }

    throw new Error(lastError);
  }
}

export const llmOrchestrator: LLMProvider = new GeminiOrchestratorProvider();

/**
 * Helper para consultar resumo de telemetria de execuções de agentes.
 */
export async function getAgentRunsSummary(condominoId?: string | null) {
  const where = condominoId ? "WHERE condomino_id = ?" : "";
  const params = condominoId ? [condominoId] : [];
  const stats = await queryOne<any>(
    `SELECT
       COUNT(*) AS total_runs,
       SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) AS success_runs,
       SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error_runs,
       COALESCE(SUM(prompt_tokens), 0) AS total_prompt_tokens,
       COALESCE(SUM(completion_tokens), 0) AS total_completion_tokens,
       COALESCE(SUM(estimated_cost_usd), 0) AS total_cost_usd
     FROM agent_runs ${where}`,
    params
  );
  return {
    total_runs: Number(stats?.total_runs || 0),
    success_runs: Number(stats?.success_runs || 0),
    error_runs: Number(stats?.error_runs || 0),
    total_prompt_tokens: Number(stats?.total_prompt_tokens || 0),
    total_completion_tokens: Number(stats?.total_completion_tokens || 0),
    total_cost_usd: Number(Number(stats?.total_cost_usd || 0).toFixed(4)),
  };
}
