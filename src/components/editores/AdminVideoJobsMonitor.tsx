"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export interface ActiveVideoJobMonitorItem {
  id: string;
  demanda_edicao_id: string;
  condomino_id: string;
  demanda_titulo: string;
  creator_name: string;
  mode: string;
  format: string;
  status: string;
  progress_pct: number;
  progress_label: string | null;
  error_message: string | null;
  updated_at: string;
}

export interface VideoJobsMonitorSummary {
  action_required: number;
  processing: number;
  failed: number;
  total: number;
}

interface ToastAlert {
  key: string;
  jobId: string;
  demandaId: string;
  kind: "plan" | "review" | "failed";
  title: string;
  subtitle: string;
}

interface AdminVideoJobsMonitorProps {
  onSummaryChange?: (summary: VideoJobsMonitorSummary) => void;
}

const PROCESSING_SET = new Set([
  "QUEUED",
  "DOWNLOADING",
  "TRANSCRIBING",
  "PLANNING",
  "RENDERING",
  "UPLOADING",
]);

function getStatusBadge(status: string): { icon: string; label: string; cls: string } {
  switch (status) {
    case "AWAITING_PLAN_APPROVAL":
      return {
        icon: "✋",
        label: "Revisar Cortes & B-Rolls",
        cls: "bg-[#E2B042]/20 text-[#926B13] dark:text-[#E2B042] border-[#E2B042]/45",
      };
    case "AWAITING_REVIEW":
      return {
        icon: "✅",
        label: "Pronto p/ Aprovar",
        cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35",
      };
    case "FAILED":
      return {
        icon: "⚠️",
        label: "Falhou",
        cls: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35",
      };
    default:
      return {
        icon: "⏳",
        label: "Processando",
        cls: "bg-[#0035B9]/12 text-[#0035B9] dark:text-blue-300 border-[#0035B9]/30",
      };
  }
}

