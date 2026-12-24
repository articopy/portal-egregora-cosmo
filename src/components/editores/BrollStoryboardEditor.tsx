"use client";

import React, { useState } from "react";
import {
  BrollDisplayMode,
  CalloutStyle,
  VisualInsertionItem,
  VisualInsertionType,
  normalizeDriveFileId,
} from "@/lib/video-assets";

interface DriveImageOption {
  id: string;
  name: string;
  folderLabel?: string;
}

interface BrollStoryboardEditorProps {
  jobId: string;
  durationFinalSec: number;
  insertions: VisualInsertionItem[];
  imageArtifacts: DriveImageOption[];
  onChange: (next: VisualInsertionItem[]) => void;
}

function formatMMSS(sec: number): string {
  const total = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function parseMMSS(raw: string, fallback: number): number {
  const clean = String(raw || "").trim();
  if (/^\d+(\.\d+)?$/.test(clean)) return Math.max(0, Number(clean));
  const parts = clean.split(":").map((p) => Number(p));
  if (parts.length === 2 && parts.every((n) => !Number.isNaN(n))) {
    return Math.max(0, parts[0] * 60 + parts[1]);
  }
  return fallback;
}

const TYPE_META: Record<VisualInsertionType, { icon: string; label: string }> = {
  image_ai_ken_burns: { icon: "🖼️", label: "B-Roll IA (Ken Burns)" },
  support_media: { icon: "📁", label: "Foto / Anexo do Drive" },
  callout_text: { icon: "✨", label: "Letreiro no Vídeo" },
  zoom_emphasis: { icon: "🔎", label: "Zoom de Ênfase" },
};

export function BrollStoryboardEditor({
  jobId,
  durationFinalSec,
  insertions,
  imageArtifacts,
  onChange,
}: BrollStoryboardEditorProps) {
  const [generatingIds, setGeneratingIds] = useState<Set<string>>(new Set());
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const updateItem = (id: string, patch: Partial<VisualInsertionItem>) => {
    onChange(insertions.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const removeItem = (id: string) => {
    onChange(insertions.filter((item) => item.id !== id));
  };

  const handleAddManual = (type: VisualInsertionType) => {
    const lastEnd =
      insertions.length > 0
        ? Math.max(...insertions.map((i) => i.start_sec + i.duration_sec))
        : 5;
    const startSec = Math.min(Math.max(2, Math.round(lastEnd + 4)), Math.max(2, Math.round(durationFinalSec - 4)));
    const newItem: VisualInsertionItem = {
      id: `ins_manual_${Date.now()}`,
      enabled: true,
      anchor_segment_id: null,
      start_sec: startSec,
      duration_sec: type === "callout_text" || type === "zoom_emphasis" ? 3.5 : 4.5,
      spoken_excerpt: "",
      type,
      display_mode: "fullscreen",
      description_pt:
        type === "image_ai_ken_burns"
          ? "Cena cinematográfica calma e acolhedora em tons dourados suaves"
          : type === "zoom_emphasis"
            ? "Zoom leve de ênfase no rosto do apresentador"
            : "",
      visual_prompt_en: "",
      callout_text: type === "callout_text" ? "IDEIA CENTRAL" : "",
      callout_style: "ouro_mistico",
      drive_file_id: "",
      drive_file_name: "",
      broll_asset_filename: "",
      preview_url: "",
      status: type === "callout_text" || type === "zoom_emphasis" ? "ready" : "pending",
    };
    const next = [...insertions, newItem].sort((a, b) => a.start_sec - b.start_sec);
    onChange(next);
  };

  const generateSinglePreview = async (item: VisualInsertionItem): Promise<VisualInsertionItem | null> => {
    setErrorMsg(null);
    setGeneratingIds((prev) => new Set(prev).add(item.id));
    try {
      const res = await fetch(`/api/admin/video-jobs/${encodeURIComponent(jobId)}/brolls/generate`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          insertion_id: item.id,
          description_pt: item.description_pt,
          visual_prompt_en: item.visual_prompt_en,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Falha ao gerar imagem B-Roll.");
      }
      const updated: VisualInsertionItem = {
        ...item,
        broll_asset_filename: data.filename,
        preview_url: `${data.preview_url}?t=${Date.now()}`,
        status: "generated",
      };
      updateItem(item.id, {
        broll_asset_filename: updated.broll_asset_filename,
        preview_url: updated.preview_url,
        status: "generated",
      });
      return updated;
    } catch (err: any) {
      setErrorMsg(err.message || "Erro ao gerar imagem via Nano Banana.");
      updateItem(item.id, { status: "error" });
      return null;
    } finally {
      setGeneratingIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handleGenerateAllPending = async () => {
    const targets = insertions.filter(
      (i) => i.enabled && i.type === "image_ai_ken_burns" && !i.broll_asset_filename
    );
    if (targets.length === 0) return;
    setErrorMsg(null);

    // Gera em sequência controlada (evita timeout e rate limit 429) mantendo o estado sincronizado
    let working = [...insertions];
    for (let idx = 0; idx < targets.length; idx++) {
      const target = targets[idx];
      setBatchProgress(`Gerando imagem ${idx + 1} de ${targets.length}...`);
      setGeneratingIds((prev) => new Set(prev).add(target.id));
      try {
        const res = await fetch(`/api/admin/video-jobs/${encodeURIComponent(jobId)}/brolls/generate`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            insertion_id: target.id,
            description_pt: target.description_pt,
            visual_prompt_en: target.visual_prompt_en,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Falha ao gerar prévia.");
        working = working.map((it) =>
          it.id === target.id
            ? {
                ...it,
                broll_asset_filename: data.filename,
                preview_url: `${data.preview_url}?t=${Date.now()}`,
                status: "generated",
              }
            : it
        );
        onChange(working);
      } catch (err: any) {
        setErrorMsg(`Erro no B-Roll ${formatMMSS(target.start_sec)}: ${err.message}`);
        working = working.map((it) => (it.id === target.id ? { ...it, status: "error" } : it));
        onChange(working);
      } finally {
        setGeneratingIds((prev) => {
          const next = new Set(prev);
          next.delete(target.id);
          return next;
        });
      }
    }
    setBatchProgress(null);
  };

  const pendingAiCount = insertions.filter(
    (i) => i.enabled && i.type === "image_ai_ken_burns" && !i.broll_asset_filename
  ).length;
  const activeCount = insertions.filter((i) => i.enabled).length;

  return (
    <div className="space-y-3 pt-2 border-t border-[#E2B042]/35">
      {/* Cabeçalho do Storyboard */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-extrabold uppercase tracking-wider">
            🎞️ Storyboard de Inserções Visuais, B-Rolls e Letreiros ({activeCount} ativas)
          </div>
          <p className="text-[11px] opacity-75">
            Revise, gere as prévias das imagens com Nano Banana ou edite os letreiros antes de renderizar o vídeo.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {pendingAiCount > 0 && (
            <button
              type="button"
              disabled={Boolean(batchProgress)}
              onClick={handleGenerateAllPending}
              className="px-3 py-1.5 rounded-lg bg-[#0035B9] text-white text-[11px] font-bold hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {batchProgress || `✨ Gerar ${pendingAiCount} ${pendingAiCount === 1 ? "prévia IA" : "prévias IA"}`}
            </button>
          )}
          <button
            type="button"
            onClick={() => handleAddManual("image_ai_ken_burns")}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] text-[11px] font-bold hover:bg-black/5 cursor-pointer"
          >
            + B-Roll IA
          </button>
          <button
            type="button"
            onClick={() => handleAddManual("callout_text")}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] text-[11px] font-bold hover:bg-black/5 cursor-pointer"
          >
            + Letreiro
          </button>
          <button
            type="button"
            onClick={() => handleAddManual("zoom_emphasis")}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] text-[11px] font-bold hover:bg-black/5 cursor-pointer"
          >
            + Zoom
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs">
          ⚠️ {errorMsg}
        </div>
      )}

      {insertions.length === 0 ? (
        <div className="p-4 rounded-xl border border-dashed border-[var(--outline-variant,#d8dae8)] text-center text-xs opacity-75">
          Nenhuma inserção visual planejada para este vídeo. Você pode aprovar os cortes direto ou clicar em{" "}
          <strong>+ B-Roll IA</strong> / <strong>+ Letreiro</strong> acima.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
          {insertions.map((item) => {
            const isGen = generatingIds.has(item.id);
            const resolvedPreview =
              item.preview_url ||
              (item.broll_asset_filename
                ? `/api/admin/video-jobs/${encodeURIComponent(jobId)}/brolls/${encodeURIComponent(item.broll_asset_filename)}`
                : "");

            return (
              <div
                key={item.id}
                className={`p-3 rounded-xl border transition space-y-2.5 ${
                  item.enabled
                    ? "bg-[var(--surface-card,#ffffff)] border-[var(--outline-variant,#d8dae8)]"
                    : "bg-black/5 border-dashed border-[var(--outline-variant,#d8dae8)] opacity-60"
                }`}
              >
                {/* Linha topo: ativar, tempo, duração, tipo, excluir */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={(e) => updateItem(item.id, { enabled: e.target.checked })}
                      />
                      <span>⏱️</span>
                    </label>
                    <input
                      type="text"
                      defaultValue={formatMMSS(item.start_sec)}
                      onBlur={(e) =>
                        updateItem(item.id, {
                          start_sec: parseMMSS(e.target.value, item.start_sec),
                        })
                      }
                      title="Minutagem pós-corte (MM:SS)"
                      className="w-16 px-2 py-1 rounded-md border border-[var(--outline-variant,#d8dae8)] bg-transparent font-mono text-[11px] text-center"
                    />
                    <span className="text-[11px] opacity-65">por</span>
                    <input
                      type="number"
                      min={2}
                      max={12}
                      step={0.5}
                      value={item.duration_sec}
                      onChange={(e) =>
                        updateItem(item.id, {
                          duration_sec: Math.max(2, Math.min(12, Number(e.target.value) || 4)),
                        })
                      }
                      className="w-14 px-1.5 py-1 rounded-md border border-[var(--outline-variant,#d8dae8)] bg-transparent font-mono text-[11px] text-center"
                    />
                    <span className="text-[11px] opacity-65">s</span>

                    <select
                      value={item.type}
                      onChange={(e) => {
                        const nextType = e.target.value as VisualInsertionType;
                        updateItem(item.id, {
                          type: nextType,
                          status:
                            nextType === "callout_text" || nextType === "zoom_emphasis"
                              ? "ready"
                              : item.broll_asset_filename
                                ? "generated"
                                : "pending",
                        });
                      }}
                      className="px-2 py-1 rounded-md border border-[var(--outline-variant,#d8dae8)] bg-transparent text-[11px] font-semibold"
                    >
                      {(Object.keys(TYPE_META) as VisualInsertionType[]).map((t) => (
                        <option key={t} value={t}>
                          {TYPE_META[t].icon} {TYPE_META[t].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="px-2 py-1 rounded-md text-[11px] font-bold text-red-600 hover:bg-red-500/10 cursor-pointer"
                    title="Remover inserção"
                  >
                    🗑️
                  </button>
                </div>

                {/* Trecho falado no momento da inserção */}
                {item.spoken_excerpt && (
                  <div className="text-[11px] italic opacity-75 bg-[var(--surface-low,#f3f2fe)] px-2.5 py-1.5 rounded-lg">
                    Fala no momento: &ldquo;{item.spoken_excerpt}&rdquo;
                  </div>
                )}

                {/* Corpo específico por tipo */}
                {item.type === "image_ai_ken_burns" && (
                  <div className="grid grid-cols-1 md:grid-cols-[150px_1fr] gap-3 items-start">
                    <div className="w-full aspect-video rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-black/10 overflow-hidden flex items-center justify-center relative">
                      {isGen ? (
                        <span className="text-[11px] font-bold animate-pulse px-2 text-center">
                          ✨ Gerando...
                        </span>
                      ) : resolvedPreview ? (
                        <img
                          src={resolvedPreview}
                          alt={item.description_pt || "Prévia B-Roll"}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[10px] opacity-65 text-center px-2">
                          Sem prévia ainda
                        </span>
                      )}
                    </div>

                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={item.description_pt}
                        onChange={(e) => updateItem(item.id, { description_pt: e.target.value })}
                        placeholder="Descreva em português a imagem desejada (ex.: céu estrelado místico em ouro suave, sem texto)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent text-xs"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isGen || !item.description_pt.trim()}
                          onClick={() => generateSinglePreview(item)}
                          className="px-3 py-1.5 rounded-lg bg-[#E2B042] text-[#111622] text-[11px] font-bold hover:brightness-95 disabled:opacity-50 cursor-pointer"
                        >
                          {isGen
                            ? "Gerando..."
                            : resolvedPreview
                              ? "🔄 Gerar outra opção"
                              : "✨ Gerar prévia (Nano Banana)"}
                        </button>
                        <select
                          value={item.display_mode}
                          onChange={(e) =>
                            updateItem(item.id, {
                              display_mode: e.target.value as BrollDisplayMode,
                            })
                          }
                          className="px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent text-[11px] font-semibold"
                        >
                          <option value="fullscreen">📺 Tela Cheia (Cutaway)</option>
                          <option value="pip_gold">🖼️ Quadro-no-Quadro (Moldura Ouro)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {item.type === "support_media" && (
                  <div className="space-y-2 text-xs">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {imageArtifacts.length > 0 && (
                        <select
                          value={item.drive_file_id || ""}
                          onChange={(e) => {
                            const f = imageArtifacts.find((x) => x.id === e.target.value);
                            updateItem(item.id, {
                              drive_file_id: e.target.value,
                              drive_file_name: f?.name || "",
                              status: e.target.value ? "ready" : "pending",
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent text-[11px]"
                        >
                          <option value="">Selecionar foto/anexo do Drive...</option>
                          {imageArtifacts.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name} {f.folderLabel ? `(${f.folderLabel})` : ""}
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        value={item.drive_file_id || ""}
                        onChange={(e) => {
                          const clean = normalizeDriveFileId(e.target.value);
                          updateItem(item.id, {
                            drive_file_id: clean,
                            status: clean ? "ready" : "pending",
                          });
                        }}
                        placeholder="Ou cole o link/ID da foto no Google Drive"
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent text-[11px]"
                      />
                    </div>
                    <select
                      value={item.display_mode}
                      onChange={(e) =>
                        updateItem(item.id, {
                          display_mode: e.target.value as BrollDisplayMode,
                        })
                      }
                      className="px-2 py-1 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent text-[11px] font-semibold"
                    >
                      <option value="fullscreen">📺 Tela Cheia (com Ken Burns)</option>
                      <option value="pip_gold">🖼️ Quadro-no-Quadro (Moldura Ouro)</option>
                    </select>
                  </div>
                )}

                {item.type === "callout_text" && (
                  <div className="space-y-2 text-xs">
                    <div className="grid grid-cols-1 md:grid-cols-[1fr_200px] gap-2">
                      <input
                        type="text"
                        maxLength={120}
                        value={item.callout_text}
                        onChange={(e) =>
                          updateItem(item.id, {
                            callout_text: e.target.value,
                            description_pt: e.target.value,
                            status: e.target.value.trim() ? "ready" : "pending",
                          })
                        }
                        placeholder="Palavra, conceito ou frase curta para exibir na tela..."
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent text-xs font-semibold"
                      />
                      <select
                        value={item.callout_style}
                        onChange={(e) =>
                          updateItem(item.id, {
                            callout_style: e.target.value as CalloutStyle,
                          })
                        }
                        className="px-2 py-1.5 rounded-lg border border-[var(--outline-variant,#d8dae8)] bg-transparent text-[11px] font-semibold"
                      >
                        <option value="ouro_mistico">✨ Ouro Místico (Topo)</option>
                        <option value="lower_third">🏷️ Tarja Lower Third</option>
                        <option value="citacao_card">💬 Cartão Frase-Chave</option>
                      </select>
                    </div>
                    {/* Mini prévia visual do estilo do letreiro */}
                    {item.callout_text.trim() && (
                      <div className="px-3 py-2 rounded-lg bg-[#11131B] flex items-center justify-center">
                        {item.callout_style === "lower_third" ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#111622]/90 border-l-4 border-[#E2B042] text-white text-xs font-semibold">
                            {item.callout_text}
                          </span>
                        ) : item.callout_style === "citacao_card" ? (
                          <span className="px-3 py-1 rounded bg-[#111622]/90 text-white italic text-xs font-medium">
                            &ldquo;{item.callout_text}&rdquo;
                          </span>
                        ) : (
                          <span className="text-[#E2B042] font-extrabold tracking-wide text-sm uppercase drop-shadow">
                            {item.callout_text}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {item.type === "zoom_emphasis" && (
                  <div className="text-[11px] opacity-80">
                    🔎 Aplica aproximação suave (<strong>1.00× → 1.09×</strong> com rampa de 0,35s) no rosto do apresentador durante este trecho (custo zero de IA).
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
