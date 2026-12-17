"use client";

import React, { useEffect, useState } from "react";
import type { OutlierAnalysisResult, RankedOutlierVideo } from "@/lib/youtube-tools";

export interface OutlierDraftForSlot {
  titulo: string;
  sinopse: string;
  gancho_inicial: string;
  formato: "long_4_month" | "short_12_month";
  outlier_source_url: string;
  outlier_multiple: number;
}

interface OutlierRadarDrawerProps {
  condominoId: string;
  creatorName: string;
  onSendDraftToSlot: (draft: OutlierDraftForSlot) => void;
  onClose: () => void;
}

interface ChannelScanReport {
  input: string;
  channelTitle: string;
  videosCount: number;
  fromCache: boolean;
  error?: string;
}

/**
 * Gaveta do Radar de Outliers (portagem de swipe.py / yt-viral).
 * Busca vídeos públicos de até 5 canais de referência via YouTube Data API v3 (cache 24h)
 * e ranqueia pelo múltiplo sobre a mediana do próprio canal.
 */
export function OutlierRadarDrawer({
  condominoId,
  creatorName,
  onSendDraftToSlot,
  onClose,
}: OutlierRadarDrawerProps) {
  const [channels, setChannels] = useState<string[]>([]);
  const [newChannelInput, setNewChannelInput] = useState("");
  const [scope, setScope] = useState<"creator" | "global">("creator");
  const [minMultiple, setMinMultiple] = useState<number>(2.0);
  const [includeShorts, setIncludeShorts] = useState<boolean>(false);
  const [forceRefresh, setForceRefresh] = useState<boolean>(false);

  const [loadingSaved, setLoadingSaved] = useState<boolean>(true);
  const [savingChannels, setSavingChannels] = useState<boolean>(false);
  const [scanning, setScanning] = useState<boolean>(false);
  const [adaptingVideoId, setAdaptingVideoId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [channelsReport, setChannelsReport] = useState<ChannelScanReport[]>([]);
  const [analysis, setAnalysis] = useState<OutlierAnalysisResult | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingSaved(true);
      try {
        const res = await fetch(
          `/api/admin/pautas-v2/outliers?condominoId=${encodeURIComponent(condominoId)}`,
          { credentials: "include" }
        );
        const data = await res.json();
        if (active && res.ok) {
          setChannels(Array.isArray(data.channels) ? data.channels : []);
          setScope(data.scope === "global" ? "global" : "creator");
        }
      } catch {
        // non-fatal
      } finally {
        if (active) setLoadingSaved(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [condominoId]);

  const persistChannels = async (nextList: string[], saveAsGlobal = false) => {
    setSavingChannels(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/pautas-v2/outliers", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          condominoId,
          global: saveAsGlobal,
          channels: nextList,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erro ao salvar canais.");
      setChannels(data.channels || nextList);
      setScope(saveAsGlobal ? "global" : "creator");
      setInfoMsg(
        saveAsGlobal
          ? "Lista salva como referência compartilhada da Cosmo Alma TV."
          : `Canais de referência salvos para ${creatorName}.`
      );
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSavingChannels(false);
    }
  };

  const handleAddChannel = async () => {
    const clean = newChannelInput.trim();
    if (!clean) return;
    if (channels.length >= 5) {
      setErrorMsg("Limite de 5 canais de referência por varredura (proteção de quota e velocidade).");
      return;
    }
    if (channels.includes(clean)) {
      setNewChannelInput("");
      return;
    }
    const next = [...channels, clean];
    setNewChannelInput("");
    await persistChannels(next, scope === "global");
  };

  const handleRemoveChannel = async (ch: string) => {
    const next = channels.filter((c) => c !== ch);
    await persistChannels(next, scope === "global");
  };

  const handleScan = async () => {
    if (channels.length === 0) {
      setErrorMsg("Adicione pelo menos 1 canal de referência (@handle, URL ou ID UC...) primeiro.");
      return;
    }
    setScanning(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await fetch("/api/admin/pautas-v2/outliers", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "scan",
          condominoId,
          channels,
          minMultiple,
          includeShorts,
          forceRefresh,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erro ao escanear outliers.");
      setChannelsReport(data.channelsReport || []);
      setAnalysis(data.analysis || null);
      setForceRefresh(false);
    } catch (err: any) {
      setErrorMsg(err.message || "Falha ao consultar Radar de Outliers.");
    } finally {
      setScanning(false);
    }
  };

  const handleAdaptToCreator = async (item: RankedOutlierVideo) => {
    setAdaptingVideoId(item.youtube_video_id);
    setErrorMsg(null);
    try {
      const formato: "long_4_month" | "short_12_month" = item.is_short
        ? "short_12_month"
        : "long_4_month";
      const res = await fetch("/api/admin/pautas-v2/outliers", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "adapt",
          condominoId,
          outlierTitle: item.title,
          outlierChannel: item.channel_title,
          outlierFormula: item.formula_name,
          outlierMultiple: item.multiple,
          formato,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha ao adaptar outlier ao DNA.");

      const adapted = data.adapted;
      onSendDraftToSlot({
        titulo: adapted.titulo,
        sinopse: `${adapted.sinopse}\n\n[Ângulo editorial]: ${adapted.angulo_editorial}`,
        gancho_inicial: adapted.gancho_inicial,
        formato,
        outlier_source_url: item.url,
        outlier_multiple: item.multiple,
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "Erro ao adaptar tema para o criador.");
    } finally {
      setAdaptingVideoId(null);
    }
  };

  const handleSendRaw = (item: RankedOutlierVideo) => {
    onSendDraftToSlot({
      titulo: item.title,
      sinopse: `Tema inspirado em outlier ${item.multiple}x (${item.views.toLocaleString("pt-BR")} views vs. mediana ${item.channel_median.toLocaleString("pt-BR")} no canal ${item.channel_title}). Adaptar para a voz autoral de ${creatorName}.`,
      gancho_inicial: "",
      formato: item.is_short ? "short_12_month" : "long_4_month",
      outlier_source_url: item.url,
      outlier_multiple: item.multiple,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex justify-end">
      <div className="bg-[#1A1D29] border-l border-[#E2B042]/40 w-full max-w-3xl h-full overflow-y-auto p-5 sm:p-6 space-y-5 shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 border-b border-gray-800 pb-4">
          <div>
            <h3 className="text-base font-bold text-[#E2B042]">
              📡 Radar de Outliers — {creatorName}
            </h3>
            <p className="text-xs text-gray-400 mt-1">
              Ranqueia vídeos de canais espelho pelo <strong className="text-gray-200">múltiplo sobre a mediana do próprio canal</strong> — revela temas que furaram a bolha independente do tamanho do canal.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white px-2 py-1 text-sm cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Gerenciamento de até 5 canais de referência */}
        <div className="bg-[#111622] border border-gray-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold text-white uppercase tracking-wider">
              1. Canais de Referência do Nicho ({channels.length}/5)
            </span>
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                disabled={savingChannels || channels.length === 0}
                onClick={() => persistChannels(channels, false)}
                className={`px-2 py-0.5 rounded border cursor-pointer ${
                  scope === "creator"
                    ? "bg-[#E2B042]/20 text-[#E2B042] border-[#E2B042]/40 font-bold"
                    : "border-gray-700 text-gray-400"
                }`}
              >
                Salvar p/ {creatorName}
              </button>
              <button
                type="button"
                disabled={savingChannels || channels.length === 0}
                onClick={() => persistChannels(channels, true)}
                className={`px-2 py-0.5 rounded border cursor-pointer ${
                  scope === "global"
                    ? "bg-purple-500/20 text-purple-300 border-purple-500/40 font-bold"
                    : "border-gray-700 text-gray-400"
                }`}
              >
                Compartilhado (Canal Geral)
              </button>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newChannelInput}
              onChange={(e) => setNewChannelInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddChannel();
                }
              }}
              placeholder="Cole @handle, link do canal YouTube (youtube.com/@...) ou ID UC..."
              className="flex-1 bg-[#1A1D29] border border-gray-700 text-white text-xs rounded-xl px-3 py-2"
            />
            <button
              type="button"
              disabled={savingChannels || !newChannelInput.trim() || channels.length >= 5}
              onClick={handleAddChannel}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-40"
            >
              + Adicionar
            </button>
          </div>

          {loadingSaved ? (
            <p className="text-[11px] text-gray-500">Carregando canais salvos...</p>
          ) : channels.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {channels.map((ch) => (
                <span
                  key={ch}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1A1D29] border border-gray-700 text-xs text-gray-200"
                >
                  <span>📺 {ch}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveChannel(ch)}
                    className="text-red-400 hover:text-red-300 font-bold cursor-pointer"
                    title="Remover canal"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-gray-500">
              Nenhum canal cadastrado ainda. Adicione de 1 a 5 canais públicos do mesmo nicho para descobrir quais vídeos furaram a bolha.
            </p>
          )}

          {/* Filtros de varredura */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-800">
            <div className="flex flex-wrap items-center gap-3 text-xs text-gray-300">
              <label className="flex items-center gap-1.5">
                <span className="text-gray-400">Mínimo:</span>
                <select
                  value={minMultiple}
                  onChange={(e) => setMinMultiple(Number(e.target.value))}
                  className="bg-[#1A1D29] border border-gray-700 text-white text-xs rounded-lg px-2 py-1"
                >
                  <option value={1.5}>1.5x mediana</option>
                  <option value={2.0}>2.0x mediana (Recomendado)</option>
                  <option value={3.0}>3.0x (Super Outliers)</option>
                </select>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeShorts}
                  onChange={(e) => setIncludeShorts(e.target.checked)}
                />
                <span>Incluir Shorts</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer" title="Por padrão o resultado fica em cache por 24h no MySQL para economizar quota da YouTube API">
                <input
                  type="checkbox"
                  checked={forceRefresh}
                  onChange={(e) => setForceRefresh(e.target.checked)}
                />
                <span>Forçar atualização</span>
              </label>
            </div>

            <button
              type="button"
              disabled={scanning || channels.length === 0}
              onClick={handleScan}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-40"
            >
              {scanning ? "⏳ Analisando canais..." : "📡 Escanear Outliers"}
            </button>
          </div>
        </div>

        {infoMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-300">
            ✅ {infoMsg}
          </div>
        )}
        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-300">
            ❌ {errorMsg}
          </div>
        )}

        {/* Relatório por canal consultado */}
        {channelsReport.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {channelsReport.map((cr, idx) => (
              <div
                key={idx}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] ${
                  cr.error
                    ? "bg-red-950/40 border-red-500/35 text-red-300"
                    : "bg-[#111622] border-gray-800 text-gray-300"
                }`}
              >
                <strong>{cr.channelTitle}</strong>:{" "}
                {cr.error
                  ? cr.error
                  : `${cr.videosCount} vídeos ${cr.fromCache ? "(cache 24h)" : "(ao vivo)"}`}
              </div>
            ))}
          </div>
        )}

        {/* Resultados Ranqueados */}
        {analysis && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs text-gray-300">
                <strong className="text-white">{analysis.outliers.length} outliers</strong>{" "}
                encontrados (≥ {analysis.min_multiple}x) entre{" "}
                <strong>{analysis.total_videos_analyzed}</strong> vídeos de{" "}
                <strong>{analysis.channels_analyzed}</strong> canal(is).
              </div>
              {analysis.formula_distribution.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {analysis.formula_distribution.slice(0, 4).map((f) => (
                    <span
                      key={f.formula_name}
                      className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30"
                    >
                      {f.count}× {f.formula_name}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {analysis.skipped_thin_channels.length > 0 && (
              <div className="p-2.5 rounded-xl bg-[#E2B042]/10 border border-[#E2B042]/30 text-[11px] text-[#E2B042]">
                ⚠️ Ignorado(s) por amostra pequena (&lt; 4 vídeos no filtro atual):{" "}
                {analysis.skipped_thin_channels
                  .map((c) => `${c.channel_title} (${c.videos_found})`)
                  .join(", ")}
                .
              </div>
            )}

            {analysis.outliers.length === 0 ? (
              <div className="bg-[#111622] border border-gray-800 rounded-2xl p-6 text-center text-xs text-gray-400">
                Nenhum vídeo superou {analysis.min_multiple}x a mediana do próprio canal. Tente reduzir o mínimo para <strong>1.5x</strong> ou adicionar mais canais do nicho.
              </div>
            ) : (
              <div className="space-y-3">
                {analysis.outliers.map((item) => {
                  const isAdapting = adaptingVideoId === item.youtube_video_id;
                  return (
                    <div
                      key={item.youtube_video_id}
                      className="bg-[#111622] border border-gray-800 hover:border-[#E2B042]/50 rounded-2xl p-4 space-y-2.5 transition"
                    >
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#E2B042] text-[#111622] text-xs font-extrabold">
                            {item.multiple.toFixed(1)}x
                          </span>
                          <span className="text-[11px] text-gray-300 font-semibold">
                            {item.views.toLocaleString("pt-BR")} views
                          </span>
                          <span className="text-[11px] text-gray-500">
                            (mediana do canal: {item.channel_median.toLocaleString("pt-BR")})
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-gray-800 text-gray-300">
                            {item.channel_title}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
                            {item.formula_name}
                          </span>
                        </div>

                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-[#E2B042] hover:underline font-semibold shrink-0"
                        >
                          ↗ Abrir no YT
                        </a>
                      </div>

                      <h4 className="text-sm font-bold text-white leading-snug">
                        {item.title}
                      </h4>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={Boolean(adaptingVideoId)}
                          onClick={() => handleAdaptToCreator(item)}
                          className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#E2B042] text-[#111622] hover:bg-[#D69E2E] cursor-pointer disabled:opacity-50"
                        >
                          {isAdapting
                            ? `🧠 Adaptando p/ DNA de ${creatorName}...`
                            : `✨ Adaptar ao DNA de ${creatorName} & Enviar p/ Grade`}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(adaptingVideoId)}
                          onClick={() => handleSendRaw(item)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1A1D29] text-gray-200 border border-gray-700 hover:border-[#E2B042] cursor-pointer"
                        >
                          ➕ Enviar Rascunho Direto
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
