"use client";

import React from "react";

export interface CreatorPilarItem {
  status: string;
  titulo: string;
  problema: string;
  solucao: string;
  acoes?: string[];
  exemplo?: string;
}

export interface CreatorPilaresMap {
  retencao?: CreatorPilarItem;
  shorts?: CreatorPilarItem;
  [key: string]: CreatorPilarItem | undefined;
}

export interface AcademyRecsData {
  concluidasCount?: number;
  totalAulas?: number;
  output?: {
    mensagem_mentor?: string;
    recomendacoes?: Array<{
      aula_id: string;
      modulo_titulo: string;
      prioridade: string;
      aula_titulo: string;
      motivo_personalizado: string;
    }>;
  };
}

interface CosmicGuidelinesCardProps {
  pilares?: CreatorPilaresMap | null;
  readOnly?: boolean;
  loadingGuidelinesAI?: boolean;
  guidelinesSourceLabel?: string;
  onRefreshGuidelinesAI?: () => void;
  academyRecs?: AcademyRecsData | null;
  loadingAcademyRecs?: boolean;
  onRefreshAcademyRecs?: () => void;
  onOpenAcademy?: () => void;
}

export function CosmicGuidelinesCard({
  pilares,
  readOnly = false,
  loadingGuidelinesAI = false,
  guidelinesSourceLabel,
  onRefreshGuidelinesAI,
  academyRecs,
  loadingAcademyRecs = false,
  onRefreshAcademyRecs,
  onOpenAcademy,
}: CosmicGuidelinesCardProps) {
  const entries = Object.entries(pilares || {}).filter(
    ([key, val]) => (key === "retencao" || key === "shorts") && Boolean(val)
  ) as Array<[string, CreatorPilarItem]>;

  return (
    <div className="bg-surface-card border border-outline-variant p-6 rounded-xl space-y-6 shadow-xs">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-outline-variant pb-4">
        <div>
          <h4 className="text-sm font-display font-semibold uppercase tracking-wider text-accent flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              track_changes
            </span>
            <span>Evolução Cósmica: Diretrizes de Roteiro &amp; Produção</span>
          </h4>
          <p className="text-xs text-on-surface-variant mt-0.5">
            {readOnly
              ? "Feedbacks orientados exclusivamente ao conteúdo roteirizado e gravado pelo criador (sem embalagem/thumbnail)."
              : "Feedbacks orientados exclusivamente ao conteúdo que você roteiriza e grava para maximizar a retenção e alcance."}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {guidelinesSourceLabel && (
            <span className="px-2.5 py-1 bg-surface-low text-on-surface-variant border border-outline-variant rounded-lg text-[10px] font-semibold">
              {guidelinesSourceLabel}
            </span>
          )}
          {readOnly && onRefreshGuidelinesAI ? (
            <button
              type="button"
              disabled={loadingGuidelinesAI}
              onClick={onRefreshGuidelinesAI}
              className="px-3 py-1.5 bg-surface hover:bg-surface-low text-primary border border-outline-variant rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                {loadingGuidelinesAI ? "progress_activity" : "auto_awesome"}
              </span>
              <span>{loadingGuidelinesAI ? "Analisando IA..." : "Atualizar com IA"}</span>
            </button>
          ) : (
            <span className="px-2.5 py-1 bg-accent-container text-on-accent-container border border-accent/25 rounded-lg text-[10px] font-bold uppercase tracking-wider">
              2 Pilares do Criador
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {entries.length === 0 ? (
          <div className="col-span-1 md:col-span-2 text-center py-10 bg-surface rounded-xl border border-outline-variant text-on-surface-variant text-xs italic">
            Não há vídeos disponíveis para feedback.
          </div>
        ) : (
          entries.map(([key, pilar]) => {
            const isRetencao = key === "retencao";
            return (
              <div
                key={key}
                className="bg-surface p-5 rounded-xl border border-outline-variant space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="material-symbols-outlined text-[20px] text-primary shrink-0"
                        aria-hidden="true"
                      >
                        {isRetencao ? "timer" : "smartphone"}
                      </span>
                      <h5 className="text-xs uppercase text-on-surface font-bold tracking-wider">
                        {pilar.titulo}
                      </h5>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 border ${
                        pilar.status === "OK"
                          ? "bg-success-container text-on-success-container border-success/30"
                          : "bg-warning-container text-on-warning-container border-warning/30"
                      }`}
                    >
                      {pilar.status === "OK" ? "✓ Excelente" : "Atenção / Melhorar"}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-outline block">
                      Diagnóstico do Roteiro:
                    </span>
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                      {pilar.problema}
                    </p>
                  </div>
                </div>

                <div className="border-t border-outline-variant pt-3 space-y-3">
                  <div>
                    <div className="text-[10px] text-accent font-bold uppercase tracking-wide mb-1 flex items-center gap-1">
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                        lightbulb
                      </span>
                      <span>Diretriz de Gravação:</span>
                    </div>
                    <p className="text-xs text-on-surface font-medium leading-relaxed">
                      {pilar.solucao}
                    </p>
                  </div>

                  {pilar.acoes && pilar.acoes.length > 0 && (
                    <div>
                      <span className="text-[10px] text-on-surface-variant font-bold uppercase block mb-1">
                        Checklist de Ações Práticas:
                      </span>
                      <ul className="space-y-1.5 pl-1">
                        {pilar.acoes.map((acao, i) => (
                          <li
                            key={i}
                            className="text-xs text-on-surface-variant flex items-start gap-2 leading-relaxed"
                          >
                            <span className="text-accent font-bold shrink-0">▸</span>
                            <span>{acao}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {pilar.exemplo && (
                    <div className="bg-accent-container/60 border border-accent/25 p-3 rounded-lg text-xs space-y-1">
                      <span className="text-[10px] font-bold text-on-accent-container uppercase block">
                        Exemplo Prático Aplicado:
                      </span>
                      <p className="italic text-on-surface text-xs leading-relaxed">
                        &ldquo;{pilar.exemplo}&rdquo;
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Skill 6: Mentor da Academia Cosmo — exibido na Área do Criador (não em modo readOnly quando não fornecido) */}
      {!readOnly && (
        <div className="bg-surface-low border border-outline-variant p-5 rounded-xl space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                  school
                </span>
                <h5 className="text-xs font-bold uppercase tracking-wider text-primary">
                  Mentor Academia Cosmo — Próximas Aulas Recomendadas (IA)
                </h5>
                {academyRecs && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-secondary-container text-on-secondary-container">
                    {academyRecs.concluidasCount}/{academyRecs.totalAulas} concluídas
                  </span>
                )}
              </div>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                {loadingAcademyRecs
                  ? "Analisando seu progresso e performance para selecionar suas próximas aulas prioritárias..."
                  : academyRecs?.output?.mensagem_mentor ||
                    "Assista às aulas práticas e baixe os materiais de apoio na Academia Cosmo Alma TV."}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onRefreshAcademyRecs && (
                <button
                  type="button"
                  disabled={loadingAcademyRecs}
                  onClick={onRefreshAcademyRecs}
                  className="px-3 py-2 bg-surface-card hover:bg-surface text-on-surface border border-outline-variant font-semibold text-xs rounded-lg transition cursor-pointer disabled:opacity-50"
                >
                  {loadingAcademyRecs ? "Analisando..." : "Recalcular"}
                </button>
              )}
              {onOpenAcademy && (
                <button
                  type="button"
                  onClick={onOpenAcademy}
                  className="px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary font-semibold text-xs rounded-lg transition cursor-pointer flex items-center gap-1.5"
                >
                  <span>Abrir Academia</span>
                  <span>→</span>
                </button>
              )}
            </div>
          </div>

          {academyRecs?.output?.recomendacoes && academyRecs.output.recomendacoes.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              {academyRecs.output.recomendacoes.map((rec) => (
                <div
                  key={rec.aula_id}
                  className="bg-surface-card border border-outline-variant rounded-xl p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold text-primary truncate">
                        {rec.modulo_titulo}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-bold shrink-0 ${
                          rec.prioridade === "Essencial"
                            ? "bg-accent-container text-on-accent-container"
                            : "bg-secondary-container text-on-secondary-container"
                        }`}
                      >
                        {rec.prioridade}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-on-surface leading-snug">
                      {rec.aula_titulo}
                    </div>
                    <p className="text-[11px] text-on-surface-variant leading-relaxed">
                      {rec.motivo_personalizado}
                    </p>
                  </div>
                  {onOpenAcademy && (
                    <button
                      type="button"
                      onClick={onOpenAcademy}
                      className="self-start text-[11px] font-bold text-primary hover:underline cursor-pointer"
                    >
                      ▶ Assistir esta aula →
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
