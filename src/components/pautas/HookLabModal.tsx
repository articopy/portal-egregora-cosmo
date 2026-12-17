"use client";

import React, { useMemo, useState } from "react";
import { evaluateHook, HookPropertyKey, HookScoreResult } from "@/lib/youtube-tools";

const PROP_ORDER: Array<{ key: HookPropertyKey; label: string }> = [
  { key: "especificidade", label: "Especificidade" },
  { key: "enderecamento", label: "Endereçamento" },
  { key: "tensao", label: "Tensão / Valor" },
  { key: "curiosidade", label: "Curiosidade" },
  { key: "brevidade", label: "Brevidade" },
];

export function HookScoreBadge({
  hook,
  compact = false,
}: {
  hook?: string | null;
  compact?: boolean;
}) {
  const score = useMemo(() => (hook && hook.trim() ? evaluateHook(hook) : null), [hook]);
  if (!score) return null;

  const badgeStyle =
    score.band === "FORTE"
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
      : score.band === "AJUSTÁVEL"
        ? "bg-[#E2B042]/15 text-amber-800 dark:text-[#E2B042] border-[#E2B042]/40"
        : "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35";

  const tooltip = `Termômetro de Gancho: ${score.verdict}/100 (${score.band}) • Fórmula: ${score.formulaName} • Ponto mais fraco: ${score.weakestLabel} — ${score.fixTip}`;

  return (
    <span
      title={tooltip}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${badgeStyle}`}
    >
      <span>🎯</span>
      <span>{score.verdict}/100</span>
      {!compact && <span>• {score.band}</span>}
    </span>
  );
}

interface ScoredVariantResponse {
  formula_suggested: string;
  hook_text: string;
  rationale: string;
  evaluation: HookScoreResult;
}

interface HookLabModalProps {
  pautaId: string;
  pautaTitle: string;
  currentHook: string;
  apiUrl: string;
  onApplyHook: (newHook: string) => Promise<void> | void;
  onClose: () => void;
}

/**
 * Modal do Laboratório de Ganchos (portagem PT-BR de hookscore.py + 21 fórmulas).
 * Compartilhado entre /gestao-pautas (Admin) e /creator/roteiros (Criador).
 */
export function HookLabModal({
  pautaTitle,
  currentHook,
  apiUrl,
  onApplyHook,
  onClose,
}: HookLabModalProps) {
  const [draftHook, setDraftHook] = useState(currentHook || "");
  const [loading, setLoading] = useState(false);
  const [applyingText, setApplyingText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [variants, setVariants] = useState<ScoredVariantResponse[]>([]);

  const liveEval = useMemo(() => evaluateHook(draftHook), [draftHook]);

  const handleGenerateVariants = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentHook: draftHook }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao gerar variações de gancho.");
      setVariants(Array.isArray(data.variants) ? data.variants : []);
    } catch (err: any) {
      setErrorMsg(err.message || "Erro ao consultar o Laboratório de Ganchos.");
    } finally {
      setLoading(false);
    }
  };

  const handleApply = async (hookText: string) => {
    setApplyingText(hookText);
    setErrorMsg(null);
    try {
      await onApplyHook(hookText);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "Erro ao aplicar gancho.");
    } finally {
      setApplyingText(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
      <div className="bg-surface-card dark:bg-[#1A1D29] border border-[#E2B042]/45 rounded-2xl max-w-2xl w-full p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-outline-variant dark:border-gray-800 pb-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-amber-800 dark:text-[#E2B042]">
              🎯 Laboratório de Ganchos (21 Fórmulas)
            </h3>
            <p className="text-[11px] text-on-surface-variant dark:text-gray-400 truncate mt-0.5">
              Pauta: <strong className="text-on-surface dark:text-white">{pautaTitle}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white text-sm px-2 py-1 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Editor ao vivo do gancho atual + 5 propriedades */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="text-[11px] font-semibold text-on-surface-variant dark:text-gray-300">
              Gancho Atual (edite para testar a nota em tempo real)
            </label>
            <HookScoreBadge hook={draftHook} />
          </div>

          <textarea
            rows={2}
            value={draftHook}
            onChange={(e) => setDraftHook(e.target.value)}
            placeholder="Escreva a frase de abertura dos primeiros 10 segundos..."
            className="w-full bg-surface-low dark:bg-[#111622] border border-outline-variant dark:border-gray-700 text-on-surface dark:text-white text-xs rounded-xl px-3 py-2.5"
          />

          {draftHook.trim() && (
            <div className="bg-surface-low dark:bg-[#111622] border border-outline-variant dark:border-gray-800 rounded-xl p-3 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                {PROP_ORDER.map(({ key, label }) => {
                  const val = liveEval.properties[key];
                  const barColor =
                    val >= 72
                      ? "bg-emerald-500"
                      : val >= 55
                        ? "bg-[#E2B042]"
                        : "bg-red-500";
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-on-surface-variant dark:text-gray-400 truncate">
                          {label}
                        </span>
                        <span className="font-bold text-on-surface dark:text-white">{val}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-gray-200 dark:bg-gray-800 overflow-hidden">
                        <div className={`h-full ${barColor}`} style={{ width: `${val}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] pt-1 border-t border-outline-variant dark:border-gray-800">
                <span className="text-on-surface-variant dark:text-gray-400">
                  Fórmula detectada:{" "}
                  <strong className="text-on-surface dark:text-gray-200">
                    {liveEval.formulaName}
                  </strong>{" "}
                  ({liveEval.wordCount} palavras)
                </span>
                <span className="text-amber-800 dark:text-[#E2B042]">
                  💡 Ponto mais fraco ({liveEval.weakestLabel}): {liveEval.fixTip}
                </span>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={handleGenerateVariants}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] transition cursor-pointer disabled:opacity-50"
            >
              {loading
                ? "🧠 Gerando 5 variações com 21 fórmulas..."
                : "✨ Gerar 5 Variações (21 Fórmulas)"}
            </button>

            {draftHook.trim() && draftHook.trim() !== (currentHook || "").trim() && (
              <button
                type="button"
                disabled={Boolean(applyingText)}
                onClick={() => handleApply(draftHook.trim())}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-500 transition cursor-pointer disabled:opacity-50"
              >
                {applyingText === draftHook.trim() ? "Salvando..." : "💾 Salvar Gancho Editado"}
              </button>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-600 dark:text-red-300">
            ❌ {errorMsg}
          </div>
        )}

        {/* Lista de 5 variações geradas e ranqueadas */}
        {variants.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant dark:text-gray-400">
              🏆 Variações Ranqueadas (do maior score heurístico para o menor)
            </div>

            {variants.map((v, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-outline-variant dark:border-gray-700/80 bg-surface-low dark:bg-[#111622] p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30">
                      #{idx + 1} • {v.formula_suggested}
                    </span>
                    <HookScoreBadge hook={v.hook_text} />
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(applyingText)}
                    onClick={() => handleApply(v.hook_text)}
                    className="px-3 py-1 rounded-lg text-[11px] font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-50"
                  >
                    {applyingText === v.hook_text ? "Aplicando..." : "✓ Aplicar este gancho"}
                  </button>
                </div>

                <p className="text-xs font-medium text-on-surface dark:text-white leading-relaxed">
                  &ldquo;{v.hook_text}&rdquo;
                </p>

                <p className="text-[11px] text-on-surface-variant dark:text-gray-400">
                  💡 {v.rationale}
                </p>
              </div>
            ))}
          </div>
        )}

        <p className="text-[10px] text-on-surface-variant dark:text-gray-500 pt-1">
          Nota: o termômetro é uma heurística editorial para detectar aberturas fracas antes da gravação — use-o como apoio à sua voz natural.
        </p>
      </div>
    </div>
  );
}
