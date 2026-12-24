"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BrollDisplayMode,
  ChromakeyOverlay,
  OverlayPosition,
  SourceDriveFileItem,
  VideoAssetsConfig,
  VideoEditPreset,
  VisualInsertionItem,
  VisualInsertionsDensity,
  getDefaultPresetForFormat,
  getDefaultVideoAssets,
  normalizeDriveFileId,
} from "@/lib/video-assets";
import { BrollStoryboardEditor } from "@/components/editores/BrollStoryboardEditor";

export interface ActiveEditJobSummary {
  id: string;
  mode: "ia_completa" | "ia_pre_edicao" | string;
  format: "short_9_16" | "long_16_9" | string;
  status: string;
  progress_pct: number;
  progress_label?: string | null;
  source_drive_file_name?: string | null;
  output_drive_folder_url?: string | null;
  output_video_file_id?: string | null;
  output_video_url?: string | null;
  preview_embed_url?: string | null;
  duration_original_sec?: number | null;
  duration_final_sec?: number | null;
  retakes_removed_count?: number;
  error_message?: string | null;
  require_plan_approval?: boolean;
}

export interface DemandaForAiModal {
  id: string;
  condomino_id?: string;
  titulo: string;
  drive_folder_url: string;
  status: string;
  pauta_v2_id?: string | null;
  rota_edicao?: string;
  active_edit_job_id?: string | null;
  active_edit_job?: ActiveEditJobSummary | null;
  condomino?: {
    id: string;
    nome_comercial: string;
    nome_completo: string;
    email: string;
    drive_folder_url?: string | null;
  } | null;
}

interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime: string | null;
  webViewLink: string | null;
  folderLabel?: string;
  previous_job?: { status: string; updated_at: string } | null;
}

interface DetailedJob extends ActiveEditJobSummary {
  edit_plan?: any;
  chapters?: Array<{ timestamp: string; title: string }>;
  has_transcript_txt?: boolean;
  has_transcript_srt?: boolean;
  source_drive_files?: SourceDriveFileItem[];
}

interface AiVideoEditModalProps {
  demanda: DemandaForAiModal;
  onClose: () => void;
  onChanged: () => void;
}

const POSITION_OPTIONS: Array<{ value: OverlayPosition; label: string }> = [
  { value: "top_left", label: "Superior Esquerdo" },
  { value: "top_center", label: "Superior Centro" },
  { value: "top_right", label: "Superior Direito" },
  { value: "bottom_left", label: "Inferior Esquerdo" },
  { value: "bottom_center", label: "Inferior Centro" },
  { value: "bottom_right", label: "Inferior Direito" },
];

