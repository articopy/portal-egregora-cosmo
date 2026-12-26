import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { execute, newId, query, queryOne, toMysqlDatetime } from "@/lib/db";
import {
  assertFileBelongsToAllowedFolders,
  extractDriveId,
  isGoogleDriveConfigured,
} from "@/lib/services/google-drive";
import { dispatchVideoEditJob } from "@/lib/services/cloud-run-jobs";
import {
  GLOBAL_VIDEO_ASSETS_CONFIG_KEY,
  VideoEditPresetSchema,
  formatVideoJobRow,
  getDefaultPresetForFormat,
  mergeVideoAssets,
} from "@/lib/video-assets";

const ACTIVE_STATUSES = [
  "QUEUED",
  "DOWNLOADING",
  "TRANSCRIBING",
  "PLANNING",
  "AWAITING_PLAN_APPROVAL",
  "RENDERING",
  "UPLOADING",
];

/**
 * GET /api/admin/video-jobs?demanda_id=... | ?scope=active_monitor
 */
export async function GET(request: Request) {
  const { error } = await requireAdmin(request);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const scope = (searchParams.get("scope") || "").trim();

    if (scope === "active_monitor") {
      // Auto-reconcilia jobs legados presos em AWAITING_REVIEW / AWAITING_PLAN_APPROVAL
      // cuja demanda já foi aprovada/finalizada ou substituída por uma edição mais recente.
      try {
        const nowSql = toMysqlDatetime(new Date());
        await execute(
          `UPDATE video_edit_jobs j
           LEFT JOIN demandas_edicao d ON d.id = j.demanda_edicao_id
           SET j.status = 'APPROVED',
               j.progress_pct = 100,
               j.progress_label = 'Aprovado pela Gestão',
               j.approved_at = COALESCE(j.approved_at, ?),
               j.updated_at = ?
           WHERE j.status IN ('AWAITING_REVIEW', 'AWAITING_PLAN_APPROVAL')
             AND (
               d.id IS NULL
               OR d.status IN ('PRONTO_PUBLICACAO', 'PUBLICADO')
               OR COALESCE(d.check_aprovado_criador, 0) = 1
             )`,
          [nowSql, nowSql]
        );
        await execute(
          `UPDATE video_edit_jobs j
           INNER JOIN demandas_edicao d ON d.id = j.demanda_edicao_id
           SET j.status = 'SUPERSEDED',
               j.progress_label = 'Substituído por edição mais recente',
               j.updated_at = ?
           WHERE j.status IN ('AWAITING_REVIEW', 'AWAITING_PLAN_APPROVAL')
             AND d.active_edit_job_id IS NOT NULL
             AND d.active_edit_job_id <> j.id`,
          [nowSql]
        );
      } catch (reconcileErr) {
        console.warn("[GET /api/admin/video-jobs active_monitor] Aviso ao reconciliar jobs:", reconcileErr);
      }

      const rows = await query<any>(
        `SELECT j.id, j.demanda_edicao_id, j.condomino_id, j.mode, j.format,
                j.status, j.progress_pct, j.progress_label, j.source_drive_file_name,
                j.error_message, j.updated_at, j.created_at,
                d.titulo AS demanda_titulo,
                c.nome_comercial AS creator_name
         FROM video_edit_jobs j
         INNER JOIN demandas_edicao d ON d.id = j.demanda_edicao_id
         LEFT JOIN condominos c ON c.id = j.condomino_id
         WHERE (
           j.status IN (
             'QUEUED', 'DOWNLOADING', 'TRANSCRIBING', 'PLANNING',
             'AWAITING_PLAN_APPROVAL', 'RENDERING', 'UPLOADING', 'AWAITING_REVIEW'
           )
           OR (j.status = 'FAILED' AND j.updated_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR))
         )
           AND (d.active_edit_job_id IS NULL OR d.active_edit_job_id = j.id)
           AND (
             j.status NOT IN ('AWAITING_REVIEW', 'AWAITING_PLAN_APPROVAL')
             OR (d.status NOT IN ('PRONTO_PUBLICACAO', 'PUBLICADO') AND COALESCE(d.check_aprovado_criador, 0) = 0)
           )
         ORDER BY
           CASE
             WHEN j.status IN ('AWAITING_PLAN_APPROVAL', 'AWAITING_REVIEW') THEN 0
             WHEN j.status = 'FAILED' THEN 1
             ELSE 2
           END,
           j.updated_at DESC
         LIMIT 25`
      );

      const items = rows.map((r) => ({
        id: r.id,
        demanda_edicao_id: r.demanda_edicao_id,
        condomino_id: r.condomino_id,
        demanda_titulo: r.demanda_titulo || r.source_drive_file_name || "Edição IA",
        creator_name: r.creator_name || "Criador",
        mode: r.mode,
        format: r.format,
        status: r.status,
        progress_pct: Number(r.progress_pct || 0),
        progress_label: r.progress_label || null,
        error_message: r.error_message || null,
        updated_at: r.updated_at,
      }));

      const actionRequiredCount = items.filter((i) =>
        ["AWAITING_PLAN_APPROVAL", "AWAITING_REVIEW"].includes(i.status)
      ).length;
      const processingCount = items.filter((i) =>
        ["QUEUED", "DOWNLOADING", "TRANSCRIBING", "PLANNING", "RENDERING", "UPLOADING"].includes(
          i.status
        )
      ).length;
      const failedCount = items.filter((i) => i.status === "FAILED").length;

      return NextResponse.json({
        items,
        summary: {
          action_required: actionRequiredCount,
          processing: processingCount,
          failed: failedCount,
          total: items.length,
        },
      });
    }

    const demandaId = (searchParams.get("demanda_id") || "").trim();
    const condominoId = (searchParams.get("condomino_id") || "").trim();

    const where: string[] = [];
    const params: any[] = [];
    if (demandaId) {
      where.push("demanda_edicao_id = ?");
      params.push(demandaId);
    }
    if (condominoId) {
      where.push("condomino_id = ?");
      params.push(condominoId);
    }

    const sql = `SELECT * FROM video_edit_jobs ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 50`;
    const rows = await query<any>(sql, params);
    return NextResponse.json({ items: rows.map(formatVideoJobRow) });
  } catch (err: any) {
    console.error("[GET /api/admin/video-jobs]", err);
    return NextResponse.json({ detail: err.message || "Falha ao listar jobs de edição." }, { status: 500 });
  }
}

