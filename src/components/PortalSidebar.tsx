"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { logoutCurrentUser } from "@/lib/client-auth";
import {
  AdminVideoJobsMonitor,
  VideoJobsMonitorSummary,
} from "@/components/editores/AdminVideoJobsMonitor";

export type PortalNavKey =
  | "admin"
  | "convites"
  | "onboarding"
  | "financeiro"
  | "treinamentos"
  | "gestao-insights"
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
  pendingFinanceCount?: number;
  onNavigate?: (key: PortalNavKey) => boolean | void;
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
    title: "Gestão",
    items: [
      { key: "convites", label: "Gerenciador de Convites", icon: "confirmation_number", href: "/convites" },
      { key: "onboarding", label: "Onboarding Público", icon: "person_add", href: "/onboarding" },
      { key: "financeiro", label: "Controle Financeiro", icon: "account_balance", href: "/financeiro" },
      { key: "treinamentos", label: "Academia Cosmo", icon: "school", href: "/treinamentos" },
      { key: "gestao-insights", label: "Insights do Canal", icon: "insights", href: "/gestao/insights" },
    ],
  },
  {
    id: "producao",
    step: "2",
    title: "Linha de Produção",
    items: [
      { key: "gestao-pautas", label: "Gestão de Pautas", icon: "calendar_month", href: "/gestao-pautas" },
      { key: "creator", label: "Área do Criador", icon: "edit_note", href: "/creator" },
      { key: "gestao-editores", label: "Gestão de Editores", icon: "movie_edit", href: "/gestao-editores" },
      { key: "otimizador-youtube", label: "Otimizador YouTube", icon: "trending_up", href: "/otimizador-youtube" },
    ],
  },
  {
    id: "monetizacao",
    step: "3",
    title: "Monetização",
    items: [
      { key: "gestao-loja", label: "Gestão da Loja", icon: "storefront", href: "/gestao-loja", badge: "POD" },
    ],
  },
  {
    id: "automacoes",
    step: "⚡",
    title: "Automações & IA",
    dashedRail: true,
    items: [
      {
        key: "agentes",
        label: "Central de IA e Briefing Executivo dos Sócios",
        icon: "smart_toy",
        href: "/gestao-pautas?tab=agentes",
      },
    ],
  },
];

const CREATOR_ITEMS: NavItem[] = [
  { key: "creator", label: "Área do Criador", icon: "edit_note", href: "/creator" },
  { key: "treinamentos", label: "Academia Cosmo", icon: "school", href: "/treinamentos", badge: "AULAS" },
];

function getInitials(email?: string | null, role?: "admin" | "creator"): string {
  if (!email) return role === "admin" ? "AD" : "CR";
  const prefix = email.split("@")[0] || "";
  const parts = prefix.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return prefix.slice(0, 2).toUpperCase() || "AD";
}

