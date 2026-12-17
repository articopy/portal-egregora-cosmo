"use client";

import React, { useMemo } from "react";
import { checkSeoQueries, inferQueriesFromTags } from "@/lib/youtube-tools";

interface SeoQueryCheckPanelProps {
  title: string;
  description: string;
  tagsText: string;
  targetQueriesText: string;
  onChangeTargetQueriesText: (val: string) => void;
}

/**
 * Teste das 3 Buscas Reais (portagem de `/yt-seo` Query Test).
 * Verifica se as 3 buscas que o vídeo deve vencer aparecem no Título e nas 2 primeiras linhas (âncora GEO).
 */
export function SeoQueryCheckPanel({
  title,
  description,
  tagsText,
  targetQueriesText,
  onChangeTargetQueriesText,
}: SeoQueryCheckPanelProps) {
  const effectiveQueries = useMemo(() => {
    const manual = targetQueriesText
      .split(/[\n,;]+/)
      .map((q) => q.trim())
      .filter((q) => q.length >= 2)
      .slice(0, 3);
    if (manual.length > 0) return manual;
    return inferQueriesFromTags(tagsText);
  }, [targetQueriesText, tagsText]);

  const report = useMemo(
    () =>
      checkSeoQueries({
        title,
        description,
        queries: effectiveQueries,
      }),
    [title, description, effectiveQueries]
  );

  if (!description.trim()) return null;

  return (
    <div
      className="mt-3 rounded-xl border p-3 text-xs"
      style={{
        background: "var(--bg-input)",
        borderColor: "var(--border-color)",
        color: "var(--text-primary)",
      }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <span className="font-bold uppercase tracking-wider text-[11px]">
          🎯 Teste das 3 Buscas Reais (SEO / GEO)
        </span>
        {report.totalCount > 0 && (
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-bold"
            style={{
              background:
                report.passedCount === report.totalCount
                  ? "rgba(21, 128, 61, 0.14)"
                  : "rgba(226, 176, 66, 0.18)",
              color:
                report.passedCount === report.totalCount ? "#15803d" : "#b45309",
            }}
          >
            {report.passedCount}/{report.totalCount} fortes (Título + 2 primeiras linhas)
          </span>
        )}
      </div>

      <input
        type="text"
        value={targetQueriesText}
        onChange={(e) => onChangeTargetQueriesText(e.target.value)}
        placeholder="Digite até 3 buscas separadas por vírgula (ou deixe vazio para inferir das Tags)..."
        className="w-full rounded-lg border px-2.5 py-1.5 text-[11px] mb-2"
        style={{
          background: "var(--bg-card)",
          borderColor: "var(--border-color)",
          color: "var(--text-primary)",
        }}
      />

      {report.queries.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {report.queries.map((q, idx) => (
            <div
              key={`${idx}-${q.query}`}
              className="flex items-center justify-between gap-2 flex-wrap rounded-lg border px-2.5 py-1.5 text-[11px]"
              style={{
                background: "var(--bg-card)",
                borderColor: "var(--border-color)",
              }}
            >
              <span className="font-semibold">&ldquo;{q.query}&rdquo;</span>
              <div className="flex items-center gap-2 text-[10px]">
                <span style={{ color: q.inTitle ? "#15803d" : "#b45309" }}>
                  {q.inTitle ? "✅ No Título" : "⚠️ Fora do Título"}
                </span>
                <span style={{ color: "var(--text-muted)" }}>•</span>
                <span style={{ color: q.inFirstTwoLines ? "#15803d" : "#b45309" }}>
                  {q.inFirstTwoLines
                    ? "✅ Nas 2 primeiras linhas (GEO)"
                    : q.inFullDescription
                      ? "ℹ️ Só no corpo da descrição"
                      : "⛔ Ausente na descrição"}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          Gere as Tags ou preencha 3 termos de busca acima para auditar Título e Ancoragem GEO.
        </p>
      )}
    </div>
  );
}
