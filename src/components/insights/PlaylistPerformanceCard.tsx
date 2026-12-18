"use client";

import React from "react";

export interface PlaylistPerformanceData {
  id?: string | null;
  title?: string | null;
  totalViews?: number;
  totalVideos?: number;
  mediaViews?: number;
  totalLikes?: number;
  totalComments?: number;
  topVideo?: {
    id?: string | null;
    title: string;
    thumbnailUrl?: string | null;
    viewCount?: number;
    likeCount?: number;
    publishedAt?: string | null;
  } | null;
}

interface PlaylistPerformanceCardProps {
  playlist?: PlaylistPerformanceData | null;
  periodLabel?: string;
  readOnly?: boolean;
}

export function PlaylistPerformanceCard({
  playlist,
  periodLabel,
  readOnly = false,
}: PlaylistPerformanceCardProps) {
  if (!playlist) return null;

  return (
    <div className="bg-surface-card border border-outline-variant p-6 rounded-xl space-y-5 shadow-xs">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h4 className="text-sm font-display font-semibold uppercase tracking-wider text-accent flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              movie
            </span>
            <span>
              {readOnly
                ? "Performance da Playlist no Canal"
                : "Performance da sua Playlist no Canal"}
            </span>
            {periodLabel && (
              <span className="text-[10px] font-sans font-semibold normal-case px-2 py-0.5 rounded-full bg-surface-low text-on-surface-variant border border-outline-variant">
                {periodLabel}
              </span>
            )}
          </h4>
          <p className="text-xs text-on-surface-variant mt-0.5">
            {readOnly
              ? `Métricas consolidadas dos episódios de ${playlist.title || "desta playlist"} na Cosmo Alma TV`
              : "Métricas consolidadas de todos os episódios do seu programa na Cosmo Alma TV"}
          </p>
        </div>

        {playlist.id && (
          <a
            href={`https://www.youtube.com/playlist?list=${playlist.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-mono px-3 py-1.5 bg-surface hover:bg-surface-low text-primary border border-outline-variant rounded-lg flex items-center gap-1.5 transition shrink-0"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              play_circle
            </span>
            <span>Abrir no YouTube</span>
            <span className="text-[10px] text-on-surface-variant">({playlist.id})</span>
          </a>
        )}
      </div>

      {/* 4 Cards de Métricas */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-surface p-4 rounded-xl border border-outline-variant transition">
          <div className="text-[11px] text-on-surface-variant uppercase font-semibold flex items-center gap-1.5 mb-1">
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              visibility
            </span>
            <span>Total de Views</span>
          </div>
          <div className="text-xl font-bold text-on-surface font-mono tabular-nums">
            {(playlist.totalViews || 0).toLocaleString("pt-BR")}
          </div>
          <div className="text-[11px] text-outline mt-1">Acumulado da playlist</div>
        </div>

        <div className="bg-surface p-4 rounded-xl border border-outline-variant transition">
          <div className="text-[11px] text-on-surface-variant uppercase font-semibold flex items-center gap-1.5 mb-1">
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              videocam
            </span>
            <span>Vídeos no Ar</span>
          </div>
          <div className="text-xl font-bold text-accent font-mono tabular-nums">
            {playlist.totalVideos || 0}
          </div>
          <div className="text-[11px] text-outline mt-1">Episódios publicados</div>
        </div>

        <div className="bg-surface p-4 rounded-xl border border-outline-variant transition">
          <div className="text-[11px] text-on-surface-variant uppercase font-semibold flex items-center gap-1.5 mb-1">
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              trending_up
            </span>
            <span>Média por Vídeo</span>
          </div>
          <div className="text-xl font-bold text-success font-mono tabular-nums">
            {(playlist.mediaViews || 0).toLocaleString("pt-BR")}
          </div>
          <div className="text-[11px] text-outline mt-1">Views por episódio</div>
        </div>

        <div className="bg-surface p-4 rounded-xl border border-outline-variant transition">
          <div className="text-[11px] text-on-surface-variant uppercase font-semibold flex items-center gap-1.5 mb-1">
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              favorite
            </span>
            <span>Engajamento</span>
          </div>
          <div className="text-xl font-bold text-primary font-mono tabular-nums">
            {(playlist.totalLikes || 0).toLocaleString("pt-BR")}
          </div>
          <div className="text-[11px] text-outline mt-1 tabular-nums">
            {(playlist.totalComments || 0).toLocaleString("pt-BR")} comentários
          </div>
        </div>
      </div>

      {/* Vídeo em Destaque da Playlist */}
      {playlist.topVideo && (
        <div className="bg-surface p-4 rounded-xl border border-outline-variant flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="relative w-full sm:w-36 aspect-video rounded-lg overflow-hidden bg-surface-container border border-outline-variant shrink-0">
            {playlist.topVideo.thumbnailUrl && (
              <img
                src={playlist.topVideo.thumbnailUrl}
                alt={playlist.topVideo.title}
                className="w-full h-full object-cover"
              />
            )}
            <div className="absolute top-1 left-1 bg-[#111622]/85 text-[#E2B042] text-[9px] font-bold px-1.5 py-0.5 rounded">
              TOP 1
            </div>
          </div>
          <div className="flex-1 min-w-0 w-full">
            <div className="text-[10px] font-bold uppercase tracking-wider text-accent mb-0.5">
              {readOnly
                ? "Episódio Mais Assistido da Playlist"
                : "Episódio Mais Assistido da sua Playlist"}
            </div>
            <h5 className="text-xs sm:text-sm font-semibold text-on-surface truncate mb-1.5">
              {playlist.topVideo.title}
            </h5>
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-on-surface-variant">
              <span className="text-on-surface font-mono font-bold tabular-nums">
                {(playlist.topVideo.viewCount || 0).toLocaleString("pt-BR")} visualizações
              </span>
              <span className="tabular-nums">
                {(playlist.topVideo.likeCount || 0).toLocaleString("pt-BR")} curtidas
              </span>
              {playlist.topVideo.id && (
                <a
                  href={`https://www.youtube.com/watch?v=${playlist.topVideo.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary font-semibold hover:underline ml-auto"
                >
                  Assistir ↗
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
