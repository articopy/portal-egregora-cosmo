"use client";

import React, { useState, useEffect, useCallback } from "react";
import { LaboratorioRoteiros } from "@/components/LaboratorioRoteiros";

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

function formatCreatorEdicaoStage(status?: string | null): { label: string; step: number; badgeClass: string } {
  switch (status) {
    case "BRUTOS_DISPONIVEIS":
      return { label: "1/5 • Brutos recebidos", step: 1, badgeClass: "bg-slate-700/60 text-slate-200 border-slate-500/40" };
    case "EM_EDICAO":
      return { label: "2/5 • Em edição", step: 2, badgeClass: "bg-blue-500/20 text-blue-200 border-blue-400/40" };
    case "AJUSTES_REVISAO":
      return { label: "3/5 • Em ajustes / revisão", step: 3, badgeClass: "bg-[#E2B042]/20 text-[#E2B042] border-[#E2B042]/40" };
    case "PRONTO_PUBLICACAO":
      return { label: "4/5 • Pronto p/ publicar", step: 4, badgeClass: "bg-indigo-500/20 text-indigo-200 border-indigo-400/40" };
    case "PUBLICADO":
      return { label: "5/5 • Publicado no YouTube 🎉", step: 5, badgeClass: "bg-[#38A169]/25 text-[#38A169] border-[#38A169]/50" };
    default:
      return { label: "Na fila de edição", step: 1, badgeClass: "bg-purple-500/20 text-purple-200 border-purple-400/40" };
  }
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

function getCurrentCompetencia(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function EstudioPautasV2({ creatorId, creatorName }: EstudioPautasV2Props) {
  const [competencia, setCompetencia] = useState<string>(getCurrentCompetencia());
  const [availableCycles, setAvailableCycles] = useState<Array<{ id: string; competencia: string; status: string }>>([]);
  const [cycle, setCycle] = useState<any>(null);
  const [longs, setLongs] = useState<PautaV2[]>([]);
  const [shorts, setShorts] = useState<PautaV2[]>([]);
  const [availableLongVideos, setAvailableLongVideos] = useState<CatalogLongVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [activeFormat, setActiveFormat] = useState<"all" | "long_4_month" | "short_12_month">("long_4_month");
  const [viewMode, setViewMode] = useState<"kanban" | "grade">("kanban");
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
      setActiveFormat(pitchFormato);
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
    if (!window.confirm(`Confirmar que "${pauta.titulo}" já foi gravado e abrir card na Esteira de Edição?`)) {
      return;
    }
    setSendingEditId(pauta.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/condominos/${creatorId}/pautas-v2/${pauta.id}/enviar-edicao`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erro ao enviar para edição.");
      showToast(data.message || "🎬 Enviado para edição!");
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
        return <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#38A169]/20 text-[#38A169] border border-[#38A169]/40">LIBERADA P/ GRAVAR</span>;
      case "recorded":
        return <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40">🎬 NA EDIÇÃO</span>;
      case "production_review":
        return <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#E2B042]/20 text-[#E2B042] border border-[#E2B042]/40">⏳ REVISÃO PRODUÇÃO</span>;
      default:
        return <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-gray-700/40 text-gray-300 border border-gray-600/40">{status.toUpperCase()}</span>;
    }
  };

  const allVisiblePautas = [...longs, ...shorts];
  const activeList =
    activeFormat === "all"
      ? allVisiblePautas
      : activeFormat === "long_4_month"
      ? longs
      : shorts;

  const kanbanReviewItems = activeList.filter(
    (p) => p.status === "production_review" || p.status === "creator_review"
  );
  const kanbanReadyItems = activeList.filter((p) => p.status === "approved");
  const kanbanRecordedItems = activeList.filter((p) => p.status === "recorded");

  return (
    <div className="space-y-5">
      {/* Header do Estúdio V2 */}
      <div className="bg-[#1A1D29] border border-[#E2B042]/30 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xl">✨</span>
            <h3 className="text-lg font-bold tracking-wide text-[#E2B042]">
              Estúdio de Pautas & Roteiros IA — {creatorName}
            </h3>
            <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#E2B042]/15 text-[#E2B042] border border-[#E2B042]/30">
              V2 • 4 LONGOS + 12 SHORTS
            </span>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            Sua grade mensal pronta para gravar, com Copiloto IA para ideias próprias, Teleprompter e envio em 1 clique para edição.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={competencia}
            onChange={(e) => setCompetencia(e.target.value)}
            className="bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2 focus:border-[#E2B042] outline-none"
          />
          <button
            onClick={() => {
              setLastCopilotResult(null);
              setPitchTitulo("");
              setPitchIdeia("");
              setPitchModalOpen(true);
            }}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <span>💡</span> Nova Ideia Original
          </button>
          <button
            onClick={() => setShowLegacyLab((prev) => !prev)}
            className="px-3 py-2 rounded-lg text-xs font-semibold bg-[#111622] text-gray-300 border border-gray-700 hover:border-[#E2B042]/50 transition-colors cursor-pointer"
          >
            {showLegacyLab ? "Voltar ao Estúdio V2" : "Histórico Legado (v1)"}
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="bg-[#38A169]/20 border border-[#38A169]/50 text-emerald-200 px-4 py-3 rounded-xl text-xs font-medium">
          {toastMsg}
        </div>
      )}
      {errorMsg && (
        <div className="bg-[#E53E3E]/20 border border-[#E53E3E]/50 text-red-200 px-4 py-3 rounded-xl text-xs">
          ⚠️ {errorMsg}
        </div>
      )}

      {showLegacyLab ? (
        <LaboratorioRoteiros creatorId={creatorId} creatorName={creatorName} />
      ) : (
        <>
          {/* Seletor de Ciclos disponíveis + Abas Longos / Shorts + Alternador Kanban / Grade */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex bg-[#1A1D29] border border-gray-800 rounded-xl p-1 gap-1">
                <button
                  onClick={() => setActiveFormat("all")}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeFormat === "all"
                      ? "bg-[#E2B042] text-[#111622]"
                      : "text-gray-300 hover:text-white"
                  }`}
                >
                  ✨ Tudo ({allVisiblePautas.length})
                </button>
                <button
                  onClick={() => setActiveFormat("long_4_month")}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeFormat === "long_4_month"
                      ? "bg-[#E2B042] text-[#111622]"
                      : "text-gray-300 hover:text-white"
                  }`}
                >
                  🎬 Vídeos Longos ({longs.length}/4)
                </button>
                <button
                  onClick={() => setActiveFormat("short_12_month")}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeFormat === "short_12_month"
                      ? "bg-[#E2B042] text-[#111622]"
                      : "text-gray-300 hover:text-white"
                  }`}
                >
                  ⚡ Shorts Inéditos ({shorts.length}/12)
                </button>
              </div>

              <div className="inline-flex bg-[#1A1D29] border border-gray-800 rounded-xl p-1 gap-1">
                <button
                  onClick={() => setViewMode("kanban")}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewMode === "kanban"
                      ? "bg-[#E2B042] text-[#111622]"
                      : "text-gray-300 hover:text-white"
                  }`}
                >
                  🗂️ Meu Kanban
                </button>
                <button
                  onClick={() => setViewMode("grade")}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewMode === "grade"
                      ? "bg-[#E2B042] text-[#111622]"
                      : "text-gray-300 hover:text-white"
                  }`}
                >
                  📋 Grade
                </button>
              </div>
            </div>

            {availableCycles.length > 0 && (
              <div className="flex items-center gap-2 text-[11px] text-gray-400">
                <span>Ciclos:</span>
                {availableCycles.slice(0, 4).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCompetencia(c.competencia)}
                    className={`px-2 py-1 rounded-md border cursor-pointer ${
                      c.competencia === competencia
                        ? "border-[#E2B042] text-[#E2B042] bg-[#E2B042]/10"
                        : "border-gray-700 text-gray-400 hover:text-white"
                    }`}
                  >
                    {c.competencia}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Lista / Kanban de Pautas */}
          {loading ? (
            <div className="bg-[#1A1D29] border border-gray-800 rounded-2xl p-10 text-center text-gray-400 text-xs">
              Carregando sua grade editorial...
            </div>
          ) : activeList.length === 0 ? (
            <div className="bg-[#1A1D29] border border-gray-800 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm text-gray-300 font-semibold">
                {cycle
                  ? `Nenhuma pauta liberada nesta categoria para ${competencia}.`
                  : `Ainda não há grade publicada para ${competencia}.`}
              </p>
              <p className="text-xs text-gray-400 max-w-md mx-auto">
                Você pode aguardar a liberação da produção ou clicar em <strong>&quot;Nova Ideia Original&quot;</strong> para validar sua própria pauta imediatamente com o Copiloto IA (Via Rápida).
              </p>
            </div>
          ) : viewMode === "kanban" ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
              {[
                {
                  id: "review",
                  title: "Em Validação (Produção)",
                  icon: "⏳",
                  subtitle: "Ideias próprias aguardando ajuste rápido",
                  accent: "border-[#E2B042]/60",
                  badge: "bg-[#E2B042]/20 text-[#E2B042]",
                  items: kanbanReviewItems,
                  emptyText: "Nenhuma pauta aguardando validação.",
                },
                {
                  id: "ready",
                  title: "Prontas p/ Gravar",
                  icon: "✅",
                  subtitle: "Gere seu roteiro, leia no Teleprompter e grave",
                  accent: "border-[#38A169]/60",
                  badge: "bg-[#38A169]/20 text-[#38A169]",
                  items: kanbanReadyItems,
                  emptyText: "Todas as pautas liberadas já foram gravadas!",
                },
                {
                  id: "recorded",
                  title: "Gravadas / Em Edição",
                  icon: "🎬",
                  subtitle: "Acompanhe ao vivo o progresso da pós-produção",
                  accent: "border-purple-500/60",
                  badge: "bg-purple-500/20 text-purple-300",
                  items: kanbanRecordedItems,
                  emptyText: "Ao gravar um vídeo, clique em 'Enviar para Edição'.",
                },
              ].map((col) => (
                <div
                  key={col.id}
                  className={`rounded-2xl bg-[#1A1D29]/90 border-t-4 border border-gray-800 ${col.accent} flex flex-col min-h-[340px]`}
                >
                  <div className="p-4 border-b border-gray-800/80">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-bold text-xs text-white">
                        <span>{col.icon}</span>
                        <span>{col.title}</span>
                      </div>
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${col.badge}`}>
                        {col.items.length}
                      </span>
                    </div>
                    <p className="text-[10px] text-gray-400 mt-1">{col.subtitle}</p>
                  </div>

                  <div className="p-3 space-y-3 flex-1 max-h-[70vh] overflow-y-auto">
                    {col.items.length === 0 ? (
                      <div className="border border-dashed border-gray-800 rounded-xl p-6 text-center text-[11px] text-gray-500">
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
                            className="rounded-xl bg-[#111622] border border-gray-800 hover:border-[#E2B042]/40 transition-all p-3.5 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-[#1A1D29] text-[#E2B042] border border-[#E2B042]/30">
                                {pauta.formato === "long_4_month" ? "🎬 LONGO" : "⚡ SHORT"} • S{pauta.semana}
                              </span>
                              {pauta.roteiro_markdown && (
                                <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-indigo-500/20 text-indigo-200">
                                  📝 Roteiro pronto
                                </span>
                              )}
                            </div>

                            <h4 className="text-xs font-bold text-white leading-snug">{pauta.titulo}</h4>
                            <p className="text-[11px] text-gray-400 line-clamp-3 leading-relaxed">
                              {pauta.sinopse}
                            </p>

                            {pauta.formato === "short_12_month" && pauta.referenced_youtube_video_id && (
                              <div className="bg-purple-950/30 border border-purple-500/30 rounded-lg px-2.5 py-1.5 text-[10px] text-purple-200 flex items-center justify-between gap-2">
                                <span className="truncate">
                                  🔗 {pauta.referenced_video_title || pauta.referenced_youtube_video_id}
                                </span>
                                {pauta.referenced_youtube_video_id !== "CATALOGO_PENDENTE" && (
                                  <a
                                    href={`https://youtube.com/watch?v=${pauta.referenced_youtube_video_id}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[#E2B042] underline shrink-0"
                                  >
                                    Ver
                                  </a>
                                )}
                              </div>
                            )}

                            {/* Progresso ao vivo da Pós-Produção */}
                            {edicaoStage && (
                              <div className="space-y-1.5 pt-1">
                                <div
                                  className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold ${edicaoStage.badgeClass}`}
                                >
                                  🎞️ {edicaoStage.label}
                                </div>
                                <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-[#E2B042] to-[#38A169] transition-all"
                                    style={{ width: `${(edicaoStage.step / 5) * 100}%` }}
                                  />
                                </div>
                              </div>
                            )}

                            <div className="pt-2 border-t border-gray-800/80 flex flex-wrap gap-1.5">
                              {pauta.roteiro_markdown ? (
                                <button
                                  onClick={() => openScriptModal(pauta)}
                                  className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer"
                                >
                                  📖 Roteiro & Teleprompter
                                </button>
                              ) : (
                                <button
                                  disabled={generatingScriptId === pauta.id}
                                  onClick={() => handleGenerateScript(pauta)}
                                  className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#1A1D29] text-[#E2B042] border border-[#E2B042]/40 hover:bg-[#E2B042] hover:text-[#111622] transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {generatingScriptId === pauta.id ? "⏳ Gerando..." : "📝 Gerar Roteiro"}
                                </button>
                              )}

                              {pauta.status === "approved" && (
                                <button
                                  disabled={sendingEditId === pauta.id}
                                  onClick={() => handleSendToEditing(pauta)}
                                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#38A169]/20 text-[#38A169] border border-[#38A169]/40 hover:bg-[#38A169] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeList.map((pauta) => (
                <div
                  key={pauta.id}
                  className="bg-[#1A1D29] border border-gray-800 hover:border-[#E2B042]/40 transition-all rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 text-[10px] font-bold rounded-full bg-[#111622] text-[#E2B042] border border-[#E2B042]/30">
                        {pauta.formato === "long_4_month" ? "🎬 LONGO" : "⚡ SHORT"} • SEMANA {pauta.semana}
                      </span>
                      {statusBadge(pauta.status)}
                    </div>

                    <h4 className="text-base font-bold text-white leading-snug">{pauta.titulo}</h4>

                    <p className="text-xs text-gray-300 leading-relaxed whitespace-pre-line">{pauta.sinopse}</p>

                    {pauta.gancho_inicial && (
                      <div className="bg-[#111622] border border-gray-800 rounded-xl p-3">
                        <div className="text-[10px] font-bold text-[#E2B042] uppercase mb-1">
                          🎯 Gancho Inicial
                        </div>
                        <p className="text-xs text-gray-200 italic">&ldquo;{pauta.gancho_inicial}&rdquo;</p>
                      </div>
                    )}

                    {pauta.formato === "short_12_month" && pauta.referenced_youtube_video_id && (
                      <div className="bg-purple-950/30 border border-purple-500/30 rounded-xl p-2.5 text-[11px] text-purple-200 flex items-center justify-between gap-2">
                        <span className="truncate">
                          🔗 <strong>Ref. Vídeo Longo:</strong>{" "}
                          {pauta.referenced_video_title || pauta.referenced_youtube_video_id}
                        </span>
                        {pauta.referenced_youtube_video_id !== "CATALOGO_PENDENTE" && (
                          <a
                            href={`https://youtube.com/watch?v=${pauta.referenced_youtube_video_id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#E2B042] underline shrink-0"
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
                      <details className="text-xs text-gray-400">
                        <summary className="cursor-pointer hover:text-[#E2B042] font-semibold">
                          Ver {pauta.titulos_alternativos.length} opções de título
                        </summary>
                        <ul className="mt-2 space-y-1 pl-2 border-l border-gray-700">
                          {pauta.titulos_alternativos.map((opt, idx) => (
                            <li key={idx}>
                              <span className="text-[#E2B042] font-semibold">{opt.tipo}:</span> {opt.titulo}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>

                  {/* Ações do Card */}
                  <div className="pt-3 border-t border-gray-800 flex flex-wrap items-center gap-2">
                    {pauta.roteiro_markdown ? (
                      <button
                        onClick={() => openScriptModal(pauta)}
                        className="flex-1 px-3 py-2 rounded-lg text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer"
                      >
                        📖 Abrir Roteiro & Teleprompter
                      </button>
                    ) : (
                      <button
                        disabled={generatingScriptId === pauta.id}
                        onClick={() => handleGenerateScript(pauta)}
                        className="flex-1 px-3 py-2 rounded-lg text-xs font-bold bg-[#111622] text-[#E2B042] border border-[#E2B042]/50 hover:bg-[#E2B042] hover:text-[#111622] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {generatingScriptId === pauta.id ? "⏳ Gerando roteiro..." : "📝 Gerar Roteiro IA"}
                      </button>
                    )}

                    {pauta.status !== "recorded" && pauta.status !== "production_review" && (
                      <button
                        disabled={sendingEditId === pauta.id}
                        onClick={() => handleSendToEditing(pauta)}
                        className="px-3 py-2 rounded-lg text-xs font-bold bg-[#38A169]/20 text-[#38A169] border border-[#38A169]/40 hover:bg-[#38A169] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {sendingEditId === pauta.id ? "Enviando..." : "🎬 Enviar para Edição"}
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
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#1A1D29] border border-[#E2B042]/40 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-[#E2B042]">💡 Nova Ideia Original — Copiloto IA</h4>
              <button
                onClick={() => setPitchModalOpen(false)}
                className="text-gray-400 hover:text-white text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-gray-300">
              Envie sua ideia com liberdade! O Copiloto checa seu DNA, protege contra temas repetidos e sugere 3 ângulos virais. Ideias inéditas e alinhadas ao DNA entram na <strong>Via Rápida</strong> (liberadas na hora!).
            </p>

            <form onSubmit={handleSubmitPitch} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Formato</label>
                  <select
                    value={pitchFormato}
                    onChange={(e) => setPitchFormato(e.target.value as any)}
                    className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
                  >
                    <option value="long_4_month">🎬 Vídeo Longo (Watch Time)</option>
                    <option value="short_12_month">⚡ Short Inédito (&lt; 60s)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Semana do Mês ({competencia})</label>
                  <select
                    value={pitchSemana}
                    onChange={(e) => setPitchSemana(Number(e.target.value))}
                    className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
                  >
                    <option value={1}>Semana 1</option>
                    <option value={2}>Semana 2</option>
                    <option value={3}>Semana 3</option>
                    <option value={4}>Semana 4</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Título ou Tema da Ideia</label>
                <input
                  type="text"
                  required
                  value={pitchTitulo}
                  onChange={(e) => setPitchTitulo(e.target.value)}
                  placeholder="Ex: Como reconhecer sinais de transformação interior sem cair na ansiedade"
                  className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2.5"
                />
              </div>

              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Resumo / Ideia Central</label>
                <textarea
                  required
                  rows={4}
                  value={pitchIdeia}
                  onChange={(e) => setPitchIdeia(e.target.value)}
                  placeholder="Conte em 2 ou 3 frases o que você quer abordar e qual transformação deseja gerar em quem assistir..."
                  className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2.5"
                />
              </div>

              {pitchFormato === "short_12_month" && availableLongVideos.length > 0 && (
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">
                    Vídeo Longo do Canal para Referenciar no CTA (opcional — IA sugere se vazio)
                  </label>
                  <select
                    value={pitchRefVideo}
                    onChange={(e) => setPitchRefVideo(e.target.value)}
                    className="w-full bg-[#111622] border border-gray-700 text-white text-xs rounded-lg px-3 py-2"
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
                  className="px-4 py-2 rounded-lg text-xs text-gray-300 bg-[#111622] border border-gray-700 cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={submittingPitch}
                  className="px-5 py-2 rounded-lg text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-50"
                >
                  {submittingPitch ? "⏳ Avaliando com Copiloto IA..." : "✨ Avaliar & Salvar Ideia"}
                </button>
              </div>
            </form>

            {lastCopilotResult && (
              <div
                className={`rounded-xl p-4 border text-xs space-y-2 ${
                  lastCopilotResult.viaRapida
                    ? "bg-[#38A169]/15 border-[#38A169]/50 text-emerald-100"
                    : "bg-[#E2B042]/15 border-[#E2B042]/50 text-amber-100"
                }`}
              >
                <div className="font-bold text-sm">
                  {lastCopilotResult.viaRapida ? "✅ VIA RÁPIDA APROVADA!" : "⏳ ENCAMINHADA PARA REVISÃO DA PRODUÇÃO"}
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
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#1A1D29] border border-[#E2B042]/40 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-gray-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#E2B042]">{selectedPauta.titulo}</h4>
                <p className="text-[11px] text-gray-400">
                  {selectedPauta.formato === "short_12_month" ? "Short Inédito (<60s)" : "Vídeo Longo (4 Blocos)"} • Semana {selectedPauta.semana}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`/api/condominos/${creatorId}/pautas-v2/${selectedPauta.id}/export?format=md`}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#111622] text-gray-200 border border-gray-700 hover:border-[#E2B042]"
                >
                  ⬇ .MD
                </a>
                <a
                  href={`/api/condominos/${creatorId}/pautas-v2/${selectedPauta.id}/export?format=txt`}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#111622] text-gray-200 border border-gray-700 hover:border-[#E2B042]"
                >
                  ⬇ .TXT (Teleprompter)
                </a>
                <a
                  href={`/api/condominos/${creatorId}/pautas-v2/${selectedPauta.id}/export?format=docx`}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E]"
                >
                  ⬇ .DOCX
                </a>
                <button
                  onClick={() => setSelectedPauta(null)}
                  className="ml-2 text-gray-400 hover:text-white text-lg cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="px-4 py-2.5 bg-[#111622] border-b border-gray-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  onClick={() => setScriptViewMode("markdown")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    scriptViewMode === "markdown" ? "bg-[#E2B042] text-[#111622]" : "text-gray-300 hover:text-white"
                  }`}
                >
                  📄 Roteiro em Blocos
                </button>
                <button
                  onClick={() => setScriptViewMode("teleprompter")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    scriptViewMode === "teleprompter" ? "bg-[#E2B042] text-[#111622]" : "text-gray-300 hover:text-white"
                  }`}
                >
                  🎙️ Modo Teleprompter
                </button>
                <button
                  onClick={() => setScriptViewMode("edit")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    scriptViewMode === "edit" ? "bg-[#E2B042] text-[#111622]" : "text-gray-300 hover:text-white"
                  }`}
                >
                  ✏️ Editar Livremente
                </button>
              </div>

              {scriptViewMode === "teleprompter" && (
                <div className="flex items-center gap-2 text-xs text-gray-300">
                  <span>Fonte:</span>
                  <button
                    onClick={() => setTeleprompterFontSize((s) => Math.max(16, s - 2))}
                    className="px-2 py-0.5 bg-gray-800 rounded cursor-pointer"
                  >
                    A-
                  </button>
                  <span>{teleprompterFontSize}px</span>
                  <button
                    onClick={() => setTeleprompterFontSize((s) => Math.min(40, s + 2))}
                    className="px-2 py-0.5 bg-gray-800 rounded cursor-pointer"
                  >
                    A+
                  </button>
                </div>
              )}
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {scriptViewMode === "markdown" && (
                <pre className="whitespace-pre-wrap font-sans text-sm text-gray-200 leading-relaxed">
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
                    <label className="block text-xs text-[#E2B042] font-bold mb-1">Roteiro em Blocos (Markdown)</label>
                    <textarea
                      rows={10}
                      value={editMarkdown}
                      onChange={(e) => setEditMarkdown(e.target.value)}
                      className="w-full bg-[#111622] border border-gray-700 text-gray-100 text-xs rounded-xl p-3 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#E2B042] font-bold mb-1">Texto Corrido do Teleprompter</label>
                    <textarea
                      rows={8}
                      value={editTeleprompter}
                      onChange={(e) => setEditTeleprompter(e.target.value)}
                      className="w-full bg-[#111622] border border-gray-700 text-gray-100 text-xs rounded-xl p-3"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      disabled={savingScript}
                      onClick={handleSaveManualScript}
                      className="px-5 py-2 rounded-lg text-xs font-bold bg-[#38A169] text-white hover:bg-emerald-600 cursor-pointer disabled:opacity-50"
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
    </div>
  );
}
