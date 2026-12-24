import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { execute, newId, queryOne, toMysqlDatetime } from "@/lib/db";
import { buildGeminiGenerateUrl } from "@/lib/agents/gemini-orchestrator";
import { loadMergedCreatorDna } from "@/lib/agents/vault-loader";
import { saveBrollImageBuffer } from "@/lib/broll-storage";

/**
 * POST /api/admin/video-jobs/[id]/brolls/generate
 * Gera (ou regera) a imagem de prévia de um card de B-Roll via Nano Banana (Gemini Image),
 * salva em storage protegido fora de `public/` e atualiza `edit_plan_json` no MySQL.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, user } = await requireAdmin(request);
  if (error) return error;

  const primaryKey = (process.env.PAUTAS_GEMINI_API_KEY || process.env.GEMINI_API_KEY || "").trim();
  const fallbackKey = (process.env.GEMINI_API_KEY_FALLBACK || process.env.GEMINI_API_KEY || "").trim();
  const apiKeys = Array.from(new Set([primaryKey, fallbackKey].filter(Boolean)));
  if (apiKeys.length === 0) {
    return NextResponse.json(
      { detail: "Chave GEMINI_API_KEY / PAUTAS_GEMINI_API_KEY não configurada no servidor." },
      { status: 400 }
    );
  }

  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const insertionId = String(body?.insertion_id || `broll_${Date.now()}`).trim();
    const descriptionPt = String(body?.description_pt || "").trim();
    const visualPromptHint = String(body?.visual_prompt_en || "").trim();

    if (!descriptionPt && !visualPromptHint) {
      return NextResponse.json(
        { detail: "Descreva em português o que deseja ver na imagem do B-Roll." },
        { status: 400 }
      );
    }

    const job = await queryOne<any>(
      `SELECT j.*, c.nome_comercial, c.nome_completo, c.perfil_editorial
       FROM video_edit_jobs j
       LEFT JOIN condominos c ON c.id = j.condomino_id
       WHERE j.id = ? LIMIT 1`,
      [id]
    );
    if (!job) {
      return NextResponse.json({ detail: "Job de edição não encontrado." }, { status: 404 });
    }

    const dna = loadMergedCreatorDna({
      condominoId: job.condomino_id,
      nomeComercial: job.nome_comercial || "Cosmo Alma TV",
      nomeCompleto: job.nome_completo || job.nome_comercial || "Cosmo Alma TV",
      dbPerfilEditorial: job.perfil_editorial,
    });

    const isShort = String(job.format || "") === "short_9_16";
    const orientationDirective = isShort
      ? "Vertical 9:16 portrait cinematic frame (1080x1920 composition), subject centered with clean breathing room at top and bottom."
      : "Widescreen 16:9 horizontal cinematic frame (1920x1080 composition), balanced editorial framing with generous visual breathing room.";

    const dnaTone = [
      dna.nome_programa ? `Program aesthetic: ${dna.nome_programa}.` : "",
      dna.tom_de_voz ? `Editorial tone: ${dna.tom_de_voz}.` : "",
      dna.nicho ? `Theme/niche: ${dna.nicho}.` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const fullPrompt = [
      "Create a high-craft cinematic B-roll still image for a Brazilian spiritual, wellness, and contemplative documentary channel (Cosmo Alma TV, mature 45+ audience).",
      orientationDirective,
      dnaTone,
      `Scene requested (translate/interpret faithfully from Portuguese if needed): ${descriptionPt || visualPromptHint}.`,
      visualPromptHint && visualPromptHint !== descriptionPt
        ? `Additional art direction: ${visualPromptHint}.`
        : "",
      "Visual style: refined editorial cinematography, atmospheric warm golden and deep indigo lighting where appropriate, rich textures, realistic depth of field, calm and dignified visual tone suitable for slow Ken Burns camera motion.",
      "STRICT NEGATIVE RULES: ABSOLUTELY ZERO text, ZERO letters, ZERO words, ZERO watermarks, ZERO logos, ZERO UI elements, ZERO split-screen collages, ZERO distorted hands or uncanny faces.",
    ]
      .filter(Boolean)
      .join(" ");

    const imageModels = [
      "gemini-3.1-flash-image",
      "gemini-nano-banana-3",
      "gemini-2.5-flash-image",
    ];

    const startedAt = Date.now();
    let imageBuffer: Buffer | null = null;
    let imageMime = "image/png";
    let usedModel = imageModels[0];
    let lastError = "Falha ao gerar imagem B-Roll com Nano Banana.";

    outer: for (const apiKey of apiKeys) {
      for (const model of imageModels) {
        const url = buildGeminiGenerateUrl(model, apiKey);
        for (let attempt = 1; attempt <= 2; attempt++) {
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: fullPrompt }] }],
              generationConfig: {
                responseModalities: ["TEXT", "IMAGE"],
              },
            }),
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            lastError = errData?.error?.message || `Nano Banana retornou HTTP ${res.status}.`;
            if ((res.status === 429 || res.status === 503) && attempt < 2) {
              await new Promise((r) => setTimeout(r, 1200));
              continue;
            }
            break;
          }

          const data = await res.json();
          const candidateParts = data?.candidates?.[0]?.content?.parts || [];
          for (const part of candidateParts) {
            if (part?.inlineData?.data) {
              imageBuffer = Buffer.from(String(part.inlineData.data), "base64");
              imageMime = String(part.inlineData.mimeType || "image/png");
              usedModel = model;
              break outer;
            }
          }
        }
      }
    }

    if (!imageBuffer) {
      return NextResponse.json({ detail: lastError }, { status: 502 });
    }

    const saved = saveBrollImageBuffer({
      jobId: id,
      insertionId,
      buffer: imageBuffer,
      mimeType: imageMime,
    });

    const previewUrl = `/api/admin/video-jobs/${encodeURIComponent(id)}/brolls/${encodeURIComponent(saved.filename)}`;

    // Atualiza o item correspondente em edit_plan_json (se existir) para persistência imediata
    try {
      const currentPlan =
        typeof job.edit_plan_json === "string"
          ? JSON.parse(job.edit_plan_json)
          : job.edit_plan_json || null;
      if (currentPlan && Array.isArray(currentPlan.visual_insertions)) {
        const idx = currentPlan.visual_insertions.findIndex(
          (item: any) => String(item?.id || "") === insertionId
        );
        if (idx >= 0) {
          currentPlan.visual_insertions[idx] = {
            ...currentPlan.visual_insertions[idx],
            description_pt: descriptionPt || currentPlan.visual_insertions[idx].description_pt,
            broll_asset_filename: saved.filename,
            preview_url: previewUrl,
            status: "generated",
          };
          await execute(
            `UPDATE video_edit_jobs SET edit_plan_json = ?, updated_at = ? WHERE id = ?`,
            [JSON.stringify(currentPlan), toMysqlDatetime(new Date()), id]
          );
        }
      }
    } catch {
      // Não bloqueia retorno caso o card seja novo e salvo depois no approve-plan
    }

    // Telemetria em agent_runs (best-effort)
    const latencyMs = Date.now() - startedAt;
    await execute(
      `INSERT INTO agent_runs (id, agent_name, condomino_id, model, status, latency_ms, input_summary, output_summary, created_by, created_at)
       VALUES (?, 'skill-7-broll-image', ?, ?, 'success', ?, ?, ?, ?, ?)`,
      [
        newId(),
        job.condomino_id || null,
        usedModel,
        latencyMs,
        `Job ${id} | ${insertionId}: ${descriptionPt.slice(0, 180)}`,
        `Arquivo ${saved.filename} (${Math.round(saved.sizeBytes / 1024)} KB)`,
        user?.email || "admin",
        toMysqlDatetime(new Date()),
      ]
    ).catch(() => {});

    return NextResponse.json({
      status: "ok",
      insertion_id: insertionId,
      filename: saved.filename,
      preview_url: previewUrl,
      mime_type: saved.mimeType,
      size_bytes: saved.sizeBytes,
      model: usedModel,
    });
  } catch (err: any) {
    console.error("[POST /api/admin/video-jobs/[id]/brolls/generate]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao gerar prévia de B-Roll." },
      { status: 500 }
    );
  }
}
