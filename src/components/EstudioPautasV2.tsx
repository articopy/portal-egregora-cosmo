"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { LaboratorioRoteiros } from "@/components/LaboratorioRoteiros";
import { HookLabModal, HookScoreBadge } from "@/components/pautas/HookLabModal";

interface TitleOption {
  tipo: string;
  titulo: string;
}

interface PautaV2 {
  id: string;
  cycle_id: string;
  condomino_id: string;
  formato: "long_4_month" | "short_12_month";
  semana: number;
  titulo: string;
  titulos_alternativos: TitleOption[];
  sinopse: string;
  gancho_inicial?: string | null;
  justificativa_viral?: string | null;
  referenced_youtube_video_id?: string | null;
  referenced_video_title?: string | null;
  similarity_score: number;
  status: "ai_draft" | "creator_review" | "production_review" | "approved" | "recorded" | "archived";
  copilot_feedback?: any;
  roteiro_markdown?: string | null;
  teleprompter_text?: string | null;
  demanda_edicao_id?: string | null;
  demanda_edicao_status?: string | null;
  created_at: string;
}

interface CycleSummary {
  id: string;
  competencia: string;
  status: string;
  total_pautas?: number;
  longs_count?: number;
  shorts_count?: number;
  ready_count?: number;
  recorded_count?: number;
  published_count?: number;
}

interface CatalogLongVideo {
  youtube_video_id: string;
  title: string;
  views: number;
}

interface EstudioPautasV2Props {
  creatorId: string;
  creatorName: string;
}

const SHORT_MONTHS_PT = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