const ACTIVE_JOB_STATUSES = new Set([
  "QUEUED",
  "DOWNLOADING",
  "TRANSCRIBING",
  "PLANNING",
  "RENDERING",
  "UPLOADING",
]);

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(sec?: number | null): string {
  if (sec === null || sec === undefined || Number.isNaN(sec)) return "--:--";
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function AiVideoEditModal({ demanda, onClose, onChanged }: AiVideoEditModalProps) {
  const router = useRouter();
  const isShortDefault = String(demanda.titulo || "").toUpperCase().includes("[SHORT]");

  const [viewMode, setViewMode] = useState<"config" | "job">(() =>
    demanda.active_edit_job &&
    !["REJECTED", "FAILED"].includes(demanda.active_edit_job.status)
      ? "job"
      : "config"
  );

  // Estado de carregamento Drive
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [driveConfigured, setDriveConfigured] = useState(true);
  const [driveWarning, setDriveWarning] = useState<string | null>(null);
  const [videosFolderName, setVideosFolderName] = useState("VIDEOS");
  const [rawVideos, setRawVideos] = useState<DriveFileItem[]>([]);
  const [artifactFiles, setArtifactFiles] = useState<DriveFileItem[]>([]);

  // Formulário de Disparo (suporta multi-arquivo ordenado — Cenário A)
  const [mode, setMode] = useState<"ia_completa" | "ia_pre_edicao">(
    isShortDefault ? "ia_completa" : "ia_pre_edicao"
  );
  const [format, setFormat] = useState<"short_9_16" | "long_16_9">(
    isShortDefault ? "short_9_16" : "long_16_9"
  );
  const [selectedFiles, setSelectedFiles] = useState<SourceDriveFileItem[]>([]);
  const [manualDriveInput, setManualDriveInput] = useState("");
  const [requirePlanApproval, setRequirePlanApproval] = useState(true);
  const [preset, setPreset] = useState<VideoEditPreset>(() =>
    getDefaultPresetForFormat(
      isShortDefault ? "short_9_16" : "long_16_9",
      demanda.condomino?.nome_comercial
    )
  );
  const [assets, setAssets] = useState<VideoAssetsConfig>(() => getDefaultVideoAssets());
  const [showArtifactsPanel, setShowArtifactsPanel] = useState(false);
  const assetsInitializedRef = useRef(false);
  const initialFileSelectedRef = useRef(false);

  // Estado do Job ativo / revisão + Storyboard editável no checkpoint
  const [jobId, setJobId] = useState<string | null>(demanda.active_edit_job?.id || null);
  const [jobDetail, setJobDetail] = useState<DetailedJob | null>(demanda.active_edit_job || null);
  const [storyboardInsertions, setStoryboardInsertions] = useState<VisualInsertionItem[]>([]);
  const [storyboardSyncedJobId, setStoryboardSyncedJobId] = useState<string | null>(null);

  // Ações e feedback
  const [submitting, setSubmitting] = useState(false);
  const [savingAssets, setSavingAssets] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Carrega arquivos da pasta VIDEOS + artefatos padrão do criador/canal
  // (NUNCA sobrescreve artefatos/vinhetas já editados pelo admin após o carregamento inicial)
  const loadDriveAndDefaults = useCallback(async () => {
    if (!demanda.condomino_id) return;
    setLoadingDrive(true);
    setDriveWarning(null);
    try {
      const res = await fetch(
        `/api/admin/drive/brutos?condomino_id=${encodeURIComponent(demanda.condomino_id)}`,
        { credentials: "include" }
      );
      const data = await res.json();
      if (!res.ok) {
        setDriveWarning(data.detail || "Não foi possível consultar o Google Drive.");
        return;
      }
      setDriveConfigured(Boolean(data.drive_configured));
      setVideosFolderName(data.videos_folder_name || "VIDEOS");
      setRawVideos(Array.isArray(data.raw_videos) ? data.raw_videos : []);
      setArtifactFiles(Array.isArray(data.artifact_files) ? data.artifact_files : []);
      if (data.default_assets && !assetsInitializedRef.current) {
        setAssets(data.default_assets);
        assetsInitializedRef.current = true;
      }
      if (data.warning) {
        setDriveWarning(data.warning);
      }
      if (Array.isArray(data.raw_videos) && data.raw_videos.length > 0 && !initialFileSelectedRef.current) {
        const first = data.raw_videos[0];
        setSelectedFiles([{ id: first.id, name: first.name, size: first.size || null }]);
        initialFileSelectedRef.current = true;
      }
    } catch (err: any) {
      setDriveWarning(err.message || "Falha de rede ao consultar Google Drive.");
    } finally {
      setLoadingDrive(false);
    }
  }, [demanda.condomino_id]);

  useEffect(() => {
    loadDriveAndDefaults();
  }, [loadDriveAndDefaults]);

  // Atualiza preset default ao trocar formato
  const handleFormatChange = (nextFmt: "short_9_16" | "long_16_9") => {
    setFormat(nextFmt);
    const nextPreset = getDefaultPresetForFormat(nextFmt, demanda.condomino?.nome_comercial);
    setPreset(nextPreset);
    setRequirePlanApproval(nextFmt === "long_16_9" || nextPreset.visual_insertions_density !== "off");
  };

  // Multi-arquivo ordenado (Cenário A)
  const toggleRawFileSelection = (file: DriveFileItem) => {
    setSelectedFiles((prev) => {
      const exists = prev.some((f) => f.id === file.id);
      if (exists) return prev.filter((f) => f.id !== file.id);
      if (prev.length >= 8) return prev;
      return [...prev, { id: file.id, name: file.name, size: file.size || null }];
    });
  };

  const moveSelectedFile = (index: number, delta: -1 | 1) => {
    setSelectedFiles((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleAddManualDriveFile = () => {
    const cleanId = normalizeDriveFileId(manualDriveInput);
    if (!cleanId) return;
    setSelectedFiles((prev) => {
      if (prev.some((f) => f.id === cleanId) || prev.length >= 8) return prev;
      return [...prev, { id: cleanId, name: `Parte ${prev.length + 1} (Drive)`, size: null }];
    });
    setManualDriveInput("");
  };

  // Busca detalhes e faz polling enquanto o job estiver em processamento
  const fetchJobDetail = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/admin/video-jobs/${encodeURIComponent(id)}`, {
        credentials: "include",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.job) {
        setJobDetail(data.job);
        const plan = data.job.edit_plan;
        if (
          plan &&
          Array.isArray(plan.visual_insertions) &&
          storyboardSyncedJobId !== `${data.job.id}:${data.job.status}`
        ) {
          setStoryboardInsertions(plan.visual_insertions);
          setStoryboardSyncedJobId(`${data.job.id}:${data.job.status}`);
        }
      }
    } catch {
      // silencioso no polling
    }
  }, [storyboardSyncedJobId]);

  useEffect(() => {
    if (!jobId) return;
    fetchJobDetail(jobId);
  }, [jobId, fetchJobDetail]);

  useEffect(() => {
    if (!jobId || !jobDetail || !ACTIVE_JOB_STATUSES.has(jobDetail.status)) return;
    const timer = setInterval(() => {
      fetchJobDetail(jobId);
    }, 5000);
    return () => clearInterval(timer);
  }, [jobId, jobDetail, fetchJobDetail]);

  // Salva artefatos como padrão oficial do criador ou global Cosmo Alma TV (estilo Otimizador YouTube)
  const handleSaveAssetsDefault = async (scope: "creator" | "global") => {
    setSavingAssets(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/video-assets", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope,
          condomino_id: demanda.condomino_id,
          assets,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao salvar artefatos padrão.");
      setFeedback({ type: "ok", text: data.message || "Padrão salvo com sucesso!" });
    } catch (err: any) {
      setFeedback({ type: "err", text: err.message });
    } finally {
      setSavingAssets(false);
    }
  };

  const handleAddChromakeyOverlay = () => {
    const next: ChromakeyOverlay = {
      id: `ck_${Date.now()}`,
      label: `Avatar / CTA ${assets.chromakey_overlays.length + 1}`,
      enabled: true,
      drive_file_id: "",
      file_name: "",
      url: "",
      position: "bottom_right",
      scale_pct: 32,
      chroma_color: "#00FF00",
      similarity: 0.28,
      blend: 0.12,
      trigger: "cta_middle",
      mute_audio: true,
    };
    setAssets((prev) => ({
      ...prev,
      chromakey_overlays: [...prev.chromakey_overlays, next],
    }));
  };

  const handleStartJob = async () => {
    const queueFiles: SourceDriveFileItem[] = [...selectedFiles];
    const manualId = normalizeDriveFileId(manualDriveInput);
    if (manualId && !queueFiles.some((f) => f.id === manualId)) {
      queueFiles.push({
        id: manualId,
        name: `Parte ${queueFiles.length + 1} (Drive)`,
        size: null,
      });
    }

    if (queueFiles.length === 0) {
      setFeedback({
        type: "err",
        text: "Selecione 1 ou mais vídeos da pasta VIDEOS (na ordem) ou cole o link/ID do arquivo no Google Drive.",
      });
      return;
    }

    const totalSize = queueFiles.reduce((acc, f) => acc + Number(f.size || 0), 0);
    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/video-jobs", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          demanda_edicao_id: demanda.id,
          source_drive_file_id: queueFiles[0].id,
          source_drive_file_name: queueFiles[0].name,
          source_drive_files: queueFiles,
          source_size_bytes: totalSize > 0 ? totalSize : undefined,
          mode,
          format,
          require_plan_approval: requirePlanApproval,
          preset,
          assets,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Falha ao iniciar edição automatizada.");
      }

      setJobId(data.job.id);
      setJobDetail(data.job);
      setStoryboardSyncedJobId(null);
      setViewMode("job");
      setFeedback({
        type: "ok",
        text:
          "🚀 Edição IA iniciada em segundo plano! Você já pode fechar esta janela e continuar usando o Portal — avisaremos no canto da tela assim que precisar da sua revisão.",
      });
      window.dispatchEvent(new Event("egregora:video-jobs-refresh"));
      onChanged();
    } catch (err: any) {
      setFeedback({ type: "err", text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprovePlan = async () => {
    if (!jobId) return;
    setReviewing(true);
    setFeedback(null);
    try {
      const updatedEditPlan = jobDetail?.edit_plan
        ? {
            ...jobDetail.edit_plan,
            visual_insertions: storyboardInsertions,
            b_rolls: storyboardInsertions,
          }
        : undefined;

      const res = await fetch(`/api/admin/video-jobs/${encodeURIComponent(jobId)}/approve-plan`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          edit_plan: updatedEditPlan,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erro ao aprovar plano.");
      setJobDetail(data.job);
      setFeedback({
        type: "ok",
        text: "🎬 Cortes, B-Rolls e Letreiros aprovados! A renderização FFmpeg está rodando em segundo plano — você pode fechar esta janela e aguardar o alerta.",
      });
      window.dispatchEvent(new Event("egregora:video-jobs-refresh"));
      onChanged();
    } catch (err: any) {
      setFeedback({ type: "err", text: err.message });
    } finally {
      setReviewing(false);
    }
  };

  const handleReviewDecision = async (action: "approve" | "transfer_human" | "reject") => {
    if (!jobId) return;
    setReviewing(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/video-jobs/${encodeURIComponent(jobId)}/review`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erro ao registrar decisão.");
      setJobDetail(data.job);
      window.dispatchEvent(new Event("egregora:video-jobs-refresh"));
      onChanged();
      if (action === "approve") {
        setFeedback({
          type: "ok",
          text: "✅ Vídeo aprovado e marcado como PRONTO PARA PUBLICAÇÃO! Transcrição .SRT já disponível no Otimizador YouTube.",
        });
      } else if (action === "transfer_human") {
        setFeedback({
          type: "ok",
          text: "🎬 Demanda transferida para rota de Editor Humano (Edição Externa).",
        });
      } else {
        setViewMode("config");
        setFeedback({
          type: "ok",
          text: "Ajuste os parâmetros ou artefatos abaixo e clique em iniciar novamente.",
        });
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err.message });
    } finally {
      setReviewing(false);
    }
  };

  const videoArtifacts = artifactFiles.filter(
    (f) => f.mimeType.startsWith("video/") || /\.(mp4|mov|mkv|webm)$/i.test(f.name)
  );
  const imageArtifacts = artifactFiles.filter(
    (f) => f.mimeType.startsWith("image/") || /\.(png|jpg|jpeg|webp)$/i.test(f.name)
  );
  const audioArtifacts = artifactFiles.filter(
    (f) => f.mimeType.startsWith("audio/") || /\.(mp3|wav|m4a)$/i.test(f.name)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-3 md:p-6 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl bg-[var(--surface-card,#ffffff)] text-[var(--on-surface,#1a1b23)] border border-[var(--outline-variant,#d8dae8)] shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Cabeçalho */}
        <div className="px-6 py-4 border-b border-[var(--outline-variant,#d8dae8)] flex items-center justify-between gap-4 bg-[var(--surface-low,#f3f2fe)]">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E2B042]/20 text-[#926B13] border border-[#E2B042]/40">
                🤖 Skill 7 • Edição Automatizada
              </span>
              <span className="text-xs opacity-70 font-mono">VIDEOS &gt; EDITADOS IA</span>
            </div>
            <h2 className="text-lg font-bold mt-1 leading-snug">{demanda.titulo}</h2>
            <p className="text-xs opacity-75">
              Criador: <strong>{demanda.condomino?.nome_comercial || "Não vinculado"}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {jobDetail && (
              <div className="flex rounded-lg border border-[var(--outline-variant,#d8dae8)] overflow-hidden text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setViewMode("job")}
                  className={`px-3 py-1.5 ${
                    viewMode === "job" ? "bg-[#0035B9] text-white" : "hover:bg-black/5"
                  }`}
                >
                  Acompanhar / Revisar
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("config")}
                  className={`px-3 py-1.5 ${
                    viewMode === "config" ? "bg-[#0035B9] text-white" : "hover:bg-black/5"
                  }`}
                >
                  Nova Rodada
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-black/10 text-lg font-bold"
              title="Fechar"
            >
              ×
            </button>
          </div>
        </div>

        {/* Corpo rolável */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {feedback && (
            <div
              className={`px-4 py-3 rounded-xl text-sm font-medium border ${
                feedback.type === "ok"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {viewMode === "config" ? (
            <>
              {/* 1. Escolha da Rota (Simples) */}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider opacity-75">
                  1. Como deseja editar este vídeo?
                </label>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setMode("ia_completa")}
                    className={`p-3.5 rounded-xl border text-left transition ${
                      mode === "ia_completa"
                        ? "border-[#E2B042] bg-[#E2B042]/12 ring-2 ring-[#E2B042]/30"
                        : "border-[var(--outline-variant,#d8dae8)] hover:border-[#E2B042]/60"
                    }`}
                  >
                    <div className="font-bold text-sm">🤖 Edição IA Completa</div>
                    <p className="text-xs opacity-75 mt-1">
                      Cortes, áudio -14 LUFS, legendas, logos, vinhetas e avatares → pronto p/ aprovação.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("ia_pre_edicao")}
                    className={`p-3.5 rounded-xl border text-left transition ${
                      mode === "ia_pre_edicao"
                        ? "border-[#0035B9] bg-[#0035B9]/10 ring-2 ring-[#0035B9]/25"
                        : "border-[var(--outline-variant,#d8dae8)] hover:border-[#0035B9]/50"
                    }`}
                  >
                    <div className="font-bold text-sm">⚡ Pré-Edição (Híbrido)</div>
                    <p className="text-xs opacity-75 mt-1">
                      Decupa silêncios/retakes, normaliza áudio e gera .SRT para o editor humano finalizar.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-3.5 rounded-xl border border-dashed border-[var(--outline-variant,#d8dae8)] text-left hover:bg-black/5 transition"
                  >
                    <div className="font-bold text-sm">🎬 Edição Externa (Manual)</div>
                    <p className="text-xs opacity-75 mt-1">
                      Não usar IA neste vídeo — manter atribuição normal a um editor humano externo.
                    </p>
                  </button>
                </div>
              </div>

              {/* 2. Vídeo(s) Bruto(s) na Pasta VIDEOS do Drive (Multi-arquivo ordenado — Cenário A) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider opacity-75">
                    2. Vídeo(s) Bruto(s) no Google Drive (Pasta: {videosFolderName})
                  </label>
                  <button
                    type="button"
                    onClick={loadDriveAndDefaults}
                    disabled={loadingDrive}
                    className="text-xs font-semibold text-[#0035B9] hover:underline"
                  >
                    {loadingDrive ? "Atualizando..." : "↻ Atualizar lista do Drive"}
                  </button>
                </div>

                <p className="text-[11px] opacity-75">
                  Se o criador gravou o mesmo vídeo em <strong>2 ou mais partes</strong>, clique em cada arquivo na ordem desejada — o motor une as partes automaticamente antes da decupagem.
                </p>

                {driveWarning && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs">
                    ⚠️ {driveWarning}
                  </div>
                )}

                {rawVideos.length > 0 ? (
                  <div className="grid grid-cols-1 gap-1.5 max-h-44 overflow-y-auto pr-1">
                    {rawVideos.map((file) => {
                      const orderIdx = selectedFiles.findIndex((f) => f.id === file.id);
                      const active = orderIdx >= 0;
                      return (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => toggleRawFileSelection(file)}
                          className={`flex items-center justify-between px-3 py-2 rounded-xl border text-left text-xs transition cursor-pointer ${
                            active
                              ? "border-[#0035B9] bg-[#0035B9]/10 font-semibold"
                              : "border-[var(--outline-variant,#d8dae8)] hover:bg-black/5"
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate pr-3">
                            {active ? (
                              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#0035B9] text-white text-[10px] font-extrabold shrink-0">
                                {orderIdx + 1}
                              </span>
                            ) : (
                              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full border border-[var(--outline-variant,#d8dae8)] text-[10px] opacity-60 shrink-0">
                                +
                              </span>
                            )}
                            <span className="truncate">🎬 {file.name}</span>
                            {file.previous_job && (
                              <span
                                className="shrink-0 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold"
                                title={`Status anterior: ${file.previous_job.status}`}
                              >
                                ✓ já usado
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 opacity-70 font-mono">
                            {formatBytes(file.size)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-xs opacity-70">
                    {driveConfigured
                      ? `Nenhum arquivo de vídeo encontrado na pasta "${videosFolderName}". Suba o bruto no Drive ou cole o link/ID abaixo.`
                      : "Cole o link ou ID do vídeo no Google Drive abaixo:"}
                  </div>
                )}

                {/* Fila ordenada de partes selecionadas (quando >= 1) */}
                {selectedFiles.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-[var(--surface-low,#f3f2fe)] border border-[var(--outline-variant,#d8dae8)] space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span>
                        Ordem de montagem ({selectedFiles.length}{" "}
                        {selectedFiles.length === 1 ? "arquivo" : "partes — serão unidas"})
                      </span>
                      {selectedFiles.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSelectedFiles([])}
                          className="text-red-600 hover:underline font-semibold"
                        >
                          Limpar seleção
                        </button>
                      )}
                    </div>
                    {selectedFiles.map((sf, idx) => (
                      <div
                        key={sf.id}
                        className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg bg-[var(--surface-card,#ffffff)] border border-[var(--outline-variant,#d8dae8)]"
                      >
                        <span className="truncate">
                          <strong className="font-mono text-[#0035B9] mr-1.5">#{idx + 1}</strong>
                          {sf.name}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {selectedFiles.length > 1 && (
                            <>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveSelectedFile(idx, -1)}
                                className="px-1.5 py-0.5 rounded border border-[var(--outline-variant,#d8dae8)] text-[10px] disabled:opacity-30"
                                title="Mover para cima"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                disabled={idx === selectedFiles.length - 1}
                                onClick={() => moveSelectedFile(idx, 1)}
                                className="px-1.5 py-0.5 rounded border border-[var(--outline-variant,#d8dae8)] text-[10px] disabled:opacity-30"
                                title="Mover para baixo"
                              >
                                ↓
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedFiles((prev) => prev.filter((x) => x.id !== sf.id))
                            }
                            className="px-1.5 py-0.5 rounded text-red-600 hover:bg-red-500/10 text-xs font-bold"
                            title="Remover da fila"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualDriveInput}
                    onChange={(e) => setManualDriveInput(e.target.value)}
                    placeholder="Opcional: cole o link ou ID de outro arquivo/parte no Google Drive"
                    className="flex-1 px-3.5 py-2 rounded-xl border border-[var(--outline-variant,#d8dae8)] bg-transparent text-xs"
                  />
                  {manualDriveInput.trim() && (
                    <button
                      type="button"
                      onClick={handleAddManualDriveFile}
                      className="px-3 py-2 rounded-xl bg-[#0035B9] text-white text-xs font-bold hover:brightness-110 shrink-0"
                    >
                      + Adicionar parte
                    </button>
                  )}
                </div>
              </div>

              {/* 3. Formato, Ritmo e Inserções Visuais (B-Rolls, Letreiros e Zoom) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-[var(--surface-low,#f3f2fe)] border border-[var(--outline-variant,#d8dae8)]">
                <div>
                  <label className="text-xs font-bold block mb-1.5">Formato de Saída</label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleFormatChange("short_9_16")}
                      className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold border ${
                        format === "short_9_16"
                          ? "bg-[#E2B042] text-[#111622] border-[#E2B042]"
                          : "border-[var(--outline-variant,#d8dae8)]"
                      }`}
                    >
                      📱 Short 9:16
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFormatChange("long_16_9")}
                      className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold border ${
                        format === "long_16_9"
                          ? "bg-[#E2B042] text-[#111622] border-[#E2B042]"
                          : "border-[var(--outline-variant,#d8dae8)]"
                      }`}
                    >
                      🎬 Longo 16:9
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold block mb-1.5">
                    Pausa / Respiro ({preset.max_silence_ms} ms)
                  </label>
                  <input
                    type="range"
                    min={500}
                    max={1400}
                    step={50}
                    value={preset.max_silence_ms}
                    onChange={(e) =>
                      setPreset((p) => ({ ...p, max_silence_ms: Number(e.target.value) }))
                    }
                    className="w-full accent-[#E2B042]"
                  />
                  <div className="flex justify-between text-[10px] opacity-70">
                    <span>Ágil (600ms)</span>
                    <span>Acolhedor 45+ (1000ms)</span>
                  </div>
                </div>

                <div className="space-y-2 flex flex-col justify-center">
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={preset.burn_subtitles}
                      onChange={(e) =>
                        setPreset((p) => ({ ...p, burn_subtitles: e.target.checked }))
                      }
                      disabled={mode === "ia_pre_edicao"}
                    />
                    Queimar legendas corridas
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requirePlanApproval}
                      onChange={(e) => setRequirePlanApproval(e.target.checked)}
                    />
                    Pausar no Storyboard (cortes + B-Rolls)
                  </label>
                </div>
              </div>

              {/* 3B. Inserções Visuais: B-Rolls IA, Letreiros e Zoom */}
              <div className="p-4 rounded-xl border border-[var(--outline-variant,#d8dae8)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider">
                      🎞️ B-Rolls IA, Letreiros e Zoom de Ênfase
                    </div>
                    <p className="text-[11px] opacity-75">
                      A Skill 7 sugere os pontos exatos pós-corte; você aprova as imagens (Nano Banana) e edita os letreiros no Storyboard antes do render.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="font-bold block mb-1">Frequência de Inserções</label>
                    <select
                      value={preset.visual_insertions_density}
                      onChange={(e) => {
                        const density = e.target.value as VisualInsertionsDensity;
                        setPreset((p) => ({ ...p, visual_insertions_density: density }));
                        if (density !== "off") setRequirePlanApproval(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent font-semibold"
                    >
                      <option value="off">Desligado (só cortes e branding)</option>
                      <option value="subtle">Sutil — 1 a cada 60–90s (Público 45+)</option>
                      <option value="balanced">Equilibrado — 1 a cada 30–45s</option>
                      <option value="dynamic">Dinâmico — 1 a cada 15–25s</option>
                    </select>
                  </div>

                  <div>
                    <label className="font-bold block mb-1">Exibição padrão dos B-Rolls</label>
                    <select
                      value={preset.broll_display_mode}
                      disabled={preset.visual_insertions_density === "off"}
                      onChange={(e) =>
                        setPreset((p) => ({
                          ...p,
                          broll_display_mode: e.target.value as BrollDisplayMode,
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent font-semibold disabled:opacity-50"
                    >
                      <option value="fullscreen">📺 Tela Cheia (Cutaway suave)</option>
                      <option value="pip_gold">🖼️ Quadro-no-Quadro (Moldura Ouro)</option>
                    </select>
                  </div>

                  <div className="flex flex-col justify-center gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={preset.visual_insertions_density === "off"}
                        checked={preset.enable_callouts}
                        onChange={(e) =>
                          setPreset((p) => ({ ...p, enable_callouts: e.target.checked }))
                        }
                      />
                      <span>✨ Sugerir letreiros / frases-chave</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={preset.visual_insertions_density === "off"}
                        checked={preset.enable_zoom_emphasis}
                        onChange={(e) =>
                          setPreset((p) => ({ ...p, enable_zoom_emphasis: e.target.checked }))
                        }
                      />
                      <span>🔎 Sugerir zoom leve de ênfase</span>
                    </label>
                  </div>
                </div>

                {preset.visual_insertions_density !== "off" && (
                  <div>
                    <label className="text-[11px] font-bold block mb-1 opacity-80">
                      Pedidos específicos de B-Roll / Letreiros (opcional — em português, sem precisar de minutagem)
                    </label>
                    <textarea
                      rows={2}
                      value={preset.editorial_notes || ""}
                      onChange={(e) =>
                        setPreset((p) => ({ ...p, editorial_notes: e.target.value }))
                      }
                      placeholder='Ex.: "Quando falar de Escorpião, mostrar céu estrelado místico. Destacar em letreiro Ouro Místico: A Fênix."'
                      className="w-full px-3 py-2 rounded-xl border border-[var(--outline-variant,#d8dae8)] bg-transparent text-xs"
                    />
                  </div>
                )}
              </div>

              {/* 4. Artefatos de Marca, Vinhetas e Avatares Fundo Verde (Padrão Otimizador YouTube) */}
              {mode === "ia_completa" && (
                <div className="rounded-xl border border-[var(--outline-variant,#d8dae8)] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowArtifactsPanel((v) => !v)}
                    className="w-full px-4 py-3 flex items-center justify-between bg-[var(--surface-low,#f3f2fe)] text-left gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold uppercase tracking-wider">
                        🎨 Artefatos do Vídeo (Logos, Abertura, Encerramento, Avatares Fundo Verde)
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px] font-bold">
                        <span
                          className={`px-2 py-0.5 rounded-full border ${
                            assets.intro_video.enabled && assets.intro_video.drive_file_id
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
                              : "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {assets.intro_video.enabled && assets.intro_video.drive_file_id
                            ? `Abertura ✓ ${assets.intro_video.file_name ? `(${assets.intro_video.file_name})` : ""}`
                            : "Abertura: desligada"}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full border ${
                            assets.outro_video.enabled && assets.outro_video.drive_file_id
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
                              : "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {assets.outro_video.enabled && assets.outro_video.drive_file_id
                            ? `Encerramento ✓ ${assets.outro_video.file_name ? `(${assets.outro_video.file_name})` : ""}`
                            : "Encerramento: desligada"}
                        </span>
                        {assets.cosmo_logo.enabled && (
                          <span className="px-2 py-0.5 rounded-full bg-black/5 border border-[var(--outline-variant,#d8dae8)]">
                            Logo Cosmo ✓
                          </span>
                        )}
                        {assets.creator_logo.enabled && (
                          <span className="px-2 py-0.5 rounded-full bg-black/5 border border-[var(--outline-variant,#d8dae8)]">
                            Logo Criador ✓
                          </span>
                        )}
                        {assets.chromakey_overlays.filter((o) => o.enabled && o.drive_file_id).length > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35">
                            {assets.chromakey_overlays.filter((o) => o.enabled && o.drive_file_id).length} Avatar(es) ✓
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#0035B9] shrink-0">
                      {showArtifactsPanel ? "▲ Recolher" : "▼ Configurar Artefatos"}
                    </span>
                  </button>

                  {showArtifactsPanel && (
                    <div className="p-4 space-y-4 text-xs">
                      {/* Logos: Cosmo Alma TV + Criador */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-3 rounded-xl border border-[var(--outline-variant,#d8dae8)] space-y-2">
                          <label className="flex items-center gap-2 font-bold">
                            <input
                              type="checkbox"
                              checked={assets.cosmo_logo.enabled}
                              onChange={(e) =>
                                setAssets((a) => ({
                                  ...a,
                                  cosmo_logo: { ...a.cosmo_logo, enabled: e.target.checked },
                                }))
                              }
                            />
                            Chancela Cosmo Alma TV
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={assets.cosmo_logo.position}
                              onChange={(e) =>
                                setAssets((a) => ({
                                  ...a,
                                  cosmo_logo: {
                                    ...a.cosmo_logo,
                                    position: e.target.value as OverlayPosition,
                                  },
                                }))
                              }
                              className="px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                            >
                              {POSITION_OPTIONS.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={60}
                              max={420}
                              value={assets.cosmo_logo.width_px}
                              onChange={(e) =>
                                setAssets((a) => ({
                                  ...a,
                                  cosmo_logo: {
                                    ...a.cosmo_logo,
                                    width_px: Number(e.target.value) || 150,
                                  },
                                }))
                              }
                              placeholder="Largura px"
                              className="px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                            />
                          </div>
                          {imageArtifacts.length > 0 && (
                            <select
                              value={assets.cosmo_logo.drive_file_id || ""}
                              onChange={(e) =>
                                setAssets((a) => ({
                                  ...a,
                                  cosmo_logo: {
                                    ...a.cosmo_logo,
                                    drive_file_id: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                            >
                              <option value="">Usar /logo.png oficial do Portal</option>
                              {imageArtifacts.map((f) => (
                                <option key={f.id} value={f.id}>
                                  Drive: {f.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        <div className="p-3 rounded-xl border border-[var(--outline-variant,#d8dae8)] space-y-2">
                          <label className="flex items-center gap-2 font-bold">
                            <input
                              type="checkbox"
                              checked={assets.creator_logo.enabled}
                              onChange={(e) =>
                                setAssets((a) => ({
                                  ...a,
                                  creator_logo: { ...a.creator_logo, enabled: e.target.checked },
                                }))
                              }
                            />
                            Selo / Logo do Criador
                            {assets.creator_logo.source_url && (
                              <span className="text-[10px] font-semibold text-emerald-600">
                                (Herdada do Otimizador ✓)
                              </span>
                            )}
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={assets.creator_logo.position}
                              onChange={(e) =>
                                setAssets((a) => ({
                                  ...a,
                                  creator_logo: {
                                    ...a.creator_logo,
                                    position: e.target.value as OverlayPosition,
                                  },
                                }))
                              }
                              className="px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                            >
                              {POSITION_OPTIONS.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={60}
                              max={480}
                              value={assets.creator_logo.width_px}
                              onChange={(e) =>
                                setAssets((a) => ({
                                  ...a,
                                  creator_logo: {
                                    ...a.creator_logo,
                                    width_px: Number(e.target.value) || 240,
                                  },
                                }))
                              }
                              placeholder="Largura px"
                              className="px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                            />
                          </div>
                          {imageArtifacts.length > 0 && (
                            <select
                              value={assets.creator_logo.drive_file_id || ""}
                              onChange={(e) =>
                                setAssets((a) => ({
                                  ...a,
                                  creator_logo: {
                                    ...a.creator_logo,
                                    drive_file_id: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                            >
                              <option value="">Usar logo salva no Otimizador YouTube</option>
                              {imageArtifacts.map((f) => (
                                <option key={f.id} value={f.id}>
                                  Drive: {f.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>

                      {/* Vinhetas de Abertura e Encerramento */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-3 rounded-xl border border-[var(--outline-variant,#d8dae8)] space-y-2">
                          <label className="flex items-center gap-2 font-bold">
                            <input
                              type="checkbox"
                              checked={assets.intro_video.enabled}
                              onChange={(e) =>
                                setAssets((a) => ({
                                  ...a,
                                  intro_video: { ...a.intro_video, enabled: e.target.checked },
                                }))
                              }
                            />
                            Vinheta de Abertura (.mp4)
                          </label>
                          {videoArtifacts.length > 0 && (
                            <select
                              value={assets.intro_video.drive_file_id || ""}
                              onChange={(e) => {
                                const f = videoArtifacts.find((x) => x.id === e.target.value);
                                setAssets((a) => ({
                                  ...a,
                                  intro_video: {
                                    ...a.intro_video,
                                    enabled: Boolean(e.target.value),
                                    drive_file_id: e.target.value,
                                    file_name: f?.name || "",
                                  },
                                }));
                              }}
                              className="w-full px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                            >
                              <option value="">Selecionar abertura no Drive...</option>
                              {videoArtifacts.map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.name} ({f.folderLabel})
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="text"
                            value={assets.intro_video.drive_file_id || ""}
                            onChange={(e) => {
                              const cleanId = normalizeDriveFileId(e.target.value);
                              setAssets((a) => ({
                                ...a,
                                intro_video: {
                                  ...a.intro_video,
                                  enabled: Boolean(cleanId),
                                  drive_file_id: cleanId,
                                },
                              }));
                            }}
                            placeholder="Ou cole o link/ID da abertura no Drive (extrai o ID automaticamente)"
                            className="w-full px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                          />
                        </div>

                        <div className="p-3 rounded-xl border border-[var(--outline-variant,#d8dae8)] space-y-2">
                          <label className="flex items-center gap-2 font-bold">
                            <input
                              type="checkbox"
                              checked={assets.outro_video.enabled}
                              onChange={(e) =>
                                setAssets((a) => ({
                                  ...a,
                                  outro_video: { ...a.outro_video, enabled: e.target.checked },
                                }))
                              }
                            />
                            Vinheta de Encerramento (.mp4)
                          </label>
                          {videoArtifacts.length > 0 && (
                            <select
                              value={assets.outro_video.drive_file_id || ""}
                              onChange={(e) => {
                                const f = videoArtifacts.find((x) => x.id === e.target.value);
                                setAssets((a) => ({
                                  ...a,
                                  outro_video: {
                                    ...a.outro_video,
                                    enabled: Boolean(e.target.value),
                                    drive_file_id: e.target.value,
                                    file_name: f?.name || "",
                                  },
                                }));
                              }}
                              className="w-full px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                            >
                              <option value="">Selecionar encerramento no Drive...</option>
                              {videoArtifacts.map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.name} ({f.folderLabel})
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="text"
                            value={assets.outro_video.drive_file_id || ""}
                            onChange={(e) => {
                              const cleanId = normalizeDriveFileId(e.target.value);
                              setAssets((a) => ({
                                ...a,
                                outro_video: {
                                  ...a.outro_video,
                                  enabled: Boolean(cleanId),
                                  drive_file_id: cleanId,
                                },
                              }));
                            }}
                            placeholder="Ou cole o link/ID do encerramento no Drive (extrai o ID automaticamente)"
                            className="w-full px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                          />
                        </div>
                      </div>

                      {/* Avatares Animados .mp4 com Fundo Verde (Chromakey) */}
                      <div className="p-3 rounded-xl border border-[var(--outline-variant,#d8dae8)] space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold">
                            🟢 Avatares Animados / Elementos com Fundo Verde (.mp4 Chromakey)
                          </span>
                          <button
                            type="button"
                            onClick={handleAddChromakeyOverlay}
                            className="px-2.5 py-1 rounded-lg bg-[#0035B9]/10 text-[#0035B9] font-bold hover:bg-[#0035B9]/20"
                          >
                            + Adicionar Avatar
                          </button>
                        </div>

                        {assets.chromakey_overlays.length === 0 ? (
                          <p className="opacity-70">
                            Nenhum avatar animado configurado. Clique em &quot;+ Adicionar Avatar&quot; para inserir
                            animações .mp4 com fundo verde (ex.: inscreva-se, avatar do canal).
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {assets.chromakey_overlays.map((ov, idx) => (
                              <div
                                key={ov.id}
                                className="p-2.5 rounded-lg bg-[var(--surface-low,#f3f2fe)] border border-[var(--outline-variant,#d8dae8)] grid grid-cols-1 md:grid-cols-6 gap-2 items-center"
                              >
                                <input
                                  type="text"
                                  value={ov.label}
                                  onChange={(e) =>
                                    setAssets((a) => ({
                                      ...a,
                                      chromakey_overlays: a.chromakey_overlays.map((item, i) =>
                                        i === idx ? { ...item, label: e.target.value } : item
                                      ),
                                    }))
                                  }
                                  placeholder="Nome"
                                  className="px-2 py-1 rounded border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                                />
                                <input
                                  type="text"
                                  value={ov.drive_file_id || ""}
                                  onChange={(e) => {
                                    const cleanId = normalizeDriveFileId(e.target.value);
                                    setAssets((a) => ({
                                      ...a,
                                      chromakey_overlays: a.chromakey_overlays.map((item, i) =>
                                        i === idx
                                          ? { ...item, enabled: Boolean(cleanId), drive_file_id: cleanId }
                                          : item
                                      ),
                                    }));
                                  }}
                                  placeholder="Link ou ID do Drive (.mp4 fundo verde)"
                                  className="md:col-span-2 px-2 py-1 rounded border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                                />
                                <select
                                  value={ov.position}
                                  onChange={(e) =>
                                    setAssets((a) => ({
                                      ...a,
                                      chromakey_overlays: a.chromakey_overlays.map((item, i) =>
                                        i === idx
                                          ? { ...item, position: e.target.value as OverlayPosition }
                                          : item
                                      ),
                                    }))
                                  }
                                  className="px-2 py-1 rounded border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                                >
                                  {POSITION_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={ov.trigger}
                                  onChange={(e) =>
                                    setAssets((a) => ({
                                      ...a,
                                      chromakey_overlays: a.chromakey_overlays.map((item, i) =>
                                        i === idx
                                          ? {
                                              ...item,
                                              trigger: e.target.value as ChromakeyOverlay["trigger"],
                                            }
                                          : item
                                      ),
                                    }))
                                  }
                                  className="px-2 py-1 rounded border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                                >
                                  <option value="start">Início</option>
                                  <option value="cta_middle">Momento CTA (IA)</option>
                                  <option value="end">Final</option>
                                  <option value="custom_sec">Segundo fixo</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAssets((a) => ({
                                      ...a,
                                      chromakey_overlays: a.chromakey_overlays.filter(
                                        (_, i) => i !== idx
                                      ),
                                    }))
                                  }
                                  className="px-2 py-1 rounded bg-red-500/10 text-red-600 font-bold hover:bg-red-500/20"
                                >
                                  Remover
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Trilha Ambiente Opcional */}
                      <div className="p-3 rounded-xl border border-[var(--outline-variant,#d8dae8)] flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-2 font-bold">
                          <input
                            type="checkbox"
                            checked={assets.background_music.enabled}
                            onChange={(e) =>
                              setAssets((a) => ({
                                ...a,
                                background_music: {
                                  ...a.background_music,
                                  enabled: e.target.checked,
                                },
                              }))
                            }
                          />
                          🎵 Trilha Ambiente (.mp3/.wav)
                        </label>
                        {audioArtifacts.length > 0 && (
                          <select
                            value={assets.background_music.drive_file_id || ""}
                            onChange={(e) =>
                              setAssets((a) => ({
                                ...a,
                                background_music: {
                                  ...a.background_music,
                                  enabled: Boolean(e.target.value),
                                  drive_file_id: e.target.value,
                                },
                              }))
                            }
                            className="px-2 py-1 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                          >
                            <option value="">Selecionar trilha no Drive...</option>
                            {audioArtifacts.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <input
                          type="text"
                          value={assets.background_music.drive_file_id || ""}
                          onChange={(e) => {
                            const cleanId = normalizeDriveFileId(e.target.value);
                            setAssets((a) => ({
                              ...a,
                              background_music: {
                                ...a.background_music,
                                enabled: Boolean(cleanId),
                                drive_file_id: cleanId,
                              },
                            }));
                          }}
                          placeholder="Link ou ID da trilha no Drive"
                          className="flex-1 min-w-[180px] px-2 py-1 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent"
                        />
                      </div>

                      {/* Botões de Fixar Padrão (Estilo Otimizador YouTube) */}
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          disabled={savingAssets || !demanda.condomino_id}
                          onClick={() => handleSaveAssetsDefault("creator")}
                          className="px-3.5 py-2 rounded-xl bg-[#0035B9]/10 text-[#0035B9] font-bold hover:bg-[#0035B9]/20 disabled:opacity-50"
                        >
                          💾 Fixar como Padrão deste Criador
                        </button>
                        <button
                          type="button"
                          disabled={savingAssets}
                          onClick={() => handleSaveAssetsDefault("global")}
                          className="px-3.5 py-2 rounded-xl border border-[var(--outline-variant,#d8dae8)] font-bold hover:bg-black/5 disabled:opacity-50"
                        >
                          🌐 Salvar Padrão Global Cosmo Alma TV
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            /* VISÃO DE ACOMPANHAMENTO, CHECKPOINT E PLAYER DE APROVAÇÃO */
            <div className="space-y-4">
              {jobDetail && (
                <>
                  {/* Barra de progresso */}
                  <div className="p-4 rounded-xl bg-[var(--surface-low,#f3f2fe)] border border-[var(--outline-variant,#d8dae8)] space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>{jobDetail.progress_label || jobDetail.status}</span>
                      <span className="font-mono">{jobDetail.progress_pct}%</span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-black/10 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${
                          jobDetail.status === "FAILED"
                            ? "bg-red-500"
                            : jobDetail.status === "APPROVED"
                              ? "bg-emerald-500"
                              : "bg-gradient-to-r from-[#E2B042] to-[#0035B9]"
                        }`}
                        style={{ width: `${Math.max(4, jobDetail.progress_pct || 0)}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap gap-4 text-[11px] opacity-75 pt-1">
                      <span>Arquivo: <strong>{jobDetail.source_drive_file_name}</strong></span>
                      <span>Original: <strong>{formatDuration(jobDetail.duration_original_sec)}</strong></span>
                      <span>Final: <strong>{formatDuration(jobDetail.duration_final_sec)}</strong></span>
                      <span>Retakes removidos: <strong>{jobDetail.retakes_removed_count || 0}</strong></span>
                    </div>
                    {jobDetail.error_message && (
                      <div className="mt-2 p-2.5 rounded-lg bg-red-500/10 text-red-700 dark:text-red-300 text-xs">
                        ❌ {jobDetail.error_message}
                      </div>
                    )}
                  </div>

                  {/* Aviso de execução em 2º plano */}
                  {ACTIVE_JOB_STATUSES.has(jobDetail.status) && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-[#0035B9]/8 border border-[#0035B9]/25 text-xs flex items-center justify-between gap-3">
                      <span>
                        💡 <strong>Rodando em segundo plano:</strong> você pode fechar esta janela e usar outras telas do Portal. Um alerta aparecerá no canto da tela assim que precisar da sua revisão.
                      </span>
                    </div>
                  )}

                  {/* Checkpoint Pré-Render (Cortes + Storyboard Visual de B-Rolls & Letreiros) */}
                  {jobDetail.status === "AWAITING_PLAN_APPROVAL" && (
                    <div className="p-4 rounded-xl border border-[#E2B042] bg-[#E2B042]/10 space-y-3">
                      <div className="font-bold text-sm">
                        ✋ Checkpoint de Revisão — Cortes, B-Rolls e Letreiros (Antes de Renderizar)
                      </div>
                      {jobDetail.edit_plan?.editorial_summary && (
                        <p className="text-xs leading-relaxed">
                          {jobDetail.edit_plan.editorial_summary}
                        </p>
                      )}
                      {Array.isArray(jobDetail.chapters) && jobDetail.chapters.length > 0 && (
                        <div className="text-xs space-y-1">
                          <div className="font-bold opacity-80">Capítulos identificados:</div>
                          {jobDetail.chapters.map((c, idx) => (
                            <div key={idx} className="font-mono text-[11px]">
                              {c.timestamp} — {c.title}
                            </div>
                          ))}
                        </div>
                      )}

                      <BrollStoryboardEditor
                        jobId={jobDetail.id}
                        durationFinalSec={
                          Number(jobDetail.duration_final_sec) ||
                          Number(jobDetail.edit_plan?.duration_final_sec) ||
                          60
                        }
                        insertions={storyboardInsertions}
                        imageArtifacts={imageArtifacts}
                        onChange={setStoryboardInsertions}
                      />

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E2B042]/30">
                        <button
                          type="button"
                          disabled={reviewing}
                          onClick={handleApprovePlan}
                          className="px-4 py-2.5 rounded-xl bg-[#E2B042] text-[#111622] font-extrabold text-xs hover:brightness-95 disabled:opacity-50 cursor-pointer"
                        >
                          {reviewing
                            ? "Enviando para renderização..."
                            : "▶ Aprovar Cortes, B-Rolls e Renderizar Vídeo"}
                        </button>
                        <button
                          type="button"
                          disabled={reviewing}
                          onClick={() => handleReviewDecision("transfer_human")}
                          className="px-4 py-2.5 rounded-xl border border-[var(--outline-variant,#d8dae8)] font-bold text-xs hover:bg-black/5 cursor-pointer"
                        >
                          🎬 Transferir p/ Editor Humano
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Player de Preview do Vídeo Editado no Drive + Aprovação Final */}
                  {jobDetail.preview_embed_url && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-bold uppercase tracking-wider opacity-75">
                          ▶ Assistir Vídeo Editado (VIDEOS &gt; EDITADOS IA)
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                          {jobDetail.output_drive_folder_url && (
                            <a
                              href={jobDetail.output_drive_folder_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#0035B9] font-semibold hover:underline"
                            >
                              📁 Abrir Pasta EDITADOS IA
                            </a>
                          )}
                          {jobDetail.output_video_url && (
                            <a
                              href={jobDetail.output_video_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#0035B9] font-semibold hover:underline"
                            >
                              ↗ Abrir Vídeo no Drive
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="w-full aspect-video rounded-xl overflow-hidden border border-[var(--outline-variant,#d8dae8)] bg-black">
                        <iframe
                          src={jobDetail.preview_embed_url}
                          className="w-full h-full"
                          allow="autoplay; fullscreen"
                          title="Preview do Vídeo Editado"
                        />
                      </div>

                      {/* Ações de Aprovação da Gestão */}
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        {jobDetail.status !== "APPROVED" && (
                          <button
                            type="button"
                            disabled={reviewing}
                            onClick={() => handleReviewDecision("approve")}
                            className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {reviewing ? "Aprovando..." : "✅ Aprovar Vídeo p/ Publicação"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const query = demanda.pauta_v2_id
                              ? `pautaId=${encodeURIComponent(demanda.pauta_v2_id)}`
                              : `demandaId=${encodeURIComponent(demanda.id)}`;
                            router.push(`/otimizador-youtube?${query}`);
                          }}
                          className="px-4 py-2.5 rounded-xl bg-[#E2B042] text-[#111622] font-bold text-xs hover:brightness-95"
                        >
                          ⚡ Embalar no Otimizador YT (.SRT pronto)
                        </button>
                        <button
                          type="button"
                          disabled={reviewing}
                          onClick={() => handleReviewDecision("reject")}
                          className="px-3.5 py-2.5 rounded-xl border border-[var(--outline-variant,#d8dae8)] font-bold text-xs hover:bg-black/5"
                        >
                          🔄 Refazer com outro ritmo
                        </button>
                        <button
                          type="button"
                          disabled={reviewing}
                          onClick={() => handleReviewDecision("transfer_human")}
                          className="px-3.5 py-2.5 rounded-xl border border-[var(--outline-variant,#d8dae8)] font-bold text-xs hover:bg-black/5"
                        >
                          🎬 Enviar p/ Editor Externo
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-6 py-3.5 border-t border-[var(--outline-variant,#d8dae8)] flex items-center justify-between bg-[var(--surface-low,#f3f2fe)]">
          <span className="text-[11px] opacity-70">
            Saída automática: <strong>VIDEOS &gt; EDITADOS IA</strong> • Sem thumbnail/SEO na pasta do criador
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[var(--outline-variant,#d8dae8)] text-xs font-bold hover:bg-black/5"
            >
              Fechar
            </button>
            {viewMode === "config" && (
              <button
                type="button"
                disabled={submitting || loadingDrive}
                onClick={handleStartJob}
                className="px-5 py-2 rounded-xl bg-[#E2B042] text-[#111622] text-xs font-extrabold hover:brightness-95 disabled:opacity-50"
              >
                {submitting
                  ? "Iniciando..."
                  : loadingDrive
                    ? "Carregando Drive e padrões..."
                    : mode === "ia_pre_edicao"
                      ? "⚡ Iniciar Pré-Edição IA"
                      : "🤖 Iniciar Edição IA"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
