"use client";

import React, { useCallback, useEffect, useState } from "react";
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

const DISMISSED_STORAGE_KEY = "egregora_video_job_dismissed_v2";
const SEEN_SESSION_KEY = "egregora_video_job_seen_session_v2";
const STORAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

// Estado em memória compartilhado entre remontagens do PortalSidebar ao trocar de tela
let sharedItems: ActiveVideoJobMonitorItem[] = [];
let sharedSummary: VideoJobsMonitorSummary = {
  action_required: 0,
  processing: 0,
  failed: 0,
  total: 0,
};
let sharedPrevStatusMap: Map<string, string> = new Map();
let sharedInitialized = false;

function readTimestampMap(storage: Storage | null, key: string): Record<string, number> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const now = Date.now();
    const cleaned: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const ts = Number(v);
      if (Number.isFinite(ts) && now - ts < STORAGE_TTL_MS) {
        cleaned[k] = ts;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function writeTimestampMap(storage: Storage | null, key: string, map: Record<string, number>) {
  if (!storage) return;
  try {
    const entries = Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 250);
    storage.setItem(key, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // quota ou modo privado
  }
}

function getDismissedMap(): Record<string, number> {
  if (typeof window === "undefined") return {};
  return readTimestampMap(window.localStorage, DISMISSED_STORAGE_KEY);
}

function markAlertDismissed(alertKeys: string[]) {
  if (typeof window === "undefined" || alertKeys.length === 0) return;
  const map = getDismissedMap();
  const now = Date.now();
  for (const k of alertKeys) map[k] = now;
  writeTimestampMap(window.localStorage, DISMISSED_STORAGE_KEY, map);
}

function getSeenSessionMap(): Record<string, number> {
  if (typeof window === "undefined") return {};
  return readTimestampMap(window.sessionStorage, SEEN_SESSION_KEY);
}

function markAlertsSeenInSession(alertKeys: string[]) {
  if (typeof window === "undefined" || alertKeys.length === 0) return;
  const map = getSeenSessionMap();
  const now = Date.now();
  for (const k of alertKeys) map[k] = now;
  writeTimestampMap(window.sessionStorage, SEEN_SESSION_KEY, map);
}

function makeAlertKey(jobId: string, status: string): string {
  if (status === "AWAITING_PLAN_APPROVAL") return `${jobId}:plan`;
  if (status === "AWAITING_REVIEW") return `${jobId}:review`;
  if (status === "FAILED") return `${jobId}:failed`;
  return `${jobId}:${status}`;
}

function buildToastForJob(job: ActiveVideoJobMonitorItem): ToastAlert | null {
  if (job.status === "AWAITING_PLAN_APPROVAL") {
    return {
      key: makeAlertKey(job.id, job.status),
      jobId: job.id,
      demandaId: job.demanda_edicao_id,
      kind: "plan",
      title: "✋ Revisar Cortes, B-Rolls e Letreiros",
      subtitle: `${job.creator_name} • ${job.demanda_titulo}`,
    };
  }
  if (job.status === "AWAITING_REVIEW") {
    return {
      key: makeAlertKey(job.id, job.status),
      jobId: job.id,
      demandaId: job.demanda_edicao_id,
      kind: "review",
      title: "✅ Vídeo editado pronto para aprovação!",
      subtitle: `${job.creator_name} • ${job.demanda_titulo}`,
    };
  }
  if (job.status === "FAILED") {
    return {
      key: makeAlertKey(job.id, job.status),
      jobId: job.id,
      demandaId: job.demanda_edicao_id,
      kind: "failed",
      title: "⚠️ Falha na Edição IA",
      subtitle: `${job.creator_name} • ${job.error_message || job.demanda_titulo}`,
    };
  }
  return null;
}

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
  const [items, setItems] = useState<ActiveVideoJobMonitorItem[]>(() => sharedItems);
  const [summary, setSummary] = useState<VideoJobsMonitorSummary>(() => sharedSummary);
  const [expanded, setExpanded] = useState(false);
  const [toasts, setToasts] = useState<ToastAlert[]>([]);
  const [notifPermission, setNotifPermission] = useState<string>("default");

  useEffect(() => {
    if (sharedSummary.total > 0) {
      onSummaryChange?.(sharedSummary);
    }
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifPermission(Notification.permission);
    }
  }, [onSummaryChange]);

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
        markAlertDismissed([alert.key]);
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

      sharedItems = nextItems;
      sharedSummary = nextSummary;
      setItems(nextItems);
      setSummary(nextSummary);
      onSummaryChange?.(nextSummary);

      const dismissedMap = getDismissedMap();
      const seenSessionMap = getSeenSessionMap();

      // Chaves ainda realmente ativas no servidor (para remover toasts de jobs já aprovados/encerrados)
      const activeAlertKeys = new Set<string>();
      for (const job of nextItems) {
        if (
          job.status === "AWAITING_PLAN_APPROVAL" ||
          job.status === "AWAITING_REVIEW" ||
          job.status === "FAILED"
        ) {
          activeAlertKeys.add(makeAlertKey(job.id, job.status));
        }
      }

      // Detecta apenas alertas genuinamente novos (não dispensados e não exibidos nesta sessão)
      const newAlerts: ToastAlert[] = [];

      for (const job of nextItems) {
        const prevStatus = sharedPrevStatusMap.get(job.id);
        const transitioned = sharedInitialized && prevStatus !== job.status;
        const firstSessionDiscovery =
          !sharedInitialized &&
          (job.status === "AWAITING_PLAN_APPROVAL" || job.status === "AWAITING_REVIEW");

        if (!transitioned && !firstSessionDiscovery) continue;

        const alert = buildToastForJob(job);
        if (!alert) continue;

        // Se o usuário já dispensou/abriu este alerta antes, nunca exibe novamente
        if (dismissedMap[alert.key]) continue;
        // Se já foi exibido nesta sessão e não houve transição real de estado agora, não repete ao trocar de tela
        if (!transitioned && seenSessionMap[alert.key]) continue;

        newAlerts.push(alert);
      }

      const nextMap = new Map<string, string>();
      for (const job of nextItems) nextMap.set(job.id, job.status);
      sharedPrevStatusMap = nextMap;
      sharedInitialized = true;

      if (newAlerts.length > 0) {
        markAlertsSeenInSession(newAlerts.map((a) => a.key));
      }

      setToasts((curr) => {
        // Remove toasts de jobs que já foram aprovados, rejeitados ou dispensados
        const stillValid = curr.filter(
          (t) => activeAlertKeys.has(t.key) && !dismissedMap[t.key]
        );
        if (newAlerts.length === 0) return stillValid;

        const existingKeys = new Set(stillValid.map((c) => c.key));
        const unique = newAlerts.filter((a) => !existingKeys.has(a.key));
        if (unique.length > 0 && document.hidden) {
          unique.forEach(triggerBrowserNotification);
        }
        return [...unique, ...stillValid].slice(0, 3);
      });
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

  const dismissToast = (key: string) => {
    markAlertDismissed([key]);
    setToasts((curr) => curr.filter((x) => x.key !== key));
  };

  const dismissAllToasts = () => {
    markAlertDismissed(toasts.map((t) => t.key));
    setToasts([]);
  };

  const openJobInEditors = (jobId: string, demandaId: string, status?: string) => {
    setExpanded(false);
    const keysToDismiss = toasts.filter((t) => t.jobId === jobId).map((t) => t.key);
    if (status) {
      keysToDismiss.push(makeAlertKey(jobId, status));
    } else {
      keysToDismiss.push(`${jobId}:plan`, `${jobId}:review`, `${jobId}:failed`);
    }
    markAlertDismissed(keysToDismiss);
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

  const pillLabel =
    summary.action_required > 0
      ? `${summary.action_required} ${summary.action_required === 1 ? "edição aguarda você" : "edições aguardam você"}`
      : summary.processing > 0
        ? `${summary.processing} ${summary.processing === 1 ? "edição IA rodando" : "edições IA rodando"}`
        : `${summary.failed} ${summary.failed === 1 ? "falha na edição IA" : "falhas na edição IA"}`;

  const pillIcon =
    summary.action_required > 0 ? "✋" : summary.processing > 0 ? "🤖" : "⚠️";

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none print:hidden">
      {/* Botão para dispensar múltiplos toasts de uma vez */}
      {toasts.length > 1 && (
        <button
          type="button"
          onClick={dismissAllToasts}
          className="pointer-events-auto px-2.5 py-1 rounded-full text-[11px] font-bold bg-[var(--surface-card,#ffffff)] text-[var(--on-surface-variant,#555)] border border-[var(--outline-variant,#d8dae8)] shadow hover:bg-[var(--surface-low,#f3f2fe)] cursor-pointer"
        >
          Dispensar todos ({toasts.length}) ×
        </button>
      )}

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
              onClick={() => dismissToast(t.key)}
              className="w-6 h-6 rounded-md hover:bg-black/10 flex items-center justify-center text-sm font-bold shrink-0 cursor-pointer"
              aria-label="Dispensar alerta"
              title="Dispensar notificação"
            >
              ×
            </button>
          </div>
          <div className="flex items-center gap-2 mt-2.5">
            <button
              type="button"
              onClick={() =>
                openJobInEditors(
                  t.jobId,
                  t.demandaId,
                  t.kind === "plan"
                    ? "AWAITING_PLAN_APPROVAL"
                    : t.kind === "review"
                      ? "AWAITING_REVIEW"
                      : "FAILED"
                )
              }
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
            <button
              type="button"
              onClick={() => dismissToast(t.key)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold opacity-75 hover:opacity-100 hover:bg-black/5 cursor-pointer"
            >
              Dispensar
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
                    className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#0035B9]/10 text-[#0035B9] hover:bg-[#0035B9]/20 cursor-pointer"
                    title="Ativar avisos do navegador quando estiver em outra aba"
                  >
                    🔔 Ativar avisos
                  </button>
                )}
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="w-6 h-6 rounded-md hover:bg-black/10 text-sm font-bold cursor-pointer"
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
                  onClick={() => openJobInEditors(job.id, job.demanda_edicao_id, job.status)}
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
              : summary.processing > 0
                ? "bg-[var(--surface-card,#ffffff)] text-[var(--on-surface,#1a1b23)] border-[var(--outline-variant,#d8dae8)] hover:bg-[var(--surface-low,#f3f2fe)]"
                : "bg-red-50 dark:bg-red-950/80 text-red-800 dark:text-red-200 border-red-300 dark:border-red-700 hover:brightness-95"
          }`}
        >
          <span>{pillIcon}</span>
          <span>{pillLabel}</span>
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