const FULL_MONTHS_PT = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function getCurrentCompetencia(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftCompetencia(comp: string, deltaMonths: number): string {
  const [yStr, mStr] = comp.split("-");
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatShortMonth(comp: string): string {
  const [yStr, mStr] = comp.split("-");
  const mIdx = (Number(mStr) || 1) - 1;
  const shortYear = String(yStr || "").slice(-2);
  return `${SHORT_MONTHS_PT[mIdx] || mStr}/${shortYear}`;
}

function formatFullMonth(comp: string): string {
  const [yStr, mStr] = comp.split("-");
  const mIdx = (Number(mStr) || 1) - 1;
  return `${FULL_MONTHS_PT[mIdx] || mStr} de ${yStr}`;
}

function formatCreatorEdicaoStage(status?: string | null): { label: string; step: number; badgeClass: string } {
  switch (status) {
    case "BRUTOS_DISPONIVEIS":
      return {
        label: "1/5 • Brutos recebidos",
        step: 1,
        badgeClass: "bg-slate-500/15 text-slate-700 dark:text-slate-200 border-slate-400/40",
      };
    case "EM_EDICAO":
      return {
        label: "2/5 • Em edição",
        step: 2,
        badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-200 border-blue-400/40",
      };
    case "AJUSTES_REVISAO":
      return {
        label: "3/5 • Em ajustes / revisão",
        step: 3,
        badgeClass: "bg-amber-500/15 text-amber-800 dark:text-[#E2B042] border-amber-400/40",
      };
    case "PRONTO_PUBLICACAO":
      return {
        label: "4/5 • Pronto p/ publicar",
        step: 4,
        badgeClass: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 border-indigo-400/40",
      };
    case "PUBLICADO":
      return {
        label: "5/5 • Publicado no YouTube 🎉",
        step: 5,
        badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40",
      };
    default:
      return {
        label: "Na fila de edição",
        step: 1,
        badgeClass: "bg-purple-500/15 text-purple-700 dark:text-purple-200 border-purple-400/40",
      };
  }
}

export function EstudioPautasV2({ creatorId, creatorName }: EstudioPautasV2Props) {
  const [competencia, setCompetencia] = useState<string>(getCurrentCompetencia());
  const [monthWindowStart, setMonthWindowStart] = useState<string>(() =>
    shiftCompetencia(getCurrentCompetencia(), -1)
  );
  const [availableCycles, setAvailableCycles] = useState<CycleSummary[]>([]);
  const [cycle, setCycle] = useState<any>(null);
  const [longs, setLongs] = useState<PautaV2[]>([]);
  const [shorts, setShorts] = useState<PautaV2[]>([]);
  const [availableLongVideos, setAvailableLongVideos] = useState<CatalogLongVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [activeFormat, setActiveFormat] = useState<"all" | "long_4_month" | "short_12_month">("all");
  const [viewMode, setViewMode] = useState<"calendario" | "kanban" | "grade">("calendario");
  const [showLegacyLab, setShowLegacyLab] = useState(false);

  // Modal Nova Ideia Original (Copiloto IA)
  const [pitchModalOpen, setPitchModalOpen] = useState(false);
  const [pitchFormato, setPitchFormato] = useState<"long_4_month" | "short_12_month">("long_4_month");
  const [pitchSemana, setPitchSemana] = useState<number>(1);
  const [pitchTitulo, setPitchTitulo] = useState("");
  const [pitchIdeia, setPitchIdeia] = useState("");
  const [pitchRefVideo, setPitchRefVideo] = useState("");
  const [submittingPitch, setSubmittingPitch] = useState(false);
  const [lastCopilotResult, setLastCopilotResult] = useState<any>(null);

  // Modal Roteiro & Teleprompter
  const [selectedPauta, setSelectedPauta] = useState<PautaV2 | null>(null);
  const [scriptViewMode, setScriptViewMode] = useState<"markdown" | "teleprompter" | "edit">("markdown");
  const [teleprompterFontSize, setTeleprompterFontSize] = useState<number>(24);
  const [editMarkdown, setEditMarkdown] = useState("");
  const [editTeleprompter, setEditTeleprompter] = useState("");
  const [generatingScriptId, setGeneratingScriptId] = useState<string | null>(null);
  const [savingScript, setSavingScript] = useState(false);
  const [sendingEditId, setSendingEditId] = useState<string | null>(null);
  const [sendEditModalPauta, setSendEditModalPauta] = useState<PautaV2 | null>(null);
  const [creatorDriveVideos, setCreatorDriveVideos] = useState<Array<{ id: string; name: string; size: number }>>([]);
  const [loadingDriveVideos, setLoadingDriveVideos] = useState(false);
  const [selectedDriveVideoId, setSelectedDriveVideoId] = useState<string>("");
  const [sendEditNote, setSendEditNote] = useState<string>("");
  const [hookLabPauta, setHookLabPauta] = useState<PautaV2 | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 5000);
  };

  const fetchPautas = useCallback(async () => {
    if (!creatorId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/condominos/${creatorId}/pautas-v2?competencia=${encodeURIComponent(competencia)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao carregar pautas.");
      setCycle(data.cycle || null);
      setAvailableCycles(data.availableCycles || []);
      setLongs(data.longs || []);
      setShorts(data.shorts || []);
      setAvailableLongVideos(data.availableLongVideos || []);
    } catch (err: any) {
      setErrorMsg(err.message || "Erro ao carregar Estúdio de Pautas.");
    } finally {
      setLoading(false);
    }
  }, [creatorId, competencia]);

  useEffect(() => {
    fetchPautas();
  }, [fetchPautas]);

  // Janela de 6 meses para o Calendário Editorial — Competências
  const calendarWindowMonths = useMemo(() => {
    return Array.from({ length: 6 }, (_, idx) => shiftCompetencia(monthWindowStart, idx));
  }, [monthWindowStart]);

  const cycleByMonth = useMemo(() => {
    const map = new Map<string, CycleSummary>();
    for (const c of availableCycles) {
      map.set(c.competencia, c);
    }
    return map;
  }, [availableCycles]);

  const openNewIdeaModal = (preset?: { formato?: "long_4_month" | "short_12_month"; semana?: number }) => {
    setLastCopilotResult(null);
    setPitchTitulo("");
    setPitchIdeia("");
    if (preset?.formato) setPitchFormato(preset.formato);
    if (preset?.semana) setPitchSemana(preset.semana);
    setPitchModalOpen(true);
  };

  const handleSubmitPitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pitchTitulo.trim() || !pitchIdeia.trim()) return;
    setSubmittingPitch(true);
    setLastCopilotResult(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/condominos/${creatorId}/pautas-v2/pitch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          competencia,
          formato: pitchFormato,
          semana: pitchSemana,
          titulo: pitchTitulo,
          ideia: pitchIdeia,
          referenced_youtube_video_id: pitchFormato === "short_12_month" ? pitchRefVideo || null : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao avaliar ideia no Copiloto.");
      setLastCopilotResult(data);
      showToast(data.message || "Ideia processada pelo Copiloto!");
      await fetchPautas();
    } catch (err: any) {
      setErrorMsg(err.message || "Erro ao enviar ideia.");
    } finally {
      setSubmittingPitch(false);
    }
  };

  const handleGenerateScript = async (pauta: PautaV2) => {
    setGeneratingScriptId(pauta.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/condominos/${creatorId}/pautas-v2/${pauta.id}/roteiro`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao gerar roteiro.");
      const updatedPauta: PautaV2 = {
        ...pauta,
        roteiro_markdown: data.roteiro.roteiro_markdown,
        teleprompter_text: data.roteiro.teleprompter_text,
      };
      setSelectedPauta(updatedPauta);
      setEditMarkdown(updatedPauta.roteiro_markdown || "");
      setEditTeleprompter(updatedPauta.teleprompter_text || "");
      setScriptViewMode("markdown");
      showToast("✨ Roteiro gerado com sucesso na sua voz autoral!");
      await fetchPautas();
    } catch (err: any) {
      setErrorMsg(err.message || "Erro ao gerar roteiro.");
    } finally {
      setGeneratingScriptId(null);
    }
  };

  const openScriptModal = (pauta: PautaV2) => {
    setSelectedPauta(pauta);
    setEditMarkdown(pauta.roteiro_markdown || "");
    setEditTeleprompter(pauta.teleprompter_text || "");
    setScriptViewMode("markdown");
  };

  const handleSaveManualScript = async () => {
    if (!selectedPauta) return;
    setSavingScript(true);
    try {
      const res = await fetch(`/api/condominos/${creatorId}/pautas-v2/${selectedPauta.id}/roteiro`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roteiro_markdown: editMarkdown,
          teleprompter_text: editTeleprompter,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erro ao salvar roteiro.");
      setSelectedPauta({
        ...selectedPauta,
        roteiro_markdown: editMarkdown,
        teleprompter_text: editTeleprompter,
      });
      setScriptViewMode("markdown");
      showToast("💾 Alterações do roteiro salvas!");
      await fetchPautas();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSavingScript(false);
    }
  };

  const handleSendToEditing = async (pauta: PautaV2) => {
    if (pauta.demanda_edicao_id) return;
    setSendEditModalPauta(pauta);
    setSelectedDriveVideoId("");
    setSendEditNote("");
    setCreatorDriveVideos([]);
    setLoadingDriveVideos(true);
    try {
      const res = await fetch(`/api/condominos/${creatorId}/drive/brutos`, {
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        const vids = Array.isArray(data.raw_videos) ? data.raw_videos : [];
        setCreatorDriveVideos(vids);
        if (vids.length > 0) setSelectedDriveVideoId(vids[0].id);
      }
    } catch {
      // silencioso: criador pode enviar sem listar Drive
    } finally {
      setLoadingDriveVideos(false);
    }
  };

  const handleConfirmSendToEditing = async () => {
    if (!sendEditModalPauta) return;
    const pauta = sendEditModalPauta;
    const chosen = creatorDriveVideos.find((v) => v.id === selectedDriveVideoId);
    setSendingEditId(pauta.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/condominos/${creatorId}/pautas-v2/${pauta.id}/enviar-edicao`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_drive_file_id: chosen?.id || undefined,
          source_drive_file_name: chosen?.name || undefined,
          instrucoes: sendEditNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erro ao enviar para edição.");
      showToast(data.message || "🎬 Enviado para edição e registrado no Otimizador!");
      setSendEditModalPauta(null);
      await fetchPautas();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSendingEditId(null);
    }
  };

  const statusBadge = (status: PautaV2["status"]) => {
    switch (status) {
      case "approved":
        return (
          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 whitespace-nowrap">
            LIBERADA P/ GRAVAR
          </span>
        );
      case "recorded":
        return (
          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-purple-500/15 text-purple-700 dark:text-purple-200 border border-purple-500/35 whitespace-nowrap">
            🎬 NA EDIÇÃO
          </span>
        );
      case "production_review":
        return (
          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/15 text-amber-800 dark:text-[#E2B042] border border-amber-500/35 whitespace-nowrap">
            ⏳ EM REVISÃO
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-surface-low text-on-surface-variant border border-outline-variant whitespace-nowrap">
            {status.toUpperCase()}
          </span>
        );
    }
  };

  const allVisiblePautas = [...longs, ...shorts];
  const activeList =
    activeFormat === "all"
      ? allVisiblePautas
      : activeFormat === "long_4_month"
      ? longs
      : shorts;

  const totalRecorded = allVisiblePautas.filter((p) => p.status === "recorded").length;
  const totalApproved = allVisiblePautas.filter((p) => p.status === "approved").length;

  const kanbanReviewItems = activeList.filter(
    (p) => p.status === "production_review" || p.status === "creator_review"
  );
  const kanbanReadyItems = activeList.filter((p) => p.status === "approved");
  const kanbanRecordedItems = activeList.filter((p) => p.status === "recorded");

  // Render card compacto e escaneável para o Calendário Semanal (4 Semanas)
  const renderCalendarCard = (pauta: PautaV2, isLong: boolean) => {
    const edicaoStage = pauta.demanda_edicao_id
      ? formatCreatorEdicaoStage(pauta.demanda_edicao_status)
      : null;

    return (
      <div
        key={pauta.id}
        className={`rounded-xl border transition-all p-4 flex flex-col justify-between gap-3 ${
          isLong
            ? "bg-amber-50/40 dark:bg-[#E2B042]/[0.06] border-[#E2B042]/45 hover:border-[#E2B042]"
            : "bg-surface-card border-outline-variant hover:border-[#E2B042]/60"
        }`}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <span
              className={`px-2 py-0.5 text-[10px] font-bold rounded-md border whitespace-nowrap ${
                isLong
                  ? "bg-[#E2B042]/20 text-amber-900 dark:text-[#E2B042] border-[#E2B042]/40"
                  : "bg-surface-low text-on-surface-variant border-outline-variant"
              }`}
            >
              {isLong ? "🎬 VÍDEO LONGO" : "⚡ SHORT"}
            </span>
            {statusBadge(pauta.status)}
          </div>

          <h4 className="text-sm font-bold text-on-surface leading-snug">{pauta.titulo}</h4>

          <p className="text-xs text-on-surface-variant line-clamp-3 leading-relaxed">
            {pauta.sinopse}
          </p>

          {pauta.gancho_inicial && (
            <div className="bg-surface-low border border-outline-variant rounded-lg px-2.5 py-2 text-[11px] text-on-surface-variant space-y-1.5">
              <div className="italic line-clamp-2">
                <span className="font-bold not-italic text-amber-800 dark:text-[#E2B042]">Gancho: </span>
                &ldquo;{pauta.gancho_inicial}&rdquo;
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <HookScoreBadge hook={pauta.gancho_inicial} compact />
                <button
                  type="button"
                  onClick={() => setHookLabPauta(pauta)}
                  className="text-[10px] font-bold text-amber-800 dark:text-[#E2B042] hover:underline cursor-pointer"
                >
                  ✨ Lapidar Gancho
                </button>
              </div>
            </div>
          )}

          {pauta.formato === "short_12_month" && pauta.referenced_youtube_video_id && (
            <div className="bg-purple-500/10 border border-purple-500/25 rounded-lg px-2.5 py-1.5 text-[10px] text-purple-800 dark:text-purple-200 flex items-center justify-between gap-2">
              <span className="truncate">
                🔗 {pauta.referenced_video_title || pauta.referenced_youtube_video_id}
              </span>
              {pauta.referenced_youtube_video_id !== "CATALOGO_PENDENTE" && (
                <a
                  href={`https://youtube.com/watch?v=${pauta.referenced_youtube_video_id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-800 dark:text-[#E2B042] font-bold underline shrink-0"
                >
                  Ver
                </a>
              )}
            </div>
          )}

          {edicaoStage && (
            <div className="space-y-1 pt-0.5">
              <div className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold ${edicaoStage.badgeClass}`}>
                🎞️ {edicaoStage.label}
              </div>
              <div className="w-full h-1.5 bg-surface-low rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#E2B042] to-emerald-500 transition-all"
                  style={{ width: `${(edicaoStage.step / 5) * 100}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="pt-2.5 border-t border-outline-variant flex flex-wrap gap-1.5">
          {pauta.roteiro_markdown ? (
            <button
              type="button"
              onClick={() => openScriptModal(pauta)}
              className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#E2B042] text-slate-950 hover:bg-[#D69E2E] transition-colors cursor-pointer"
            >
              📖 Roteiro & Teleprompter
            </button>
          ) : (
            <button
              type="button"
              disabled={generatingScriptId === pauta.id}
              onClick={() => handleGenerateScript(pauta)}
              className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-surface-low text-amber-800 dark:text-[#E2B042] border border-[#E2B042]/45 hover:bg-[#E2B042] hover:text-slate-950 transition-colors cursor-pointer disabled:opacity-50"
            >
              {generatingScriptId === pauta.id ? "⏳ Gerando..." : "📝 Gerar Roteiro"}
            </button>
          )}

          {pauta.status === "approved" && (
            <button
              type="button"
              disabled={sendingEditId === pauta.id}
              onClick={() => handleSendToEditing(pauta)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              {sendingEditId === pauta.id ? "..." : "🎬 Enviar p/ Edição"}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* HEADER LIMPO EM LARGURA TOTAL */}
      <div className="bg-surface-card border border-outline-variant rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 shadow-2xs">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xl" aria-hidden="true">✨</span>
            <h3 className="font-display text-lg sm:text-xl font-bold tracking-tight text-on-surface">
              Estúdio de Pautas & Roteiros IA —{" "}
              <span className="text-amber-700 dark:text-[#E2B042]">{creatorName}</span>
            </h3>
            <span className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-[#E2B042]/15 text-amber-900 dark:text-[#E2B042] border border-[#E2B042]/35 whitespace-nowrap">
              V2 • 4 Longos + 12 Shorts
            </span>
          </div>
          <p className="text-xs text-on-surface-variant mt-1">
            Acompanhe seu calendário mensal, gere roteiros prontos para Teleprompter e envie vídeos gravados em 1 clique para Edição e Otimizador.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openNewIdeaModal()}
            className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[#E2B042] text-slate-950 hover:bg-[#D69E2E] transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
          >
            <span>💡</span>
            <span>Nova Ideia Original</span>
          </button>
          <button
            type="button"
            onClick={() => setShowLegacyLab((prev) => !prev)}
            className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-surface-low text-on-surface-variant border border-outline-variant hover:text-on-surface hover:border-[#E2B042]/50 transition-colors cursor-pointer"
          >
            {showLegacyLab ? "← Voltar ao Estúdio V2" : "Histórico Legado (v1)"}
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-800 dark:text-emerald-200 px-4 py-3 rounded-xl text-xs font-semibold">
          {toastMsg}
        </div>
      )}
      {errorMsg && (
        <div className="bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-200 px-4 py-3 rounded-xl text-xs font-medium">
          ⚠️ {errorMsg}
        </div>
      )}

      {showLegacyLab ? (
        <LaboratorioRoteiros creatorId={creatorId} creatorName={creatorName} />
      ) : (
        <>
          {/* CALENDÁRIO EDITORIAL — COMPETÊNCIAS (FAIXA HORIZONTAL INTUITIVA DE 6 MESES) */}
          <div className="bg-surface-card border border-outline-variant rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-amber-800 dark:text-[#E2B042] flex items-center gap-1.5">
                  <span>📆</span>
                  <span>Calendário Editorial — Competências</span>
                </span>
                <span className="text-xs text-on-surface-variant">
                  Selecione um mês para visualizar sua grade semanal de gravações
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="hidden md:flex items-center gap-1.5 text-[10px]">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-semibold">
                    🟢 Prontas p/ Gravar
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-700 dark:text-purple-200 border border-purple-500/30 font-semibold">
                    🟣 Na Edição
                  </span>
                </div>

                <div className="inline-flex items-center gap-1 bg-surface-low border border-outline-variant rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setMonthWindowStart((prev) => shiftCompetencia(prev, -3))}
                    className="px-2 py-1 text-xs font-bold text-on-surface-variant hover:text-on-surface rounded-md cursor-pointer"
                    title="Meses anteriores"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = getCurrentCompetencia();
                      setCompetencia(cur);
                      setMonthWindowStart(shiftCompetencia(cur, -1));
                    }}
                    className="px-2 py-1 text-[11px] font-semibold text-on-surface-variant hover:text-on-surface rounded-md cursor-pointer"
                  >
                    Mês Atual
                  </button>
                  <button
                    type="button"
                    onClick={() => setMonthWindowStart((prev) => shiftCompetencia(prev, 3))}
                    className="px-2 py-1 text-xs font-bold text-on-surface-variant hover:text-on-surface rounded-md cursor-pointer"
                    title="Próximos meses"
                  >
                    →
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {calendarWindowMonths.map((mComp) => {
                const info = cycleByMonth.get(mComp);
                const isActive = mComp === competencia;
                const totalPautas = info?.total_pautas || 0;
                const longsCount = info?.longs_count || 0;
                const shortsCount = info?.shorts_count || 0;
                const recordedCount = info?.recorded_count || 0;
                const readyCount = info?.ready_count || 0;
                const hasPautas = totalPautas > 0;

                return (
                  <button
                    key={mComp}
                    type="button"
                    onClick={() => setCompetencia(mComp)}
                    className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                      isActive
                        ? "bg-amber-50/70 dark:bg-[#E2B042]/10 border-[#E2B042] ring-2 ring-[#E2B042]/30 shadow-2xs"
                        : hasPautas
                        ? "bg-surface-card border-emerald-500/35 hover:border-[#E2B042]"
                        : "bg-surface-low/60 border-dashed border-outline-variant hover:border-outline"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`text-sm font-bold ${
                          isActive ? "text-amber-800 dark:text-[#E2B042]" : "text-on-surface"
                        }`}
                      >
                        {formatShortMonth(mComp)}
                      </span>
                      {hasPautas ? (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                          {totalPautas} {totalPautas === 1 ? "pauta" : "pautas"}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded-full bg-surface-low text-on-surface-variant border border-outline-variant">
                          Sem grade
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 text-[11px] text-on-surface-variant">
                      {hasPautas ? (
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="font-semibold text-on-surface">
                            {longsCount}L · {shortsCount}S
                          </span>
                          {recordedCount > 0 ? (
                            <span className="text-purple-700 dark:text-purple-300 font-semibold">
                              • {recordedCount} edição
                            </span>
                          ) : readyCount > 0 ? (
                            <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                              • {readyCount} prontas
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <span>Nenhum ciclo liberado</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* BARRA DE VISUALIZAÇÃO E FILTROS DO MÊS SELECIONADO */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Alternador de Visão (Calendário 4 Semanas / Kanban / Lista) */}
              <div className="inline-flex bg-surface-card border border-outline-variant rounded-xl p-1 gap-1 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setViewMode("calendario")}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    viewMode === "calendario"
                      ? "bg-[#E2B042] text-slate-950 shadow-2xs"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <span>📅</span>
                  <span>Calendário (4 Semanas)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("kanban")}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    viewMode === "kanban"
                      ? "bg-[#E2B042] text-slate-950 shadow-2xs"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <span>🗂️</span>
                  <span>Meu Kanban</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("grade")}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    viewMode === "grade"
                      ? "bg-[#E2B042] text-slate-950 shadow-2xs"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <span>📋</span>
                  <span>Lista Detalhada</span>
                </button>
              </div>

              {/* Filtro de Formato */}
              <div className="inline-flex bg-surface-card border border-outline-variant rounded-xl p-1 gap-1 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setActiveFormat("all")}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeFormat === "all"
                      ? "bg-primary text-white"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  Tudo ({allVisiblePautas.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFormat("long_4_month")}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeFormat === "long_4_month"
                      ? "bg-primary text-white"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  🎬 Longos ({longs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFormat("short_12_month")}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeFormat === "short_12_month"
                      ? "bg-primary text-white"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  ⚡ Shorts ({shorts.length})
                </button>
              </div>
            </div>

            {/* Resumo Rápido do Mês */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-3 py-1.5 rounded-lg bg-surface-card border border-outline-variant font-semibold text-on-surface">
                {formatFullMonth(competencia)}
              </span>
              {allVisiblePautas.length > 0 && (
                <span className="px-3 py-1.5 rounded-lg bg-surface-card border border-outline-variant text-on-surface-variant">
                  <strong className="text-emerald-700 dark:text-emerald-300">{totalApproved}</strong> p/ gravar ·{" "}
                  <strong className="text-purple-700 dark:text-purple-300">{totalRecorded}</strong> na edição
                </span>
              )}
            </div>
          </div>

          {/* CONTEÚDO PRINCIPAL (CALENDÁRIO 4 SEMANAS / KANBAN / LISTA) */}
          {loading ? (
            <div className="bg-surface-card border border-outline-variant rounded-2xl p-10 text-center text-on-surface-variant text-xs">
              Carregando sua grade editorial de {formatFullMonth(competencia)}...
            </div>
          ) : activeList.length === 0 ? (
            <div className="bg-surface-card border border-dashed border-outline-variant rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm text-on-surface font-bold">
                {cycle
                  ? `Nenhuma pauta liberada neste filtro para ${formatFullMonth(competencia)}.`
                  : `Ainda não há grade publicada para ${formatFullMonth(competencia)}.`}
              </p>
              <p className="text-xs text-on-surface-variant max-w-md mx-auto">
                Selecione outro mês no <strong>Calendário Editorial</strong> acima ou clique em{" "}
                <strong>&quot;Nova Ideia Original&quot;</strong> para validar sua própria pauta na hora com o Copiloto IA.
              </p>
              <button
                type="button"
                onClick={() => openNewIdeaModal()}
                className="mt-1 px-4 py-2 rounded-xl text-xs font-bold bg-[#E2B042] text-slate-950 hover:bg-[#D69E2E] transition-colors cursor-pointer"
              >
                💡 Propor Nova Ideia para {formatShortMonth(competencia)}
              </button>
            </div>
          ) : viewMode === "calendario" ? (
            /* VISÃO 1: CALENDÁRIO SEMANAL (SEMANAS 1 A 4) */
            <div className="space-y-4">
              {[1, 2, 3, 4].map((week) => {
                const weekLongs =
                  activeFormat === "short_12_month"
                    ? []
                    : longs.filter((p) => Number(p.semana || 1) === week);
                const weekShorts =
                  activeFormat === "long_4_month"
                    ? []
                    : shorts.filter((p) => Number(p.semana || 1) === week);
                const weekTotal = weekLongs.length + weekShorts.length;
                const weekRecorded = [...weekLongs, ...weekShorts].filter((p) => p.status === "recorded").length;

                return (
                  <div
                    key={week}
                    className="bg-surface-card border border-outline-variant rounded-2xl overflow-hidden shadow-2xs"
                  >
                    <div className="px-5 py-3 bg-surface-low border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="px-2.5 py-1 rounded-lg bg-[#E2B042]/20 text-amber-900 dark:text-[#E2B042] border border-[#E2B042]/40 text-xs font-extrabold uppercase tracking-wider">
                          Semana {week}
                        </span>
                        <span className="text-xs text-on-surface-variant font-medium">
                          {weekLongs.length} {weekLongs.length === 1 ? "Vídeo Longo" : "Vídeos Longos"} ·{" "}
                          {weekShorts.length} {weekShorts.length === 1 ? "Short" : "Shorts"}
                        </span>
                        {weekTotal > 0 && (
                          <span className="text-[11px] font-semibold text-purple-700 dark:text-purple-300">
                            ({weekRecorded}/{weekTotal} na edição)
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          openNewIdeaModal({
                            semana: week,
                            formato: weekLongs.length === 0 ? "long_4_month" : "short_12_month",
                          })
                        }
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-surface-card text-on-surface-variant hover:text-on-surface border border-outline-variant hover:border-[#E2B042] transition-colors cursor-pointer"
                      >
                        + Ideia p/ Semana {week}
                      </button>
                    </div>

                    <div className="p-4">
                      {weekTotal === 0 ? (
                        <div className="border border-dashed border-outline-variant rounded-xl p-5 text-center text-xs text-on-surface-variant">
                          Nenhuma pauta agendada para a Semana {week} neste filtro.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
                          {weekLongs.map((p) => renderCalendarCard(p, true))}
                          {weekShorts.map((p) => renderCalendarCard(p, false))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : viewMode === "kanban" ? (
            /* VISÃO 2: MEU KANBAN (3 COLUNAS EM LARGURA TOTAL) */
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
              {[
                {
                  id: "review",
                  title: "Em Validação (Produção)",
                  icon: "⏳",
                  subtitle: "Ideias próprias aguardando ajuste rápido",
                  accent: "border-t-[#E2B042]",
                  badge: "bg-amber-500/15 text-amber-800 dark:text-[#E2B042]",
                  items: kanbanReviewItems,
                  emptyText: "Nenhuma pauta aguardando validação.",
                },
                {
                  id: "ready",
                  title: "Prontas p/ Gravar",
                  icon: "✅",
                  subtitle: "Gere seu roteiro, leia no Teleprompter e grave",
                  accent: "border-t-emerald-500",
                  badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                  items: kanbanReadyItems,
                  emptyText: "Todas as pautas liberadas já foram gravadas!",
                },
                {
                  id: "recorded",
                  title: "Gravadas / Em Edição",
                  icon: "🎬",
                  subtitle: "Acompanhe ao vivo o progresso da pós-produção",
                  accent: "border-t-purple-500",
                  badge: "bg-purple-500/15 text-purple-700 dark:text-purple-200",
                  items: kanbanRecordedItems,
                  emptyText: "Ao gravar um vídeo, clique em 'Enviar p/ Edição'.",
                },
              ].map((col) => (
                <div
                  key={col.id}
                  className={`rounded-2xl bg-surface-card border border-outline-variant border-t-4 ${col.accent} flex flex-col min-h-[340px] shadow-2xs`}
                >
                  <div className="p-4 border-b border-outline-variant">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-bold text-xs text-on-surface">
                        <span>{col.icon}</span>
                        <span>{col.title}</span>
                      </div>
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${col.badge}`}>
                        {col.items.length}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-1">{col.subtitle}</p>
                  </div>

                  <div className="p-3 space-y-3 flex-1 max-h-[72vh] overflow-y-auto">
                    {col.items.length === 0 ? (
                      <div className="border border-dashed border-outline-variant rounded-xl p-6 text-center text-xs text-on-surface-variant">
                        {col.emptyText}
                      </div>
                    ) : (
                      col.items.map((pauta) => {
                        const edicaoStage = pauta.demanda_edicao_id
                          ? formatCreatorEdicaoStage(pauta.demanda_edicao_status)
                          : null;
                        return (
                          <div
                            key={pauta.id}
                            className="rounded-xl bg-surface-low/60 border border-outline-variant hover:border-[#E2B042]/60 transition-all p-3.5 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-surface-card text-amber-800 dark:text-[#E2B042] border border-[#E2B042]/35">
                                {pauta.formato === "long_4_month" ? "🎬 LONGO" : "⚡ SHORT"} • S{pauta.semana}
                              </span>
                              {pauta.roteiro_markdown && (
                                <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-200">
                                  📝 Roteiro pronto
                                </span>
                              )}
                            </div>

                            <h4 className="text-xs font-bold text-on-surface leading-snug">{pauta.titulo}</h4>
                            <p className="text-[11px] text-on-surface-variant line-clamp-3 leading-relaxed">
                              {pauta.sinopse}
                            </p>

                            {pauta.formato === "short_12_month" && pauta.referenced_youtube_video_id && (
                              <div className="bg-purple-500/10 border border-purple-500/25 rounded-lg px-2.5 py-1.5 text-[10px] text-purple-800 dark:text-purple-200 flex items-center justify-between gap-2">
                                <span className="truncate">
                                  🔗 {pauta.referenced_video_title || pauta.referenced_youtube_video_id}
                                </span>
                                {pauta.referenced_youtube_video_id !== "CATALOGO_PENDENTE" && (
                                  <a
                                    href={`https://youtube.com/watch?v=${pauta.referenced_youtube_video_id}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-amber-800 dark:text-[#E2B042] font-bold underline shrink-0"
                                  >
                                    Ver
                                  </a>
                                )}
                              </div>
                            )}

                            {edicaoStage && (
                              <div className="space-y-1.5 pt-1">
                                <div className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold ${edicaoStage.badgeClass}`}>
                                  🎞️ {edicaoStage.label}
                                </div>
                                <div className="w-full h-1.5 bg-surface-card rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-[#E2B042] to-emerald-500 transition-all"
                                    style={{ width: `${(edicaoStage.step / 5) * 100}%` }}
                                  />
                                </div>
                              </div>
                            )}

                            <div className="pt-2 border-t border-outline-variant flex flex-wrap gap-1.5">
                              {pauta.roteiro_markdown ? (
                                <button
                                  type="button"
                                  onClick={() => openScriptModal(pauta)}
                                  className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#E2B042] text-slate-950 hover:bg-[#D69E2E] cursor-pointer"
                                >
                                  📖 Roteiro & Teleprompter
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={generatingScriptId === pauta.id}
                                  onClick={() => handleGenerateScript(pauta)}
                                  className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-surface-card text-amber-800 dark:text-[#E2B042] border border-[#E2B042]/45 hover:bg-[#E2B042] hover:text-slate-950 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {generatingScriptId === pauta.id ? "⏳ Gerando..." : "📝 Gerar Roteiro"}
                                </button>
                              )}

                              {pauta.status === "approved" && (
                                <button
                                  type="button"
                                  disabled={sendingEditId === pauta.id}
                                  onClick={() => handleSendToEditing(pauta)}
                                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {sendingEditId === pauta.id ? "..." : "🎬 Enviar p/ Edição"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* VISÃO 3: LISTA DETALHADA EM GRADE AMPLA (2-3 COLUNAS) */
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {activeList.map((pauta) => (
                <div
                  key={pauta.id}
                  className="bg-surface-card border border-outline-variant hover:border-[#E2B042]/60 transition-all rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-2xs"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 text-[10px] font-bold rounded-full bg-surface-low text-amber-800 dark:text-[#E2B042] border border-[#E2B042]/35">
                        {pauta.formato === "long_4_month" ? "🎬 LONGO" : "⚡ SHORT"} • SEMANA {pauta.semana}
                      </span>
                      {statusBadge(pauta.status)}
                    </div>

                    <h4 className="text-base font-bold text-on-surface leading-snug">{pauta.titulo}</h4>

                    <p className="text-xs text-on-surface-variant leading-relaxed whitespace-pre-line">
                      {pauta.sinopse}
                    </p>

                    {pauta.gancho_inicial && (
                      <div className="bg-surface-low border border-outline-variant rounded-xl p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="text-[10px] font-bold text-amber-800 dark:text-[#E2B042] uppercase">
                            🎯 Gancho Inicial
                          </div>
                          <div className="flex items-center gap-2">
                            <HookScoreBadge hook={pauta.gancho_inicial} />
                            <button
                              type="button"
                              onClick={() => setHookLabPauta(pauta)}
                              className="px-2 py-0.5 rounded bg-[#E2B042]/15 text-amber-800 dark:text-[#E2B042] border border-[#E2B042]/35 hover:bg-[#E2B042]/25 text-[10px] font-bold cursor-pointer"
                            >
                              ✨ Lapidar (5 variações)
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-on-surface italic">&ldquo;{pauta.gancho_inicial}&rdquo;</p>
                      </div>
                    )}

                    {pauta.formato === "short_12_month" && pauta.referenced_youtube_video_id && (
                      <div className="bg-purple-500/10 border border-purple-500/25 rounded-xl p-2.5 text-[11px] text-purple-800 dark:text-purple-200 flex items-center justify-between gap-2">
                        <span className="truncate">
                          🔗 <strong>Ref. Vídeo Longo:</strong>{" "}
                          {pauta.referenced_video_title || pauta.referenced_youtube_video_id}
                        </span>
                        {pauta.referenced_youtube_video_id !== "CATALOGO_PENDENTE" && (
                          <a
                            href={`https://youtube.com/watch?v=${pauta.referenced_youtube_video_id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-amber-800 dark:text-[#E2B042] font-bold underline shrink-0"
                          >
                            Ver
                          </a>
                        )}
                      </div>
                    )}

                    {pauta.demanda_edicao_id && (
                      <div
                        className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold ${
                          formatCreatorEdicaoStage(pauta.demanda_edicao_status).badgeClass
                        }`}
                      >
                        🎞️ Status da Edição: {formatCreatorEdicaoStage(pauta.demanda_edicao_status).label}
                      </div>
                    )}

                    {Array.isArray(pauta.titulos_alternativos) && pauta.titulos_alternativos.length > 0 && (
                      <details className="text-xs text-on-surface-variant">
                        <summary className="cursor-pointer hover:text-amber-800 dark:hover:text-[#E2B042] font-semibold">
                          Ver {pauta.titulos_alternativos.length} opções de título
                        </summary>
                        <ul className="mt-2 space-y-1 pl-2 border-l border-outline-variant">
                          {pauta.titulos_alternativos.map((opt, idx) => (
                            <li key={idx}>
                              <span className="text-amber-800 dark:text-[#E2B042] font-semibold">{opt.tipo}:</span>{" "}
                              {opt.titulo}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>

                  {/* Ações do Card */}
                  <div className="pt-3 border-t border-outline-variant flex flex-wrap items-center gap-2">
                    {pauta.roteiro_markdown ? (
                      <button
                        type="button"
                        onClick={() => openScriptModal(pauta)}
                        className="flex-1 px-3 py-2 rounded-lg text-xs font-bold bg-[#E2B042] text-slate-950 hover:bg-[#D69E2E] cursor-pointer"
                      >
                        📖 Abrir Roteiro & Teleprompter
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={generatingScriptId === pauta.id}
                        onClick={() => handleGenerateScript(pauta)}
                        className="flex-1 px-3 py-2 rounded-lg text-xs font-bold bg-surface-low text-amber-800 dark:text-[#E2B042] border border-[#E2B042]/45 hover:bg-[#E2B042] hover:text-slate-950 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {generatingScriptId === pauta.id ? "⏳ Gerando roteiro..." : "📝 Gerar Roteiro IA"}
                      </button>
                    )}

                    {pauta.status !== "recorded" && pauta.status !== "production_review" && (
                      <button
                        type="button"
                        disabled={sendingEditId === pauta.id}
                        onClick={() => handleSendToEditing(pauta)}
                        className="px-3 py-2 rounded-lg text-xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {sendingEditId === pauta.id ? "Enviando..." : "🎬 Enviar p/ Edição"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* MODAL: NOVA IDEIA ORIGINAL (COPILOTO IA) */}
      {pitchModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-card border border-[#E2B042]/45 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-amber-800 dark:text-[#E2B042]">
                💡 Nova Ideia Original — Copiloto IA
              </h4>
              <button
                type="button"
                onClick={() => setPitchModalOpen(false)}
                className="text-on-surface-variant hover:text-on-surface text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-on-surface-variant">
              Envie sua ideia com liberdade! O Copiloto checa seu DNA, protege contra temas repetidos e sugere 3 ângulos virais. Ideias inéditas e alinhadas ao DNA entram na <strong>Via Rápida</strong> (liberadas na hora!).
            </p>

            <form onSubmit={handleSubmitPitch} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">Formato</label>
                  <select
                    value={pitchFormato}
                    onChange={(e) => setPitchFormato(e.target.value as any)}
                    className="w-full bg-surface-low border border-outline-variant text-on-surface text-xs rounded-lg px-3 py-2"
                  >
                    <option value="long_4_month">🎬 Vídeo Longo (Watch Time)</option>
                    <option value="short_12_month">⚡ Short Inédito (&lt; 60s)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                    Semana do Mês ({formatFullMonth(competencia)})
                  </label>
                  <select
                    value={pitchSemana}
                    onChange={(e) => setPitchSemana(Number(e.target.value))}
                    className="w-full bg-surface-low border border-outline-variant text-on-surface text-xs rounded-lg px-3 py-2"
                  >
                    <option value={1}>Semana 1</option>
                    <option value={2}>Semana 2</option>
                    <option value={3}>Semana 3</option>
                    <option value={4}>Semana 4</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                  Título ou Tema da Ideia
                </label>
                <input
                  type="text"
                  required
                  value={pitchTitulo}
                  onChange={(e) => setPitchTitulo(e.target.value)}
                  placeholder="Ex: Como reconhecer sinais de transformação interior sem cair na ansiedade"
                  className="w-full bg-surface-low border border-outline-variant text-on-surface text-xs rounded-lg px-3 py-2.5"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                  Resumo / Ideia Central
                </label>
                <textarea
                  required
                  rows={4}
                  value={pitchIdeia}
                  onChange={(e) => setPitchIdeia(e.target.value)}
                  placeholder="Conte em 2 ou 3 frases o que você quer abordar e qual transformação deseja gerar em quem assistir..."
                  className="w-full bg-surface-low border border-outline-variant text-on-surface text-xs rounded-lg px-3 py-2.5"
                />
              </div>

              {pitchFormato === "short_12_month" && availableLongVideos.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                    Vídeo Longo do Canal para Referenciar no CTA (opcional — IA sugere se vazio)
                  </label>
                  <select
                    value={pitchRefVideo}
                    onChange={(e) => setPitchRefVideo(e.target.value)}
                    className="w-full bg-surface-low border border-outline-variant text-on-surface text-xs rounded-lg px-3 py-2"
                  >
                    <option value="">Deixar o Copiloto escolher o melhor vídeo do catálogo</option>
                    {availableLongVideos.map((v) => (
                      <option key={v.youtube_video_id} value={v.youtube_video_id}>
                        {v.title} ({v.views} views)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPitchModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs text-on-surface-variant bg-surface-low border border-outline-variant cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={submittingPitch}
                  className="px-5 py-2 rounded-lg text-xs font-bold bg-[#E2B042] text-slate-950 hover:bg-[#D69E2E] cursor-pointer disabled:opacity-50"
                >
                  {submittingPitch ? "⏳ Avaliando com Copiloto IA..." : "✨ Avaliar & Salvar Ideia"}
                </button>
              </div>
            </form>

            {lastCopilotResult && (
              <div
                className={`rounded-xl p-4 border text-xs space-y-2 ${
                  lastCopilotResult.viaRapida
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-900 dark:text-emerald-100"
                    : "bg-amber-500/15 border-amber-500/40 text-amber-950 dark:text-amber-100"
                }`}
              >
                <div className="font-bold text-sm">
                  {lastCopilotResult.viaRapida
                    ? "✅ VIA RÁPIDA APROVADA!"
                    : "⏳ ENCAMINHADA PARA REVISÃO DA PRODUÇÃO"}
                </div>
                <p>
                  Similaridade com histórico:{" "}
                  <strong>{Math.round((lastCopilotResult.similarityScore || 0) * 100)}%</strong>
                  {lastCopilotResult.closestMatch
                    ? ` (mais próximo: "${lastCopilotResult.closestMatch.title}")`
                    : ""}
                </p>
                <p>
                  <strong>Título Recomendado:</strong> {lastCopilotResult.copilot?.titulo_recomendado}
                </p>
                {Array.isArray(lastCopilotResult.copilot?.titulos_alternativos) && (
                  <ul className="list-disc pl-4 space-y-1">
                    {lastCopilotResult.copilot.titulos_alternativos.map((t: TitleOption, i: number) => (
                      <li key={i}>
                        <strong>{t.tipo}:</strong> {t.titulo}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: LEITOR DE ROTEIRO, EDIÇÃO & TELEPROMPTER */}
      {selectedPauta && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-card border border-[#E2B042]/45 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
            <div className="p-4 border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-amber-800 dark:text-[#E2B042]">
                  {selectedPauta.titulo}
                </h4>
                <p className="text-[11px] text-on-surface-variant">
                  {selectedPauta.formato === "short_12_month" ? "Short Inédito (<60s)" : "Vídeo Longo (4 Blocos)"} •
                  Semana {selectedPauta.semana}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`/api/condominos/${creatorId}/pautas-v2/${selectedPauta.id}/export?format=md`}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-surface-low text-on-surface border border-outline-variant hover:border-[#E2B042]"
                >
                  ⬇ .MD
                </a>
                <a
                  href={`/api/condominos/${creatorId}/pautas-v2/${selectedPauta.id}/export?format=txt`}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-surface-low text-on-surface border border-outline-variant hover:border-[#E2B042]"
                >
                  ⬇ .TXT (Teleprompter)
                </a>
                <a
                  href={`/api/condominos/${creatorId}/pautas-v2/${selectedPauta.id}/export?format=docx`}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#E2B042] text-slate-950 hover:bg-[#D69E2E]"
                >
                  ⬇ .DOCX
                </a>
                <button
                  type="button"
                  onClick={() => setSelectedPauta(null)}
                  className="ml-2 text-on-surface-variant hover:text-on-surface text-lg cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="px-4 py-2.5 bg-surface-low border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setScriptViewMode("markdown")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    scriptViewMode === "markdown"
                      ? "bg-[#E2B042] text-slate-950"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  📄 Roteiro em Blocos
                </button>
                <button
                  type="button"
                  onClick={() => setScriptViewMode("teleprompter")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    scriptViewMode === "teleprompter"
                      ? "bg-[#E2B042] text-slate-950"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  🎙️ Modo Teleprompter
                </button>
                <button
                  type="button"
                  onClick={() => setScriptViewMode("edit")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    scriptViewMode === "edit"
                      ? "bg-[#E2B042] text-slate-950"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  ✏️ Editar Livremente
                </button>
              </div>

              {scriptViewMode === "teleprompter" && (
                <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                  <span>Fonte:</span>
                  <button
                    type="button"
                    onClick={() => setTeleprompterFontSize((s) => Math.max(16, s - 2))}
                    className="px-2 py-0.5 bg-surface-card border border-outline-variant rounded cursor-pointer"
                  >
                    A-
                  </button>
                  <span>{teleprompterFontSize}px</span>
                  <button
                    type="button"
                    onClick={() => setTeleprompterFontSize((s) => Math.min(40, s + 2))}
                    className="px-2 py-0.5 bg-surface-card border border-outline-variant rounded cursor-pointer"
                  >
                    A+
                  </button>
                </div>
              )}
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {scriptViewMode === "markdown" && (
                <pre className="whitespace-pre-wrap font-sans text-sm text-on-surface leading-relaxed">
                  {selectedPauta.roteiro_markdown || "Nenhum roteiro gerado ainda."}
                </pre>
              )}

              {scriptViewMode === "teleprompter" && (
                <div
                  style={{ fontSize: `${teleprompterFontSize}px` }}
                  className="bg-black text-white p-8 rounded-xl leading-relaxed tracking-wide whitespace-pre-wrap font-sans"
                >
                  {selectedPauta.teleprompter_text || selectedPauta.roteiro_markdown}
                </div>
              )}

              {scriptViewMode === "edit" && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs text-amber-800 dark:text-[#E2B042] font-bold mb-1">
                      Roteiro em Blocos (Markdown)
                    </label>
                    <textarea
                      rows={10}
                      value={editMarkdown}
                      onChange={(e) => setEditMarkdown(e.target.value)}
                      className="w-full bg-surface-low border border-outline-variant text-on-surface text-xs rounded-xl p-3 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-amber-800 dark:text-[#E2B042] font-bold mb-1">
                      Texto Corrido do Teleprompter
                    </label>
                    <textarea
                      rows={8}
                      value={editTeleprompter}
                      onChange={(e) => setEditTeleprompter(e.target.value)}
                      className="w-full bg-surface-low border border-outline-variant text-on-surface text-xs rounded-xl p-3"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingScript}
                      onClick={handleSaveManualScript}
                      className="px-5 py-2 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                    >
                      {savingScript ? "Salvando..." : "💾 Salvar Alterações"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {hookLabPauta && (
        <HookLabModal
          pautaId={hookLabPauta.id}
          pautaTitle={hookLabPauta.titulo}
          currentHook={hookLabPauta.gancho_inicial || ""}
          apiUrl={`/api/condominos/${creatorId}/pautas-v2/${hookLabPauta.id}/hook-variants`}
          onApplyHook={async (newHook) => {
            const res = await fetch(
              `/api/condominos/${creatorId}/pautas-v2/${hookLabPauta.id}/hook-variants`,
              {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ gancho_inicial: newHook }),
              }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "Falha ao atualizar gancho.");
            showToast("🎯 Gancho atualizado na pauta!");
            await fetchPautas();
          }}
          onClose={() => setHookLabPauta(null)}
        />
      )}
      {sendEditModalPauta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-surface-card border border-outline-variant shadow-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-on-surface">🎬 Enviar Vídeo para Edição</h3>
                <p className="text-xs text-on-surface-variant mt-0.5">{sendEditModalPauta.titulo}</p>
              </div>
              <button
                type="button"
                onClick={() => setSendEditModalPauta(null)}
                className="text-on-surface-variant hover:text-on-surface text-lg font-bold"
              >
                ×
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-on-surface block">
                Selecione o vídeo na sua pasta <span className="font-mono">VIDEOS</span> do Drive (opcional):
              </label>
              {loadingDriveVideos ? (
                <div className="text-xs text-on-surface-variant py-2">Buscando arquivos na sua pasta VIDEOS...</div>
              ) : creatorDriveVideos.length > 0 ? (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {creatorDriveVideos.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedDriveVideoId(v.id === selectedDriveVideoId ? "" : v.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left text-xs transition ${
                        selectedDriveVideoId === v.id
                          ? "border-[#E2B042] bg-[#E2B042]/15 font-bold text-on-surface"
                          : "border-outline-variant hover:bg-surface-low text-on-surface-variant"
                      }`}
                    >
                      <span className="truncate pr-2">🎥 {v.name}</span>
                      <span className="shrink-0 font-mono text-[10px]">
                        {v.size ? `${(v.size / (1024 * 1024)).toFixed(1)} MB` : ""}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-on-surface-variant">
                  Se já subiu o arquivo na pasta <span className="font-mono">VIDEOS</span> do Google Drive, basta confirmar abaixo que nossa produção recebe automaticamente.
                </p>
              )}
            </div>

            <div>
              <label className="text-xs font-bold text-on-surface block mb-1">
                Observação rápida para a edição (opcional):
              </label>
              <textarea
                rows={2}
                value={sendEditNote}
                onChange={(e) => setSendEditNote(e.target.value)}
                placeholder="Ex: Regravei o final no minuto 4, usar a última tomada..."
                className="w-full rounded-xl bg-surface-low border border-outline-variant text-on-surface text-xs p-2.5"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSendEditModalPauta(null)}
                className="px-3.5 py-2 rounded-xl border border-outline-variant text-xs font-bold text-on-surface-variant hover:bg-surface-low"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={sendingEditId === sendEditModalPauta.id}
                onClick={handleConfirmSendToEditing}
                className="px-4 py-2 rounded-xl bg-[#E2B042] text-[#111622] text-xs font-extrabold hover:brightness-95 disabled:opacity-50"
              >
                {sendingEditId === sendEditModalPauta.id ? "Enviando..." : "🎬 Confirmar e Enviar p/ Edição"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
