"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { supabase } from "@/lib/supabase";
import { isUserAdmin } from "@/lib/auth";

type LojaTab = "projecao" | "premissas";

interface ProductPremise {
  id: string;
  name: string;
  sku: string;
  cost: number; // Custo API Dimona
  price: number; // Preço no WooCommerce
  initialVolume: number; // Volume Mês 1
}

interface LojaState {
  growthRatePct: number;
  adsBudgetBase: number;
  gatewayFeePct: number;
  gatewayFeeFixed: number;
  itemsPerOrder: number;
  hostingCost: number;
  domainCost: number;
  otherFixedCost: number;
  products: ProductPremise[];
}

const DEFAULT_LOJA_STATE: LojaState = {
  growthRatePct: 8.0,
  adsBudgetBase: 400.0,
  gatewayFeePct: 3.5, // Gateway Pagar.me / Asaas / Mercado Pago no WooCommerce
  gatewayFeeFixed: 0.35,
  itemsPerOrder: 1.0,
  hostingCost: 0.0, // Hospedagem já absorvida na infraestrutura existente
  domainCost: 3.33,
  otherFixedCost: 0.0,
  products: [
    {
      id: "tshirt",
      name: "T-Shirt Algodão Classic / Quality",
      sku: "TSHIRT-CLASSIC",
      cost: 36.9, // Custo base API Dimona
      price: 79.9, // Preço de vitrine
      initialVolume: 30
    },
    {
      id: "mug",
      name: "Caneca de Porcelana 325ml",
      sku: "MUG-CERAMIC-325",
      cost: 29.9,
      price: 59.9,
      initialVolume: 15
    },
    {
      id: "ecobag",
      name: "Ecobag Algodão G",
      sku: "ECOBAG-COTTON-L",
      cost: 20.9,
      price: 49.9,
      initialVolume: 15
    }
  ]
};

const STORAGE_KEY = "cosmo_gestao_loja_premissas_v1";

function fmtBRL(val: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(val);
}

