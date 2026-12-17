"use client";

import React, { useMemo, useState } from "react";

export type DemandaStatusKey =
  | "BRUTOS_DISPONIVEIS"
  | "EM_EDICAO"
  | "AJUSTES_REVISAO"
  | "PRONTO_PUBLICACAO"
  | "PUBLICADO";

export interface DemandaMonthItem {
  id: string;
  mes_competencia: string;
  status: DemandaStatusKey;
}

export interface MonthDemandStats {
  competencia: string;
  total: number;
  brutos: number;
  emEdicao: number;
  revisao: number;
  prontos: number;
  publicados: number;
}

const MONTH_NAMES_SHORT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MONTH_NAMES_FULL = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

export function getCurrentCompetenciaStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftCompetenciaStr(comp: string, deltaMonths: number): string {
  const [yStr, mStr] = comp.split("-");
  const y = parseInt(yStr || "2026", 10);
  const m = parseInt(mStr || "1", 10);
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function buildEditoresMonthRibbon(centerComp: string): string[] {
  const months: string[] = [];
  for (let offset = -1; offset <= 4; offset++) {
    months.push(shiftCompetenciaStr(centerComp, offset));
  }
  return months;
}

export function formatEditoresMonthLabel(comp: string, full = false): string {
  const [y, m] = comp.split("-");
  const idx = parseInt(m || "1", 10) - 1;
  const arr = full ? MONTH_NAMES_FULL : MONTH_NAMES_SHORT;
  return `${arr[idx] || m}/${full ? y : y?.slice(-2)}`;
}

interface EditoresQuickMonthBarProps {
  mesCompetencia: string;
  onSelectMonth: (comp: string) => void;
}

/**
 * Barra compacta na linha de abas (mesmo padrão da Gestão de Pautas):
 * 4 pílulas rápidas de mês + seletor <input type="month">.
 */
export function EditoresQuickMonthBar({
  mesCompetencia,
  onSelectMonth,
}: EditoresQuickMonthBarProps) {
  const quickMonths = useMemo(
    () => buildEditoresMonthRibbon(mesCompetencia).slice(0, 4),
    [mesCompetencia]
  );

  return (
    <div className="flex flex-wrap items-center gap-2 py-2 shrink-0">
      <div className="inline-flex items-center gap-1 bg-surface-low border border-outline-variant rounded-lg p-1">
        {quickMonths.map((mComp) => {
          const isActive = mComp === mesCompetencia;
          return (
            <button
              key={mComp}
              type="button"
              onClick={() => onSelectMonth(mComp)}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors duration-150 cursor-pointer ${
                isActive
                  ? "bg-primary text-on-primary font-semibold shadow-2xs"
                  : "text-on-surface-variant hover:bg-surface-card hover:text-on-surface"
              }`}
            >
              {formatEditoresMonthLabel(mComp)}
            </button>
          );
        })}
      </div>
      <input
        type="month"
        value={mesCompetencia}
        onChange={(e) => {
          if (e.target.value) onSelectMonth(e.target.value);
        }}
        className="bg-surface-card border border-outline-variant text-on-surface text-xs rounded-lg px-2.5 py-1.5 font-medium focus:outline-none focus:border-[#E2B042]"
      />
    </div>
  );
}

interface EditoresMonthCalendarProps {
  demandas: DemandaMonthItem[];
  mesCompetencia: string;
  filtrarPorMes: boolean;
  showAllMonthsToggle?: boolean;
  onSelectMonth: (comp: string) => void;
  onToggleAllMonths?: () => void;
}

/**
 * Faixa de Calendário Mensal (mesmo layout da Gestão de Pautas) com:
 * - 6 seletores de mês navegáveis
 * - Somatório total de pautas/demandas em cada mês
 * - Resumo visual dos respectivos status da esteira de edição
 */
export function EditoresMonthCalendar({
  demandas,
  mesCompetencia,
  filtrarPorMes,
  showAllMonthsToggle = true,
  onSelectMonth,
  onToggleAllMonths,
}: EditoresMonthCalendarProps) {
  const [windowAnchor, setWindowAnchor] = useState<string>(mesCompetencia);

  const monthRibbon = useMemo(() => {
    const base = buildEditoresMonthRibbon(windowAnchor);
    // Se o usuário selecionou um mês fora da janela atual via input[type="month"], recentraliza
    if (!base.includes(mesCompetencia)) {
      return buildEditoresMonthRibbon(mesCompetencia);
    }
    return base;
  }, [windowAnchor, mesCompetencia]);

  const statsByMonth = useMemo(() => {
    const map = new Map<string, MonthDemandStats>();
    for (const d of demandas) {
      const key = (d.mes_competencia || "").trim();
      if (!key) continue;
      let cur = map.get(key);
      if (!cur) {
        cur = {
          competencia: key,
          total: 0,
          brutos: 0,
          emEdicao: 0,
          revisao: 0,
          prontos: 0,
          publicados: 0,
        };
        map.set(key, cur);
      }
      cur.total++;
      switch (d.status) {
        case "BRUTOS_DISPONIVEIS":
          cur.brutos++;
          break;
        case "EM_EDICAO":
          cur.emEdicao++;
          break;
        case "AJUSTES_REVISAO":
          cur.revisao++;
          break;
        case "PRONTO_PUBLICACAO":
          cur.prontos++;
          break;
        case "PUBLICADO":
          cur.publicados++;
          break;
      }
    }
    return map;
  }, [demandas]);

  return (
    <section className="bg-surface-card border border-outline-variant rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-amber-800 dark:text-[#E2B042] flex items-center gap-1.5">
            <span>📆</span>
            <span>Calendário de Pós-Produção — Competências</span>
          </span>
          <span className="text-[11px] text-on-surface-variant">
            Selecione um mês para ver o somatório de pautas e o status da esteira
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Legenda dos 5 Status */}
          <div className="hidden lg:flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/25 font-semibold">
              📦 Brutos
            </span>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/30 font-semibold">
              ✂️ Edição
            </span>
            <span className="px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/25 font-semibold">
              🔄 Revisão
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-semibold">
              ✨ Prontos
            </span>
            <span className="px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25 font-semibold">
              🚀 Pub.
            </span>
          </div>

          {showAllMonthsToggle && onToggleAllMonths && (
            <button
              type="button"
              onClick={onToggleAllMonths}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                !filtrarPorMes
                  ? "bg-[#E2B042] text-slate-950 border-[#D69E2E]"
                  : "bg-surface-low text-on-surface-variant border-outline-variant hover:border-[#E2B042]/60 hover:text-on-surface"
              }`}
            >
              Todos os meses ({demandas.length})
            </button>
          )}

          {/* Navegação da janela de 6 meses */}
          <div className="inline-flex items-center gap-0.5 bg-surface-low border border-outline-variant rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setWindowAnchor((prev) => shiftCompetenciaStr(prev, -3))}
              className="px-2 py-1 text-xs font-bold text-on-surface-variant hover:text-on-surface rounded-md cursor-pointer"
              title="Meses anteriores"
            >
              ←
            </button>
            <button
              type="button"
              onClick={() => {
                const cur = getCurrentCompetenciaStr();
                setWindowAnchor(cur);
                onSelectMonth(cur);
              }}
              className="px-2 py-1 text-[11px] font-semibold text-on-surface-variant hover:text-on-surface rounded-md cursor-pointer"
            >
              Mês Atual
            </button>
            <button
              type="button"
              onClick={() => setWindowAnchor((prev) => shiftCompetenciaStr(prev, 3))}
              className="px-2 py-1 text-xs font-bold text-on-surface-variant hover:text-on-surface rounded-md cursor-pointer"
              title="Próximos meses"
            >
              →
            </button>
          </div>
        </div>
      </div>

      {/* Grade de 6 Meses */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {monthRibbon.map((mComp) => {
          const st = statsByMonth.get(mComp);
          const total = st?.total || 0;
          const isActive = filtrarPorMes && mComp === mesCompetencia;
          const hasDemandas = total > 0;

          return (
            <button
              key={mComp}
              type="button"
              onClick={() => {
                setWindowAnchor(mComp);
                onSelectMonth(mComp);
              }}
              className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                isActive
                  ? "bg-amber-50/70 dark:bg-[#111622] border-[#E2B042] ring-1 ring-[#E2B042]/45 shadow-2xs"
                  : hasDemandas
                    ? "bg-surface-card dark:bg-[#111622]/70 border-emerald-500/35 hover:border-[#E2B042]/60"
                    : "bg-surface-low/60 dark:bg-[#111622]/40 border-dashed border-outline-variant hover:border-outline"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={`text-xs font-bold ${
                    isActive
                      ? "text-amber-800 dark:text-[#E2B042]"
                      : "text-on-surface"
                  }`}
                >
                  {formatEditoresMonthLabel(mComp)}
                </span>

                {hasDemandas ? (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-bold whitespace-nowrap">
                    {total} {total === 1 ? "pauta" : "pautas"}
                  </span>
                ) : (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-surface-low text-on-surface-variant border border-outline-variant font-semibold uppercase">
                    Vazio
                  </span>
                )}
              </div>

              {/* Status respectivos das demandas do mês */}
              <div className="mt-2 min-h-[20px]">
                {hasDemandas && st ? (
                  <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold">
                    {st.brutos > 0 && (
                      <span
                        title={`${st.brutos} com Brutos Liberados`}
                        className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300"
                      >
                        📦 {st.brutos}
                      </span>
                    )}
                    {st.emEdicao > 0 && (
                      <span
                        title={`${st.emEdicao} Em Edição`}
                        className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300"
                      >
                        ✂️ {st.emEdicao}
                      </span>
                    )}
                    {st.revisao > 0 && (
                      <span
                        title={`${st.revisao} em Ajustes / Revisão`}
                        className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300"
                      >
                        🔄 {st.revisao}
                      </span>
                    )}
                    {st.prontos > 0 && (
                      <span
                        title={`${st.prontos} Pronto(s) p/ Publicação`}
                        className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      >
                        ✨ {st.prontos}
                      </span>
                    )}
                    {st.publicados > 0 && (
                      <span
                        title={`${st.publicados} Publicado(s) no YouTube`}
                        className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"
                      >
                        🚀 {st.publicados}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-[10px] text-on-surface-variant">
                    Nenhuma demanda no mês
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
