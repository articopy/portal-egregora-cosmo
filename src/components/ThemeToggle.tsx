"use client";

import React from "react";
import { useTheme } from "@/context/ThemeContext";

interface ThemeToggleProps {
  variant?: "header" | "sidebar" | "icon";
  className?: string;
}

export function ThemeToggle({ variant = "header", className = "" }: ThemeToggleProps) {
  const { theme, toggleTheme, mounted } = useTheme();

  if (!mounted) {
    // Avoid hydration mismatch while preserving layout space
    if (variant === "sidebar") {
      return (
        <div className={`w-full py-2 px-3 rounded-lg border border-gray-800/40 bg-black/10 opacity-50 flex items-center justify-between text-xs text-gray-400 ${className}`}>
          <span className="flex items-center gap-2">🌓 Tema</span>
          <div className="w-8 h-4 bg-gray-700/40 rounded-full" />
        </div>
      );
    }
    return (
      <div
        className={`h-8 w-8 rounded-full border border-gray-800/40 bg-black/10 opacity-50 ${className}`}
        aria-hidden="true"
      />
    );
  }

  const isDark = theme === "dark";

  if (variant === "sidebar") {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold tracking-wider transition-all duration-300 flex items-center justify-between cursor-pointer border ${
          isDark
            ? "text-gray-300 hover:text-white bg-[#111622]/60 hover:bg-[#111622] border-gray-800 hover:border-[#E2B042]/30"
            : "text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border-slate-200 hover:border-amber-500/40"
        } ${className}`}
        title={isDark ? "Mudar para Fundo Claro" : "Mudar para Fundo Escuro"}
        aria-label={isDark ? "Ativar Modo Claro" : "Ativar Modo Escuro"}
      >
        <div className="flex items-center gap-2">
          <span className="text-sm transition-transform duration-300 group-hover:rotate-12">
            {isDark ? "🌙" : "☀️"}
          </span>
          <span className="text-[11px] font-medium">
            Fundo: <span className="font-bold">{isDark ? "Escuro" : "Claro"}</span>
          </span>
        </div>

        {/* Toggle Switch Pill */}
        <div
          className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors duration-300 ${
            isDark ? "bg-slate-800 justify-start" : "bg-amber-400 justify-end"
          }`}
        >
          <div
            className={`w-4 h-4 rounded-full shadow-sm flex items-center justify-center text-[9px] transition-transform duration-300 ${
              isDark ? "bg-slate-300 text-slate-900" : "bg-white text-amber-600"
            }`}
          >
            {isDark ? "🌙" : "☀️"}
          </div>
        </div>
      </button>
    );
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        className={`p-2 rounded-full transition-all duration-300 cursor-pointer border ${
          isDark
            ? "bg-[#1A1D29] text-[#E2B042] hover:bg-[#111622] border-[#E2B042]/30 hover:border-[#E2B042] shadow-[0_0_10px_rgba(226,176,66,0.15)]"
            : "bg-white text-amber-600 hover:bg-slate-100 border-amber-500/30 hover:border-amber-500 shadow-sm"
        } ${className}`}
        title={isDark ? "Alternar para Fundo Claro" : "Alternar para Fundo Escuro"}
        aria-label={isDark ? "Alternar para Fundo Claro" : "Alternar para Fundo Escuro"}
      >
        <span className="text-sm inline-block transform active:scale-90 transition-transform">
          {isDark ? "☀️" : "🌙"}
        </span>
      </button>
    );
  }

  // Default "header" variant
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`px-3 py-1.5 rounded-full text-xs font-semibold tracking-wider transition-all duration-300 cursor-pointer flex items-center gap-1.5 border ${
        isDark
          ? "bg-[#1A1D29] text-[#E2B042] hover:text-white border-[#E2B042]/30 hover:bg-[#E2B042]/10 hover:border-[#E2B042]/60 shadow-[0_0_12px_rgba(226,176,66,0.15)]"
          : "bg-white text-slate-800 hover:text-black border-slate-200 hover:border-amber-500/50 hover:bg-slate-50 shadow-sm"
      } ${className}`}
      title={isDark ? "Alternar para Fundo Claro" : "Alternar para Fundo Escuro"}
      aria-label={isDark ? "Alternar para Fundo Claro" : "Alternar para Fundo Escuro"}
    >
      <span className="text-sm">{isDark ? "☀️" : "🌙"}</span>
      <span className="hidden sm:inline text-[11px]">
        {isDark ? "Fundo Claro" : "Fundo Escuro"}
      </span>
    </button>
  );
}
export default ThemeToggle;