export default function GestaoLojaPage() {
  const router = useRouter();
  const pathname = usePathname();

  // Route syncing: /gestao-loja/projecao ou /gestao-loja/premissas
  const tabFromSlug = (slug?: string): LojaTab => (slug === "premissas" ? "premissas" : "projecao");
  const [activeTab, setActiveTabState] = useState<LojaTab>(() => tabFromSlug((pathname || "").split("/").filter(Boolean)[1]));

  const setActiveTab = (tab: LojaTab) => {
    setActiveTabState(tab);
    router.push(`/gestao-loja/${tab}`);
  };

  useEffect(() => {
    setActiveTabState(tabFromSlug((pathname || "").split("/").filter(Boolean)[1]));
  }, [pathname]);

  // Auth & Admin check
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    async function checkAuth() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        setCurrentUser(user);
        if (!user || !isUserAdmin(user)) {
          // Acesso restrito a administradores
          router.push("/");
        }
      } catch (err) {
        console.error("Erro ao verificar autenticação:", err);
      } finally {
        setLoadingAuth(false);
      }
    }
    checkAuth();
  }, [router]);

  // Carregar premissas do localStorage ou padrão
  const [state, setState] = useState<LojaState>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) return JSON.parse(saved);
      } catch (e) {}
    }
    return DEFAULT_LOJA_STATE;
  });

  const savePremissas = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      showToast("Premissas salvas com sucesso!");
    }
  };

  const resetPremissas = () => {
    if (confirm("Deseja restaurar as premissas padrão da loja (WooCommerce + Dimona)?")) {
      setState(DEFAULT_LOJA_STATE);
      if (typeof window !== "undefined") {
        localStorage.removeItem(STORAGE_KEY);
      }
      showToast("Premissas restauradas para os valores padrão.");
    }
  };

  // Unit Economics
  const unitEconomics = useMemo(() => {
    return state.products.map(p => {
      const margin = p.price - p.cost;
      const marginPct = p.price > 0 ? (margin / p.price) * 100 : 0;
      return {
        ...p,
        margin,
        marginPct
      };
    });
  }, [state.products]);

  // Projeção Financeira 12 Meses
  const projections = useMemo(() => {
    const list = [];
    const growth = state.growthRatePct / 100;
    const feeRate = state.gatewayFeePct / 100;
    const feeFixed = state.gatewayFeeFixed;
    const itemsPerOrder = Math.max(1, state.itemsPerOrder);
    const fixedBase = state.hostingCost + state.domainCost + state.otherFixedCost;

    let cumulativeCash = 0;

    for (let m = 1; m <= 12; m++) {
      const factor = Math.pow(1 + growth, m - 1);

      // Volume por produto
      const productVolumes = state.products.map(p => ({
        ...p,
        units: Math.round(p.initialVolume * factor)
      }));

      const totalUnits = productVolumes.reduce((acc, curr) => acc + curr.units, 0);
      const totalOrders = Math.max(1, Math.ceil(totalUnits / itemsPerOrder));

      // Faturamento Bruto e CMV Dimona
      const grossRevenue = productVolumes.reduce((acc, curr) => acc + (curr.units * curr.price), 0);
      const totalCMV = productVolumes.reduce((acc, curr) => acc + (curr.units * curr.cost), 0);

      // Taxas Gateway no WooCommerce
      const gatewayFees = (grossRevenue * feeRate) + (totalOrders * feeFixed);

      // Margem de Contribuição Operacional
      const contributionMargin = grossRevenue - totalCMV - gatewayFees;

      // Marketing com escalonamento suave
      const currentAds = state.adsBudgetBase * (1 + ((m - 1) * 0.04));
      const totalFixedCosts = fixedBase + currentAds;

      // Lucro Líquido Operacional
      const netProfit = contributionMargin - totalFixedCosts;
      cumulativeCash += netProfit;

      // Repasses do Fundo de Partilha 70/30 da Loja
      const retencaoAdm30 = netProfit > 0 ? netProfit * 0.30 : 0;
      const fundoPartilha70 = netProfit > 0 ? netProfit * 0.70 : 0;

      list.push({
        month: m,
        monthLabel: `Mês ${m}`,
        totalUnits,
        totalOrders,
        grossRevenue,
        totalCMV,
        gatewayFees,
        contributionMargin,
        currentAds,
        totalFixedCosts,
        netProfit,
        cumulativeCash,
        retencaoAdm30,
        fundoPartilha70,
        productVolumes
      });
    }

    return list;
  }, [state]);

  const m1 = projections[0];
  const m12 = projections[11];

  // Break-even
  const avgContributionPerUnit = m1.totalUnits > 0 ? m1.contributionMargin / m1.totalUnits : 1;
  const breakEvenUnits = Math.ceil(m1.totalFixedCosts / (avgContributionPerUnit || 1));
  const avgPricePerUnit = m1.totalUnits > 0 ? m1.grossRevenue / m1.totalUnits : 0;
  const breakEvenRev = breakEvenUnits * avgPricePerUnit;
  const capGiroSugerido = Math.round((m1.totalCMV * 0.5) / 100) * 100;

  // Exportar Projeção para CSV
  const exportToCSV = () => {
    const headers = [
      "Mês",
      "Peças Vendidas",
      "Pedidos",
      "Faturamento Bruto (R$)",
      "CMV Dimona (R$)",
      "Taxas Gateway (R$)",
      "Margem Contribuição (R$)",
      "Custos Fixos + Ads (R$)",
      "Lucro Líquido (R$)",
      "Caixa Acumulado (R$)",
      "Fundo Criadores 70% (R$)"
    ];

    const rows = projections.map(p => [
      p.monthLabel,
      p.totalUnits,
      p.totalOrders,
      p.grossRevenue.toFixed(2),
      p.totalCMV.toFixed(2),
      p.gatewayFees.toFixed(2),
      p.contributionMargin.toFixed(2),
      p.totalFixedCosts.toFixed(2),
      p.netProfit.toFixed(2),
      p.cumulativeCash.toFixed(2),
      p.fundoPartilha70.toFixed(2)
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(";"), ...rows.map(e => e.join(";"))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `projecao_loja_cosmo_alma_tv_12m.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("Planilha CSV da projeção exportada com sucesso!");
  };

  // Coordenadas para o gráfico SVG de fluxo de caixa acumulado
  const svgChart = useMemo(() => {
    const w = 700;
    const h = 220;
    const padX = 40;
    const padY = 30;

    const values = projections.map(p => p.cumulativeCash);
    const maxVal = Math.max(...values, 5000);
    const minVal = Math.min(...values, 0);
    const range = maxVal - minVal || 1;

    const pts = projections.map((p, i) => {
      const x = padX + (i * ((w - 2 * padX) / 11));
      const y = h - padY - ((p.cumulativeCash - minVal) / range) * (h - 2 * padY);
      return { x, y, cash: p.cumulativeCash, profit: p.netProfit, month: p.monthLabel };
    });

    const pathLine = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    const pathArea = `${pathLine} L ${pts[pts.length - 1].x.toFixed(1)} ${(h - padY).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(h - padY).toFixed(1)} Z`;

    return { w, h, pts, pathLine, pathArea, maxVal, minVal };
  }, [projections]);

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-[#0B0E14] flex items-center justify-center text-[#E2B042]">
        <div className="flex flex-col items-center gap-3">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#E2B042]"></div>
          <span className="text-xs tracking-widest uppercase">Carregando Gestão da Loja...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0E14] text-gray-100 flex flex-col selection:bg-[#E2B042] selection:text-black">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#1A1D29] border border-[#E2B042] text-[#E2B042] px-5 py-3 rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.6)] flex items-center gap-3 animate-fade-in text-sm font-medium">
          <span>✨</span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header Superior */}
      <header className="border-b border-[#2D3142] bg-[#111622]/90 backdrop-blur sticky top-0 z-30 px-4 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            onClick={() => router.push("/")}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-300 hover:text-white bg-[#1A1D29] hover:bg-[#222736] border border-[#2D3142] transition-all cursor-pointer flex items-center gap-1.5"
          >
            ← Painel Geral
          </button>
          <div className="h-5 w-[1px] bg-[#2D3142]" />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl">🛍️</span>
              <h1 className="font-bold text-base sm:text-lg tracking-wide text-white flex items-center gap-2">
                Gestão da Loja & POD
                <span className="text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 rounded bg-[#E2B042]/10 text-[#E2B042] border border-[#E2B042]/20">
                  WooCommerce + Dimona API
                </span>
              </h1>
            </div>
            <p className="text-xs text-gray-400 hidden sm:block">
              Simulador financeiro, unit economics de impressão sob demanda e partilha com criadores (70/30)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <ThemeToggle />
          <button
            onClick={exportToCSV}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1A1D29] hover:bg-[#222736] border border-[#2D3142] text-gray-200 transition-all cursor-pointer flex items-center gap-1.5"
            title="Baixar planilha de projeção 12M"
          >
            <span>📥</span>
            <span>Exportar CSV</span>
          </button>
        </div>
      </header>

      {/* Navegação de Abas */}
      <div className="border-b border-[#2D3142] bg-[#0E121B] px-4 sm:px-8 flex items-center justify-between">
        <nav className="flex space-x-2 sm:space-x-4 py-2">
          <button
            onClick={() => setActiveTab("projecao")}
            className={`px-4 py-2 rounded-lg text-xs font-bold tracking-wider uppercase transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "projecao"
                ? "bg-[#1A1D29] text-[#E2B042] border border-[#E2B042]/40 shadow-sm"
                : "text-gray-400 hover:text-white hover:bg-[#141824]"
            }`}
          >
            <span>📊</span>
            <span>Projeção & Fluxo de Caixa (12 Meses)</span>
          </button>

          <button
            onClick={() => setActiveTab("premissas")}
            className={`px-4 py-2 rounded-lg text-xs font-bold tracking-wider uppercase transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "premissas"
                ? "bg-[#1A1D29] text-[#E2B042] border border-[#E2B042]/40 shadow-sm"
                : "text-gray-400 hover:text-white hover:bg-[#141824]"
            }`}
          >
            <span>⚙️</span>
            <span>Premissas & Catálogo POD</span>
          </button>
        </nav>

        <span className="text-[11px] text-gray-400 font-mono hidden md:block">
          Crescimento projetado: <strong className="text-[#E2B042]">+{state.growthRatePct}%/mês</strong>
        </span>
      </div>

      {/* Conteúdo Principal */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 space-y-6 flex-1">
        
        {/* Banner Informativo da Arquitetura */}
        <div className="bg-gradient-to-r from-[#1A1D29] to-[#111622] border border-[#E2B042]/20 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <span className="text-2xl">✨</span>
            <div>
              <p className="font-semibold text-white">
                Operação Própria: <span className="text-[#E2B042]">WooCommerce + Integração API Dimona</span>
              </p>
              <p className="text-gray-400 text-[11px] mt-0.5">
                Custos de plataforma terceirizada zerados. O lucro líquido da loja alimenta diretamente o <strong>Fundo de Partilha Mútua dos Criadores (70%)</strong> após retenção administrativa (30%).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
              Zero Taxas Nuvemshop
            </span>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#E2B042]/10 text-[#E2B042] border border-[#E2B042]/30">
              API POD Direta
            </span>
          </div>
        </div>

        {/* 4 Cards de Métricas Principais */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#1A1D29] border border-gray-800 p-5 rounded-xl relative overflow-hidden">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 block mb-1">
              Faturamento Bruto Mês 1
            </span>
            <span className="text-2xl font-bold font-mono text-white block">
              {fmtBRL(m1.grossRevenue)}
            </span>
            <span className="text-[11px] text-gray-400 mt-1 block">
              {m1.totalUnits} peças ({m1.totalOrders} pedidos)
            </span>
            <div className="absolute -right-4 -bottom-4 w-12 h-12 bg-emerald-500/10 rounded-full blur-lg" />
          </div>

          <div className="bg-[#1A1D29] border border-gray-800 p-5 rounded-xl relative overflow-hidden">
            <div className="flex justify-between items-center mb-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                Lucro Líquido Mês 1
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#E2B042]/10 text-[#E2B042]">
                {((m1.netProfit / m1.grossRevenue) * 100).toFixed(1)}% líq.
              </span>
            </div>
            <span className="text-2xl font-bold font-mono text-emerald-400 block">
              {fmtBRL(m1.netProfit)}
            </span>
            <span className="text-[11px] text-gray-400 mt-1 block">
              Pós-CMV Dimona, Gateway e Ads
            </span>
            <div className="absolute -right-4 -bottom-4 w-12 h-12 bg-[#E2B042]/10 rounded-full blur-lg" />
          </div>

          <div className="bg-[#1A1D29] border border-gray-800 p-5 rounded-xl relative overflow-hidden">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 block mb-1">
              Ponto de Equilíbrio (Break-Even)
            </span>
            <span className="text-2xl font-bold font-mono text-amber-400 block">
              {breakEvenUnits} peças/mês
            </span>
            <span className="text-[11px] text-gray-400 mt-1 block">
              ou receita de {fmtBRL(breakEvenRev)}
            </span>
            <div className="absolute -right-4 -bottom-4 w-12 h-12 bg-amber-500/10 rounded-full blur-lg" />
          </div>

          <div className="bg-[#1A1D29] border border-gray-800 p-5 rounded-xl relative overflow-hidden">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 block mb-1">
              Caixa Acumulado 12M
            </span>
            <span className="text-2xl font-bold font-mono text-purple-400 block">
              {fmtBRL(m12.cumulativeCash)}
            </span>
            <span className="text-[11px] text-gray-400 mt-1 block">
              Giro Sugerido: <strong className="text-white">{fmtBRL(capGiroSugerido)}</strong>
            </span>
            <div className="absolute -right-4 -bottom-4 w-12 h-12 bg-purple-500/10 rounded-full blur-lg" />
          </div>
        </div>

        {/* ABA 1: PROJEÇÃO & FLUXO DE CAIXA */}
        {activeTab === "projecao" && (
          <div className="space-y-6">
            
            {/* Gráfico SVG de Fluxo de Caixa Acumulado */}
            <div className="bg-[#1A1D29] border border-gray-800 p-6 rounded-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-800 pb-4">
                <div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <span>📈</span> Curva de Lucro Líquido & Caixa Acumulado (12 Meses)
                  </h3>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Evolução financeira considerando expansão média de +{state.growthRatePct}% ao mês
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-mono">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-[#E2B042]"></span>
                    <span>Caixa Acumulado</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-emerald-400"></span>
                    <span>Lucro Mensal</span>
                  </div>
                </div>
              </div>

              {/* SVG Area Chart */}
              <div className="w-full overflow-x-auto">
                <svg viewBox={`0 0 ${svgChart.w} ${svgChart.h}`} className="w-full h-56 select-none">
                  <defs>
                    <linearGradient id="lojaAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#E2B042" stopOpacity="0.35" />
                      <stop offset="100%" stopColor="#E2B042" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  {/* Linhas de Grade Horizontais */}
                  {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
                    const y = 30 + pct * (svgChart.h - 60);
                    return (
                      <line
                        key={i}
                        x1="35"
                        y1={y}
                        x2={svgChart.w - 35}
                        y2={y}
                        stroke="#2D3142"
                        strokeDasharray="4 4"
                        strokeWidth="0.8"
                      />
                    );
                  })}

                  {/* Área e Linha de Caixa */}
                  <path d={svgChart.pathArea} fill="url(#lojaAreaGrad)" />
                  <path d={svgChart.pathLine} fill="none" stroke="#E2B042" strokeWidth="2.5" />

                  {/* Pontos Interativos */}
                  {svgChart.pts.map((pt, i) => (
                    <g key={i} className="cursor-pointer group">
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r="4"
                        fill="#0B0E14"
                        stroke="#E2B042"
                        strokeWidth="2"
                        className="transition-transform group-hover:scale-150"
                      />
                      {/* Tooltip de valor */}
                      <text
                        x={pt.x}
                        y={pt.y - 10}
                        textAnchor="middle"
                        fill="#E2B042"
                        fontSize="9"
                        fontFamily="monospace"
                        fontWeight="bold"
                        className="opacity-80 group-hover:opacity-100"
                      >
                        {fmtBRL(pt.cash).replace("R$", "")}
                      </text>
                      {/* Rótulo do Mês */}
                      <text
                        x={pt.x}
                        y={svgChart.h - 10}
                        textAnchor="middle"
                        fill="#94A3B8"
                        fontSize="9"
                        fontFamily="sans-serif"
                      >
                        M{i + 1}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            </div>

            {/* Tabela Detalhada Mês a Mês */}
            <div className="bg-[#1A1D29] border border-gray-800 rounded-xl overflow-hidden shadow-sm">
              <div className="p-4 border-b border-gray-800 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <span>📑</span> Demonstrativo Financeiro Mensal (12 Meses)
                </h3>
                <span className="text-[11px] text-gray-400">
                  Valores líquidos apurados após produção Dimona e taxas de gateway
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#111622] text-gray-400 uppercase text-[10px] tracking-wider border-b border-gray-800">
                    <tr>
                      <th className="py-3 px-4">Mês</th>
                      <th className="py-3 px-3 text-center">Peças</th>
                      <th className="py-3 px-3 text-right">Faturamento</th>
                      <th className="py-3 px-3 text-right text-red-400">CMV Dimona</th>
                      <th className="py-3 px-3 text-right text-red-400">Gateway</th>
                      <th className="py-3 px-3 text-right">Margem Contrib.</th>
                      <th className="py-3 px-3 text-right text-gray-400">Fixos + Ads</th>
                      <th className="py-3 px-3 text-right font-bold text-emerald-400">Lucro Líquido</th>
                      <th className="py-3 px-3 text-right font-bold text-purple-400">Fundo Criadores (70%)</th>
                      <th className="py-3 px-4 text-right font-bold text-[#E2B042]">Caixa Acumulado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/60 font-mono">
                    {projections.map(row => (
                      <tr key={row.month} className="hover:bg-[#141824] transition-colors">
                        <td className="py-3 px-4 font-bold text-white">{row.monthLabel}</td>
                        <td className="py-3 px-3 text-center text-gray-300">{row.totalUnits}</td>
                        <td className="py-3 px-3 text-right text-white font-medium">{fmtBRL(row.grossRevenue)}</td>
                        <td className="py-3 px-3 text-right text-red-400/90">- {fmtBRL(row.totalCMV)}</td>
                        <td className="py-3 px-3 text-right text-red-400/80">- {fmtBRL(row.gatewayFees)}</td>
                        <td className="py-3 px-3 text-right text-gray-300">{fmtBRL(row.contributionMargin)}</td>
                        <td className="py-3 px-3 text-right text-gray-400">- {fmtBRL(row.totalFixedCosts)}</td>
                        <td className="py-3 px-3 text-right font-bold text-emerald-400">{fmtBRL(row.netProfit)}</td>
                        <td className="py-3 px-3 text-right font-bold text-purple-400">{fmtBRL(row.fundoPartilha70)}</td>
                        <td className="py-3 px-4 text-right font-bold text-[#E2B042]">{fmtBRL(row.cumulativeCash)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        )}

        {/* ABA 2: PREMISSAS & CATÁLOGO POD */}
        {activeTab === "premissas" && (
          <div className="space-y-6">
            
            {/* Bloco de Catálogo de Produtos e Margens */}
            <div className="bg-[#1A1D29] border border-gray-800 p-6 rounded-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-800 pb-4">
                <div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <span>👕</span> Catálogo Base & Unit Economics (API Dimona + WooCommerce)
                  </h3>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Configure os custos de produção da estamparia, preços de vitrine e volume inicial (Mês 1)
                  </p>
                </div>
                <button
                  onClick={savePremissas}
                  className="px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider bg-[#E2B042] text-black hover:bg-[#d4a034] transition-colors cursor-pointer"
                >
                  Salvar Alterações
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {unitEconomics.map(prod => (
                  <div key={prod.id} className="bg-[#111622] border border-gray-800 p-5 rounded-xl space-y-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <h4 className="font-bold text-white text-sm">{prod.name}</h4>
                        <span className="text-[10px] font-mono text-gray-400">{prod.sku}</span>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20">
                        {prod.marginPct.toFixed(1)}% margem
                      </span>
                    </div>

                    <div className="space-y-3 text-xs">
                      <div>
                        <label className="text-gray-400 block mb-1">Custo Base API Dimona (R$)</label>
                        <input
                          type="number"
                          step="0.10"
                          value={prod.cost}
                          onChange={e => {
                            const val = parseFloat(e.target.value) || 0;
                            setState(prev => ({
                              ...prev,
                              products: prev.products.map(p => p.id === prod.id ? { ...p, cost: val } : p)
                            }));
                          }}
                          className="w-full bg-[#1A1D29] border border-gray-700 rounded-lg px-3 py-2 text-white font-mono focus:border-[#E2B042] outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-gray-400 block mb-1">Preço no WooCommerce (R$)</label>
                        <input
                          type="number"
                          step="0.10"
                          value={prod.price}
                          onChange={e => {
                            const val = parseFloat(e.target.value) || 0;
                            setState(prev => ({
                              ...prev,
                              products: prev.products.map(p => p.id === prod.id ? { ...p, price: val } : p)
                            }));
                          }}
                          className="w-full bg-[#1A1D29] border border-gray-700 rounded-lg px-3 py-2 text-white font-mono focus:border-[#E2B042] outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-gray-400 block mb-1">Volume Projetado Mês 1 (Peças)</label>
                        <input
                          type="number"
                          step="1"
                          value={prod.initialVolume}
                          onChange={e => {
                            const val = parseInt(e.target.value, 10) || 0;
                            setState(prev => ({
                              ...prev,
                              products: prev.products.map(p => p.id === prod.id ? { ...p, initialVolume: val } : p)
                            }));
                          }}
                          className="w-full bg-[#1A1D29] border border-gray-700 rounded-lg px-3 py-2 text-white font-mono focus:border-[#E2B042] outline-none"
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-gray-800 flex justify-between text-xs">
                      <span className="text-gray-400">Margem Unitária:</span>
                      <strong className="text-emerald-400 font-mono font-bold">{fmtBRL(prod.margin)}</strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Parâmetros Gerais do E-commerce & Gateway */}
            <div className="bg-[#1A1D29] border border-gray-800 p-6 rounded-xl space-y-4">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2 border-b border-gray-800 pb-4">
                <span>⚙️</span> Parâmetros Financeiros, Gateway & Anúncios
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <label className="text-gray-400 block mb-1">Crescimento Mensal Composto (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={state.growthRatePct}
                    onChange={e => setState({ ...state, growthRatePct: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-[#111622] border border-gray-700 rounded-lg px-3 py-2 text-white font-mono focus:border-[#E2B042] outline-none"
                  />
                  <span className="text-[10px] text-gray-500 mt-1 block">Expansão orgânica e de tráfego</span>
                </div>

                <div>
                  <label className="text-gray-400 block mb-1">Verba Base Meta Ads (R$/mês)</label>
                  <input
                    type="number"
                    step="50"
                    value={state.adsBudgetBase}
                    onChange={e => setState({ ...state, adsBudgetBase: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-[#111622] border border-gray-700 rounded-lg px-3 py-2 text-white font-mono focus:border-[#E2B042] outline-none"
                  />
                  <span className="text-[10px] text-gray-500 mt-1 block">Campanhas direcionadas</span>
                </div>

                <div>
                  <label className="text-gray-400 block mb-1">Taxa Gateway (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={state.gatewayFeePct}
                    onChange={e => setState({ ...state, gatewayFeePct: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-[#111622] border border-gray-700 rounded-lg px-3 py-2 text-white font-mono focus:border-[#E2B042] outline-none"
                  />
                  <span className="text-[10px] text-gray-500 mt-1 block">Pagar.me / Asaas / Mercado Pago</span>
                </div>

                <div>
                  <label className="text-gray-400 block mb-1">Tarifa Fixa Gateway (R$/pedido)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={state.gatewayFeeFixed}
                    onChange={e => setState({ ...state, gatewayFeeFixed: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-[#111622] border border-gray-700 rounded-lg px-3 py-2 text-white font-mono focus:border-[#E2B042] outline-none"
                  />
                  <span className="text-[10px] text-gray-500 mt-1 block">Custo por transação aprovada</span>
                </div>
              </div>

              <div className="pt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-800">
                <button
                  onClick={resetPremissas}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition-colors cursor-pointer"
                >
                  Restaurar Premissas Padrão
                </button>
                <button
                  onClick={savePremissas}
                  className="px-5 py-2 rounded-lg text-xs font-bold uppercase tracking-wider bg-[#E2B042] text-black hover:bg-[#d4a034] transition-colors cursor-pointer"
                >
                  Salvar Todas as Configurações
                </button>
              </div>
            </div>

          </div>
        )}

      </main>
    </div>
  );
}