export function AdminVideoJobsMonitor({ onSummaryChange }: AdminVideoJobsMonitorProps) {
  const router = useRouter();
  const [items, setItems] = useState<ActiveVideoJobMonitorItem[]>([]);
  const [summary, setSummary] = useState<VideoJobsMonitorSummary>({
    action_required: 0,
    processing: 0,
    failed: 0,
    total: 0,
  });
  const [expanded, setExpanded] = useState(false);
  const [toasts, setToasts] = useState<ToastAlert[]>([]);
  const [notifPermission, setNotifPermission] = useState<string>("default");

  const prevStatusMapRef = useRef<Map<string, string>>(new Map());
  const initializedRef = useRef(false);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifPermission(Notification.permission);
    }
  }, []);

  const triggerBrowserNotification = useCallback((alert: ToastAlert) => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    try {
      const n = new Notification(alert.title, {
        body: alert.subtitle,
        icon: "/logo.png",
        tag: alert.key,
      });
      n.onclick = () => {
        window.focus();
        window.location.href = `/gestao-editores?openJob=${encodeURIComponent(alert.jobId)}&openDemanda=${encodeURIComponent(alert.demandaId)}`;
      };
    } catch {
      // silencioso
    }
  }, []);

  const fetchActiveJobs = useCallback(async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const res = await fetch("/api/admin/video-jobs?scope=active_monitor", {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      const nextItems: ActiveVideoJobMonitorItem[] = Array.isArray(data.items) ? data.items : [];
      const nextSummary: VideoJobsMonitorSummary = data.summary || {
        action_required: 0,
        processing: 0,
        failed: 0,
        total: nextItems.length,
      };

      setItems(nextItems);
      setSummary(nextSummary);
      onSummaryChange?.(nextSummary);

      // Detecta transições de estado que exigem interação do admin
      const prevMap = prevStatusMapRef.current;
      const newAlerts: ToastAlert[] = [];

      for (const job of nextItems) {
        const prevStatus = prevMap.get(job.id);
        const transitioned = initializedRef.current && prevStatus !== job.status;
        const firstLoadActionNeeded =
          !initializedRef.current &&
          ["AWAITING_PLAN_APPROVAL", "AWAITING_REVIEW"].includes(job.status);

        if (transitioned || firstLoadActionNeeded) {
          if (job.status === "AWAITING_PLAN_APPROVAL") {
            newAlerts.push({
              key: `${job.id}:plan`,
              jobId: job.id,
              demandaId: job.demanda_edicao_id,
              kind: "plan",
              title: "✋ Revisar Cortes, B-Rolls e Letreiros",
              subtitle: `${job.creator_name} • ${job.demanda_titulo}`,
            });
          } else if (job.status === "AWAITING_REVIEW") {
            newAlerts.push({
              key: `${job.id}:review`,
              jobId: job.id,
              demandaId: job.demanda_edicao_id,
              kind: "review",
              title: "✅ Vídeo editado pronto para aprovação!",
              subtitle: `${job.creator_name} • ${job.demanda_titulo}`,
            });
          } else if (transitioned && job.status === "FAILED") {
            newAlerts.push({
              key: `${job.id}:failed`,
              jobId: job.id,
              demandaId: job.demanda_edicao_id,
              kind: "failed",
              title: "⚠️ Falha na Edição IA",
              subtitle: `${job.creator_name} • ${job.error_message || job.demanda_titulo}`,
            });
          }
        }
      }

      const nextMap = new Map<string, string>();
      for (const job of nextItems) nextMap.set(job.id, job.status);
      prevStatusMapRef.current = nextMap;
      initializedRef.current = true;

      if (newAlerts.length > 0) {
        setToasts((curr) => {
          const existingKeys = new Set(curr.map((c) => c.key));
          const unique = newAlerts.filter((a) => !existingKeys.has(a.key));
          if (unique.length > 0 && document.hidden) {
            unique.forEach(triggerBrowserNotification);
          }
          return [...unique, ...curr].slice(0, 4);
        });
      }
    } catch {
      // silencioso no polling global
    }
  }, [onSummaryChange, triggerBrowserNotification]);

  useEffect(() => {
    fetchActiveJobs();
    const timer = setInterval(fetchActiveJobs, 15000);
    const onVis = () => {
      if (!document.hidden) fetchActiveJobs();
    };
    const onManualRefresh = () => {
      fetchActiveJobs();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("egregora:video-jobs-refresh", onManualRefresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("egregora:video-jobs-refresh", onManualRefresh);
    };
  }, [fetchActiveJobs]);

  const openJobInEditors = (jobId: string, demandaId: string) => {
    setExpanded(false);
    setToasts((curr) => curr.filter((t) => t.jobId !== jobId));
    router.push(
      `/gestao-editores?openJob=${encodeURIComponent(jobId)}&openDemanda=${encodeURIComponent(demandaId)}`
    );
  };

  const requestBrowserNotifs = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
    } catch {
      // silencioso
    }
  };

  if (summary.total === 0 && toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none print:hidden">
      {/* Toasts de alerta para etapas que exigem interação do Admin */}
      {toasts.map((t) => (
        <div
          key={t.key}
          className={`pointer-events-auto w-full rounded-2xl border shadow-xl p-3.5 bg-[var(--surface-card,#ffffff)] text-[var(--on-surface,#1a1b23)] animate-in fade-in slide-in-from-bottom-2 ${
            t.kind === "plan"
              ? "border-[#E2B042] ring-2 ring-[#E2B042]/25"
              : t.kind === "review"
                ? "border-emerald-500 ring-2 ring-emerald-500/20"
                : "border-red-500 ring-2 ring-red-500/20"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-extrabold leading-snug">{t.title}</div>
              <div className="text-[11px] opacity-80 mt-0.5 truncate" title={t.subtitle}>
                {t.subtitle}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setToasts((curr) => curr.filter((x) => x.key !== t.key))}
              className="w-6 h-6 rounded-md hover:bg-black/10 flex items-center justify-center text-sm font-bold shrink-0"
              aria-label="Dispensar alerta"
            >
              ×
            </button>
          </div>
          <div className="flex items-center gap-2 mt-2.5">
            <button
              type="button"
              onClick={() => openJobInEditors(t.jobId, t.demandaId)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                t.kind === "plan"
                  ? "bg-[#E2B042] text-[#111622] hover:brightness-95"
                  : t.kind === "review"
                    ? "bg-emerald-600 text-white hover:bg-emerald-700"
                    : "bg-red-600 text-white hover:bg-red-700"
              }`}
            >
              {t.kind === "plan"
                ? "Abrir Storyboard"
                : t.kind === "review"
                  ? "Assistir e Aprovar"
                  : "Ver Detalhe"}
            </button>
          </div>
        </div>
      ))}

      {/* Gaveta expandida da fila em 2º plano */}
      {expanded && items.length > 0 && (
        <div className="pointer-events-auto w-full rounded-2xl border border-[var(--outline-variant,#d8dae8)] bg-[var(--surface-card,#ffffff)] text-[var(--on-surface,#1a1b23)] shadow-2xl overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[var(--surface-low,#f3f2fe)] border-b border-[var(--outline-variant,#d8dae8)] flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold">🤖 Fila de Edição IA (2º Plano)</span>
            <div className="flex items-center gap-1.5">
              {typeof window !== "undefined" &&
                "Notification" in window &&
                notifPermission === "default" && (
                  <button
                    type="button"
                    onClick={requestBrowserNotifs}
                    className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#0035B9]/10 text-[#0035B9] hover:bg-[#0035B9]/20"
                    title="Ativar avisos do navegador quando estiver em outra aba"
                  >
                    🔔 Ativar avisos
                  </button>
                )}
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="w-6 h-6 rounded-md hover:bg-black/10 text-sm font-bold"
              >
                ×
              </button>
            </div>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-[var(--outline-variant,#d8dae8)]">
            {items.map((job) => {
              const badge = getStatusBadge(job.status);
              const isRunning = PROCESSING_SET.has(job.status);
              return (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => openJobInEditors(job.id, job.demanda_edicao_id)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-black/5 transition space-y-1.5 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold truncate">{job.demanda_titulo}</span>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.cls}`}
                    >
                      {badge.icon} {badge.label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] opacity-75">
                    <span className="truncate pr-2">
                      {job.creator_name} • {job.progress_label || job.status}
                    </span>
                    <span className="font-mono font-semibold shrink-0">{job.progress_pct}%</span>
                  </div>
                  {isRunning && (
                    <div className="w-full h-1.5 rounded-full bg-black/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#E2B042] to-[#0035B9] transition-all duration-500"
                        style={{ width: `${Math.max(5, job.progress_pct)}%` }}
                      />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Pílula compacta fixa enquanto houver jobs ativos ou aguardando ação */}
      {summary.total > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className={`pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-full border shadow-lg text-xs font-bold transition cursor-pointer ${
            summary.action_required > 0
              ? "bg-[#E2B042] text-[#111622] border-[#b78921] hover:brightness-95"
              : "bg-[var(--surface-card,#ffffff)] text-[var(--on-surface,#1a1b23)] border-[var(--outline-variant,#d8dae8)] hover:bg-[var(--surface-low,#f3f2fe)]"
          }`}
        >
          <span>{summary.action_required > 0 ? "✋" : "🤖"}</span>
          <span>
            {summary.action_required > 0
              ? `${summary.action_required} ${summary.action_required === 1 ? "edição aguarda você" : "edições aguardam você"}`
              : `${summary.processing} ${summary.processing === 1 ? "edição IA rodando" : "edições IA rodando"}`}
          </span>
          {summary.action_required > 0 && summary.processing > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-black/15 text-[10px]">
              +{summary.processing} rodando
            </span>
          )}
          <span className="opacity-75 text-[10px]">{expanded ? "▼" : "▲"}</span>
        </button>
      )}
    </div>
  );
}