/**
 * POST /api/admin/video-jobs
 * Cria um novo job de edição automatizada (IA Completa ou Pré-Edição Híbrida),
 * aplica trava de idempotência, anti-IDOR no Drive, limite de tamanho e aciona o worker.
 */
export async function POST(request: Request) {
  const { error, user } = await requireAdmin(request);
  if (error) return error;

  try {
    const body = await request.json();
    const demandaId = String(body?.demanda_edicao_id || "").trim();
    const rawFilesInput = Array.isArray(body?.source_drive_files) ? body.source_drive_files : [];
    const sourceDriveFileInput = String(body?.source_drive_file_id || "").trim();
    const mode = body?.mode === "ia_pre_edicao" ? "ia_pre_edicao" : "ia_completa";
    const format = body?.format === "long_16_9" ? "long_16_9" : "short_9_16";
    const requirePlanApproval = Boolean(body?.require_plan_approval);

    if (!demandaId || (!sourceDriveFileInput && rawFilesInput.length === 0)) {
      return NextResponse.json(
        { detail: "demanda_edicao_id e pelo menos um arquivo de vídeo bruto são obrigatórios." },
        { status: 400 }
      );
    }

    const demanda = await queryOne<any>(
      `SELECT d.*, p.id AS pauta_v2_id,
              c.id AS c_id, c.nome_comercial, c.drive_folder_url AS c_drive_folder_url, c.perfil_editorial
       FROM demandas_edicao d
       LEFT JOIN pautas_v2 p ON p.demanda_edicao_id = d.id
       LEFT JOIN condominos c ON c.id = d.condomino_id
       WHERE d.id = ? LIMIT 1`,
      [demandaId]
    );
    if (!demanda) {
      return NextResponse.json({ detail: "Demanda de edição não encontrada." }, { status: 404 });
    }
    if (!demanda.condomino_id) {
      return NextResponse.json(
        { detail: "A demanda precisa estar vinculada a um criador/condômino para rodar a Edição IA." },
        { status: 400 }
      );
    }

    // Trava de Idempotência: impede 2 jobs ativos simultâneos para a mesma demanda
    const existingActive = await queryOne<any>(
      `SELECT id, status FROM video_edit_jobs
       WHERE demanda_edicao_id = ? AND status IN (${ACTIVE_STATUSES.map(() => "?").join(",")})
       LIMIT 1`,
      [demandaId, ...ACTIVE_STATUSES]
    );
    if (existingActive) {
      return NextResponse.json(
        {
          detail: `Já existe uma edição em andamento (${existingActive.status}) para esta demanda.`,
          active_job_id: existingActive.id,
        },
        { status: 409 }
      );
    }

    // Monta a lista ordenada de arquivos brutos (suporta 1 ou até 8 partes do mesmo vídeo — Cenário A)
    const normalizedInputFiles: Array<{ id: string; name: string; size: number | null }> = [];
    const seenIds = new Set<string>();
    const candidateFiles =
      rawFilesInput.length > 0
        ? rawFilesInput
        : [
            {
              id: sourceDriveFileInput,
              name: String(body?.source_drive_file_name || "video_bruto.mp4").trim(),
              size: body?.source_size_bytes ? Number(body.source_size_bytes) : null,
            },
          ];

    for (const item of candidateFiles) {
      const cleanId = extractDriveId(typeof item === "string" ? item : item?.id || "");
      if (!cleanId || seenIds.has(cleanId)) continue;
      seenIds.add(cleanId);
      normalizedInputFiles.push({
        id: cleanId,
        name:
          (typeof item === "object" && item?.name
            ? String(item.name).trim()
            : `parte_${normalizedInputFiles.length + 1}.mp4`) || "video_bruto.mp4",
        size:
          typeof item === "object" && item?.size !== undefined && item?.size !== null
            ? Number(item.size)
            : null,
      });
    }

    if (normalizedInputFiles.length === 0) {
      return NextResponse.json(
        { detail: "ID ou link do vídeo bruto no Google Drive é inválido." },
        { status: 400 }
      );
    }
    if (normalizedInputFiles.length > 8) {
      return NextResponse.json(
        { detail: "Máximo de 8 partes por vídeo bruto para concatenação automática." },
        { status: 400 }
      );
    }

    const creatorFolderUrl = demanda.c_drive_folder_url || demanda.drive_folder_url || "";
    const validatedFiles: Array<{ id: string; name: string; size: number | null }> = [];
    let totalSizeBytes = 0;

    // Anti-IDOR + Validação de tamanho/MIME no Google Drive para TODAS as partes
    if (isGoogleDriveConfigured()) {
      const maxMb = Math.max(200, Number(process.env.VIDEO_WORKER_MAX_SOURCE_MB || "2500"));
      const maxBytes = maxMb * 1024 * 1024;
      for (const f of normalizedInputFiles) {
        const meta = await assertFileBelongsToAllowedFolders(f.id, [creatorFolderUrl]);
        const sz = Number(meta.size || 0);
        totalSizeBytes += sz;
        if (totalSizeBytes > maxBytes) {
          return NextResponse.json(
            {
              detail: `Os vídeos selecionados (${Math.round(totalSizeBytes / (1024 * 1024))} MB no total) excedem o limite configurado de ${maxMb} MB.`,
            },
            { status: 400 }
          );
        }
        validatedFiles.push({
          id: f.id,
          name: meta.name || f.name,
          size: sz || f.size || null,
        });
      }
    } else {
      for (const f of normalizedInputFiles) {
        validatedFiles.push(f);
        if (f.size) totalSizeBytes += f.size;
      }
    }

    const sourceFileId = validatedFiles[0].id;
    const sourceFileName =
      validatedFiles.length === 1
        ? validatedFiles[0].name
        : `${validatedFiles[0].name} (+${validatedFiles.length - 1} ${validatedFiles.length === 2 ? "parte" : "partes"})`;
    const sourceSizeBytes: number | null = totalSizeBytes > 0 ? totalSizeBytes : null;

    // Mescla artefatos (Global + Criador/Otimizador + Override deste job)
    const globalCfgRow = await queryOne<any>(
      "SELECT `value` FROM portal_configs WHERE `key` = ? LIMIT 1",
      [GLOBAL_VIDEO_ASSETS_CONFIG_KEY]
    );
    const mergedAssets = mergeVideoAssets({
      globalAssetsRaw: globalCfgRow?.value,
      creatorPerfilEditorialRaw: demanda.perfil_editorial,
      overrideAssetsRaw: body?.assets,
    });

    // Para artefatos institucionais/admin (vinhetas, logos, avatares), valida formato estrito de ID
    // (o worker usa o OAuth do proprietário da conta Google Drive, podendo acessar pastas globais da Cosmo Alma TV)
    const assetDriveIds: string[] = [];
    if (mergedAssets.cosmo_logo.enabled && mergedAssets.cosmo_logo.drive_file_id) {
      assetDriveIds.push(mergedAssets.cosmo_logo.drive_file_id);
    }
    if (mergedAssets.creator_logo.enabled && mergedAssets.creator_logo.drive_file_id) {
      assetDriveIds.push(mergedAssets.creator_logo.drive_file_id);
    }
    if (mergedAssets.intro_video.enabled && mergedAssets.intro_video.drive_file_id) {
      assetDriveIds.push(mergedAssets.intro_video.drive_file_id);
    }
    if (mergedAssets.outro_video.enabled && mergedAssets.outro_video.drive_file_id) {
      assetDriveIds.push(mergedAssets.outro_video.drive_file_id);
    }
    if (mergedAssets.background_music.enabled && mergedAssets.background_music.drive_file_id) {
      assetDriveIds.push(mergedAssets.background_music.drive_file_id);
    }
    for (const ov of mergedAssets.chromakey_overlays) {
      if (ov.enabled && ov.drive_file_id) assetDriveIds.push(ov.drive_file_id);
    }

    for (const aid of assetDriveIds) {
      if (!extractDriveId(aid)) {
        return NextResponse.json(
          { detail: `Link ou ID de artefato no Google Drive inválido: "${aid.slice(0, 60)}"` },
          { status: 400 }
        );
      }
    }

    const defaultPreset = getDefaultPresetForFormat(format, demanda.nome_comercial);
    const parsedPreset = VideoEditPresetSchema.safeParse({
      ...defaultPreset,
      ...(body?.preset && typeof body.preset === "object" ? body.preset : {}),
    });
    const finalPreset = parsedPreset.success ? parsedPreset.data : defaultPreset;

    const jobId = newId();
    const nowSql = toMysqlDatetime(new Date());

    // Encerra revisões pendentes antigas desta mesma demanda para evitar notificações fantasmas
    await execute(
      `UPDATE video_edit_jobs
       SET status = 'SUPERSEDED',
           progress_label = 'Substituído por nova edição IA',
           updated_at = ?
       WHERE demanda_edicao_id = ?
         AND status IN ('AWAITING_REVIEW', 'AWAITING_PLAN_APPROVAL')`,
      [nowSql, demandaId]
    ).catch(() => {});

    await execute(
      `INSERT INTO video_edit_jobs
         (id, demanda_edicao_id, pauta_v2_id, condomino_id, mode, format, require_plan_approval,
          source_drive_file_id, source_drive_file_name, source_drive_files_json, source_size_bytes,
          status, progress_pct, progress_label, preset_json, assets_json, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'QUEUED', 5, 'Na fila de edição automatizada...', ?, ?, ?, ?, ?)`,
      [
        jobId,
        demandaId,
        demanda.pauta_v2_id || null,
        demanda.condomino_id,
        mode,
        format,
        requirePlanApproval ? 1 : 0,
        sourceFileId,
        sourceFileName.slice(0, 500),
        JSON.stringify(validatedFiles),
        sourceSizeBytes,
        JSON.stringify(finalPreset),
        JSON.stringify(mergedAssets),
        user?.email || "admin",
        nowSql,
        nowSql,
      ]
    );

    const nextRota = mode === "ia_pre_edicao" ? "IA_HIBRIDA" : "IA_COMPLETA";
    await execute(
      `UPDATE demandas_edicao
       SET rota_edicao = ?, active_edit_job_id = ?, status = 'EM_EDICAO'
       WHERE id = ?`,
      [nextRota, jobId, demandaId]
    );

    // Despacha para Google Cloud Run Jobs (ou mantém em fila para Oracle poll)
    let dispatchResult: any = null;
    try {
      dispatchResult = await dispatchVideoEditJob({
        jobId,
        phase: requirePlanApproval ? "plan_only" : "full",
      });
      if (dispatchResult.executionId) {
        await execute(
          `UPDATE video_edit_jobs SET worker_execution_id = ?, progress_label = ? WHERE id = ?`,
          [
            dispatchResult.executionId,
            "Motor de vídeo acionado no Google Cloud Run Jobs...",
            jobId,
          ]
        );
      }
    } catch (dispatchErr: any) {
      await execute(
        `UPDATE video_edit_jobs SET status = 'FAILED', error_message = ?, progress_label = 'Falha ao acionar motor de vídeo' WHERE id = ?`,
        [String(dispatchErr?.message || "Erro ao acionar Cloud Run Job").slice(0, 1000), jobId]
      );
      return NextResponse.json(
        {
          detail: dispatchErr?.message || "Falha ao acionar o motor de vídeo.",
          job_id: jobId,
        },
        { status: 502 }
      );
    }

    await execute(
      `INSERT INTO system_logs (id, tipo, mensagem, usuario_email, timestamp)
       VALUES (?, 'EDICAO_IA', ?, ?, ?)`,
      [
        newId(),
        `[Edição IA] Job ${jobId} iniciado (${nextRota} • ${format}) para "${demanda.titulo}" (${demanda.nome_comercial}) — arquivo "${sourceFileName}".`,
        user?.email || "admin",
        nowSql,
      ]
    ).catch(() => {});

    const created = await queryOne<any>(`SELECT * FROM video_edit_jobs WHERE id = ? LIMIT 1`, [jobId]);
    return NextResponse.json(
      {
        status: "ok",
        job: formatVideoJobRow(created),
        dispatch: dispatchResult,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[POST /api/admin/video-jobs]", err);
    return NextResponse.json(
      { detail: err.message || "Falha ao iniciar edição automatizada." },
      { status: 500 }
    );
  }
}
