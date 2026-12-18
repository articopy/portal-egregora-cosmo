"use client";

import React from "react";

export interface CosmicChecklistItemView {
  id: string;
  metric: string;
  valueLabel: string;
  severity: "ok" | "warning" | "critical";
  diagnosis: string;
  action: string;
}

export interface CosmicChecklistViewData {
  healthStatus: "Excelente" | "Ajuste Necessário" | "Atenção Crítica";
  hasOAuthMetrics: boolean;
  score?: {
    passed: number;
    total: number;
    pct: number;
  };
  summary?: {
    totalWatchHours: number;
    avgRetentionPct: number | null;
    avgRetention30sPct: number | null;
    avgCtrPct?: number | null;
    subscribersGained: number;
    analyzedVideos: number;
  };
  checklist: CosmicChecklistItemView[];
}

interface CosmicChecklistCardProps {
  cosmicChecklist?: CosmicChecklistViewData | null;
  periodLabel?: string;
  readOnly?: boolean;
}

export function CosmicChecklistCard({
  cosmicChecklist,
  periodLabel = "90 dias",
}: CosmicChecklistCardProps) {
  if (!cosmicChecklist) return null;

  const passed =
    cosmicChecklist.score?.passed ??
    (cosmicChecklist.checklist || []).filter((i) => i.severity === "ok").length;
  const total =
    cosmicChecklist.score?.total ?? Math.max(1, (cosmicChecklist.checklist || []).length);

  return (
    <div className="bg-surface-card border border-outline-variant p-6 rounded-xl space-y-5 shadow-xs">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-outline-variant pb-4">
        <div>
          <h4 className="text-sm font-display font-semibold uppercase tracking-wider text-accent flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              auto_awesome
            </span>
            <span>Checklist de Evolução Cósmica (Retenção &amp; Watch Time)</span>
          </h4>
          <p className="text-xs text-on-surface-variant mt-0.5">
            {cosmicChecklist.hasOAuthMetrics
              ? `Diagnóstico automático com métricas privadas do YouTube Analytics (${periodLabel}).`
              : "Diagnóstico baseado no catálogo sincronizado (aguardando ativação do YouTube Analytics OAuth pela gestão)."}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold tabular-nums bg-surface-low text-on-surface border border-outline-variant">
            {passed} / {total} critérios
          </span>
          <span
            className={`px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wide border ${
              cosmicChecklist.healthStatus === "Excelente"
                ? "bg-success-container text-on-success-container border-success/30"
                : cosmicChecklist.healthStatus === "Atenção Crítica"
                ? "bg-error-container text-on-error-container border-error/30"
                : "bg-warning-container text-on-warning-container border-warning/30"
            }`}
          >
            Saúde: {cosmicChecklist.healthStatus}
          </span>
        </div>
      </div>

      {cosmicChecklist.hasOAuthMetrics && cosmicChecklist.summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-surface border border-outline-variant rounded-xl p-3.5">
            <div className="text-[10px] text-on-surface-variant uppercase font-semibold">
              Watch Time
            </div>
            <div className="text-lg font-bold text-accent font-mono tabular-nums mt-0.5">
              {cosmicChecklist.summary.totalWatchHours.toLocaleString("pt-BR")}h
            </div>
            <div className="text-[11px] text-outline tabular-nums">
              {cosmicChecklist.summary.analyzedVideos} vídeos analisados
            </div>
          </div>

          <div className="bg-surface border border-outline-variant rounded-xl p-3.5">
            <div className="text-[10px] text-on-surface-variant uppercase font-semibold">
              Retenção Média
            </div>
            <div className="text-lg font-bold text-on-surface font-mono tabular-nums mt-0.5">
              {cosmicChecklist.summary.avgRetentionPct !== null
                ? `${cosmicChecklist.summary.avgRetentionPct}%`
                : "—"}
            </div>
            <div className="text-[11px] text-outline">Meta ideal: ≥ 45%</div>
          </div>

          <div className="bg-surface border border-outline-variant rounded-xl p-3.5">
            <div className="text-[10px] text-on-surface-variant uppercase font-semibold">
              Retenção 30s
            </div>
            <div className="text-lg font-bold text-primary font-mono tabular-nums mt-0.5">
              {cosmicChecklist.summary.avgRetention30sPct !== null
                ? `${cosmicChecklist.summary.avgRetention30sPct}%`
                : "—"}
            </div>
            <div className="text-[11px] text-outline">Meta gancho 3A: ≥ 60%</div>
          </div>

          <div className="bg-surface border border-outline-variant rounded-xl p-3.5">
            <div className="text-[10px] text-on-surface-variant uppercase font-semibold">
              Novos Inscritos
            </div>
            <div className="text-lg font-bold text-success font-mono tabular-nums mt-0.5">
              +{(cosmicChecklist.summary.subscribersGained || 0).toLocaleString("pt-BR")}
            </div>
            <div className="text-[11px] text-outline">Convertidos pelos episódios</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {(cosmicChecklist.checklist || []).map((item) => (
          <div
            key={item.id}
            className={`p-4 rounded-xl border space-y-2 bg-surface ${
              item.severity === "ok"
                ? "border-success/35"
                : item.severity === "critical"
                ? "border-error/40"
                : "border-warning/40"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-on-surface">{item.metric}</span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold font-mono tabular-nums shrink-0 ${
                  item.severity === "ok"
                    ? "bg-success-container text-on-success-container"
                    : item.severity === "critical"
                    ? "bg-error-container text-on-error-container"
                    : "bg-warning-container text-on-warning-container"
                }`}
              >
                {item.valueLabel}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">{item.diagnosis}</p>
            <div className="text-xs text-accent font-medium pt-2 border-t border-outline-variant/80 flex items-start gap-1.5">
              <span className="material-symbols-outlined text-[15px] shrink-0 mt-0.5" aria-hidden="true">
                lightbulb
              </span>
              <span>{item.action}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
