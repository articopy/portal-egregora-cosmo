"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { logoutCurrentUser } from "@/lib/client-auth";

export type PortalNavKey =
  | "admin"
  | "convites"
  | "onboarding"
  | "financeiro"
  | "treinamentos"
  | "gestao-pautas"
  | "creator"
  | "gestao-editores"
  | "otimizador-youtube"
  | "gestao-loja"
  | "agentes";

interface PortalSidebarProps {
  activeKey: PortalNavKey;
  userRole: "admin" | "creator";
  userEmail?: string | null;
  /** Optional SPA tab handler used inside src/app/[[...tab]]/page.tsx and /gestao-pautas */
  onNavigate?: (key: PortalNavKey) => boolean | void;
  /** Optional custom logout handler */
  onLogout?: () => Promise<void> | void;
}

interface NavItem {
  key: PortalNavKey;
  label: string;
  icon: string;
  href: string;
  badge?: string;
}

interface NavGroup {
  id: string;
  step: string;
  title: string;
  dashedRail?: boolean;
  items: NavItem[];
}

const ADMIN_GROUPS: NavGroup[] = [
  {
    id: "gestao",
    step: "1",
    title: "GESTÃO",
    items: [
      { key: "convites", label: "Gerenciador de Convites", icon: "🎟️", href: "/convites" },
      { key: "onboarding", label: "Onboarding Público", icon: "🌌", href: "/onboarding" },
      { key: "financeiro", label: "Controle Financeiro", icon: "💰", href: "/financeiro" },
      { key: "treinamentos", label: "Academia Cosmo", icon: "🎬", href: "/treinamentos" },
    ],
  },
  {
    id: "producao",
    step: "2",
    title: "LINHA DE PRODUÇÃO",
    items: [
      { key: "gestao-pautas", label: "Gestão de Pautas", icon: "🧠", href: "/gestao-pautas", badge: "V2" },
      { key: "creator", label: "Área do Criador", icon: "🧘", href: "/creator" },
      { key: "gestao-editores", label: "Gestão de Editores", icon: "🎞️", href: "/gestao-editores" },
      { key: "otimizador-youtube", label: "Otimizador YouTube", icon: "✂️", href: "/otimizador-youtube" },
    ],
  },
  {
    id: "monetizacao",
    step: "3",
    title: "MONETIZAÇÃO",
    items: [
      { key: "gestao-loja", label: "Gestão da Loja", icon: "🛍️", href: "/gestao-loja", badge: "POD" },
    ],
  },
  {
    id: "automacoes",
    step: "⚡",
    title: "AUTOMAÇÕES & IA",
    dashedRail: true,
    items: [
      {
        key: "agentes",
        label: "Central de IA e Briefing Executivo dos Sócios",
        icon: "🤖",
        href: "/gestao-pautas?tab=agentes",
      },
    ],
  },
];

const CREATOR_ITEMS: NavItem[] = [
  { key: "creator", label: "Área do Criador", icon: "🧘", href: "/creator" },
  { key: "treinamentos", label: "Academia Cosmo", icon: "🎬", href: "/treinamentos", badge: "AULAS" },
];

