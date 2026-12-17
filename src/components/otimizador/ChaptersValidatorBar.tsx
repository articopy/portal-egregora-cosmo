"use client";

import React, { useMemo } from "react";
import { validateChapters } from "@/lib/youtube-tools";

interface ChaptersValidatorBarProps {
  chaptersText: string;
  hasTimedSource: boolean;
  onInsertIntoDescription: (formattedChapters: string) => void;
}

/**
 * Validador em tempo real das 3 regras obrigatórias do YouTube para Capítulos
 * (portagem de chapters.py / yt-chapters):
 * 1. Começa em 00:00
 * 2. Mínimo de 3 capítulos
 * 3. Cada capítulo tem pelo menos 10 segundos (ordem crescente)
 */
export function ChaptersValidatorBar({
  chaptersText,
  hasTimedSource,
  onInsertIntoDescription,
}: ChaptersValidatorBarProps) {
  const validation = useMemo(
    () => validateChapters(chaptersText),
    [chaptersText]
  );

  if (!chaptersText.trim()) return null;

  return (
    <div
      className="mt-3 rounded-xl border p-3 text-xs"
      style={{
        background: validation.valid
          ? "rgba(21, 128, 61, 0.08)"
          : "rgba(239, 68, 68, 0.08)",
        borderColor: validation.valid
          ? "rgba(21, 128, 61, 0.35)"
          : "rgba(239, 68, 68, 0.4)",
        color: "var(--text-primary)",
      }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className="font-bold text-[11px]"
            style={{ color: validation.valid ? "#15803d" : "#dc2626" }}
          >
            {validation.valid
              ? "✅ Válido para o YouTube Studio"
              : "⛔ Inválido — o YouTube ignorará estes capítulos"}
          </span>
          <span
            className="text-[10px] px-2 py-0.5 rounded border"
            style={{
              borderColor: "var(--border-color)",
              background: "var(--bg-card)",
              color: validation.checks.startsAtZero ? "#15803d" : "#dc2626",
            }}
          >
            {validation.checks.startsAtZero ? "✓" : "✕"} Início 00:00
          </span>
          <span
            className="text-[10px] px-2 py-0.5 rounded border"
            style={{
              borderColor: "var(--border-color)",
              background: "var(--bg-card)",
              color: validation.checks.hasAtLeastThree ? "#15803d" : "#dc2626",
            }}
          >
            {validation.checks.hasAtLeastThree ? "✓" : "✕"}{" "}
            {validation.chapters.length} capítulos (mín. 3)
          </span>
          <span
            className="text-[10px] px-2 py-0.5 rounded border"
            style={{
              borderColor: "var(--border-color)",
              background: "var(--bg-card)",
              color: validation.checks.allMinTenSeconds ? "#15803d" : "#dc2626",
            }}
          >
            {validation.checks.allMinTenSeconds ? "✓" : "✕"} Intervalo ≥ 10s
          </span>
          {!hasTimedSource && (
            <span
              className="text-[10px] px-2 py-0.5 rounded"
              style={{
                background: "rgba(226, 176, 66, 0.18)",
                color: "#b45309",
              }}
            >
              ⏱️ Minutagem estimada (subir .SRT/.VTT dá timecodes exatos)
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onInsertIntoDescription(chaptersText.trim())}
          className="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer"
          style={{
            background: "var(--accent-purple)",
            color: "#ffffff",
          }}
        >
          ➕ Inserir na Descrição
        </button>
      </div>

      {validation.issues.length > 0 && (
        <div className="mt-2 flex flex-col gap-1">
          {validation.issues.map((iss, idx) => (
            <div
              key={idx}
              className="text-[11px]"
              style={{ color: "#dc2626" }}
            >
              • {iss.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
