import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { llmOrchestrator } from "@/lib/agents/gemini-orchestrator";
import { loadMergedCreatorDna } from "@/lib/agents/vault-loader";
import { queryOne } from "@/lib/db";
import {
  detectChapterBoundaries,
  formatChaptersBlock,
  parseTimedTranscript,
  validateChapters,
} from "@/lib/youtube-tools";

const ChaptersLlmSchema = z.object({
  chapters: z
    .array(
      z.object({
        label: z.string().min(4).max(12),
        title: z.string().min(2).max(90),
      })
    )
    .min(3)
    .max(15),
});

/**
 * POST /api/admin/otimizador/chapters
 * Gera e valida capítulos YouTube (00:00, >= 3 capítulos, >= 10s cada).
 * - Com .SRT/.VTT/timestamps: detecta fronteiras reais via `chapters.ts` e usa Gemini
 *   apenas para retitular cada seção em 3–5 palavras na voz do criador.
 * - Com texto plano (.TXT/roteiro): gera estrutura sugerida claramente marcada como estimativa.
 */
export async function POST(request: Request) {
  const { error, user } = await requireAdmin(request);
  if (error) return error;

  const rlKey = `otimizador-chapters:${user?.email || getClientIp(request)}`;
  if (!rateLimit(rlKey, 20, 60_000)) {
    return NextResponse.json(
      { detail: "Muitas gerações de capítulos seguidas. Aguarde 1 minuto." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const rawTranscript = String(body?.rawTranscript || "").trim();
    const targetChapters = Math.max(3, Math.min(12, Number(body?.targetChapters) || 7));
    const condominoId = body?.condominoId ? String(body.condominoId).trim() : null;
    const clientApiKey = request.headers.get("x-gemini-api-key");
    const extraApiKeys = clientApiKey ? [clientApiKey] : undefined;

    if (rawTranscript.length < 40) {
      return NextResponse.json(
        { detail: "Forneça a transcrição (.SRT, .VTT ou .TXT) ou release do vídeo." },
        { status: 400 }
      );
    }

    let dnaSummary = "Canal Cosmo Alma TV (tom poético, profundo, acolhedor e claro).";
    if (condominoId) {
      const condomino = await queryOne<any>(
        `SELECT id, nome_completo, nome_comercial, perfil_editorial FROM condominos WHERE id = ? LIMIT 1`,
        [condominoId]
      );
      if (condomino) {
        const dna = loadMergedCreatorDna({
          condominoId: condomino.id,
          nomeComercial: condomino.nome_comercial,
          nomeCompleto: condomino.nome_completo,
          dbPerfilEditorial: condomino.perfil_editorial,
        });
        dnaSummary = `Programa: ${dna.nome_programa} | Apresentador(a): ${dna.apresentador || condomino.nome_comercial} | Nicho: ${dna.nicho} | Tom: ${dna.tom_de_voz}`;
      }
    }

    const parsed = parseTimedTranscript(rawTranscript);
    const hasTimedSource = parsed.cues.length >= 6;

    if (hasTimedSource) {
      const detected = detectChapterBoundaries(parsed.cues, targetChapters);
      if (detected.chapters.length >= 3) {
        const sectionsPrompt = detected.chapters
          .map(
            (c, i) =>
              `${i + 1}. [${c.label}] (duração ~${c.durationSeconds || 0}s) — Trecho falado: "${(c.excerpt || "").slice(0, 260)}"`
          )
          .join("\n");

        const res = await llmOrchestrator.generateStructuredJSON({
          agentName: "otimizador-chapters-retitler",
          systemPrompt:
            "Você é editor de retenção e SEO do YouTube da Cosmo Alma TV. Retitule cada capítulo de vídeo em 3 a 6 palavras magnéticas, claras e pesquisáveis, mantendo EXATAMENTE os timestamps fornecidos.",
          userPrompt: `=== DNA DO PROGRAMA ===
${dnaSummary}

=== FRONTEIRAS DETECTADAS NA TRANSCRIÇÃO (.SRT/.VTT) ===
${sectionsPrompt}

=== REGRAS OBRIGATÓRIAS ===
1. Mantenha EXATAMENTE o mesmo número de capítulos (${detected.chapters.length}) e os mesmos timestamps (campo "label").
2. Cada título deve expressar a promessa real daquele bloco em 3 a 6 palavras (sem repetir palavras genéricas como "Parte 1" ou "Seção").
3. O primeiro capítulo (00:00) deve ter um título convidativo que reforce o gancho do episódio.

Retorne ESTRITAMENTE JSON:
{ "chapters": [ { "label": "00:00", "title": "Título curto do capítulo" } ] }`,
          schema: ChaptersLlmSchema,
          preferredTier: "flash",
          condominoId,
          inputSummary: `Capítulos temporizados (${parsed.format}, ${detected.chapters.length} seções)`,
          forCreator: false,
          temperature: 0.45,
          maxOutputTokens: 2048,
          extraApiKeys,
        });

        // Garante que os timestamps reais detectados nunca sejam alterados pelo LLM
        const merged = detected.chapters.map((orig, idx) => ({
          ...orig,
          title: res.data.chapters[idx]?.title?.trim() || orig.title,
        }));

        const textBlock = formatChaptersBlock(merged);
        const validation = validateChapters(merged, detected.durationSeconds);

        return NextResponse.json({
          status: "ok",
          sourceFormat: parsed.format,
          hasTimedSource: true,
          chaptersText: textBlock,
          validation,
          model: res.model,
          promptTokens: res.promptTokens,
          completionTokens: res.completionTokens,
        });
      }
    }

    // Fallback para texto plano (.TXT ou roteiro sem timecodes)
    const res = await llmOrchestrator.generateStructuredJSON({
      agentName: "otimizador-chapters-estimated",
      systemPrompt:
        "Você é estrategista de YouTube da Cosmo Alma TV. Crie uma estrutura de capítulos válidos para YouTube a partir de um roteiro ou release.",
      userPrompt: `=== DNA DO PROGRAMA ===
${dnaSummary}

=== RELEASE / ROTEIRO (SEM TIMECODE) ===
${parsed.plainText.slice(0, 6000)}

=== REGRAS OBRIGATÓRIAS ===
1. Comece EXATAMENTE em "00:00".
2. Gere entre 5 e ${targetChapters} capítulos em ordem crescente com intervalos realistas (>= 60s entre blocos para vídeo longo, ou >= 15s se for curto).
3. Títulos curtos (3 a 6 palavras) na voz do programa, otimizados para busca.

Retorne ESTRITAMENTE JSON:
{ "chapters": [ { "label": "00:00", "title": "Título curto" } ] }`,
      schema: ChaptersLlmSchema,
      preferredTier: "flash",
      condominoId,
      inputSummary: `Capítulos estimados (texto plano, ${parsed.plainText.length} chars)`,
      forCreator: false,
      temperature: 0.5,
      maxOutputTokens: 2048,
      extraApiKeys,
    });

    const textBlock = res.data.chapters
      .map((c) => `${c.label.trim()} ${c.title.trim()}`)
      .join("\n");
    const validation = validateChapters(textBlock);

    return NextResponse.json({
      status: "ok",
      sourceFormat: parsed.format,
      hasTimedSource: false,
      chaptersText: textBlock,
      validation,
      model: res.model,
      promptTokens: res.promptTokens,
      completionTokens: res.completionTokens,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/otimizador/chapters]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao gerar capítulos." },
      { status: 500 }
    );
  }
}