export function PortalSidebar({
  activeKey,
  userRole,
  userEmail,
  onNavigate,
  onLogout,
}: PortalSidebarProps) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleItemClick = (item: { key: PortalNavKey; href: string }) => {
    setMobileOpen(false);
    if (onNavigate) {
      const handled = onNavigate(item.key);
      if (handled === true) return;
    }
    router.push(item.href);
  };

  const handleLogoutClick = async () => {
    setMobileOpen(false);
    if (onLogout) {
      await onLogout();
      return;
    }
    await logoutCurrentUser();
    router.push("/login");
  };

  const isDashboardActive = activeKey === "admin";

  return (
    <>
      {/* Mobile Header Bar */}
      <header className="md:hidden bg-[#1A1D29] border-b border-[#E2B042]/20 p-4 flex items-center justify-between sticky top-0 z-30 shrink-0 print:hidden">
        <div
          onClick={() => handleItemClick({ key: userRole === "admin" ? "admin" : "creator", href: userRole === "admin" ? "/admin" : "/creator" })}
          className="flex items-center gap-3 cursor-pointer"
        >
          <img
            src="/logo.png"
            alt="Cosmo Alma TV Logo"
            className="h-8 w-8 object-contain rounded-full border border-[#E2B042]/30 p-0.5 bg-[#111622]"
          />
          <div>
            <div className="text-sm font-bold tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-white via-[#E2B042] to-purple-400 font-[family-name:var(--font-josefin-sans)]">
              COSMO ALMA TV
            </div>
            <div className="text-[9px] uppercase tracking-[0.18em] text-[#E2B042]">Portal Egrégora</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle variant="icon" />
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Abrir menu de navegação"
            className="text-gray-300 hover:text-white p-1.5 rounded-lg border border-gray-800 bg-[#111622] cursor-pointer"
          >
            {mobileOpen ? (
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {/* Sidebar Desktop & Mobile Drawer */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[268px] bg-[#1A1D29]/95 border-r border-[#E2B042]/20 flex flex-col justify-between transition-transform duration-300 md:translate-x-0 md:static md:h-screen shrink-0 print:hidden ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Logo Brand */}
          <div
            onClick={() => handleItemClick({ key: userRole === "admin" ? "admin" : "creator", href: userRole === "admin" ? "/admin" : "/creator" })}
            className="flex items-center gap-3 py-5 px-5 border-b border-gray-800/90 cursor-pointer shrink-0"
          >
            <img
              src="/logo.png"
              alt="Cosmo Alma TV Logo"
              className="h-10 w-10 object-contain rounded-full border border-[#E2B042]/30 p-0.5 bg-[#111622] mystic-glow"
            />
            <div>
              <h1 className="text-sm font-bold tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-white via-[#E2B042] to-purple-400 font-[family-name:var(--font-josefin-sans)]">
                COSMO ALMA TV
              </h1>
              <p className="text-[9px] uppercase tracking-[0.2em] text-[#E2B042]">Portal Egrégora CMS</p>
            </div>
          </div>

          {/* Scrollable Navigation Tree */}
          <nav className="flex-1 overflow-y-auto px-3.5 py-4 space-y-4">
            {userRole === "admin" ? (
              <>
                {/* 0. Dashboard Principal (Destaque Topo) */}
                <button
                  type="button"
                  onClick={() => handleItemClick({ key: "admin", href: "/admin" })}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold tracking-wide transition-all duration-200 flex items-center gap-2.5 cursor-pointer ${
                    isDashboardActive
                      ? "bg-[#E2B042] text-[#111622] shadow-[0_0_16px_rgba(226,176,66,0.3)]"
                      : "bg-[#111622]/70 text-white hover:bg-[#111622] border border-gray-800 hover:border-[#E2B042]/30"
                  }`}
                >
                  <span className="text-sm leading-none">⊞</span>
                  <span>Dashboard</span>
                </button>

                {/* Grupos Numerados em Linha do Tempo */}
                <div className="space-y-4 pt-1">
                  {ADMIN_GROUPS.map((group) => {
                    const groupActive = group.items.some((i) => i.key === activeKey);
                    return (
                      <div key={group.id} className="space-y-1.5">
                        {/* Cabeçalho do Grupo com Círculo Numerado */}
                        <div className="flex items-center gap-2.5 px-1">
                          <span
                            className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 border transition-colors ${
                              groupActive
                                ? "border-[#E2B042] text-[#E2B042] bg-[#E2B042]/15"
                                : "border-gray-600/80 text-gray-400 bg-[#111622]"
                            }`}
                          >
                            {group.step}
                          </span>
                          <span
                            className={`text-[10px] font-bold uppercase tracking-[0.14em] ${
                              groupActive ? "text-[#E2B042]" : "text-gray-400"
                            }`}
                          >
                            {group.title}
                          </span>
                        </div>

                        {/* Subitens com Linha Vertical Conectora */}
                        <div
                          className={`ml-[13px] pl-3.5 space-y-1 border-l ${
                            group.dashedRail ? "border-dashed" : "border-solid"
                          } ${groupActive ? "border-[#E2B042]/45" : "border-gray-800"}`}
                        >
                          {group.items.map((item) => {
                            const isActive = activeKey === item.key;
                            return (
                              <button
                                key={item.key}
                                type="button"
                                onClick={() => handleItemClick(item)}
                                className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-all duration-200 flex items-center justify-between gap-2 cursor-pointer group ${
                                  isActive
                                    ? "bg-[#E2B042] text-[#111622] font-bold shadow-[0_0_14px_rgba(226,176,66,0.28)]"
                                    : "text-gray-300 hover:bg-[#111622] hover:text-white font-medium"
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span className="text-sm leading-none shrink-0">{item.icon}</span>
                                  <span className="leading-snug">{item.label}</span>
                                </span>
                                {item.badge && (
                                  <span
                                    className={`px-1.5 py-0.5 text-[9px] font-bold rounded-full shrink-0 ${
                                      isActive
                                        ? "bg-[#111622]/20 text-[#111622]"
                                        : "bg-[#E2B042]/15 text-[#E2B042] border border-[#E2B042]/35 group-hover:bg-[#E2B042] group-hover:text-[#111622]"
                                    }`}
                                  >
                                    {item.badge}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              /* Menu Simplificado do Criador */
              <div className="space-y-1.5">
                {CREATOR_ITEMS.map((item) => {
                  const isActive = activeKey === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleItemClick(item)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 flex items-center justify-between gap-2 cursor-pointer ${
                        isActive
                          ? "bg-[#E2B042] text-[#111622] font-bold shadow-[0_0_15px_rgba(226,176,66,0.3)]"
                          : "text-gray-300 hover:bg-[#111622] hover:text-white border border-transparent hover:border-[#E2B042]/20"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span>{item.icon}</span>
                        <span>{item.label}</span>
                      </span>
                      {item.badge && (
                        <span
                          className={`px-1.5 py-0.5 text-[9px] font-bold rounded-full ${
                            isActive
                              ? "bg-[#111622]/20 text-[#111622]"
                              : "bg-[#E2B042]/20 text-[#E2B042] border border-[#E2B042]/40"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </nav>
        </div>

        {/* Rodapé: Tema + Usuário + Sair */}
        <div className="p-3.5 border-t border-gray-800 bg-[#111622]/50 space-y-2.5 shrink-0">
          <ThemeToggle variant="sidebar" />
          <div className="flex flex-col gap-1.5 pt-0.5">
            {userEmail && (
              <span className="text-[10px] text-gray-400 font-mono truncate" title={userEmail}>
                👤 {userEmail}
              </span>
            )}
            <span className="text-[9px] text-[#E2B042] font-semibold uppercase tracking-wider">
              Função: {userRole === "admin" ? "Administrador" : "Criador"}
            </span>
            <button
              type="button"
              onClick={handleLogoutClick}
              className="mt-1 w-full text-center px-3 py-2 rounded-lg text-xs font-semibold bg-red-950/40 text-red-400 hover:text-red-300 border border-red-900/50 hover:bg-red-900/30 transition-all cursor-pointer flex items-center justify-center gap-1.5"
            >
              <span>🚪</span>
              <span>Sair</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Overlay Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
    </>
  );
}
