"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ClientAuthUser, fetchCurrentUser } from "@/lib/client-auth";
import { PortalSidebar } from "@/components/PortalSidebar";
import {
  CosmicChecklistCard,
  CosmicGuidelinesCard,
  CreatorPilaresMap,
  PlaylistPerformanceCard,
} from "@/components/insights";
import type {
  ActionQueueItem,
  ActionTag,
  InterventionCategory,
  InterventionItem,
  PlaylistDrilldownResponse,
  TrafficLightStatus,
} from "@/lib/services/channel-insights";

type PeriodOption = "30d" | "90d" | "180d";
type DrilldownTab = "espelho" | "acoes";

const CATEGORY_LABELS: Record<InterventionCategory, { label: string; pill: string }> = {
  CAPA_TITULO: {
    label: "Capa / Título",
    pill: "bg-accent-container text-on-accent-container border-accent/30",
  },
  ROTEIRO: {
    label: "Roteiro",
    pill: "bg-error-container text-on-error-container border-error/30",
  },
  EDICAO: {
    label: "Edição",
    pill: "bg-warning-container text-on-warning-container border-warning/30",
  },
  SEO: {
    label: "SEO / GEO",
    pill: "bg-secondary-container text-on-secondary-container border-primary/25",
  },
  SHORTS: {
    label: "Shorts",
    pill: "bg-success-container text-on-success-container border-success/30",
  },
};

const TAG_TO_CATEGORY: Record<ActionTag, InterventionCategory> = {
  EMBALAGEM: "CAPA_TITULO",
  POTENCIAL_SHORTS: "SHORTS",
  GANCHO_ROTEIRO: "ROTEIRO",
  CONVERSAO: "EDICAO",
};

const TAG_SECTION_META: Record<
  ActionTag,
  { title: string; icon: string; badgeClass: string; helper: string }
> = {
  EMBALAGEM: {
    title: "Embalagem (Capa & Título)",
    icon: "image_search",
    badgeClass: "bg-accent-container text-on-accent-container border-accent/30",
    helper: "Retenção alta (> 110% da média) com views abaixo de 75% — vale testar nova capa/título.",
  },
  POTENCIAL_SHORTS: {
    title: "Potencial p/ Shorts",
    icon: "smartphone",
    badgeClass: "bg-secondary-container text-on-secondary-container border-primary/25",
    helper: "Episódios longos no Top 25% de retenção — ótimos para cortes/Shorts puxando audiência.",
  },
  GANCHO_ROTEIRO: {
    title: "Gancho & Ritmo de Roteiro",
    icon: "timer",
    badgeClass: "bg-error-container text-on-error-container border-error/30",
    helper: "Queda nos 30s iniciais (< 85% da média) ou ritmo abaixo — alinhar Gancho 3A na pauta.",
  },
  CONVERSAO: {
    title: "Conversão em Inscritos",
    icon: "person_add",
    badgeClass: "bg-warning-container text-on-warning-container border-warning/30",
    helper: "Views acima da média com baixa conversão de inscritos — reforçar CTA e tela final.",
  },
};