export function PortalSidebar({
  activeKey,
  userRole,
  userEmail,
  pendingFinanceCount = 0,
  onNavigate,
  onLogout,
}: PortalSidebarProps) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [videoJobsSummary, setVideoJobsSummary] = useState<VideoJobsMonitorSummary>({
    action_required: 0,
    processing: 0,
    failed: 0,
    total: 0,
  });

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
  const initials = getInitials(userEmail, userRole);

  return (
    <>
      {/* Mobile Header Bar (Stitch Shell Parity) */}
      <header className="md:hidden flex items-center justify-between px-4 py-2.5 bg-surface-card border-b border-outline-variant sticky top-0 z-30 shrink-0 print:hidden">
        <div
          onClick={() =>
            handleItemClick({
              key: userRole === "admin" ? "admin" : "creator",
              href: userRole === "admin" ? "/admin" : "/creator",
            })
          }
          className="flex items-center gap-2.5 cursor-pointer"
        >
          <img
            src="/logo.png"
            alt="Cosmo Alma TV"
            className="w-8 h-8 rounded-lg object-contain bg-[#11131B] p-0.5 border border-outline-variant shrink-0"
          />
          <div className="flex flex-col">
            <span className="font-display font-semibold text-sm text-on-surface leading-tight">
              Cosmo Alma TV
            </span>
            <span className="text-[11px] font-medium text-on-surface-variant leading-tight">
              Portal Egrégora
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <ThemeToggle variant="icon" />
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Abrir menu de navegação"
            aria-expanded={mobileOpen}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-on-surface-variant hover:bg-surface-low transition-colors duration-150 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              {mobileOpen ? "close" : "menu"}
            </span>
          </button>
        </div>
      </header>

      {/* Sidebar Desktop & Mobile Drawer (Stitch Shell Parity) */}
      <aside
        aria-label="Navegação principal"
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-surface-card border-r border-outline-variant flex flex-col justify-between transition-transform duration-200 md:translate-x-0 md:static md:h-screen shrink-0 print:hidden ${
          mobileOpen ? "translate-x-0 shadow-xl" : "-translate-x-full"
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Header */}
          <div
            onClick={() =>
              handleItemClick({
                key: userRole === "admin" ? "admin" : "creator",
                href: userRole === "admin" ? "/admin" : "/creator",
              })
            }
            className="flex items-center gap-2.5 px-4 py-4 border-b border-outline-variant cursor-pointer shrink-0"
          >
            <img
              src="/logo.png"
              alt="Cosmo Alma TV"
              className="w-9 h-9 rounded-lg object-contain bg-[#11131B] p-1 border border-outline-variant shrink-0"
            />
            <div className="flex flex-col min-w-0">
              <span className="font-display font-semibold text-sm text-on-surface leading-tight truncate">
                Cosmo Alma TV
              </span>
              <span className="text-[11px] font-medium text-on-surface-variant leading-tight">
                Portal Egrégora
              </span>
            </div>
          </div>

          {/* Scrollable Navigation Tree */}
          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
            {userRole === "admin" ? (
              <>
                {/* Primary Item: Dashboard */}
                <div>
                  <button
                    type="button"
                    onClick={() => handleItemClick({ key: "admin", href: "/admin" })}
                    aria-current={isDashboardActive ? "page" : undefined}
                    className={`w-full text-left px-3 py-2 rounded-lg text-[13px] transition-colors duration-150 flex items-center gap-2.5 cursor-pointer ${
                      isDashboardActive
                        ? "bg-surface-low text-primary font-semibold"
                        : "text-on-surface-variant hover:bg-surface-low hover:text-on-surface font-medium"
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-[20px] ${
                        isDashboardActive ? "material-symbols-filled text-primary" : ""
                      }`}
                      aria-hidden="true"
                    >
                      dashboard
                    </span>
                    <span>Dashboard</span>
                  </button>
                </div>

                {/* Numbered Groups with Subtle Connector Rail */}
                <div className="space-y-4">
                  {ADMIN_GROUPS.map((group) => {
                    const groupActive = group.items.some((i) => i.key === activeKey);
                    return (
                      <div key={group.id} className="space-y-1.5">
                        <div className="flex items-center gap-2 px-1">
                          <span
                            className={`w-[18px] h-[18px] rounded-full text-[10px] font-semibold flex items-center justify-center shrink-0 border transition-colors ${
                              groupActive
                                ? "border-primary text-primary bg-surface-low"
                                : "border-outline-variant text-outline bg-surface"
                            }`}
                          >
                            {group.step}
                          </span>
                          <span
                            className={`text-[11px] font-semibold uppercase tracking-[0.06em] ${
                              groupActive ? "text-primary" : "text-on-surface-variant"
                            }`}
                          >
                            {group.title}
                          </span>
                        </div>

                        <div
                          className={`ml-[12px] pl-2.5 space-y-0.5 border-l ${
                            group.dashedRail ? "border-dashed" : "border-solid"
                          } ${groupActive ? "border-primary/40" : "border-outline-variant"}`}
                        >
                          {group.items.map((item) => {
                            const isActive = activeKey === item.key;
                            const showNumericBadge =
                              item.key === "financeiro" && pendingFinanceCount > 0;
                            const showVideoActionBadge =
                              item.key === "gestao-editores" &&
                              videoJobsSummary.action_required > 0;
                            const showVideoRunningBadge =
                              item.key === "gestao-editores" &&
                              !showVideoActionBadge &&
                              videoJobsSummary.processing > 0;
                            return (
                              <button
                                key={item.key}
                                type="button"
                                onClick={() => handleItemClick(item)}
                                aria-current={isActive ? "page" : undefined}
                                className={`w-full text-left px-2.5 py-2 rounded-lg text-[13px] transition-colors duration-150 flex items-center justify-between gap-2 cursor-pointer ${
                                  isActive
                                    ? "bg-surface-low text-primary font-semibold"
                                    : "text-on-surface-variant hover:bg-surface-low hover:text-on-surface font-normal"
                                }`}
                              >
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className={`material-symbols-outlined text-[19px] shrink-0 ${
                                      isActive ? "material-symbols-filled text-primary" : ""
                                    }`}
                                    aria-hidden="true"
                                  >
                                    {item.icon}
                                  </span>
                                  <span className="leading-snug">{item.label}</span>
                                </span>

                                {showVideoActionBadge ? (
                                  <span
                                    role="status"
                                    title="Edição IA aguardando sua revisão/aprovação"
                                    className="inline-flex items-center justify-center min-w-[24px] h-5 px-1.5 rounded-full bg-[#E2B042] text-[#111622] text-[10px] font-extrabold tabular-nums shrink-0"
                                  >
                                    ✋ {videoJobsSummary.action_required}
                                  </span>
                                ) : showVideoRunningBadge ? (
                                  <span
                                    role="status"
                                    title="Edição IA processando em segundo plano"
                                    className="inline-flex items-center justify-center min-w-[24px] h-5 px-1.5 rounded-full bg-[#0035B9]/15 text-[#0035B9] dark:text-blue-300 text-[10px] font-bold tabular-nums shrink-0"
                                  >
                                    ⏳ {videoJobsSummary.processing}
                                  </span>
                                ) : showNumericBadge ? (
                                  <span
                                    role="status"
                                    className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-semibold tabular-nums shrink-0"
                                  >
                                    {pendingFinanceCount}
                                  </span>
                                ) : item.badge ? (
                                  <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-semibold shrink-0">
                                    {item.badge}
                                  </span>
                                ) : null}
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
              /* Simplified Creator Navigation */
              <div className="space-y-1">
                <span className="px-2.5 block text-[11px] font-semibold uppercase tracking-[0.06em] text-on-surface-variant mb-2">
                  Espaço do Criador
                </span>
                {CREATOR_ITEMS.map((item) => {
                  const isActive = activeKey === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleItemClick(item)}
                      aria-current={isActive ? "page" : undefined}
                      className={`w-full text-left px-3 py-2.5 rounded-lg text-[13px] transition-colors duration-150 flex items-center justify-between gap-2 cursor-pointer ${
                        isActive
                          ? "bg-surface-low text-primary font-semibold"
                          : "text-on-surface-variant hover:bg-surface-low hover:text-on-surface font-medium"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`material-symbols-outlined text-[20px] ${
                            isActive ? "material-symbols-filled text-primary" : ""
                          }`}
                          aria-hidden="true"
                        >
                          {item.icon}
                        </span>
                        <span>{item.label}</span>
                      </span>
                      {item.badge && (
                        <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-semibold">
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

        {/* Clean Stitch Footer */}
        <div className="p-3 border-t border-outline-variant bg-surface-card space-y-2.5 shrink-0">
          <ThemeToggle variant="sidebar" />

          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant text-xs font-semibold shrink-0">
                {initials}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-semibold text-on-surface truncate">
                  {userRole === "admin" ? "Administração" : "Criador Parceiro"}
                </span>
                <span
                  className="text-[11px] text-on-surface-variant truncate"
                  title={userEmail || "Condomínio Egrégora"}
                >
                  {userEmail || "Condomínio Egrégora"}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogoutClick}
              title="Sair do Portal"
              aria-label="Sair do Portal"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:text-error hover:bg-error-container/60 transition-colors duration-150 cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                logout
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Overlay Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Monitor Global de Edição IA em 2º Plano (Exclusivo Admin) */}
      {userRole === "admin" && (
        <AdminVideoJobsMonitor onSummaryChange={setVideoJobsSummary} />
      )}
    </>
  );
}
