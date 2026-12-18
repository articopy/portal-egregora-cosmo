"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ClientAuthUser, fetchCurrentUser } from "@/lib/client-auth";
import { PortalSidebar } from "@/components/PortalSidebar";
import type {
  ActionQueueItem,
  ActionQueueResponse,
  ActionTag,
  InsightsOverviewResponse,
  PlaylistOverviewRow,
  TrafficLightStatus,
} from "@/lib/services/channel-insights";

type PeriodOption = "30d" | "90d" | "180d";
type ActiveMainTab = "playlists" | "actions";
type SemaforoFilter = "ALL" | "ALERTA" | TrafficLightStatus;

const TAG_META: Record<
  ActionTag,
  {
    label: string;
    icon: string;
    pillClass: string;
    criterion: string;
    description: string;
  }
> = {
  EMBALAGEM: {
    label: "Embalagem",
    icon: "image_search",
    pillClass: "bg-accent-container text-on-accent-container border-accent/30",
    criterion: "Retenção > 110% da média e Views < 75%",
    description:
      "O conteúdo prende bem quem assiste, mas está recebendo poucos cliques. Priorize Teste A/B de capa e ajuste de título/SEO.",
  },
  POTENCIAL_SHORTS: {
    label: "Potencial Shorts",
    icon: "smartphone",
    pillClass: "bg-secondary-container text-on-secondary-container border-primary/25",
    criterion: "Vídeos longos no Top 25% de retenção",
    description:
      "Episódios que seguram melhor a audiência da playlist. Ideais para gerar cortes ou Shorts inéditos direcionando para o vídeo completo.",
  },
  GANCHO_ROTEIRO: {
    label: "Gancho / Roteiro",
    icon: "timer",
    pillClass: "bg-error-container text-on-error-container border-error/30",
    criterion: "Retenção nos 30s < 85% da média (ou ritmo < 80%)",
    description:
      "Fuga acentuada na abertura ou perda de ritmo ao longo do vídeo. Alinhe o Gancho 3A e a estrutura de blocos na próxima pauta.",
  },
  CONVERSAO: {
    label: "Conversão",
    icon: "person_add",
    pillClass: "bg-warning-container text-on-warning-container border-warning/30",
    criterion: "Views acima da média e Inscritos/1k < 70%",
    description:
      "O vídeo alcança bastante gente, mas converte pouco em inscritos. Reforce chamadas de inscrição (CTA) e tela final na edição.",
  },
};