function SemaforoPill({ status, label }: { status: TrafficLightStatus; label: string }) {
  const cls =
    status === "VERDE"
      ? "bg-success-container text-on-success-container border-success/30"
      : status === "AMARELO"
      ? "bg-warning-container text-on-warning-container border-warning/30"
      : "bg-error-container text-on-error-container border-error/30";
  const dot =
    status === "VERDE" ? "bg-success" : status === "AMARELO" ? "bg-warning" : "bg-error";

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border tabular-nums ${cls}`}
    >
      <span className={`w-2 h-2 rounded-full ${dot}`} />
      <span>{label}</span>
    </span>
  );
}

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

function GestaoInsightsPlaylistContent() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();

  const routeId = params?.id ? String(params.id) : "";
  const initialPeriod = (searchParams.get("period") as PeriodOption) || "90d";
  const initialTab = searchParams.get("tab") === "acoes" ? "acoes" : "espelho";
  const initialVideoId = searchParams.get("videoId") || "";

  const [user, setUser] = useState<ClientAuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [period, setPeriod] = useState<PeriodOption>(
    initialPeriod === "30d" || initialPeriod === "180d" ? initialPeriod : "90d"
  );
  const [activeTab, setActiveTab] = useState<DrilldownTab>(initialTab);

  const [data, setData] = useState<PlaylistDrilldownResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync individual
  const [syncing, setSyncing] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Diretrizes de IA sob demanda na Visão Espelho
  const [livePilares, setLivePilares] = useState<CreatorPilaresMap | null>(null);
  const [loadingLivePilares, setLoadingLivePilares] = useState(false);

  // Formulário de Log de Intervenções
  const [categoria, setCategoria] = useState<InterventionCategory>("CAPA_TITULO");
  const [selectedVideoId, setSelectedVideoId] = useState<string>(initialVideoId);
  const [descricao, setDescricao] = useState("");
  const [savingIntervention, setSavingIntervention] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const current = await fetchCurrentUser();
      if (!active) return;
      if (!current) {
        router.replace("/login");
        return;
      }
      if (current.role !== "admin" && current.role !== "producao") {
        router.replace("/creator");
        return;
      }
      setUser(current);
      setAuthChecked(true);
    })();
    return () => {
      active = false;
    };
  }, [router]);

  const loadDrilldown = useCallback(async () => {
    if (!routeId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/admin/insights/playlist/${encodeURIComponent(routeId)}?period=${period}`,
        { cache: "no-store" }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.detail || "Falha ao carregar dados desta playlist.");
      }
      setData(json);
    } catch (err: any) {
      setErrorMsg(err?.message || "Erro ao carregar drill-down.");
    } finally {
      setLoading(false);
    }
  }, [routeId, period]);

  useEffect(() => {
    if (authChecked && routeId) {
      loadDrilldown();
    }
  }, [authChecked, routeId, loadDrilldown]);

  const handleSyncPlaylist = async () => {
    if (!data?.header?.condominoId) return;
    setSyncing(true);
    setFeedbackMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/insights/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          condominoId: data.header.condominoId,
          period,
          force: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.detail || "Falha ao sincronizar playlist.");
      }
      setFeedbackMsg(
        json.analyticsSynced
          ? `Sincronização concluída (${json.analyticsVideosCount || 0} vídeos com Analytics).`
          : json.analyticsMessage || "Catálogo sincronizado com sucesso."
      );
      await loadDrilldown();
    } catch (err: any) {
      setErrorMsg(err?.message || "Erro ao sincronizar playlist.");
    } finally {
      setSyncing(false);
    }
  };

  const handleRefreshLiveGuidelinesAI = async () => {
    if (!data?.header?.condominoId) return;
    setLoadingLivePilares(true);
    try {
      const res = await fetch(
        `/api/condominos/${encodeURIComponent(data.header.condominoId)}/performance`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const perf = await res.json();
        if (perf?.pilares) {
          setLivePilares(perf.pilares);
          setFeedbackMsg("Diretrizes de roteiro atualizadas em tempo real com IA.");
        }
      }
    } catch (err) {
      console.error("Erro ao atualizar diretrizes IA:", err);
    } finally {
      setLoadingLivePilares(false);
    }
  };

  const handleCreateIntervention = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.header?.condominoId) return;
    if (descricao.trim().length < 4) {
      setErrorMsg("Descreva brevemente a intervenção (mínimo 4 caracteres).");
      return;
    }

    setSavingIntervention(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const res = await fetch("/api/admin/insights/interventions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          condominoId: data.header.condominoId,
          videoId: selectedVideoId || null,
          categoria,
          descricao: descricao.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.detail || "Falha ao registrar intervenção.");
      }
      setDescricao("");
      setFeedbackMsg("Intervenção registrada no log com baseline capturado.");
      await loadDrilldown();
    } catch (err: any) {
      setErrorMsg(err?.message || "Erro ao salvar intervenção.");
    } finally {
      setSavingIntervention(false);
    }
  };

  const handleDeleteIntervention = async (interventionId: string) => {
    if (!confirm("Deseja remover este registro do histórico de intervenções?")) return;
    setDeletingId(interventionId);
    try {
      const res = await fetch(`/api/admin/insights/interventions/${interventionId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json?.detail || "Erro ao excluir registro.");
      }
      await loadDrilldown();
    } catch (err: any) {
      setErrorMsg(err?.message || "Falha ao remover registro.");
    } finally {
      setDeletingId(null);
    }
  };

  const prefillInterventionFromAlert = (alert: ActionQueueItem) => {
    setCategoria(TAG_TO_CATEGORY[alert.tag]);
    setSelectedVideoId(alert.videoId);
    setDescricao(`[${alert.tag}] ${alert.suggestedAction}`);
    setActiveTab("acoes");
  };

  const groupedAlerts = useMemo(() => {
    const groups: Record<ActionTag, ActionQueueItem[]> = {
      EMBALAGEM: [],
      POTENCIAL_SHORTS: [],
      GANCHO_ROTEIRO: [],
      CONVERSAO: [],
    };
    for (const a of data?.operationalAlerts || []) {
      groups[a.tag].push(a);
    }
    return groups;
  }, [data]);

  const periodLabel =
    period === "30d" ? "30 dias" : period === "180d" ? "180 dias" : "90 dias";

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center text-on-surface-variant text-sm">
        Verificando sessão...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col md:flex-row">
      <PortalSidebar
        activeKey="gestao-insights"
        userRole="admin"
        userEmail={user?.email}
      />

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full space-y-6">
        {/* Cabeçalho do Drill-Down */}
        <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-outline-variant">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => router.push("/gestao/insights")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                arrow_back
              </span>
              <span>Voltar para Grade</span>
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-display font-bold text-on-surface tracking-tight">
                {data?.header?.programa || (loading ? "Carregando programa..." : "Programa")}
              </h1>
              {data?.header && (
                <SemaforoPill
                  status={data.header.semaforo}
                  label={`${data.header.checklist.passed}/${data.header.checklist.total} Meta`}
                />
              )}
            </div>

            {data?.header && (
              <p className="text-xs text-on-surface-variant flex flex-wrap items-center gap-2">
                <span>
                  Criador: <strong className="text-on-surface">{data.header.criadorNome}</strong>
                </span>
                {data.header.playlistId && (
                  <span className="font-mono text-[11px] text-outline">
                    • Playlist {data.header.playlistId}
                  </span>
                )}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Período"
              value={period}
              onChange={(e) => setPeriod(e.target.value as PeriodOption)}
              className="px-3 py-2 rounded-lg text-xs font-semibold bg-surface-card border border-outline-variant text-on-surface cursor-pointer"
            >
              <option value="30d">Últimos 30 dias</option>
              <option value="90d">Últimos 90 dias</option>
              <option value="180d">Últimos 180 dias</option>
            </select>

            <button
              type="button"
              onClick={handleSyncPlaylist}
              disabled={syncing || !data}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-cta hover:bg-cta-hover text-on-cta transition cursor-pointer disabled:opacity-60"
            >
              <span
                className={`material-symbols-outlined text-[17px] ${syncing ? "animate-spin" : ""}`}
                aria-hidden="true"
              >
                sync
              </span>
              <span>{syncing ? "Sincronizando..." : "Sync Playlist"}</span>
            </button>
          </div>
        </header>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-error-container text-on-error-container border border-error/30 text-xs font-medium flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="font-bold hover:underline cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}

        {feedbackMsg && (
          <div className="p-3.5 rounded-xl bg-success-container text-on-success-container border border-success/30 text-xs font-medium flex items-center justify-between gap-3">
            <span>✓ {feedbackMsg}</span>
            <button
              type="button"
              onClick={() => setFeedbackMsg(null)}
              className="font-bold hover:underline cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}

        {/* Abas do Drill-Down */}
        <div className="flex flex-wrap items-center gap-1 border-b border-outline-variant">
          <button
            type="button"
            onClick={() => setActiveTab("espelho")}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition cursor-pointer flex items-center gap-2 ${
              activeTab === "espelho"
                ? "border-primary text-primary"
                : "border-transparent text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              visibility
            </span>
            <span>Visão Espelho do Criador</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("acoes")}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition cursor-pointer flex items-center gap-2 ${
              activeTab === "acoes"
                ? "border-primary text-primary"
                : "border-transparent text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              construction
            </span>
            <span>Ações da Gestão &amp; Log</span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-secondary-container text-on-secondary-container">
              {(data?.operationalAlerts.length || 0) + (data?.interventions.length || 0)}
            </span>
          </button>
        </div>

        {loading && !data ? (
          <div className="bg-surface-card border border-outline-variant rounded-xl p-12 text-center text-xs text-on-surface-variant">
            Carregando painel do programa...
          </div>
        ) : !data ? (
          <div className="bg-surface-card border border-outline-variant rounded-xl p-12 text-center text-xs text-on-surface-variant">
            Programa não encontrado.
          </div>
        ) : activeTab === "espelho" ? (
          /* ================================================================= */
          /* ABA 1: VISÃO ESPELHO DO CRIADOR (3 COMPONENTES REAPROVEITADOS)    */
          /* ================================================================= */
          <section className="space-y-6">
            <div className="px-4 py-3 rounded-xl bg-surface-low border border-outline-variant flex items-center gap-2.5 text-xs text-on-surface-variant">
              <span
                className="material-symbols-outlined text-[18px] text-primary shrink-0"
                aria-hidden="true"
              >
                info
              </span>
              <span>
                Você está visualizando exatamente os mesmos dados exibidos na área do criador. Ideal
                para reuniões de alinhamento e revisão de pauta.
              </span>
            </div>

            <PlaylistPerformanceCard
              playlist={data.mirrorData.playlist}
              periodLabel={`Últimos ${periodLabel}`}
              readOnly
            />

            <CosmicChecklistCard
              cosmicChecklist={data.mirrorData.cosmicChecklist}
              periodLabel={periodLabel}
              readOnly
            />

            <CosmicGuidelinesCard
              pilares={livePilares || data.mirrorData.pilares}
              readOnly
              loadingGuidelinesAI={loadingLivePilares}
              guidelinesSourceLabel={livePilares ? "IA Atualizada" : "Guia Padrão"}
              onRefreshGuidelinesAI={handleRefreshLiveGuidelinesAI}
            />
          </section>
        ) : (
          /* ================================================================= */
          /* ABA 2: AÇÕES DA GESTÃO & LOG DE INTERVENÇÕES                      */
          /* ================================================================= */
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Coluna Esquerda: Diretrizes Operacionais */}
            <div className="lg:col-span-6 bg-surface-card border border-outline-variant rounded-xl p-5 space-y-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline-variant">
                <div>
                  <h2 className="text-sm font-display font-semibold text-on-surface uppercase tracking-wider">
                    Diretrizes Operacionais (Gestão)
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Alertas automáticos gerados sobre os vídeos desta playlist (zero custo de IA).
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold tabular-nums bg-surface-low text-primary border border-outline-variant">
                  {data.operationalAlerts.length}
                </span>
              </div>

              {data.operationalAlerts.length === 0 ? (
                <div className="py-10 px-4 text-center rounded-xl bg-surface border border-outline-variant space-y-1.5">
                  <span className="material-symbols-outlined text-[28px] text-success" aria-hidden="true">
                    verified
                  </span>
                  <p className="text-xs font-semibold text-on-surface">
                    Nenhum alerta operacional disparado nesta janela
                  </p>
                  <p className="text-xs text-on-surface-variant">
                    Todos os episódios analisados estão dentro da média da playlist ou aguardando
                    sincronização de métricas privadas.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {(Object.keys(TAG_SECTION_META) as ActionTag[]).map((tagKey) => {
                    const list = groupedAlerts[tagKey];
                    if (list.length === 0) return null;
                    const meta = TAG_SECTION_META[tagKey];
                    return (
                      <div key={tagKey} className="space-y-2.5">
                        <div className="space-y-1">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}
                          >
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                              {meta.icon}
                            </span>
                            <span>
                              {meta.title} ({list.length})
                            </span>
                          </span>
                          <p className="text-[11px] text-on-surface-variant pl-0.5">
                            {meta.helper}
                          </p>
                        </div>

                        <div className="space-y-2.5">
                          {list.map((alert) => (
                            <div
                              key={alert.id}
                              className="p-3.5 rounded-xl bg-surface border border-outline-variant space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <a
                                  href={`https://www.youtube.com/watch?v=${alert.videoId}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs font-semibold text-on-surface hover:text-primary transition leading-snug"
                                >
                                  {alert.videoTitle}
                                </a>
                              </div>
                              <div className="text-[11px] font-mono text-on-surface-variant tabular-nums">
                                {alert.metricBadge} • {alert.playlistBenchmark}
                              </div>
                              <p className="text-xs text-on-surface-variant leading-relaxed">
                                <strong className="text-accent">→ Ação:</strong>{" "}
                                {alert.suggestedAction}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => prefillInterventionFromAlert(alert)}
                                  className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                                >
                                  + Registrar ação para este vídeo
                                </button>
                                <span className="text-outline">•</span>
                                <button
                                  type="button"
                                  onClick={() => router.push(alert.targetToolHref)}
                                  className="text-[11px] font-semibold text-on-surface-variant hover:text-primary cursor-pointer"
                                >
                                  {alert.targetToolLabel} ↗
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Coluna Direita: Log de Intervenções */}
            <div className="lg:col-span-6 bg-surface-card border border-outline-variant rounded-xl p-5 space-y-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline-variant">
                <div>
                  <h2 className="text-sm font-display font-semibold text-on-surface uppercase tracking-wider">
                    Log de Intervenções
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Registre ações da gestão e acompanhe a evolução Antes × Atual.
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold tabular-nums bg-surface-low text-on-surface-variant border border-outline-variant">
                  {data.interventions.length}
                </span>
              </div>

              {/* Formulário Rápido */}
              <form
                onSubmit={handleCreateIntervention}
                className="p-4 rounded-xl bg-surface border border-outline-variant space-y-3"
              >
                <div className="text-xs font-semibold text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">
                    add_circle
                  </span>
                  <span>Registrar nova ação</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-on-surface-variant block">
                      Categoria
                    </label>
                    <select
                      value={categoria}
                      onChange={(e) => setCategoria(e.target.value as InterventionCategory)}
                      className="w-full px-3 py-2 rounded-lg text-xs border border-outline-variant bg-surface-card"
                    >
                      <option value="CAPA_TITULO">Capa / Título</option>
                      <option value="ROTEIRO">Roteiro / Gancho</option>
                      <option value="EDICAO">Edição / Ritmo / CTA</option>
                      <option value="SEO">SEO / Descrição / Tags</option>
                      <option value="SHORTS">Shorts / Cortes</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-on-surface-variant block">
                      Vídeo específico (opcional)
                    </label>
                    <select
                      value={selectedVideoId}
                      onChange={(e) => setSelectedVideoId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg text-xs border border-outline-variant bg-surface-card"
                    >
                      <option value="">Ação geral na playlist</option>
                      {data.videos.map((v) => (
                        <option key={v.videoId} value={v.videoId}>
                          {v.title.length > 52 ? `${v.title.slice(0, 52)}...` : v.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-on-surface-variant block">
                    Descrição da intervenção
                  </label>
                  <textarea
                    rows={3}
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                    placeholder="Ex.: Trocada thumbnail do episódio (Teste A/B iniciado) ou alinhado gancho 3A para o ciclo de pautas..."
                    className="w-full px-3 py-2 rounded-lg text-xs border border-outline-variant bg-surface-card resize-y"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-outline">
                    O baseline de retenção e views será salvo automaticamente.
                  </span>
                  <button
                    type="submit"
                    disabled={savingIntervention}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-cta hover:bg-cta-hover text-on-cta transition cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    {savingIntervention ? "Salvando..." : "Salvar registro"}
                  </button>
                </div>
              </form>

              {/* Linha do Tempo */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                  Histórico de Intervenções
                </h3>

                {data.interventions.length === 0 ? (
                  <div className="py-8 text-center rounded-xl bg-surface border border-outline-variant text-xs text-on-surface-variant">
                    Nenhuma intervenção registrada ainda para esta playlist.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {data.interventions.map((item: InterventionItem) => {
                      const cat = CATEGORY_LABELS[item.categoria] || {
                        label: item.categoria,
                        pill: "bg-surface-low text-on-surface border-outline-variant",
                      };
                      const base = item.metricaBaseline;
                      const curr = item.currentMetrics;
                      const delta = item.deltaSinceAction;

                      return (
                        <div
                          key={item.id}
                          className="p-3.5 rounded-xl bg-surface border border-outline-variant space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-mono font-semibold text-outline tabular-nums">
                                {formatDateShort(item.createdAt)}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${cat.pill}`}
                              >
                                {cat.label}
                              </span>
                              {item.autorNome && (
                                <span className="text-[11px] text-outline">
                                  por {item.autorNome}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => handleDeleteIntervention(item.id)}
                              title="Remover registro"
                              className="text-outline hover:text-error transition cursor-pointer disabled:opacity-40"
                            >
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                delete
                              </span>
                            </button>
                          </div>

                          {item.videoId && (
                            <a
                              href={`https://www.youtube.com/watch?v=${item.videoId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1"
                            >
                              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                play_circle
                              </span>
                              <span className="truncate">
                                {item.videoTitle || `Vídeo ${item.videoId}`}
                              </span>
                            </a>
                          )}

                          <p className="text-xs text-on-surface leading-relaxed whitespace-pre-line">
                            {item.descricao}
                          </p>

                          {/* Comparativo Antes x Atual */}
                          {base && curr && (
                            <div className="pt-2 border-t border-outline-variant/70 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-on-surface-variant">
                              {base.avg_view_percentage !== null && (
                                <span>
                                  Retenção: {base.avg_view_percentage}% →{" "}
                                  <strong className="text-on-surface">
                                    {curr.avg_view_percentage ?? "—"}%
                                  </strong>
                                  {delta?.retentionPts !== null && delta?.retentionPts !== undefined && (
                                    <span
                                      className={`ml-1 font-semibold ${
                                        delta.retentionPts > 0
                                          ? "text-success"
                                          : delta.retentionPts < 0
                                          ? "text-error"
                                          : "text-outline"
                                      }`}
                                    >
                                      ({delta.retentionPts > 0 ? "+" : ""}
                                      {delta.retentionPts}pp)
                                    </span>
                                  )}
                                </span>
                              )}

                              <span>
                                Views: {base.views.toLocaleString("pt-BR")} →{" "}
                                <strong className="text-on-surface">
                                  {curr.views.toLocaleString("pt-BR")}
                                </strong>
                                {delta?.viewsDiff !== null &&
                                  delta?.viewsDiff !== undefined &&
                                  delta.viewsDiff !== 0 && (
                                    <span
                                      className={`ml-1 font-semibold ${
                                        delta.viewsDiff > 0 ? "text-success" : "text-error"
                                      }`}
                                    >
                                      ({delta.viewsDiff > 0 ? "+" : ""}
                                      {delta.viewsDiff.toLocaleString("pt-BR")})
                                    </span>
                                  )}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default function GestaoInsightsPlaylistPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface flex items-center justify-center text-on-surface-variant text-sm">
          Carregando painel do programa...
        </div>
      }
    >
      <GestaoInsightsPlaylistContent />
    </Suspense>
  );
}
