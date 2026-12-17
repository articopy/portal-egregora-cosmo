"use client";

import React, { useMemo, useState } from "react";
import {
  extractCandidateTitles,
  lintTitleAndThumb,
  TitleLintResult,
} from "@/lib/youtube-tools";

interface TitlesAuditPanelProps {
  titlesText: string;
  thumbText: string;
  selectedTitle: string;
  onSelectTitle: (title: string) => void;
}

/**
 * Painel compacto de Auditoria Título × Capa (portagem PT-BR de title.py / yt-package).
 * Roda 100% no cliente em tempo real, sem consumir tokens de IA.
 */
export function TitlesAuditPanel({
  titlesText,
  thumbText,
  selectedTitle,
  onSelectTitle,
}: TitlesAuditPanelProps) {
  const [expanded, setExpanded] = useState<boolean>(true);

  const audited = useMemo<TitleLintResult[]>(() => {
    const candidates = extractCandidateTitles(titlesText);
    return candidates
      .map((t) => lintTitleAndThumb(t, thumbText))
      .sort((a, b) => b.score - a.score);
  }, [titlesText, thumbText]);

  if (audited.length === 0) return null;

  const best = audited[0];
  const hasAnyDuplicate = audited.some((r) => r.sharedWords.length > 0);

  return (
    <div
      className="mt-3 rounded-xl border p-3 text-xs"
      style={{
        background: "var(--bg-input)",
        borderColor: hasAnyDuplicate
          ? "rgba(239, 68, 68, 0.45)"
          : "var(--border-color)",
        color: "var(--text-primary)",
      }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="font-bold uppercase tracking-wider text-[11px]">
            🔍 Auditoria Título × Capa (Pré-Nano Banana)
          </span>
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-bold"
            style={{
              background:
                best.score >= 78
                  ? "rgba(21, 128, 61, 0.14)"
                  : best.score >= 58
                    ? "rgba(226, 176, 66, 0.18)"
                    : "rgba(239, 68, 68, 0.15)",
              color:
                best.score >= 78
                  ? "#15803d"
                  : best.score >= 58
                    ? "#b45309"
                    : "#dc2626",
            }}
          >
            Melhor: {best.score}/100 ({best.band})
          </span>
          {thumbText.trim() && (
            <span
              className="text-[10px] px-2 py-0.5 rounded border"
              style={{
                borderColor: "var(--border-color)",
                color: "var(--text-secondary)",
              }}
            >
              Capa atual: &ldquo;{thumbText.trim().slice(0, 32)}&rdquo;
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-[11px] font-semibold underline cursor-pointer"
          style={{ color: "var(--accent-purple)" }}
        >
          {expanded ? "Recolher" : `Ver ${audited.length} opções`}
        </button>
      </div>

      {expanded && (
        <div className="mt-2.5 flex flex-col gap-2">
          {audited.map((item, idx) => {
            const isSelected = selectedTitle === item.title;
            const scoreColor =
              item.score >= 78
                ? "#15803d"
                : item.score >= 58
                  ? "#b45309"
                  : "#dc2626";
            const dupIssue = item.issues.find((i) => i.kind === "duplicate");
            const actionableIssues = item.issues.filter(
              (i) => i.kind !== "mobile_cut"
            );

            return (
              <div
                key={`${idx}-${item.title}`}
                className="rounded-lg border p-2.5 transition"
                style={{
                  background: "var(--bg-card)",
                  borderColor: isSelected
                    ? "var(--accent-purple)"
                    : dupIssue
                      ? "rgba(239, 68, 68, 0.45)"
                      : "var(--border-color)",
                }}
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[12px] leading-snug">
                      {item.title}
                    </div>
                    <div
                      className="mt-1 flex flex-wrap items-center gap-2 text-[10px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <span>{item.chars} chars</span>
                      <span>•</span>
                      <span>
                        📱 Mobile (40c):{" "}
                        <strong style={{ color: "var(--text-primary)" }}>
                          &ldquo;{item.mobilePreview}&rdquo;
                        </strong>
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className="px-2 py-0.5 rounded font-bold text-[10px]"
                      style={{
                        background: "var(--bg-input)",
                        color: scoreColor,
                        border: `1px solid ${scoreColor}40`,
                      }}
                    >
                      {item.score}/100
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectTitle(item.title)}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer"
                      style={{
                        background: isSelected
                          ? "var(--accent-purple)"
                          : "transparent",
                        color: isSelected ? "#ffffff" : "var(--text-secondary)",
                        borderColor: isSelected
                          ? "var(--accent-purple)"
                          : "var(--border-color)",
                      }}
                      title="Usar este título como referência para o Teste SEO e validação da capa"
                    >
                      {isSelected ? "✓ Principal" : "Usar como Principal"}
                    </button>
                  </div>
                </div>

                {actionableIssues.length > 0 && (
                  <div className="mt-1.5 flex flex-col gap-0.5">
                    {actionableIssues.slice(0, 3).map((iss, i) => (
                      <div
                        key={i}
                        className="text-[10px] leading-snug"
                        style={{
                          color:
                            iss.severity === "error"
                              ? "#dc2626"
                              : iss.severity === "warning"
                                ? "#b45309"
                                : "var(--text-muted)",
                        }}
                      >
                        {iss.severity === "error"
                          ? "⛔"
                          : iss.severity === "warning"
                            ? "⚠️"
                            : "ℹ️"}{" "}
                        {iss.message}
                      </div>
                    ))}
                  </div>
                )}

                {actionableIssues.length === 0 && (
                  <div
                    className="mt-1 text-[10px] font-medium"
                    style={{ color: "#15803d" }}
                  >
                    ✅ Ótima sinergia: dentro do limite de caracteres e sem palavras repetidas com a capa.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface ThumbInlineLintProps {
  thumbText: string;
  referenceTitle: string;
}

/**
 * Linha compacta de validação exibida logo abaixo do campo `Thumbnail title` no Nano Banana.
 */
export function ThumbInlineLint({
  thumbText,
  referenceTitle,
}: ThumbInlineLintProps) {
  const result = useMemo(
    () => lintTitleAndThumb(referenceTitle || "Título de referência", thumbText),
    [referenceTitle, thumbText]
  );

  if (!thumbText.trim()) return null;

  const hasDuplicate = Boolean(referenceTitle.trim()) && result.sharedWords.length > 0;
  const tooManyWords = result.thumbWordCount > 4;

  return (
    <div
      className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] rounded-lg px-2.5 py-1.5 border"
      style={{
        background: hasDuplicate
          ? "rgba(239, 68, 68, 0.08)"
          : tooManyWords
            ? "rgba(226, 176, 66, 0.1)"
            : "rgba(21, 128, 61, 0.08)",
        borderColor: hasDuplicate
          ? "rgba(239, 68, 68, 0.35)"
          : tooManyWords
            ? "rgba(226, 176, 66, 0.4)"
            : "rgba(21, 128, 61, 0.3)",
        color: "var(--text-primary)",
      }}
    >
      <span
        className="font-semibold"
        style={{ color: tooManyWords ? "#b45309" : "#15803d" }}
      >
        {tooManyWords ? "⚠️" : "✅"} {result.thumbWordCount} palavra
        {result.thumbWordCount === 1 ? "" : "s"} (ideal: 2–4)
      </span>

      {referenceTitle.trim() && (
        <>
          <span style={{ color: "var(--text-muted)" }}>•</span>
          {hasDuplicate ? (
            <span className="font-semibold" style={{ color: "#dc2626" }}>
              ⛔ Repete palavra(s) do título ({result.sharedWords.join(", ")}) — troque para provocar curiosidade
            </span>
          ) : (
            <span className="font-medium" style={{ color: "#15803d" }}>
              ✅ Sinergia ok: não repete palavras do título principal
            </span>
          )}
        </>
      )}
    </div>
  );
}
