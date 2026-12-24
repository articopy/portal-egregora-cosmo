import { NextResponse } from "next/server";
import { requireVideoWorkerAuth } from "@/lib/worker-auth";
import { execute, queryOne, toBool, toMysqlDatetime } from "@/lib/db";
import { extractDriveId } from "@/lib/services/google-drive";
import { getValidGoogleDriveOAuthAccessToken } from "@/lib/services/youtube-analytics";
import { loadMergedCreatorDna, loadSkillPrompt, slugifyText } from "@/lib/agents/vault-loader";

/**
 * POST /api/worker/video-jobs/claim
 * Chamado pelo container `video-worker` (Google Cloud Run Jobs passando `job_id`,
 * ou Oracle Cloud Always Free em modo `poll` sem `job_id`).
 */
export async function POST(request: Request) {
  const { error } = requireVideoWorkerAuth(request);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const requestedJobId = String(body?.job_id || "").trim();
    const requestedPhase = String(body?.phase || "").trim();

    let job: any = null;
    if (requestedJobId) {
      job = await queryOne<any>(
        `SELECT * FROM video_edit_jobs WHERE id = ? LIMIT 1`,
        [requestedJobId]
      );
      if (!job) {
        return NextResponse.json({ detail: "Job não encontrado." }, { status: 404 });
      }
      if (!["QUEUED", "AWAITING_PLAN_APPROVAL"].includes(job.status)) {
        return NextResponse.json(
          { detail: `Job ${requestedJobId} não está disponível para claim (status: ${job.status}).` },
          { status: 409 }
        );
      }
    } else {
      // Modo poll (Oracle Free): busca o job QUEUED mais antigo
      job = await queryOne<any>(
        `SELECT * FROM video_edit_jobs WHERE status = 'QUEUED' ORDER BY created_at ASC LIMIT 1`
      );
      if (!job) {
        return NextResponse.json({ job: null });
      }
    }

    const nowSql = toMysqlDatetime(new Date());
    const hasExistingPlan = Boolean(job.edit_plan_json && String(job.edit_plan_json).trim().length > 2);
    const effectivePhase =
      requestedPhase === "render_only" || (hasExistingPlan && !toBool(job.require_plan_approval))
        ? "render_only"
        : toBool(job.require_plan_approval) && !hasExistingPlan
          ? "plan_only"
          : "full";

    // Lock otimista atômico para evitar dois workers pegando o mesmo job
    const lockRes = await execute(
      `UPDATE video_edit_jobs
       SET status = ?, progress_pct = ?, progress_label = ?, started_at = COALESCE(started_at, ?), updated_at = ?
       WHERE id = ? AND status = 'QUEUED'`,
      [
        effectivePhase === "render_only" ? "RENDERING" : "DOWNLOADING",
        effectivePhase === "render_only" ? 60 : 10,
        effectivePhase === "render_only"
          ? "Preparando renderização FFmpeg..."
          : "Baixando vídeo bruto do Google Drive...",
        nowSql,
        nowSql,
        job.id,
      ]
    );

    if (lockRes.affectedRows === 0) {
      return NextResponse.json({ job: null, detail: "Job já foi capturado por outro worker." }, { status: 409 });
    }

    const ctx = await queryOne<any>(
      `SELECT d.titulo AS demanda_titulo, d.drive_folder_url AS demanda_drive_url,
              d.instrucoes AS demanda_instrucoes,
              p.titulo AS pauta_titulo, p.formato AS pauta_formato, p.sinopse AS pauta_sinopse,
              p.gancho_inicial AS pauta_gancho, p.roteiro_markdown AS pauta_roteiro,
              p.referenced_youtube_video_id,
              c.nome_comercial, c.nome_completo, c.drive_folder_url AS creator_drive_url,
              c.perfil_editorial
       FROM demandas_edicao d
       LEFT JOIN pautas_v2 p ON p.id = ?
       LEFT JOIN condominos c ON c.id = ?
       WHERE d.id = ? LIMIT 1`,
      [job.pauta_v2_id || "", job.condomino_id, job.demanda_edicao_id]
    );

    const creatorRootFolderId = extractDriveId(ctx?.creator_drive_url || ctx?.demanda_drive_url || "");
    const dna = loadMergedCreatorDna({
      condominoId: job.condomino_id,
      nomeComercial: ctx?.nome_comercial || "Cosmo Alma TV",
      nomeCompleto: ctx?.nome_completo || ctx?.nome_comercial || "Cosmo Alma TV",
      dbPerfilEditorial: ctx?.perfil_editorial,
    });
    const skillPrompt = loadSkillPrompt(
      "skill-7-edicao-automatizada",
      "Você é o Agente Montador de Edição Automatizada da Cosmo Alma TV."
    );

    const datePrefix = new Date().toISOString().slice(0, 10);
    const progSlug = slugifyText(dna.nome_programa || ctx?.nome_comercial || "cosmo-alma").slice(0, 32);
    const titleSlug = slugifyText(ctx?.pauta_titulo || ctx?.demanda_titulo || "video").slice(0, 48);
    const outputSubfolderName = `${datePrefix}_${progSlug}_${titleSlug}`;

    const parseJson = (raw: any) => {
      if (!raw) return null;
      if (typeof raw === "object") return raw;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    };

    const driveOAuthAccessToken = await getValidGoogleDriveOAuthAccessToken().catch(() => null);
    const parsedPreset = parseJson(job.preset_json) || {};
    const parsedSourceFiles = parseJson(job.source_drive_files_json);
    const sourceDriveFiles =
      Array.isArray(parsedSourceFiles) && parsedSourceFiles.length > 0
        ? parsedSourceFiles
        : [
            {
              id: job.source_drive_file_id,
              name: job.source_drive_file_name || "video_bruto.mp4",
              size: job.source_size_bytes ? Number(job.source_size_bytes) : null,
            },
          ];

    return NextResponse.json({
      job: {
        id: job.id,
        phase: effectivePhase,
        mode: job.mode,
        format: job.format,
        require_plan_approval: toBool(job.require_plan_approval),
        demanda_edicao_id: job.demanda_edicao_id,
        pauta_v2_id: job.pauta_v2_id || null,
        condomino_id: job.condomino_id,
        source_drive_file_id: job.source_drive_file_id,
        source_drive_file_name: job.source_drive_file_name,
        source_drive_files: sourceDriveFiles,
        creator_root_folder_id: creatorRootFolderId,
        drive_oauth_access_token: driveOAuthAccessToken,
        output_subfolder_name: outputSubfolderName,
        output_folder_hierarchy: ["VIDEOS", "EDITADOS IA", outputSubfolderName],
        program_name: dna.nome_programa || ctx?.nome_comercial || "Cosmo Alma TV",
        creator_name: ctx?.nome_comercial || "Cosmo Alma TV",
        title: ctx?.pauta_titulo || ctx?.demanda_titulo || job.source_drive_file_name,
        script_text: ctx?.pauta_roteiro || ctx?.pauta_sinopse || ctx?.demanda_instrucoes || "",
        editorial_notes: String(parsedPreset?.editorial_notes || ctx?.demanda_instrucoes || "").trim(),
        hook_text: ctx?.pauta_gancho || "",
        dna_editorial: dna,
        skill_7_prompt: skillPrompt,
        preset: parsedPreset,
        assets: parseJson(job.assets_json),
        existing_edit_plan: parseJson(job.edit_plan_json),
        existing_transcript_srt: job.transcript_srt || null,
        portal_base_url: (process.env.NEXT_PUBLIC_APP_URL || "https://portal.cosmoalmatv.com.br").replace(/\/$/, ""),
      },
    });
  } catch (err: any) {
    console.error("[POST /api/worker/video-jobs/claim]", err);
    return NextResponse.json({ detail: err.message || "Falha no claim do worker." }, { status: 500 });
  }
}
