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
    if (variant === "sidebar") {
      return (
        <div
          className={`w-full py-2 px-3 rounded-lg border border-outline-variant bg-surface opacity-60 flex items-center justify-between text-xs text-on-surface-variant ${className}`}
        >
          <span>Tema</span>
          <div className="w-8 h-4 bg-surface-high rounded-full" />
        </div>
      );
    }
    return (
      <div
        className={`h-9 w-9 rounded-lg border border-outline-variant bg-surface-card opacity-60 ${className}`}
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
        className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors duration-150 flex items-center justify-between cursor-pointer border border-outline-variant bg-surface hover:bg-surface-low text-on-surface ${className}`}
        title={isDark ? "Mudar para Modo Claro" : "Mudar para Modo Escuro"}
        aria-label={isDark ? "Ativar Modo Claro" : "Ativar Modo Escuro"}
      >
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true">
            {isDark ? "dark_mode" : "light_mode"}
          </span>
          <span className="text-[12px] text-on-surface-variant">
            Tema: <strong className="text-on-surface font-semibold">{isDark ? "Escuro" : "Claro"}</strong>
          </span>
        </div>

        <div
          className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors duration-150 ${
            isDark ? "bg-primary justify-end" : "bg-outline-variant justify-start"
          }`}
        >
          <div className="w-3.5 h-3.5 rounded-full bg-surface-card shadow-xs" />
        </div>
      </button>
    );
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border border-outline-variant bg-surface-card hover:bg-surface-low text-on-surface-variant hover:text-on-surface transition-colors duration-150 cursor-pointer ${className}`}
        title={isDark ? "Alternar para Modo Claro" : "Alternar para Modo Escuro"}
        aria-label={isDark ? "Alternar para Modo Claro" : "Alternar para Modo Escuro"}
      >
        <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
          {isDark ? "light_mode" : "dark_mode"}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-outline-variant bg-surface-card hover:bg-surface-low text-on-surface transition-colors duration-150 cursor-pointer ${className}`}
      title={isDark ? "Alternar para Modo Claro" : "Alternar para Modo Escuro"}
      aria-label={isDark ? "Alternar para Modo Claro" : "Alternar para Modo Escuro"}
    >
      <span className="material-symbols-outlined text-[17px] text-on-surface-variant" aria-hidden="true">
        {isDark ? "light_mode" : "dark_mode"}
      </span>
      <span className="hidden sm:inline">{isDark ? "Modo Claro" : "Modo Escuro"}</span>
    </button>
  );
}

export default ThemeToggle;