function formatCompactViews(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(".", ",")}M`;
  if (val >= 10_000) return `${(val / 1_000).toFixed(1).replace(".", ",")}k`;
  return val.toLocaleString("pt-BR");
}

function formatDateTimePtBr(iso?: string | null): string {
  if (!iso) return "Nunca sincronizado";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DeltaPill({
  value,
  suffix = "%",
  isPoints = false,
}: {
  value: number | null | undefined;
  suffix?: string;
  isPoints?: boolean;
}) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="text-[11px] text-outline ml-1">—</span>;
  }
  if (Math.abs(value) < 0.05) {
    return (
      <span className="text-[11px] text-outline font-mono tabular-nums ml-1">
        0{isPoints ? "pp" : suffix}
      </span>
    );
  }
  const positive = value > 0;
  return (
    <span
      className={`inline-flex items-center text-[11px] font-mono font-semibold tabular-nums ml-1.5 ${
        positive ? "text-success" : "text-error"
      }`}
    >
      {positive ? "▲" : "▼"}
      {Math.abs(value).toFixed(1).replace(".", ",")}
      {isPoints ? "pp" : suffix}
    </span>
  );
}

function SemaforoBadge({ status, title }: { status: TrafficLightStatus; title?: string }) {
  const cfg =
    status === "VERDE"
      ? {
          label: "OK",
          dot: "bg-success",
          cls: "bg-success-container text-on-success-container border-success/30",
        }
      : status === "AMARELO"
      ? {
          label: "Atenção",
          dot: "bg-warning",
          cls: "bg-warning-container text-on-warning-container border-warning/30",
        }
      : {
          label: "Crítico",
          dot: "bg-error",
          cls: "bg-error-container text-on-error-container border-error/30",
        };

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${cfg.cls}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      <span>{cfg.label}</span>
    </span>
  );
}

export default function GestaoInsightsPage() {
  const router = useRouter();
  const [user, setUser] = useState<ClientAuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [period, setPeriod] = useState<PeriodOption>("90d");
  const [activeTab, setActiveTab] = useState<ActiveMainTab>("playlists");

  const [overview, setOverview] = useState<InsightsOverviewResponse | null>(null);
  const [actionQueue, setActionQueue] = useState<ActionQueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Filtros Aba 1
  const [semaforoFilter, setSemaforoFilter] = useState<SemaforoFilter>("ALL");
  const [searchTerm, setSearchTerm] = useState("");

  // Filtros Aba 2
  const [tagFilter, setTagFilter] = useState<ActionTag | "ALL">("ALL");
  const [playlistFilterId, setPlaylistFilterId] = useState<string>("ALL");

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

  const loadData = useCallback(async (selectedPeriod: PeriodOption) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ovRes, qRes] = await Promise.all([
        fetch(`/api/admin/insights/overview?period=${selectedPeriod}`, { cache: "no-store" }),
        fetch(`/api/admin/insights/action-queue?period=${selectedPeriod}&tag=ALL`, {
          cache: "no-store",
        }),
      ]);

      if (!ovRes.ok) {
        const d = await ovRes.json().catch(() => ({}));
        throw new Error(d?.detail || "Falha ao carregar visão geral de insights.");
      }
      if (!qRes.ok) {
        const d = await qRes.json().catch(() => ({}));
        throw new Error(d?.detail || "Falha ao carregar fila de ações.");
      }

      const [ovData, qData] = await Promise.all([ovRes.json(), qRes.json()]);
      setOverview(ovData);
      setActionQueue(qData);
    } catch (err: any) {
      setErrorMsg(err?.message || "Erro ao carregar dados de Insights.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authChecked) {
      loadData(period);
    }
  }, [authChecked, period, loadData]);

  const handleSync = async () => {
    setSyncing(true);
    setSyncNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/insights/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period, force: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.detail || "Falha ao sincronizar YouTube.");
      }
      const msgParts = [`${data.syncedCreatorsCount || 0} playlist(s) atualizadas`];
      if (data.analyticsSynced) {
        msgParts.push(`${data.analyticsVideosCount || 0} vídeos com Analytics OAuth`);
      } else if (data.analyticsMessage) {
        msgParts.push(data.analyticsMessage);
      }
      setSyncNotice(msgParts.join(" • "));
      await loadData(period);
    } catch (err: any) {
      setErrorMsg(err?.message || "Erro na sincronização.");
    } finally {
      setSyncing(false);
    }
  };

  const filteredPlaylists = useMemo<PlaylistOverviewRow[]>(() => {
    const list = overview?.playlists || [];
    const q = searchTerm.trim().toLowerCase();
    return list.filter((p) => {
      if (semaforoFilter === "ALERTA") {
        if (p.semaforo === "VERDE") return false;
      } else if (semaforoFilter !== "ALL" && p.semaforo !== semaforoFilter) {
        return false;
      }
      if (q) {
        const hay = `${p.programa} ${p.criadorNome} ${p.playlistId || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [overview, semaforoFilter, searchTerm]);

  const filteredActions = useMemo<ActionQueueItem[]>(() => {
    const list = actionQueue?.items || [];
    return list.filter((item) => {
      if (tagFilter !== "ALL" && item.tag !== tagFilter) return false;
      if (playlistFilterId !== "ALL" && item.condominoId !== playlistFilterId) return false;
      return true;
    });
  }, [actionQueue, tagFilter, playlistFilterId]);

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center text-on-surface-variant text-sm">
        Verificando sessão...
      </div>
    );
  }

  const kpis = overview?.kpis;

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col md:flex-row">
      <PortalSidebar
        activeKey="gestao-insights"
        userRole="admin"
        userEmail={user?.email}
      />

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full space-y-6">
        {/* Cabeçalho */}
        <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-outline-variant">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-display font-bold text-on-surface tracking-tight">
                Insights do Canal
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-surface-low text-primary border border-outline-variant">
                Gestão
              </span>
              {overview?.oauthStatus && (
                <button
                  type="button"
                  onClick={() => router.push("/gestao-pautas?tab=agentes")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                    overview.oauthStatus.connected
                      ? "bg-success-container text-on-success-container border-success/30"
                      : "bg-warning-container text-on-warning-container border-warning/30 hover:opacity-90"
                  }`}
                  title="Gerenciar conexão OAuth 2.0 na Central de IA"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      overview.oauthStatus.connected ? "bg-success" : "bg-warning"
                    }`}
                  />
                  <span>
                    {overview.oauthStatus.connected
                      ? "YouTube Analytics OAuth Ativo"
                      : "OAuth Pendente (Catálogo Público)"}
                  </span>
                </button>
              )}
            </div>
            <p className="text-sm text-on-surface-variant mt-1">
              Visão comparativa da grade ({period === "30d" ? "30 dias" : period === "180d" ? "180 dias" : "90 dias"} vs. período anterior) e fila automática de ações operacionais.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs text-outline font-mono hidden sm:inline">
              Sync: {formatDateTimePtBr(overview?.lastSyncedAt)}
            </span>

            <select
              aria-label="Período de análise"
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
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-cta hover:bg-cta-hover text-on-cta transition cursor-pointer disabled:opacity-60 shadow-xs"
            >
              <span
                className={`material-symbols-outlined text-[17px] ${syncing ? "animate-spin" : ""}`}
                aria-hidden="true"
              >
                sync
              </span>
              <span>{syncing ? "Sincronizando..." : "Sincronizar"}</span>
            </button>
          </div>
        </header>

        {/* Alertas de Feedback */}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-error-container text-on-error-container border border-error/30 text-xs font-medium flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-xs font-bold hover:underline cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}

        {syncNotice && (
          <div className="p-3.5 rounded-xl bg-success-container text-on-success-container border border-success/30 text-xs font-medium flex items-center justify-between gap-3">
            <span>✓ {syncNotice}</span>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              className="text-xs font-bold hover:underline cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}

        {/* 3 Cards de Resumo (KPIs clicáveis como filtro) */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* KPI 1: Saúde da Grade */}
          <button
            type="button"
            onClick={() => {
              setActiveTab("playlists");
              setSemaforoFilter("ALL");
            }}
            className={`text-left p-5 rounded-xl bg-surface-card border transition cursor-pointer shadow-xs ${
              activeTab === "playlists" && semaforoFilter === "ALL"
                ? "border-primary ring-1 ring-primary/20"
                : "border-outline-variant hover:border-primary/50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                Saúde da Grade ({period})
              </span>
              <span className="material-symbols-outlined text-[20px] text-success" aria-hidden="true">
                verified
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-display font-bold text-on-surface tabular-nums">
                {loading ? "—" : `${kpis?.healthyCount ?? 0} de ${kpis?.totalPlaylists ?? 0}`}
              </span>
              <span className="text-xs text-on-surface-variant">playlists</span>
            </div>
            <p className="text-xs text-on-surface-variant mt-1.5">
              Batendo a meta (≥ 80%) do Checklist de Evolução Cósmica.
            </p>
          </button>

          {/* KPI 2: Alerta de Roteiro */}
          <button
            type="button"
            onClick={() => {
              setActiveTab("playlists");
              setSemaforoFilter("ALERTA");
            }}
            className={`text-left p-5 rounded-xl bg-surface-card border transition cursor-pointer shadow-xs ${
              activeTab === "playlists" && semaforoFilter === "ALERTA"
                ? "border-error ring-1 ring-error/25"
                : "border-outline-variant hover:border-error/50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                Alerta de Roteiro
              </span>
              <span className="material-symbols-outlined text-[20px] text-error" aria-hidden="true">
                warning
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-display font-bold text-error tabular-nums">
                {loading ? "—" : kpis?.scriptAlertCount ?? 0}
              </span>
              <span className="text-xs text-on-surface-variant">
                {(kpis?.scriptAlertCount ?? 0) === 1 ? "programa crítico" : "programas críticos"}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant mt-1.5 flex items-center justify-between">
              <span>Abaixo de 60% no Checklist ou queda &gt; 10%.</span>
              <span className="text-primary font-semibold shrink-0 ml-2">Filtrar →</span>
            </p>
          </button>

          {/* KPI 3: Fila da Produção */}
          <button
            type="button"
            onClick={() => {
              setActiveTab("actions");
              setTagFilter((kpis?.packagingQueueCount ?? 0) > 0 ? "EMBALAGEM" : "ALL");
            }}
            className={`text-left p-5 rounded-xl bg-surface-card border transition cursor-pointer shadow-xs ${
              activeTab === "actions"
                ? "border-accent ring-1 ring-accent/25"
                : "border-outline-variant hover:border-accent/50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                Fila da Produção
              </span>
              <span className="material-symbols-outlined text-[20px] text-accent" aria-hidden="true">
                playlist_add_check
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-display font-bold text-accent tabular-nums">
                {loading ? "—" : kpis?.packagingQueueCount ?? 0}
              </span>
              <span className="text-xs text-on-surface-variant">
                vídeos p/ Capa/SEO ({kpis?.totalActionItems ?? 0} alertas totais)
              </span>
            </div>
            <p className="text-xs text-on-surface-variant mt-1.5 flex items-center justify-between">
              <span>Retenção alta com baixo alcance orgânico.</span>
              <span className="text-primary font-semibold shrink-0 ml-2">Ver fila →</span>
            </p>
          </button>
        </section>

        {/* Navegação por Abas */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab("playlists")}
              className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition cursor-pointer flex items-center gap-2 ${
                activeTab === "playlists"
                  ? "border-primary text-primary"
                  : "border-transparent text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                table_chart
              </span>
              <span>Visão por Playlist</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-surface-low text-on-surface-variant">
                {overview?.playlists.length ?? 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("actions")}
              className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition cursor-pointer flex items-center gap-2 ${
                activeTab === "actions"
                  ? "border-primary text-primary"
                  : "border-transparent text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                bolt
              </span>
              <span>Fila de Ações da Produção</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums bg-secondary-container text-on-secondary-container">
                {actionQueue?.countsByTag.ALL ?? 0}
              </span>
            </button>
          </div>
        </div>

        {/* ================================================================= */}
        {/* ABA 1: VISÃO POR PLAYLIST                                         */}
        {/* ================================================================= */}
        {activeTab === "playlists" && (
          <section className="bg-surface-card border border-outline-variant rounded-xl shadow-xs overflow-hidden">
            <div className="p-4 border-b border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-display font-semibold text-on-surface">
                  Performance Consolidada por Playlist
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Comparativo dos últimos {period} contra a janela imediatamente anterior (cache MySQL).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: "ALL", label: "Todas" },
                    { key: "VERMELHO", label: "Crítico" },
                    { key: "AMARELO", label: "Atenção" },
                    { key: "VERDE", label: "OK" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setSemaforoFilter(f.key)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                      semaforoFilter === f.key
                        ? "bg-primary text-on-primary border-primary"
                        : "bg-surface text-on-surface-variant border-outline-variant hover:bg-surface-low"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}

                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar programa ou criador..."
                  className="px-3 py-1.5 rounded-lg text-xs border border-outline-variant bg-surface w-48"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant bg-surface text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    <th className="py-3 px-4">Programa / Playlist</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-center">Checklist</th>
                    <th className="py-3 px-3 text-right">Retenção Média</th>
                    <th className="py-3 px-3 text-right">Watch Time</th>
                    <th className="py-3 px-3 text-right">Views</th>
                    <th className="py-3 px-3 text-center">Alertas / Log</th>
                    <th className="py-3 px-4 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-on-surface-variant text-xs">
                        Carregando painel consolidado da grade...
                      </td>
                    </tr>
                  ) : filteredPlaylists.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-on-surface-variant text-xs">
                        Nenhuma playlist encontrada com os filtros atuais.
                      </td>
                    </tr>
                  ) : (
                    filteredPlaylists.map((row) => (
                      <tr
                        key={row.condominoId}
                        className="hover:bg-surface-low/60 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-on-surface leading-snug">
                            {row.programa}
                          </div>
                          <div className="text-xs text-on-surface-variant flex items-center gap-2 mt-0.5">
                            <span>{row.criadorNome}</span>
                            {row.videosCount > 0 && (
                              <span className="text-[11px] text-outline font-mono tabular-nums">
                                • {row.videosCount} vídeos
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-3">
                          <SemaforoBadge status={row.semaforo} title={row.semaforoMotivo} />
                        </td>

                        <td className="py-3.5 px-3 text-center font-mono font-bold tabular-nums text-xs">
                          <span className="px-2 py-1 rounded-md bg-surface border border-outline-variant">
                            {row.checklist.passed} / {row.checklist.total}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {row.retentionPct !== null ? (
                            <>
                              <span className="font-semibold text-on-surface">
                                {row.retentionPct.toFixed(1).replace(".", ",")}%
                              </span>
                              <DeltaPill value={row.retentionDeltaPts} isPoints />
                            </>
                          ) : (
                            <span className="text-xs text-outline" title="Aguardando sync OAuth">
                              —
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {row.dataSource === "oauth" ? (
                            <>
                              <span className="font-semibold text-on-surface">
                                {row.watchHours.toLocaleString("pt-BR")}h
                              </span>
                              <DeltaPill value={row.watchHoursDeltaPct} />
                            </>
                          ) : (
                            <span className="text-xs text-outline">—</span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-on-surface">
                            {formatCompactViews(row.views)}
                          </span>
                          <DeltaPill value={row.viewsDeltaPct} />
                        </td>

                        <td className="py-3.5 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
                            <span
                              title="Alertas operacionais ativos nesta playlist"
                              className={`px-2 py-0.5 rounded-full border ${
                                row.actionsCount > 0
                                  ? "bg-accent-container text-on-accent-container border-accent/25 font-semibold"
                                  : "bg-surface text-outline border-outline-variant"
                              }`}
                            >
                              {row.actionsCount}⚡
                            </span>
                            <span
                              title="Intervenções registradas pela gestão"
                              className="px-2 py-0.5 rounded-full bg-surface text-on-surface-variant border border-outline-variant"
                            >
                              {row.interventionsCount} log
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              router.push(`/gestao/insights/${row.condominoId}?period=${period}`)
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface hover:bg-primary hover:text-on-primary text-primary border border-outline-variant transition cursor-pointer"
                          >
                            <span>Abrir</span>
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                              arrow_forward
                            </span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ================================================================= */}
        {/* ABA 2: FILA DE AÇÕES DA PRODUÇÃO                                  */}
        {/* ================================================================= */}
        {activeTab === "actions" && (
          <section className="space-y-4">
            {/* Barra de Filtros + Legenda Explicativa dos Ícones */}
            <div className="bg-surface-card border border-outline-variant rounded-xl p-4 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTagFilter("ALL")}
                    title="Exibe todos os vídeos que dispararam qualquer regra operacional"
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                      tagFilter === "ALL"
                        ? "bg-primary text-on-primary border-primary"
                        : "bg-surface text-on-surface-variant border-outline-variant hover:bg-surface-low"
                    }`}
                  >
                    Todas ({actionQueue?.countsByTag.ALL ?? 0})
                  </button>

                  {(Object.keys(TAG_META) as ActionTag[]).map((tagKey) => {
                    const meta = TAG_META[tagKey];
                    const count = actionQueue?.countsByTag[tagKey] ?? 0;
                    return (
                      <button
                        key={tagKey}
                        type="button"
                        onClick={() => setTagFilter(tagKey)}
                        title={`${meta.label} (${meta.criterion}): ${meta.description}`}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                          tagFilter === tagKey
                            ? "bg-primary text-on-primary border-primary"
                            : "bg-surface text-on-surface-variant border-outline-variant hover:bg-surface-low"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          {meta.icon}
                        </span>
                        <span>
                          {meta.label} ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>

                <select
                  aria-label="Filtrar por programa"
                  value={playlistFilterId}
                  onChange={(e) => setPlaylistFilterId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-surface border border-outline-variant text-on-surface"
                >
                  <option value="ALL">Todos os programas</option>
                  {(overview?.playlists || []).map((p) => (
                    <option key={p.condominoId} value={p.condominoId}>
                      {p.programa} ({p.criadorNome})
                    </option>
                  ))}
                </select>
              </div>

              {/* Guia Rápido dos Filtros (clicável para filtrar) */}
              <div className="pt-3 border-t border-outline-variant space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                  <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">
                    help
                  </span>
                  <span>Entenda os filtros da fila (cada vídeo é comparado à média da própria playlist)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {(Object.keys(TAG_META) as ActionTag[]).map((tagKey) => {
                    const meta = TAG_META[tagKey];
                    const isSelected = tagFilter === tagKey;
                    const count = actionQueue?.countsByTag[tagKey] ?? 0;
                    return (
                      <button
                        key={tagKey}
                        type="button"
                        onClick={() => setTagFilter(isSelected ? "ALL" : tagKey)}
                        className={`text-left p-3 rounded-xl border transition cursor-pointer space-y-1.5 ${
                          isSelected
                            ? "bg-surface-low border-primary ring-1 ring-primary/20"
                            : "bg-surface border-outline-variant hover:border-primary/40"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${meta.pillClass}`}
                          >
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                              {meta.icon}
                            </span>
                            <span>{meta.label}</span>
                          </span>
                          <span className="text-[11px] font-mono font-bold tabular-nums text-on-surface-variant">
                            {count}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-on-surface leading-snug">
                          {meta.criterion}
                        </div>
                        <p className="text-[11px] text-on-surface-variant leading-relaxed">
                          {meta.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Lista da Fila */}
            {loading ? (
              <div className="bg-surface-card border border-outline-variant rounded-xl p-10 text-center text-xs text-on-surface-variant">
                Calculando fila operacional da produção...
              </div>
            ) : filteredActions.length === 0 ? (
              <div className="bg-surface-card border border-outline-variant rounded-xl p-10 text-center space-y-2">
                <span className="material-symbols-outlined text-[32px] text-outline" aria-hidden="true">
                  check_circle
                </span>
                <p className="text-sm font-semibold text-on-surface">
                  Nenhum alerta operacional encontrado para este filtro
                </p>
                <p className="text-xs text-on-surface-variant max-w-md mx-auto">
                  {overview?.oauthStatus.connected
                    ? "As regras comparam cada episódio com a média da sua própria playlist. Clique em Sincronizar para atualizar os snapshots mais recentes."
                    : "Conecte o YouTube Analytics OAuth 2.0 na Central de IA e clique em Sincronizar para habilitar os alertas de Retenção, Embalagem, Shorts e Conversão."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredActions.map((item) => {
                  const meta = TAG_META[item.tag];
                  return (
                    <div
                      key={item.id}
                      className="bg-surface-card border border-outline-variant rounded-xl p-4 flex flex-col lg:flex-row items-start lg:items-center gap-4 shadow-xs hover:border-primary/40 transition"
                    >
                      <a
                        href={`https://www.youtube.com/watch?v=${item.videoId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="relative w-full sm:w-40 aspect-video rounded-lg overflow-hidden bg-surface-container border border-outline-variant shrink-0 group"
                      >
                        <img
                          src={item.thumbnailUrl}
                          alt={item.videoTitle}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                        />
                        {item.isShort && (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-bold">
                            SHORT
                          </span>
                        )}
                      </a>

                      <div className="flex-1 min-w-0 space-y-1.5 w-full">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.pillClass}`}
                          >
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                              {meta.icon}
                            </span>
                            <span>{meta.label}</span>
                          </span>

                          <span className="text-xs font-semibold text-on-surface">
                            {item.programa}
                          </span>
                          <span className="text-xs text-outline">• {item.criadorNome}</span>
                        </div>

                        <h3 className="text-sm font-semibold text-on-surface leading-snug">
                          {item.videoTitle}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="font-mono font-semibold text-on-surface tabular-nums">
                            {item.metricBadge}
                          </span>
                          <span className="text-outline">({item.playlistBenchmark})</span>
                        </div>

                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          <strong className="text-accent">Ação sugerida:</strong>{" "}
                          {item.suggestedAction}
                        </p>
                      </div>

                      <div className="flex flex-wrap lg:flex-col items-stretch gap-2 shrink-0 w-full lg:w-auto">
                        <button
                          type="button"
                          onClick={() =>
                            router.push(
                              `/gestao/insights/${item.condominoId}?period=${period}&tab=acoes&videoId=${item.videoId}`
                            )
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-cta hover:bg-cta-hover text-on-cta transition cursor-pointer text-center"
                        >
                          Abrir Programa &amp; Log
                        </button>
                        <button
                          type="button"
                          onClick={() => router.push(item.targetToolHref)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface hover:bg-surface-low text-primary border border-outline-variant transition cursor-pointer text-center"
                        >
                          {item.targetToolLabel} ↗
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
