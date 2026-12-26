"use client";

import React, { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ClientAuthUser, fetchCurrentUser, logoutCurrentUser } from "@/lib/client-auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { EstudioPautasV2 } from "@/components/EstudioPautasV2";
import { PortalSidebar, PortalNavKey } from "@/components/PortalSidebar";
import {
  PlaylistPerformanceCard,
  CosmicChecklistCard,
  CosmicGuidelinesCard,
} from "@/components/insights";

// Types
interface Condomino {
  id: string;
  nome_comercial: string;
  razao_social: string;
  cnpj_cpf: string;
  email: string;
  telefone?: string;
  status_operacional: "AGUARDANDO_ASSINATURA" | "ATIVO_PENDENTE_PAGAMENTO" | "ATIVO_ADIMPLENTE" | "SUSPENSO_INADIMPLENCIA" | "BLOQUEADO_ASSIDUIDADE";
  youtube_channel_id: string;
  asaas_customer_id: string;
  zapsign_doc_id?: string;
  zapsign_sign_url?: string;
  chave_pix: string;
  data_onboarding: string;
  videos_entregues_esta_semana: number;
  receita_adsense_gerada: number;
  contrato_vigencia?: {
    assinafy_doc_id: string | null;
    assinafy_doc_name: string | null;
    assinafy_status: string;
    fonte: "assinafy" | "onboarding";
    assinado_em: string | null;
    vence_em: string | null;
    dias_restantes: number | null;
    prazo_meses: number;
    situacao: "expirado" | "expirando" | "vigente" | "pendente_assinatura" | "sem_data";
  } | null;
}

interface LogEntry {
  id: string;
  timestamp: string;
  tipo: "SISTEMA" | "ASAAS" | "YOUTUBE" | "CONTRATO";
  mensagem: string;
}

const DEFAULT_CONDOMINOS: Condomino[] = [
  {
    id: "cond-1",
    nome_comercial: "Paradoxo Casa Ateliê",
    razao_social: "Paradoxo Producoes LTDA",
    cnpj_cpf: "12.345.678/0001-99",
    email: "contato@paradoxo.tv",
    status_operacional: "ATIVO_ADIMPLENTE",
    youtube_channel_id: "UC_paradoxo_123",
    asaas_customer_id: "cus_LhF93kSdjw2",
    chave_pix: "contato@paradoxo.tv",
    data_onboarding: "2026-05-10T14:30:00",
    videos_entregues_esta_semana: 2,
    receita_adsense_gerada: 1450.00
  },
  {
    id: "cond-2",
    nome_comercial: "Astrologia e Luz",
    razao_social: "Maria Silva Astrologia",
    cnpj_cpf: "123.456.789-00",
    email: "maria@astroluz.com.br",
    status_operacional: "ATIVO_PENDENTE_PAGAMENTO",
    youtube_channel_id: "UC_astroluz_456",
    asaas_customer_id: "cus_KjH39sld29",
    chave_pix: "maria@astroluz.com.br",
    data_onboarding: "2026-06-01T09:15:00",
    videos_entregues_esta_semana: 0,
    receita_adsense_gerada: 420.00
  },
  {
    id: "cond-3",
    nome_comercial: "Tarot do Amanhã",
    razao_social: "Tarot Amanha EIRELI",
    cnpj_cpf: "98.765.432/0001-11",
    email: "falecom@tarotamanha.com",
    status_operacional: "SUSPENSO_INADIMPLENCIA",
    youtube_channel_id: "UC_tarot_789",
    asaas_customer_id: "cus_JdS93kd932",
    chave_pix: "98765432000111",
    data_onboarding: "2026-04-15T11:00:00",
    videos_entregues_esta_semana: 1,
    receita_adsense_gerada: 850.00
  }
];

export default function EgrégoraCMS() {
  const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "";
  const [activeTab, setActiveTabState] = useState<"onboarding" | "admin" | "convites" | "creator" | "financeiro">("onboarding");
  const pathname = usePathname();
  const routerNav = useRouter();
  // Cada aba possui sua própria URL (/onboarding, /admin, /convites, /financeiro, /creator).
  // A página é um catch-all, então trocar de aba não remonta o componente.
  const setActiveTab = (tab: "onboarding" | "admin" | "convites" | "creator" | "financeiro") => {
    setActiveTabState(tab);
    if (typeof window !== "undefined") {
      const cur = window.location.pathname.split("/").filter(Boolean)[0];
      if (cur !== tab) {
        routerNav.push(`/${tab}`);
      }
    }
  };
  // Sub-aplicações da Área do Criador: /creator/gerais, /creator/cosmica, /creator/roteiros
  const [creatorSubTab, setCreatorSubTabState] = useState<"gerais" | "cosmica" | "roteiros" | "onboarding">("gerais");
  // Abas de Progressive Disclosure (Design System Stitch) no Dashboard e no Financeiro
  const [adminViewTab, setAdminViewTab] = useState<"operacao" | "sistema">("operacao");
  const [financeiroViewTab, setFinanceiroViewTab] = useState<"conciliacao" | "dre" | "lancamento">("conciliacao");
  const setCreatorSubTab = (sub: "gerais" | "cosmica" | "roteiros" | "onboarding") => {
    setCreatorSubTabState(sub);
    routerNav.push(`/creator/${sub}`);
  };
  // Botão voltar/avançar do navegador: URL -> aba
  useEffect(() => {
    const [seg, sub] = (pathname || "").split("/").filter(Boolean);
    if (seg === "onboarding" || seg === "admin" || seg === "convites" || seg === "creator" || seg === "financeiro") {
      setActiveTabState(seg);
    }
    if (seg === "creator" && (sub === "gerais" || sub === "cosmica" || sub === "roteiros" || sub === "onboarding")) {
      setCreatorSubTabState(sub);
    }
  }, [pathname]);
  const [mounted, setMounted] = useState(false);

  // Financeiro module states
  const [transacoes, setTransacoes] = useState<any[]>([]);
  const [filtroMes, setFiltroMes] = useState<string>(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  });
  const [financeiroLoading, setFinanceiroLoading] = useState(false);
  const [novaTransacaoTipo, setNovaTransacaoTipo] = useState<"ENTRADA" | "SAIDA">("SAIDA");
  const [novaTransacaoDescricao, setNovaTransacaoDescricao] = useState("");
  const [novaTransacaoValor, setNovaTransacaoValor] = useState("");
  const [novaTransacaoCategoria, setNovaTransacaoCategoria] = useState("Tráfego Pago");
  const [novaTransacaoStatus, setNovaTransacaoStatus] = useState<"PAGO" | "PENDENTE">("PAGO");
  const [novaTransacaoData, setNovaTransacaoData] = useState(() => new Date().toISOString().split("T")[0]);
  const [novaTransacaoLoading, setNovaTransacaoLoading] = useState(false);
  const [paginaAtualTransacoes, setPaginaAtualTransacoes] = useState(1);

  // Asaas real-time balance & reconciliation states
  const [asaasBalance, setAsaasBalance] = useState<{
    saldoAsaasReal: number;
    saldoAsaasBloqueado: number;
    saldoAsaasTotal: number;
    saldoSistemaAcumulado: number;
    totalEntradasAcumulado: number;
    totalSaidasAcumulado: number;
    diferencaConciliacao: number;
    isConciliado: boolean;
    isMock: boolean;
  } | null>(null);
  const [loadingAsaasBalance, setLoadingAsaasBalance] = useState(false);
  const [deduplicandoLoading, setDeduplicandoLoading] = useState(false);

  // Relatório Executivo para Sócios
  const [isExecutiveReportOpen, setIsExecutiveReportOpen] = useState(false);
  const [relatorioComentarios, setRelatorioComentarios] = useState("");

  // Categorias states
  const [categorias, setCategorias] = useState<any[]>([]);
  const [isCategoriasModalOpen, setIsCategoriasModalOpen] = useState(false);
  const [novaCategoriaNome, setNovaCategoriaNome] = useState("");
  const [novaCategoriaTipo, setNovaCategoriaTipo] = useState<"ENTRADA" | "SAIDA">("SAIDA");
  const [categoriasLoading, setCategoriasLoading] = useState(false);

  // Histórico de Tráfego Pago (Últimos 6 meses)
  const [historicoTrafego, setHistoricoTrafego] = useState<Array<{
    mesKey: string;
    label: string;
    total: number;
  }>>([]);


  const [condominos, setCondominos] = useState<Condomino[]>([]);
  const [selectedCreatorId, setSelectedCreatorId] = useState<string>("");
  const hasAutoSelectedOwnCreator = React.useRef<boolean>(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const hasLoggedAccess = React.useRef<string | null>(null);

  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<ClientAuthUser | null>(null);
  const [contractDownloadToken, setContractDownloadToken] = useState<string>("");
  const [userRole, setUserRole] = useState<"admin" | "creator" | null>(null);
  useEffect(() => {
    if (activeTab === "financeiro" && userRole === "admin") {
      fetchTransacoes();
      fetchAsaasBalance();
    }
    if (activeTab === "convites" && userRole === "admin") {
      fetchConvites();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, userRole]);
  const [associatedCreator, setAssociatedCreator] = useState<Condomino | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Fechamentos state (AdSense + Loja — Rateio 70/30)
  const [fechamentos, setFechamentos] = useState<any[]>([]);
  const [serverEligibleCount, setServerEligibleCount] = useState<number | null>(null);
  const [closingMonth, setClosingMonth] = useState<string>(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  });
  const [closingAdsense, setClosingAdsense] = useState<string>("");
  const [closingLoja, setClosingLoja] = useState<string>("0");
  const [closingObs, setClosingObs] = useState<string>("");
  const [isAdsenseModalOpen, setIsAdsenseModalOpen] = useState<boolean>(false);
  const [savingClosing, setSavingClosing] = useState<boolean>(false);

  // YouTube Stats State
  const [youtubeStats, setYoutubeStats] = useState<{
    subscriberCount: number;
    viewCount: number;
    videoCount: number;
    title: string;
    thumbnail: string;
    isMock: boolean;
    apiError?: string;
    watchHours365d?: number | null;
    watchHoursGoal?: number;
    watchHoursSource?: "youtube_analytics_oauth" | "config_override" | "analytics_cache" | "milestone_confirmed";
    views365d?: number | null;
    subscribersGained365d?: number | null;
    oauthConnected?: boolean;
    yppTier1Approved?: boolean;
    yppTier2Approved?: boolean;
    watchHoursUpdatedAt?: string;
  } | null>(null);
  const [loadingYoutubeStats, setLoadingYoutubeStats] = useState<boolean>(false);

  // Creator Performance Data State
  const [performanceData, setPerformanceData] = useState<any>(null);
  const [loadingPerformance, setLoadingPerformance] = useState<boolean>(false);

  // Skill 6: Recomendações Personalizadas da Academia Cosmo
  const [academyRecs, setAcademyRecs] = useState<any>(null);
  const [loadingAcademyRecs, setLoadingAcademyRecs] = useState<boolean>(false);

  const [pixQrCode, setPixQrCode] = useState<any>(null);
  const [loadingPixQr, setLoadingPixQr] = useState<boolean>(false);

  const fetchPixQrCode = async (creatorId: string) => {
    if (!creatorId) return;
    setLoadingPixQr(true);
    setPixQrCode(null);
    try {

      const res = await fetch(`${API_BASE_URL}/api/condominos/${creatorId}/pix-qr`, {
        headers: {
        }
      });
      if (res.ok) {
        const data = await res.json();
        setPixQrCode(data);
      } else {
        console.error("Erro ao carregar Pix QR Code");
      }
    } catch (err) {
      console.error("Erro ao obter Pix QR Code:", err);
    } finally {
      setLoadingPixQr(false);
    }
  };

  const fetchPerformanceData = async (creatorId: string) => {
    if (!creatorId) return;
    setLoadingPerformance(true);
    try {

      const res = await fetch(`${API_BASE_URL}/api/condominos/${creatorId}/performance`, {
        headers: {
        }
      });
      if (res.ok) {
        const data = await res.json();
        setPerformanceData(data);
      } else {
        console.error("Erro ao carregar dados de performance");
      }
    } catch (err) {
      console.error("Erro ao obter dados de performance:", err);
    } finally {
      setLoadingPerformance(false);
    }
  };

  const fetchAcademyRecs = async (creatorId: string) => {
    if (!creatorId) return;
    setLoadingAcademyRecs(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/condominos/${creatorId}/academia-recomendacoes`);
      if (res.ok) {
        const data = await res.json();
        setAcademyRecs(data);
      }
    } catch (err) {
      console.error("Erro ao obter recomendações da Academia Cosmo:", err);
    } finally {
      setLoadingAcademyRecs(false);
    }
  };

  useEffect(() => {
    if (selectedCreatorId) {
      setAcademyRecs(null);
      fetchPerformanceData(selectedCreatorId);
      const current = condominos.find(c => c.id === selectedCreatorId);
      if (current && (current.status_operacional === "ATIVO_PENDENTE_PAGAMENTO" || current.status_operacional === "SUSPENSO_INADIMPLENCIA")) {
        fetchPixQrCode(selectedCreatorId);
      }
    }
  }, [selectedCreatorId, condominos]);

  useEffect(() => {
    if (creatorSubTab === "cosmica" && selectedCreatorId && !academyRecs && !loadingAcademyRecs) {
      fetchAcademyRecs(selectedCreatorId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creatorSubTab, selectedCreatorId]);

  const fetchYoutubeStats = async (forceRefresh = false) => {
    setLoadingYoutubeStats(true);
    try {
      const qs = forceRefresh ? "?refresh=1" : "";
      const res = await fetch(`${API_BASE_URL}/api/admin/youtube-stats${qs}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setYoutubeStats(data);
      } else {
        console.warn("API returned error status, using simulated fallback on client.");
        let errMsg = `Código HTTP ${res.status}`;
        try {
          const errData = await res.json();
          errMsg = errData.error || errData.message || errMsg;
        } catch (_) {}
        
        setYoutubeStats({
          subscriberCount: 1820,
          viewCount: 51364,
          videoCount: 60,
          title: "Cosmo Alma TV (Erro Fallback)",
          thumbnail: "",
          isMock: true,
          apiError: errMsg,
          watchHoursGoal: 4000,
          yppTier1Approved: true,
          yppTier2Approved: true,
          watchHoursSource: "milestone_confirmed",
        });
      }
    } catch (err: any) {
      console.error("Erro ao carregar estatísticas do YouTube, usando fallback:", err);
      setYoutubeStats({
        subscriberCount: 1820,
        viewCount: 51364,
        videoCount: 60,
        title: "Cosmo Alma TV (Erro Fallback)",
        thumbnail: "",
        isMock: true,
        apiError: err.message || "Erro de rede",
        watchHoursGoal: 4000,
        yppTier1Approved: true,
        yppTier2Approved: true,
        watchHoursSource: "milestone_confirmed",
      });
    } finally {
      setLoadingYoutubeStats(false);
    }
  };

  // Onboarding Form State
  const [formData, setFormData] = useState({
    nome_completo: "",
    nome_comercial: "",
    razao_social: "",
    cnpj_cpf: "",
    email: "",
    telefone: "",
    youtube_channel_id: "",
    chave_pix: "",
    currentCreatedId: "",
    zapsign_sign_url: "",
    zapsign_doc_id: "",
    genero: "Não declarado",
    estado_civil: "solteiro",
    cep: "",
    endereco: "",
    numero: "",
    complemento: "",
    cidade: "",
    uf: "",
    pais: "Brasil"
  });
  const [docType, setDocType] = useState<"CPF" | "CNPJ">("CPF");
  const [signingContract, setSigningContract] = useState<boolean>(false);
  const [generatedContractText, setGeneratedContractText] = useState<string>("");
  const [isOnboardingCompleted, setIsOnboardingCompleted] = useState<boolean>(false);
  const [formErrors, setFormErrors] = useState<{ email?: string; cnpj_cpf?: string; telefone?: string }>({});
  
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);

  const turnstileContainerRef = React.useRef<HTMLDivElement>(null);
  const turnstileWidgetId = React.useRef<string | null>(null);

  useEffect(() => {
    if (isOnboardingCompleted || signingContract) {
      turnstileWidgetId.current = null;
      setTurnstileToken(null);
      return;
    }

    let active = true;

    const renderTurnstile = () => {
      if (!active) return;
      const container = turnstileContainerRef.current;
      if (!container) return;

      if (typeof window !== "undefined" && (window as any).turnstile) {
        try {
          container.innerHTML = "";
          const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";
          
          turnstileWidgetId.current = (window as any).turnstile.render(container, {
            sitekey: siteKey,
            callback: (token: string) => {
              setTurnstileToken(token);
            },
            "expired-callback": () => {
              setTurnstileToken(null);
            },
            "error-callback": (err: any) => {
              console.error("Turnstile error:", err);
              setTurnstileToken(null);
            },
          });
        } catch (err) {
          console.error("Error rendering Turnstile:", err);
        }
      } else {
        setTimeout(renderTurnstile, 500);
      }
    };

    const timer = setTimeout(renderTurnstile, 100);

    return () => {
      active = false;
      clearTimeout(timer);
      if (turnstileWidgetId.current && typeof window !== "undefined" && (window as any).turnstile) {
        try {
          (window as any).turnstile.remove(turnstileWidgetId.current);
        } catch (e) {
          // ignore
        }
      }
    };
  }, [isOnboardingCompleted, signingContract]);

  const [portalConfigs, setPortalConfigs] = useState({
    whatsapp_link: "https://chat.whatsapp.com/C7nExemploGrupo",
    onboarding_video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    production_guidelines: "1. Frequência: Publique entre 1 a 3 vídeos por semana para manter o engajamento algorítmico.\n2. Qualidade: Vídeos em formato 16:9, resolução mínima 1080p, áudio limpo e sem ruídos.\n3. Identidade Visual: Utilize as vinhetas oficiais fornecidas na biblioteca do canal.",
    support_contact: "Contato direto: suporte@cosmoalmatv.com.br ou pelo Telegram @SuporteCosmo",
    youtube_channel_id: "UCEI3LDmVQceZpC0zagt398Q"
  });
  const [editConfigs, setEditConfigs] = useState({
    whatsapp_link: "",
    onboarding_video_url: "",
    production_guidelines: "",
    support_contact: "",
    youtube_channel_id: ""
  });
  const [isSavingConfigs, setIsSavingConfigs] = useState(false);

  useEffect(() => {
    setEditConfigs(portalConfigs);
  }, [portalConfigs]);

  const fetchConfigs = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/configs`);
      if (res.ok) {
        const data = await res.json();
        setPortalConfigs(data);
      }
    } catch (err) {
      console.error("Error fetching configs:", err);
    }
  };

  const handleSaveConfigs = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingConfigs(true);
    try {

      const res = await fetch(`${API_BASE_URL}/api/configs`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(editConfigs)
      });

      if (!res.ok) {
        const errData = await res.json();
        alert(`Erro ao salvar configurações: ${errData.detail || "Erro desconhecido"}`);
        return;
      }

      alert("Configurações do portal atualizadas com sucesso!");
      await fetchConfigs();
    } catch (err: any) {
      console.error(err);
      alert(`Falha ao conectar com a API: ${err.message}`);
    } finally {
      setIsSavingConfigs(false);
    }
  };

  // Convites Onboarding State (Acesso Seguro)
  const [convitesList, setConvitesList] = useState<any[]>([]);
  const [loadingConvites, setLoadingConvites] = useState(false);
  const [novoConviteNome, setNovoConviteNome] = useState("");
  const [novoConviteEmail, setNovoConviteEmail] = useState("");
  const [novoConviteDias, setNovoConviteDias] = useState(7);
  const [gerandoConvite, setGerandoConvite] = useState(false);
  const [ultimoLinkGerado, setUltimoLinkGerado] = useState<string | null>(null);
  const [copiadoId, setCopiadoId] = useState<string | null>(null);

  // Invite Validation for Public Visitors
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [inviteValidation, setInviteValidation] = useState<{
    status: "idle" | "validating" | "valid" | "invalid" | "none";
    reason?: string;
    email?: string;
    nome_destinatario?: string;
    expira_em?: string;
  }>({ status: "idle" });

  const fetchConvites = async () => {
    try {
      setLoadingConvites(true);

      const res = await fetch(`${API_BASE_URL}/api/admin/convites`, {
        headers: {
        }
      });
      if (res.ok) {
        const data = await res.json();
        setConvitesList(data);
      }
    } catch (err) {
      console.error("Erro ao carregar convites:", err);
    } finally {
      setLoadingConvites(false);
    }
  };

  const handleCriarConvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setGerandoConvite(true);

      const res = await fetch(`${API_BASE_URL}/api/admin/convites`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome_destinatario: novoConviteNome,
          email: novoConviteEmail,
          dias_validade: novoConviteDias
        })
      });

      if (!res.ok) {
        const errData = await res.json();
        alert(`Erro ao gerar convite: ${errData.detail || "Erro desconhecido"}`);
        return;
      }

      const novo = await res.json();
      const fullUrl = `${window.location.origin}/?convite=${novo.token}`;
      setUltimoLinkGerado(fullUrl);
      setNovoConviteNome("");
      setNovoConviteEmail("");
      await fetchConvites();
    } catch (err: any) {
      console.error("Erro ao criar convite:", err);
      alert(`Falha ao gerar convite: ${err.message}`);
    } finally {
      setGerandoConvite(false);
    }
  };

  const handleDeletarConvite = async (id: string) => {
    if (!confirm("Deseja realmente revogar este convite de onboarding?")) return;
    try {

      const res = await fetch(`${API_BASE_URL}/api/admin/convites?id=${id}`, {
        method: "DELETE",
        headers: {
        }
      });
      if (res.ok) {
        await fetchConvites();
      } else {
        const errData = await res.json();
        alert(`Erro ao remover convite: ${errData.detail || "Erro"}`);
      }
    } catch (err) {
      console.error("Erro ao revogar convite:", err);
    }
  };

  const copiarLinkConvite = (token: string, id: string) => {
    const fullUrl = `${window.location.origin}/?convite=${token}`;
    navigator.clipboard.writeText(fullUrl);
    setCopiadoId(id);
    setTimeout(() => setCopiadoId(null), 2500);
  };

  // API Test States
  const [testZapSignResult, setTestZapSignResult] = useState<any>(null);
  const [testAsaasResult, setTestAsaasResult] = useState<any>(null);
  const [testYoutubeResult, setTestYoutubeResult] = useState<any>(null);
  const [testYoutubeChannelId, setTestYoutubeChannelId] = useState<string>("UCF0p5j1QEYT4jM-8Ttg86tA");
  const [isTestingZapSign, setIsTestingZapSign] = useState<boolean>(false);
  const [isTestingAsaas, setIsTestingAsaas] = useState<boolean>(false);
  const [isTestingYoutube, setIsTestingYoutube] = useState<boolean>(false);

  const runTestZapSign = async () => {
    setIsTestingZapSign(true);
    setTestZapSignResult(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/test/assinafy`, {
        method: "POST",
        headers: {
        }
      });
      const data = await res.json();
      setTestZapSignResult(data);
      if (data.success) {
        addLog("CONTRATO", `Teste Assinafy executado com sucesso (${data.mode}). ID: ${data.doc_id}`);
      } else {
        addLog("CONTRATO", `Erro no teste Assinafy: ${data.error}`);
      }
    } catch (err: any) {
      setTestZapSignResult({ success: false, error: err.message });
      addLog("CONTRATO", `Falha de conexão no teste Assinafy: ${err.message}`);
    } finally {
      setIsTestingZapSign(false);
    }
  };

  const runTestAsaas = async () => {
    setIsTestingAsaas(true);
    setTestAsaasResult(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/test/asaas`, {
        method: "POST",
        headers: {
        }
      });
      const data = await res.json();
      setTestAsaasResult(data);
      if (data.success) {
        addLog("ASAAS", `Teste Asaas executado com sucesso (${data.mode}). Cust: ${data.customer_id}`);
      } else {
        addLog("ASAAS", `Erro no teste Asaas: ${data.error}`);
      }
    } catch (err: any) {
      setTestAsaasResult({ success: false, error: err.message });
      addLog("ASAAS", `Falha de conexão no teste Asaas: ${err.message}`);
    } finally {
      setIsTestingAsaas(false);
    }
  };

  const runTestYoutube = async () => {
    setIsTestingYoutube(true);
    setTestYoutubeResult(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/test/youtube`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ youtubeChannelId: testYoutubeChannelId })
      });
      const data = await res.json();
      setTestYoutubeResult(data);
      if (data.success) {
        addLog("YOUTUBE", `Teste YouTube executado com sucesso (${data.mode}). Encontrados: ${data.uploads_count}`);
      } else {
        addLog("YOUTUBE", `Erro no teste YouTube: ${data.error}`);
      }
    } catch (err: any) {
      setTestYoutubeResult({ success: false, error: err.message });
      addLog("YOUTUBE", `Falha de conexão no teste YouTube: ${err.message}`);
    } finally {
      setIsTestingYoutube(false);
    }
  };

  // Initialize data from API
  const fetchCondominos = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/condominos`, { credentials: "include" });
      if (res.status === 401) {
        setCondominos([]);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        const mapped = data.map((c: any) => ({
          id: c.id,
          nome_comercial: c.nome_comercial,
          razao_social: c.razao_social,
          cnpj_cpf: c.cnpj_cpf,
          email: c.email,
          status_operacional: c.status,
          youtube_channel_id: c.youtube_id || "",
          asaas_customer_id: c.asaas_id || "",
          zapsign_doc_id: c.zapsign_doc_id || "",
          zapsign_sign_url: c.zapsign_sign_url || "",
          chave_pix: c.chave_pix || "",
          data_onboarding: c.data_onboarding,
          videos_entregues_esta_semana: typeof c.videos_entregues_esta_semana === "number" ? c.videos_entregues_esta_semana : (c.status === "ATIVO_ADIMPLENTE" ? 2 : 0),
          receita_adsense_gerada: 0,
          contrato_vigencia: c.contrato_vigencia || null,
        }));
        setCondominos(mapped);
        if (mapped.length > 0 && !selectedCreatorId) {
          const ownMatch =
            (currentUser?.condomino_id && mapped.find((c: any) => c.id === currentUser.condomino_id)) ||
            (currentUser?.email && mapped.find((c: any) => c.email?.toLowerCase() === currentUser.email?.toLowerCase()));
          if (ownMatch) {
            hasAutoSelectedOwnCreator.current = true;
            setSelectedCreatorId(ownMatch.id);
          } else {
            setSelectedCreatorId(mapped[0].id);
          }
        }
      } else if (res.status === 401 || res.status === 403) {
        setCondominos([]);
      }
    } catch (err) {
      console.error("Erro ao carregar condôminos da API:", err);
    }
  };

  const fetchFechamentos = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/fechamentos`, {
        credentials: "include",
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setFechamentos(data);
        } else {
          setFechamentos(Array.isArray(data.fechamentos) ? data.fechamentos : []);
          if (typeof data.current_eligible_count === "number") {
            setServerEligibleCount(data.current_eligible_count);
          }
        }
      }
    } catch (err) {
      console.error("Erro ao carregar fechamentos da API:", err);
    }
  };

  const fetchTransacoes = async (mes?: string) => {
    try {
      setFinanceiroLoading(true);
      const targetMes = mes !== undefined ? mes : filtroMes;
      const url = `${API_BASE_URL}/api/admin/financeiro${targetMes ? `?mes=${targetMes}` : ""}`;
      const res = await fetch(url, {
        headers: {
        }
      });
      if (res.ok) {
        const data = await res.json();
        setTransacoes(data);
        setPaginaAtualTransacoes(1);
      }
    } catch (err) {
      console.error("Erro ao carregar transações:", err);
    } finally {
      setFinanceiroLoading(false);
    }
  };

  const fetchHistoricoTrafego = async () => {
    try {
      const now = new Date();
      const last6: Array<{ mesKey: string; label: string; total: number }> = [];
      const monthNames = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
      
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const mesKey = `${y}-${m}`;
        const label = monthNames[d.getMonth()];
        last6.push({ mesKey, label, total: 0 });
      }

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro?tipo=SAIDA&status=PAGO`, {
        credentials: "include",
      });
      const data = res.ok ? await res.json() : null;

      if (Array.isArray(data)) {
        const trafficTx = data.filter((t: any) =>
          t.categoria && (
            t.categoria.toLowerCase().includes("tráfego") ||
            t.categoria.toLowerCase().includes("trafego") ||
            t.categoria.toLowerCase().includes("ads")
          )
        );

        const mapped = last6.map(m => {
          const sum = trafficTx
            .filter((t: any) => t.mes_referencia === m.mesKey)
            .reduce((acc: number, curr: any) => acc + (Number(curr.valor) || 0), 0);
          return { ...m, total: sum };
        });
        setHistoricoTrafego(mapped);
      } else {
        setHistoricoTrafego(last6);
      }
    } catch (err) {
      console.error("Erro ao carregar histórico de tráfego pago:", err);
    }
  };

  const handleLaunchTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novaTransacaoDescricao.trim() || !novaTransacaoValor) {
      alert("Por favor, preencha todos os campos obrigatórios.");
      return;
    }
    try {
      setNovaTransacaoLoading(true);

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          tipo: novaTransacaoTipo,
          descricao: novaTransacaoDescricao,
          valor: parseFloat(novaTransacaoValor),
          categoria: novaTransacaoCategoria,
          status: novaTransacaoStatus,
          data_transacao: novaTransacaoData
        })
      });

      if (res.ok) {
        setNovaTransacaoDescricao("");
        setNovaTransacaoValor("");
        alert("Transação lançada com sucesso!");
        await fetchTransacoes();
        await fetchHistoricoTrafego();
      } else {
        const errData = await res.json();
        alert(`Erro ao lançar transação: ${errData.detail || "Erro desconhecido"}`);
      }
    } catch (err) {
      console.error(err);
      alert("Erro ao conectar ao servidor para lançar transação.");
    } finally {
      setNovaTransacaoLoading(false);
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir esta transação?")) return;
    try {

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/${id}`, {
        method: "DELETE",
        headers: {
        }
      });

      if (res.ok) {
        alert("Transação excluída com sucesso!");
        await fetchTransacoes();
        await fetchHistoricoTrafego();
      } else {
        alert("Erro ao excluir transação.");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleTransactionStatus = async (id: string, currentStatus: string) => {
    try {

      const newStatus = currentStatus === "PAGO" ? "PENDENTE_APROVACAO" : "PAGO";
      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: newStatus })
      });

      if (res.ok) {
        await fetchTransacoes(filtroMes);
        await fetchHistoricoTrafego();
      } else {
        alert("Erro ao alterar status da transação.");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAprovarTransaction = async (id: string, categoria?: string) => {
    try {

      const bodyData: any = { status: "PAGO" };
      if (categoria) bodyData.categoria = categoria;

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(bodyData)
      });

      if (res.ok) {
        await fetchTransacoes(filtroMes);
        await fetchHistoricoTrafego();
      } else {
        alert("Erro ao aprovar transação.");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleRejeitarTransaction = async (id: string) => {
    if (!confirm("Deseja realmente rejeitar esta movimentação? ela não será contabilizada no caixa.")) return;
    try {

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "REJEITADO" })
      });

      if (res.ok) {
        await fetchTransacoes(filtroMes);
        await fetchHistoricoTrafego();
      } else {
        alert("Erro ao rejeitar transação.");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateTransactionCategory = async (id: string, newCategory: string) => {
    try {

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ categoria: newCategory })
      });

      if (res.ok) {
        await fetchTransacoes(filtroMes);
        await fetchHistoricoTrafego();
      } else {
        alert("Erro ao alterar categoria da transação.");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const [syncingAsaas, setSyncingAsaas] = useState(false);
  const [migratingAsaas, setMigratingAsaas] = useState(false);

  const fetchAsaasBalance = async () => {
    try {
      setLoadingAsaasBalance(true);

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/asaas-balance`, {
        credentials: "include"
      });
      if (res.ok) {
        const data = await res.json();
        setAsaasBalance(data);
      }
    } catch (err) {
      console.error("Erro ao buscar saldo Asaas:", err);
    } finally {
      setLoadingAsaasBalance(false);
    }
  };

  const handleSincronizarAsaas = async () => {
    try {
      setSyncingAsaas(true);

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/sincronizar-asaas`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ mes: filtroMes })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        alert(data.message || "Extrato Asaas sincronizado!");
        await fetchTransacoes(filtroMes);
        await fetchAsaasBalance();
      } else {
        alert(data.message || data.detail || "Erro ao sincronizar extrato Asaas.");
      }
    } catch (err) {
      console.error(err);
      alert("Erro ao conectar com a API de sincronização.");
    } finally {
      setSyncingAsaas(false);
    }
  };

  const handleDeduplicarTransacoes = async () => {
    if (!confirm("Deseja executar a auditoria anti-duplicidade? Isso removerá cobranças/cotas duplicadas antigas no banco de dados.")) return;
    try {
      setDeduplicandoLoading(true);

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/deduplicar`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        alert(data.message);
        await fetchTransacoes(filtroMes);
        await fetchAsaasBalance();
      } else {
        alert(data.message || data.detail || "Erro ao executar auditoria.");
      }
    } catch (err) {
      console.error("Erro ao conectar:", err);
      alert("Erro de conexão com o servidor.");
    } finally {
      setDeduplicandoLoading(false);
    }
  };

  const handleMigrarAsaasPJ = async () => {
    if (!confirm("Deseja migrar os condôminos ativos para a nova conta PJ do Asaas (Cosmo Alma TV LTDA)?\n\nIsso criará os clientes e as assinaturas de R$ 100/mês na nova conta PJ e atualizará o portal com os novos IDs.")) return;
    try {
      setMigratingAsaas(true);

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/migrar-asaas-pj`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ dryRun: false })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        alert(`✅ Migração concluída com sucesso!\n\nTotal processados: ${data.total}\nSucessos: ${data.sucessos}\nErros: ${data.erros}`);
        await fetchCondominos();
        await fetchAsaasBalance();
      } else {
        alert(data.message || data.detail || `Aviso na migração: ${data.sucessos} sucesso(s) e ${data.erros} erro(s).`);
        await fetchCondominos();
      }
    } catch (err) {
      console.error("Erro na migração PJ:", err);
      alert("Erro ao conectar com a API de migração Asaas PJ.");
    } finally {
      setMigratingAsaas(false);
    }
  };

  const handleExportCSV = () => {
    const transacoesPagas = transacoes.filter((t) => t.status === "PAGO");
    if (transacoesPagas.length === 0) {
      alert("Nenhuma transação paga para exportar neste mês.");
      return;
    }

    const headers = ["ID", "Data", "Tipo", "Descricao", "Categoria", "Valor (R$)", "Status", "Origem", "Mes Referencia"];
    const rows = transacoesPagas.map(t => [
      t.id,
      t.data_transacao,
      t.tipo,
      `"${(t.descricao || "").replace(/"/g, '""')}"`,
      `"${(t.categoria || "").replace(/"/g, '""')}"`,
      t.valor.toFixed(2),
      t.status,
      t.origem || "MANUAL",
      t.mes_referencia
    ]);

    const csvContent = "\uFEFF" + [headers.join(";"), ...rows.map(r => r.join(";"))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `extrato_financeiro_${filtroMes}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const fetchCategorias = async () => {
    try {
      setCategoriasLoading(true);

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/categorias`, {
        headers: {
        }
      });
      if (res.ok) {
        const data = await res.json();
        setCategorias(data);
      }
    } catch (err) {
      console.error("Erro ao carregar categorias:", err);
    } finally {
      setCategoriasLoading(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novaCategoriaNome.trim()) return;

    try {

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/categorias`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: novaCategoriaNome,
          tipo: novaCategoriaTipo
        })
      });

      if (res.ok) {
        setNovaCategoriaNome("");
        alert("Categoria criada com sucesso!");
        await fetchCategorias();
      } else {
        const errData = await res.json();
        alert(`Erro: ${errData.detail || "Erro ao criar categoria"}`);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir esta categoria?")) return;

    try {

      const res = await fetch(`${API_BASE_URL}/api/admin/financeiro/categorias/${id}`, {
        method: "DELETE",
        headers: {
        }
      });

      if (res.ok) {
        alert("Categoria excluída!");
        await fetchCategorias();
      } else {
        alert("Erro ao excluir categoria.");
      }
    } catch (err) {
      console.error(err);
    }
  };



  const determineUserRoleAndCreator = async (user: ClientAuthUser) => {
    const isAdmin = Boolean(user.isAdmin);

    if (isAdmin) {
      setUserRole("admin");
      fetchConvites();
      if (user.condomino_id && !hasAutoSelectedOwnCreator.current) {
        hasAutoSelectedOwnCreator.current = true;
        setSelectedCreatorId(user.condomino_id);
      }
      
      let initialTab: "onboarding" | "admin" | "convites" | "creator" | "financeiro" = "admin";
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const tab = params.get("tab");
        const seg = window.location.pathname.split("/").filter(Boolean)[0];
        if (seg === "admin" || seg === "convites" || seg === "creator" || seg === "onboarding" || seg === "financeiro") {
          initialTab = seg;
        } else if (tab === "admin" || tab === "convites" || tab === "creator" || tab === "onboarding" || tab === "financeiro") {
          initialTab = tab as any;
        }
      }
      setActiveTab(initialTab);
      
      const adminId = user.email || "admin";
      if (hasLoggedAccess.current !== adminId) {
        console.log("[Egrégora Debug] Chamando addLog para admin:", adminId);
        hasLoggedAccess.current = adminId;
        addLog("SISTEMA", `Acesso detectado - Administrador: ${user.email} | Data/Hora: ${new Date().toLocaleString('pt-BR')}`);
      } else {
        console.log("[Egrégora Debug] Acesso já registrado anteriormente para admin:", adminId);
      }
    } else {
      setUserRole("creator");
      setActiveTabState("creator");
      if (typeof window !== "undefined") {
        const segs = window.location.pathname.split("/").filter(Boolean);
        if (segs[0] !== "creator") {
          routerNav.push("/creator/roteiros");
        } else if (segs[1] === "gerais" || segs[1] === "cosmica" || segs[1] === "roteiros" || segs[1] === "onboarding") {
          setCreatorSubTabState(segs[1]);
        }
      }

      try {
        const headers: HeadersInit = {};

        console.log("[Egrégora Debug] Buscando condôminos da API...");
        const res = await fetch(`${API_BASE_URL}/api/condominos`, { headers, credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          console.log("[Egrégora Debug] Total condôminos retornados:", data.length);
          const match = data.find((c: any) => c.email.toLowerCase() === user.email?.toLowerCase());
          if (match) {
            console.log("[Egrégora Debug] Condômino correspondente encontrado:", match.nome_comercial);
            setSelectedCreatorId(match.id);
            setAssociatedCreator({
              id: match.id,
              nome_comercial: match.nome_comercial,
              razao_social: match.razao_social,
              cnpj_cpf: match.cnpj_cpf,
              email: match.email,
              status_operacional: match.status,
              youtube_channel_id: match.youtube_id || "",
              asaas_customer_id: match.asaas_id || "",
              zapsign_doc_id: match.zapsign_doc_id || "",
              zapsign_sign_url: match.zapsign_sign_url || "",
              chave_pix: match.chave_pix || "",
              data_onboarding: match.data_onboarding,
              videos_entregues_esta_semana: typeof match.videos_entregues_esta_semana === "number" ? match.videos_entregues_esta_semana : (match.status === "ATIVO_ADIMPLENTE" ? 2 : 0),
              receita_adsense_gerada: 0
            });

            if (hasLoggedAccess.current !== match.email) {
              console.log("[Egrégora Debug] Chamando addLog para criador:", match.email);
              hasLoggedAccess.current = match.email;
              addLog("SISTEMA", `Acesso detectado - Criador: ${match.nome_comercial} (${match.email}) | Data/Hora: ${new Date().toLocaleString('pt-BR')}`);
            } else {
              console.log("[Egrégora Debug] Acesso já registrado anteriormente para criador:", match.email);
            }
          } else {
            console.log("[Egrégora Debug] Nenhum condômino correspondente para o e-mail:", user.email);
          }
        } else {
          console.log("[Egrégora Debug] Falha ao buscar condôminos da API:", res.status);
        }
      } catch (err) {
        console.error("Erro ao carregar criador associado:", err);
      }
    }
  };

  const handleLogout = async () => {
    await logoutCurrentUser();
    setCurrentUser(null);
    setUserRole(null);
    setAssociatedCreator(null);
    setActiveTab("onboarding");
    hasLoggedAccess.current = null;
    if (typeof window !== "undefined") {
      sessionStorage.clear();
    }
  };

  useEffect(() => {
    setMounted(true);

    // Validação de token de convite na URL (?convite=... ou ?token=...)
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get("convite") || params.get("token");
      if (urlToken) {
        setInviteToken(urlToken);
        setInviteValidation({ status: "validating" });
        fetch(`/api/convites/validar?token=${encodeURIComponent(urlToken)}`)
          .then(async (res) => {
            const data = await res.json();
            if (res.ok && data.valid) {
              setInviteValidation({
                status: "valid",
                email: data.email,
                nome_destinatario: data.nome_destinatario,
                expira_em: data.expira_em
              });
              if (data.email) {
                setFormData(prev => ({ ...prev, email: data.email }));
              }
              if (data.nome_destinatario) {
                setFormData(prev => ({
                  ...prev,
                  nome_comercial: data.nome_destinatario,
                  nome_completo: data.nome_destinatario
                }));
              }
            } else {
              setInviteValidation({
                status: "invalid",
                reason: data.reason || "Convite inválido ou expirado."
              });
            }
          })
          .catch(() => {
            setInviteValidation({
              status: "invalid",
              reason: "Falha na conexão ao validar o convite."
            });
          });
      } else {
        setInviteValidation({ status: "none" });
      }
    }

    const checkSession = async () => {
      const user = await fetchCurrentUser();
      if (user) {
        setCurrentUser(user);
        await determineUserRoleAndCreator(user);
        fetchCondominos();
        fetchFechamentos();
        if (user.isAdmin) {
          fetchYoutubeStats();
          fetchTransacoes();
          fetchHistoricoTrafego();
          fetchAsaasBalance();
          fetchCategorias();
          fetchSystemLogs();
        }
      } else {
        setCurrentUser(null);
        setUserRole(null);
        setAssociatedCreator(null);
        if (typeof window !== "undefined") {
          const curPath = window.location.pathname || "/";
          if (curPath.startsWith("/creator")) {
            routerNav.replace(`/login?mode=creator&next=${encodeURIComponent(curPath)}`);
            return;
          }
          if (curPath.startsWith("/admin") || curPath.startsWith("/financeiro")) {
            routerNav.replace(`/login?next=${encodeURIComponent(curPath)}`);
            return;
          }
        }
        setActiveTab("onboarding");
      }
    };

    checkSession();
    fetchConfigs();
  }, []);

  const saveState = (updatedCondominos: Condomino[], updatedLogs: LogEntry[]) => {
    setCondominos(updatedCondominos);
    setLogs(updatedLogs);
    localStorage.setItem("egregora_logs", JSON.stringify(updatedLogs));
  };

  const fetchSystemLogs = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/logs`, { credentials: "include" });
      if (!res.ok) return;
      const data = await res.json();

      if (Array.isArray(data)) {
        const formattedLogs: LogEntry[] = data.map((log: any) => ({
          id: log.id,
          timestamp: new Date(log.timestamp).toLocaleTimeString("pt-BR"),
          tipo: log.tipo as LogEntry["tipo"],
          mensagem: log.mensagem
        }));
        setLogs(formattedLogs);
      }
    } catch (err) {
      console.error("Erro no fetchSystemLogs:", err);
    }
  };

  const addLog = async (tipo: LogEntry["tipo"], mensagem: string, _currentCondominos?: any) => {
    const newLog: LogEntry = {
      id: "log-" + Date.now(),
      timestamp: new Date().toLocaleTimeString(),
      tipo,
      mensagem
    };

    setLogs(prev => {
      const isDuplicate = prev.length > 0 && prev[0].mensagem === mensagem;
      if (isDuplicate) return prev;
      return [newLog, ...prev].slice(0, 50);
    });

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/logs`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, mensagem }),
      });
      if (res.ok) {
        await fetchSystemLogs();
      }
    } catch (err) {
      console.error("Erro ao salvar log no banco:", err);
    }
  };

  const handleSavePlaylistId = async (id: string, playlistId: string) => {
    try {

      const res = await fetch(`${API_BASE_URL}/api/condominos/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ youtube_id: playlistId })
      });

      if (!res.ok) {
        const errData = await res.json();
        alert(`Erro ao salvar Playlist ID: ${errData.detail || "Erro desconhecido"}`);
        return;
      }

      addLog("SISTEMA", `ID da Playlist de YouTube atualizada com sucesso para o condômino.`);
      await fetchCondominos();
    } catch (err: any) {
      console.error(err);
      alert(`Erro de conexão ao salvar Playlist ID: ${err.message}`);
    }
  };

  // State Machine Trigger - Asaas Webhooks
  const triggerAsaasWebhook = async (condominoId: string, eventType: "PAYMENT_RECEIVED" | "PAYMENT_OVERDUE") => {
    const target = condominos.find(c => c.id === condominoId);
    if (!target) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/webhooks/asaas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: eventType,
          payment: {
            customer: target.asaas_customer_id
          }
        })
      });

      if (!res.ok) {
        const errData = await res.json();
        alert(`Erro ao simular webhook: ${errData.detail || "Erro desconhecido"}`);
        return;
      }

      const logMsg = eventType === "PAYMENT_RECEIVED"
        ? `Asaas Webhook: Recebido pagamento cota de R$ 100,00 para ${target.nome_comercial}. Status: ATIVO_ADIMPLENTE.`
        : `Asaas Webhook: Fatura atrasada há mais de 10 dias para ${target.nome_comercial}. Status: SUSPENSO_INADIMPLENCIA (Cláusula 11ª).`;

      addLog("ASAAS", logMsg);
      await fetchCondominos();
    } catch (err) {
      console.error(err);
      alert("Erro ao conectar com o webhook do backend.");
    }
  };

  const handleDeleteCondomino = async (id: string, name: string) => {
    if (!confirm(`Deseja realmente excluir o condômino "${name}"?`)) return;

    if (id.startsWith("cond-")) {
      setCondominos(prev => prev.filter(c => c.id !== id));
      addLog("SISTEMA", `Condômino fictício ${name} removido da visualização local.`);
      if (selectedCreatorId === id) {
        setSelectedCreatorId("");
      }
      return;
    }

    try {

      const res = await fetch(`${API_BASE_URL}/api/condominos/${id}`, {
        method: "DELETE",
        headers: {
        }
      });

      if (!res.ok) {
        const errData = await res.json();
        alert(`Erro ao excluir: ${errData.detail || "Erro desconhecido"}`);
        return;
      }

      addLog("SISTEMA", `Condômino ${name} excluído do banco de dados.`);
      await fetchCondominos();
      
      if (selectedCreatorId === id) {
        setSelectedCreatorId("");
      }
    } catch (err) {
      console.error(err);
      alert("Erro ao conectar ao backend para excluir o registro.");
    }
  };

  // State Machine Trigger - YouTube audit
  const triggerYoutubeAudit = () => {
    const updated = condominos.map(c => {
      if (c.status_operacional === "ATIVO_ADIMPLENTE") {
        if (c.videos_entregues_esta_semana < 1) {
          return { ...c, status_operacional: "BLOQUEADO_ASSIDUIDADE" as const };
        }
      }
      return c;
    });

    // Check who failed
    const failures = condominos.filter(c => c.status_operacional === "ATIVO_ADIMPLENTE" && c.videos_entregues_esta_semana < 1);
    const failureNames = failures.map(f => f.nome_comercial).join(", ");

    const msg = failures.length > 0
      ? `YouTube Cron: Auditoria concluída. Quebra de ritmo detectada nos canais: [${failureNames}]. Status alterado para BLOQUEADO_ASSIDUIDADE.`
      : `YouTube Cron: Auditoria concluída. Todos os condôminos adimplentes cumpriram a meta de uploads.`;

    addLog("YOUTUBE", msg, updated);
  };

  const formatCnpjCpf = (value: string, type: "CPF" | "CNPJ") => {
    const digits = value.replace(/\D/g, "");
    if (type === "CPF") {
      let formatted = digits.slice(0, 11);
      if (formatted.length > 9) {
        formatted = `${formatted.slice(0, 3)}.${formatted.slice(3, 6)}.${formatted.slice(6, 9)}-${formatted.slice(9)}`;
      } else if (formatted.length > 6) {
        formatted = `${formatted.slice(0, 3)}.${formatted.slice(3, 6)}.${formatted.slice(6)}`;
      } else if (formatted.length > 3) {
        formatted = `${formatted.slice(0, 3)}.${formatted.slice(3)}`;
      }
      return formatted;
    } else {
      let formatted = digits.slice(0, 14);
      if (formatted.length > 12) {
        formatted = `${formatted.slice(0, 2)}.${formatted.slice(2, 5)}.${formatted.slice(5, 8)}/${formatted.slice(8, 12)}-${formatted.slice(12)}`;
      } else if (formatted.length > 8) {
        formatted = `${formatted.slice(0, 2)}.${formatted.slice(2, 5)}.${formatted.slice(5, 8)}/${formatted.slice(8)}`;
      } else if (formatted.length > 5) {
        formatted = `${formatted.slice(0, 2)}.${formatted.slice(2, 5)}.${formatted.slice(5)}`;
      } else if (formatted.length > 2) {
        formatted = `${formatted.slice(0, 2)}.${formatted.slice(2)}`;
      }
      return formatted;
    }
  };

  const formatCEP = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 8);
    if (digits.length > 5) {
      return `${digits.slice(0, 5)}-${digits.slice(5)}`;
    }
    return digits;
  };

  const formatTelefone = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 11);
    if (digits.length > 10) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
    } else if (digits.length > 6) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    } else if (digits.length > 2) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    }
    return digits;
  };

  const handleCEPLookup = async (cepValue: string) => {
    const digits = cepValue.replace(/\D/g, "");
    if (digits.length === 8) {
      try {
        const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
        if (response.ok) {
          const cepData = await response.json();
          if (!cepData.erro) {
            setFormData(prev => ({
              ...prev,
              endereco: cepData.logradouro ? `${cepData.logradouro}${cepData.bairro ? ', ' + cepData.bairro : ''}` : prev.endereco,
              cidade: cepData.localidade || prev.cidade,
              uf: cepData.uf || prev.uf
            }));
          }
        }
      } catch (err) {
        console.error("Erro ao buscar CEP:", err);
      }
    }
  };

  // Digital Signature simulator
  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const errors: { email?: string; cnpj_cpf?: string; telefone?: string } = {};

    // Validate email format
    if (!formData.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = "Formato de e-mail inválido (ex: exemplo@dominio.com).";
    }

    // Validate telefone
    const cleanPhone = (formData.telefone || "").replace(/\D/g, "");
    if (!cleanPhone || cleanPhone.length < 10) {
      errors.telefone = "Número de Celular/WhatsApp inválido. Deve conter DDD + número.";
    }

    // Validate CPF / CNPJ
    const cleanDoc = (formData.cnpj_cpf || "").replace(/\D/g, "");
    if (cleanDoc.length === 11) {
      if (!isValidCpf(cleanDoc)) {
        errors.cnpj_cpf = "O CPF informado é inválido matematicamente. Verifique os dígitos.";
      }
    } else if (cleanDoc.length === 14) {
      if (!isValidCnpj(cleanDoc)) {
        errors.cnpj_cpf = "O CNPJ informado é inválido matematicamente. Verifique os dígitos.";
      }
    } else {
      errors.cnpj_cpf = "O documento deve ser um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.";
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      alert("Por favor, corrija os erros de validação destacados no formulário antes de continuar.");
      return;
    }

    if (!turnstileToken) {
      alert("Por favor, resolva a validação do Captcha antes de enviar.");
      return;
    }

    if (!inviteToken && userRole !== "admin") {
      alert("Acesso restrito. O onboarding exige um link de convite válido emitido pela administração da Cosmo Alma TV.");
      return;
    }

    setFormErrors({});

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };

      const res = await fetch(`${API_BASE_URL}/api/condominos`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          convite_token: inviteToken,
          nome_completo: formData.nome_completo || formData.nome_comercial,
          nome_comercial: formData.nome_comercial,
          razao_social: formData.razao_social || null,
          cnpj_cpf: formData.cnpj_cpf,
          email: formData.email,
          telefone: formData.telefone,
          youtube_id: formData.youtube_channel_id,
          chave_pix: formData.chave_pix,
          genero: formData.genero,
          estado_civil: formData.estado_civil,
          cep: formData.cep,
          endereco: `${formData.endereco}${formData.numero ? ', n° ' + formData.numero : ''}${formData.complemento ? ' - ' + formData.complemento : ''}`,
          cidade: formData.cidade,
          uf: formData.uf,
          pais: formData.pais,
          turnstileToken
        })
      });

      if (!res.ok) {
        const errData = await res.json();
        alert(`Erro no onboarding: ${errData.detail || "Erro desconhecido"}`);
        return;
      }

      const created = await res.json();

      const contractText = `
CONTRATO DE PARTICIPAÇÃO NA COSMO ALMA TV
FORMATO DE CONDOMÍNIO AUDIOVISUAL — VERSÃO REVISADA V3
------------------------------------------------------------------
CONDOMÍNIO: COSMO ALMA TV
CONDÔMINO: ${created.razao_social || created.nome_completo}
NOME COMERCIAL: ${created.nome_comercial}
CPF/CNPJ: ${created.cnpj_cpf}
E-MAIL: ${created.email}
CHAVE PIX: ${created.chave_pix}
PLAYLIST ID/YOUTUBE ID: ${created.youtube_id || "Não definido"}

CLÁUSULA 2ª - ESTRUTURA DE RECEITAS E RETENÇÃO ADMINISTRATIVA
- Retenção Compulsória de 30% para a Administração (Taxa de Gestão e Operação).
- Fundo de Partilha Mútua de 70% dividido em partes iguais entre condôminos ativos e assíduos.
- Taxas condominiais de R$ 100,00, infoprodutos e agenciamento constituem receitas exclusivas da administração.

CLÁUSULA 9ª - A TAXA DE CONDOMÍNIO FIXA
O CONDÔMINO compromete-se ao repasse mensal de cota fixa de R$ 100,00 (cem reais) com vencimento impreterivelmente até o dia 10 de cada mês.

CLÁUSULA 10ª - A ASSIDUIDADE DE CONTEÚDO
O CONDÔMINO compromete-se a cumprir o cronograma enviando de 1 (um) a 3 (três) vídeos por semana. O direito ao rateio do Fundo de Partilha (70%) fica condicionado a este envio.

CLÁUSULA 11ª - GATILHO DE SUSPENSÃO POR INADIMPLÊNCIA
O atraso superior a 10 (dez) dias corridos na taxa de condomínio implicará na suspensão imediata dos serviços de edição, bloqueio de postagens e retenção de quaisquer repasses.

CLÁUSULA 12ª - PROPRIEDADE INTELECTUAL E BLINDAGEM DO ACERVO
Todo conteúdo audiovisual publicado no canal da Cosmo Alma TV deverá permanecer no acervo ativo do projeto pelo prazo mínimo e ininterrupto de 2 (dois) anos, persistindo inclusive após término ou rescisão.

CLÁUSULA 13ª - CARÊNCIA E FIDELIDADE
O contrato tem vigência de 6 (seis) meses, com carência e fidelidade obrigatória de 6 (seis) meses para o pagamento da taxa condominial.

ASSINADO ELETRONICAMENTE POR AMBAS AS PARTES.
IP: 189.120.45.191 - Timestamp: ${new Date().toLocaleString()}
      `;

      setGeneratedContractText(contractText);
      if (created.contract_download_token) {
        setContractDownloadToken(created.contract_download_token);
      }
      setFormData(prev => ({ 
        ...prev, 
        currentCreatedId: created.id,
        zapsign_sign_url: created.zapsign_sign_url || "",
        zapsign_doc_id: created.zapsign_doc_id || ""
      }));
      setSigningContract(true);
    } catch (err) {
      console.error(err);
      alert("Erro ao conectar à API do backend.");
    }
  };

  const confirmSignature = async () => {
    const createdId = formData.currentCreatedId;
    if (!createdId) return;

    try {

      const res = await fetch(`${API_BASE_URL}/api/condominos/${createdId}/assinar`, {
        method: "POST",
        headers: {
        }
      });

      if (!res.ok) {
        const errData = await res.json();
        alert(`Erro ao assinar contrato: ${errData.detail || "Erro desconhecido"}`);
        return;
      }

      const signed = await res.json();

      const updatedLogs = [
        {
          id: "log-" + Date.now(),
          timestamp: new Date().toLocaleTimeString(),
          tipo: "CONTRATO" as const,
          mensagem: `Contrato V3 assinado digitalmente por ${signed.nome_comercial}. Minuta DOCX gerada.`
        },
        {
          id: "log-asaas-" + Date.now(),
          timestamp: new Date().toLocaleTimeString(),
          tipo: "ASAAS" as const,
          mensagem: `Assinatura de R$ 100,00 gerada no Asaas para ${signed.nome_comercial} (ID: ${signed.asaas_id}).`
        },
        ...logs
      ];
      setLogs(updatedLogs);
      localStorage.setItem("egregora_logs", JSON.stringify(updatedLogs));

      await fetchCondominos();
      setSigningContract(false);
      setIsOnboardingCompleted(true);
      setSelectedCreatorId(signed.id);
    } catch (err) {
      console.error(err);
      alert("Erro ao conectar ao backend para assinar o contrato.");
    }
  };

  const resetDB = async () => {
    if (confirm("Deseja realmente reiniciar o banco de dados simulado?")) {
      localStorage.removeItem("egregora_condominos");
      localStorage.removeItem("egregora_logs");
      try {
        await fetch(`${API_BASE_URL}/api/admin/logs`, {
          method: "DELETE",
          credentials: "include",
        });
        setCondominos(DEFAULT_CONDOMINOS);
        addLog("SISTEMA", "Banco de dados restaurado aos padrões do PRD.");
        alert("Banco restaurado!");
      } catch (err) {
        console.error("Erro ao resetar logs:", err);
      }
    }
  };

  const openAdsenseModal = (existing?: any) => {
    if (existing) {
      setClosingMonth(existing.mes_referencia);
      setClosingAdsense(String(existing.receita_bruta_adsense ?? ""));
      setClosingLoja(String(existing.receita_liquida_loja ?? 0));
      setClosingObs(existing.observacoes || "");
    } else {
      const today = new Date();
      const curMes = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
      const match = fechamentos.find((f) => f.mes_referencia === curMes);
      setClosingMonth(curMes);
      setClosingAdsense(match ? String(match.receita_bruta_adsense ?? "") : "");
      setClosingLoja(match ? String(match.receita_liquida_loja ?? 0) : "0");
      setClosingObs(match?.observacoes || "");
    }
    setIsAdsenseModalOpen(true);
  };

  const handleRunClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    const adsenseVal = parseFloat(String(closingAdsense).replace(",", "."));
    const lojaVal = parseFloat(String(closingLoja || "0").replace(",", ".")) || 0;
    if (!Number.isFinite(adsenseVal) || adsenseVal < 0) {
      alert("Informe um valor numérico válido para a Receita Bruta AdSense.");
      return;
    }

    setSavingClosing(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/fechamento`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          mes_referencia: closingMonth,
          receita_bruta_adsense: adsenseVal,
          receita_liquida_loja: lojaVal,
          observacoes: closingObs.trim() || null,
        })
      });

      if (!res.ok) {
        const errData = await res.json();
        alert(`Erro no fechamento: ${errData.detail || "Erro desconhecido"}`);
        return;
      }

      const result = await res.json();
      const actionLabel = result.updated_existing ? "atualizado" : "registrado";
      const newLogMsg = `Fechamento ${result.mes_referencia} ${actionLabel}: AdSense Bruto R$ ${result.receita_bruta_adsense.toFixed(2)}, Retido 30% R$ ${result.retencao_adm_30.toFixed(2)}, Fundo 70% R$ ${result.fundo_partilha_70.toFixed(2)}. Cota/Condômino: R$ ${result.valor_por_condomino.toFixed(2)} (${result.qtd_condominos_ativos} elegíveis).`;
      
      const newLog = {
        id: "log-closing-" + Date.now(),
        timestamp: new Date().toLocaleTimeString(),
        tipo: "SISTEMA" as const,
        mensagem: newLogMsg
      };

      setLogs(prev => [newLog, ...prev]);
      localStorage.setItem("egregora_logs", JSON.stringify([newLog, ...logs]));

      await Promise.all([
        fetchFechamentos(),
        fetchCondominos(),
        userRole === "admin" ? fetchTransacoes() : Promise.resolve(),
      ]);
      setIsAdsenseModalOpen(false);
    } catch (err) {
      console.error(err);
      alert("Erro ao executar fechamento financeiro.");
    } finally {
      setSavingClosing(false);
    }
  };

  const handleDeleteFechamento = async (id: number, mesReferencia: string) => {
    if (!confirm(`Deseja realmente excluir o fechamento de AdSense do mês ${mesReferencia}?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/fechamento?id=${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        alert(`Erro ao excluir fechamento: ${errData.detail || "Erro desconhecido"}`);
        return;
      }
      await Promise.all([fetchFechamentos(), fetchTransacoes()]);
    } catch (err) {
      console.error(err);
      alert("Erro ao conectar ao servidor para excluir fechamento.");
    }
  };

  const formatMesLabel = (mesRef?: string | null) => {
    if (!mesRef || !/^\d{4}-\d{2}$/.test(mesRef)) return mesRef || "—";
    const [y, m] = mesRef.split("-");
    const names = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
    const idx = Math.max(0, Math.min(11, parseInt(m, 10) - 1));
    return `${names[idx]}/${y.slice(2)}`;
  };

  // Ordenação cronológica garantida (mais recente primeiro para latestFechamento)
  const fechamentosOrdenados = [...fechamentos].sort((a, b) =>
    String(b.mes_referencia || "").localeCompare(String(a.mes_referencia || ""))
  );
  const latestFechamento = fechamentosOrdenados.length > 0 ? fechamentosOrdenados[0] : null;
  
  // Dados reais do fechamento mais recente (AdSense + Loja)
  const totalAdsense = latestFechamento ? Number(latestFechamento.receita_bruta_adsense || 0) : 0;
  const totalLojaLiquida = latestFechamento ? Number(latestFechamento.receita_liquida_loja || 0) : 0;
  const retencao30 = latestFechamento ? Number(latestFechamento.retencao_adm_30 || 0) : totalAdsense * 0.30;
  const fundoPartilha70 = latestFechamento ? Number(latestFechamento.fundo_partilha_70 || 0) : totalAdsense * 0.70;
  const lojaPartilha70 = Number((totalLojaLiquida * 0.70).toFixed(2));

  // Condôminos ativos adimplentes elegíveis ao rateio (prioriza contagem do servidor/fechamento)
  const splitEligibleCondominos = condominos.filter(c => c.status_operacional === "ATIVO_ADIMPLENTE");
  const liveEligibleCount = serverEligibleCount !== null ? serverEligibleCount : splitEligibleCondominos.length;
  const countEligible = latestFechamento && latestFechamento.qtd_condominos_ativos > 0
    ? Number(latestFechamento.qtd_condominos_ativos)
    : liveEligibleCount;
  const valuePerEligible = latestFechamento
    ? Number(latestFechamento.valor_por_condomino || 0)
    : (countEligible > 0 ? fundoPartilha70 / countEligible : 0);
  const lojaPerEligible = countEligible > 0 ? Number((lojaPartilha70 / countEligible).toFixed(2)) : 0;
  const totalSharePerEligible = Number((valuePerEligible + lojaPerEligible).toFixed(2));

  // Janela cronológica de 6 meses reais para o Gráfico de Faturamento AdSense
  const adsenseChartMonths = (() => {
    const mapByMes = new Map<string, any>();
    for (const f of fechamentosOrdenados) {
      if (f.mes_referencia && !mapByMes.has(f.mes_referencia)) {
        mapByMes.set(f.mes_referencia, f);
      }
    }

    const now = new Date();
    let anchorYear = now.getFullYear();
    let anchorMonth = now.getMonth(); // 0-indexed
    if (latestFechamento?.mes_referencia && /^\d{4}-\d{2}$/.test(latestFechamento.mes_referencia)) {
      const [ly, lm] = latestFechamento.mes_referencia.split("-").map(Number);
      const latestDateVal = ly * 12 + (lm - 1);
      const nowDateVal = anchorYear * 12 + anchorMonth;
      if (latestDateVal > nowDateVal) {
        anchorYear = ly;
        anchorMonth = lm - 1;
      }
    }

    const months: Array<{
      mesKey: string;
      label: string;
      bruto: number;
      partilha70: number;
      retencao30: number;
      cotaCriador: number;
      qtdAtivos: number;
      lojaLiquida: number;
      hasRecord: boolean;
      record: any | null;
    }> = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(anchorYear, anchorMonth - i, 1);
      const mesKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const rec = mapByMes.get(mesKey) || null;
      months.push({
        mesKey,
        label: formatMesLabel(mesKey),
        bruto: rec ? Number(rec.receita_bruta_adsense || 0) : 0,
        partilha70: rec ? Number(rec.fundo_partilha_70 || 0) : 0,
        retencao30: rec ? Number(rec.retencao_adm_30 || 0) : 0,
        cotaCriador: rec ? Number(rec.valor_por_condomino || 0) : 0,
        qtdAtivos: rec ? Number(rec.qtd_condominos_ativos || 0) : liveEligibleCount,
        lojaLiquida: rec ? Number(rec.receita_liquida_loja || 0) : 0,
        hasRecord: Boolean(rec),
        record: rec,
      });
    }
    return months;
  })();

  const hasAnyRealAdsense = adsenseChartMonths.some((m) => m.hasRecord && m.bruto > 0);
  const acumuladoAdsense6m = adsenseChartMonths.reduce((acc, m) => acc + m.bruto, 0);
  const acumuladoPartilha6m = adsenseChartMonths.reduce((acc, m) => acc + m.partilha70, 0);
  const acumuladoRetencao6m = adsenseChartMonths.reduce((acc, m) => acc + m.retencao30, 0);

  return (
    <div className={`min-h-screen bg-surface text-on-surface flex font-sans ${currentUser ? 'flex-col md:flex-row' : 'flex-col'}`}>
      {/* Conditionally render: sidebar for logged-in, or top header for guest */}
      {!currentUser ? (
        <header className="border-b border-[#E2B042]/20 py-4 px-6 md:px-12 flex flex-col md:flex-row justify-between items-center bg-[#1A1D29]/75 backdrop-blur-md sticky top-0 z-50 w-full print:hidden">
          <div className="flex items-center gap-3 mb-4 md:mb-0">
            <img
              src="/logo.png"
              alt="Cosmo Alma TV Logo"
              className="h-10 w-10 object-contain rounded-full border border-[#E2B042]/30 p-0.5 bg-[#111622] mystic-glow"
            />
            <div>
              <h1 className="text-xl font-bold tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-slate-900 dark:from-white via-[#B28212] dark:via-[#E2B042] to-purple-800 dark:to-purple-400 font-[family-name:var(--font-josefin-sans)]">
                COSMO ALMA TV
              </h1>
              <p className="text-[10px] uppercase tracking-[0.25em] text-[#E2B042]">Portal Egrégora CMS</p>
            </div>
          </div>
          <nav className="flex gap-2 items-center">
            {mounted && (
              <>
                <ThemeToggle variant="header" />
                {inviteValidation.status === "valid" && (
                  <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#E2B042]/15 text-[#E2B042] border border-[#E2B042]/30">
                    🎟️ Convite de Onboarding
                  </span>
                )}
                <button
                  onClick={() => router.push("/login")}
                  className="px-4 py-2 rounded-full text-xs font-semibold tracking-wider bg-[#1A1D29] text-[#E2B042] hover:text-white border border-[#E2B042]/40 hover:bg-[#E2B042]/10 transition-all cursor-pointer font-bold flex items-center gap-1.5"
                >
                  🔑 ENTRAR / LOGIN
                </button>
              </>
            )}
          </nav>
        </header>
      ) : (
        <PortalSidebar
          activeKey={activeTab as PortalNavKey}
          userRole={userRole === "admin" ? "admin" : "creator"}
          userEmail={currentUser?.email}
          pendingFinanceCount={transacoes.filter((t) => t.status === "PENDENTE_APROVACAO").length}
          onLogout={handleLogout}
          onNavigate={(key) => {
            if (key === "onboarding") {
              setActiveTab("onboarding");
              setIsOnboardingCompleted(false);
              return true;
            }
            if (key === "admin") {
              setActiveTab("admin");
              return true;
            }
            if (key === "convites") {
              setActiveTab("convites");
              fetchConvites();
              return true;
            }
            if (key === "financeiro") {
              setActiveTab("financeiro");
              fetchTransacoes();
              fetchAsaasBalance();
              return true;
            }
            if (key === "creator") {
              setActiveTab("creator");
              if (userRole === "creator" && associatedCreator) {
                setSelectedCreatorId(associatedCreator.id);
              } else if (!selectedCreatorId && condominos.length > 0) {
                const ownMatch =
                  (currentUser?.condomino_id && condominos.find(c => c.id === currentUser.condomino_id)) ||
                  (currentUser?.email && condominos.find(c => c.email?.toLowerCase() === currentUser.email?.toLowerCase()));
                setSelectedCreatorId(ownMatch ? ownMatch.id : condominos[0].id);
              }
              return true;
            }
            return false;
          }}
        />
      )}

      {/* Main Content Area */}
      <div className={`flex-1 min-w-0 flex flex-col bg-surface ${currentUser ? 'md:h-screen md:overflow-y-auto' : ''}`}>
        <main className="flex-1 p-5 sm:p-6 lg:p-8 max-w-[1240px] mx-auto w-full">
        
        {/* Tab 1: Onboarding Form & Restricted Portal Access */}
        {mounted && (activeTab === "onboarding" || !currentUser) && (() => {
          if (!currentUser) {
            if (inviteValidation.status === "validating") {
              return (
                <div className="max-w-md mx-auto bg-[#1A1D29] border border-[#E2B042]/20 p-8 rounded-2xl text-center space-y-4 mystic-glow">
                  <div className="animate-spin text-3xl">🌌</div>
                  <h3 className="text-lg font-bold text-[#E2B042]">Validando Convite...</h3>
                  <p className="text-xs text-gray-400">Verificando a autenticidade do seu link de onboarding com a egrégora.</p>
                </div>
              );
            }

            if (inviteValidation.status === "invalid") {
              return (
                <div className="max-w-md mx-auto bg-[#1A1D29] border border-red-500/30 p-8 rounded-2xl text-center space-y-4 shadow-xl">
                  <div className="text-4xl">🔒</div>
                  <h3 className="text-lg font-bold text-red-400">Convite Inválido ou Expirado</h3>
                  <p className="text-xs text-gray-300 leading-relaxed">
                    {inviteValidation.reason || "O link de convite utilizado não é mais válido ou já foi consumido."}
                  </p>
                  <p className="text-[11px] text-gray-500">
                    O onboarding da Cosmo Alma TV é restrito a criadores convidados. Solicite um novo link à administração ou faça login.
                  </p>
                  <div className="pt-2">
                    <button
                      onClick={() => router.push("/login")}
                      className="w-full py-2.5 bg-[#E2B042] hover:bg-[#D69E2E] text-black font-bold rounded-lg text-xs uppercase tracking-wider transition-all cursor-pointer"
                    >
                      🔑 Ir para a Tela de Login
                    </button>
                  </div>
                </div>
              );
            }

            if (inviteValidation.status === "none") {
              return (
                <div className="max-w-lg mx-auto bg-[#1A1D29]/95 border border-[#E2B042]/20 p-8 rounded-2xl text-center space-y-6 mystic-glow">
                  <img
                    src="/logo.png"
                    alt="Cosmo Alma TV"
                    className="h-16 w-16 mx-auto object-contain rounded-full border border-[#E2B042]/30 p-1 bg-[#111622] shadow-[0_0_20px_rgba(226,176,66,0.3)] animate-pulse"
                  />
                  <div className="space-y-1">
                    <h2 className="text-2xl font-bold tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-white via-[#E2B042] to-purple-400 font-[family-name:var(--font-josefin-sans)]">
                      PORTAL EGRÉGORA
                    </h2>
                    <p className="text-[10px] uppercase tracking-[0.25em] text-[#E2B042]">Cosmo Alma TV • Condomínio Audiovisual</p>
                  </div>
                  <div className="bg-[#111622] border border-gray-800 p-4 rounded-xl text-left space-y-2 text-xs text-gray-300 leading-relaxed">
                    <div className="flex items-center gap-2 text-[#E2B042] font-semibold text-xs">
                      <span>🔒</span> Ambiente de Acesso Restrito
                    </div>
                    <p className="text-gray-400 text-xs">
                      Este portal é um ambiente operacional seguro destinado aos condôminos criadores, editores e administração da Cosmo Alma TV.
                    </p>
                    <p className="text-gray-400 text-xs">
                      O onboarding de novos canais parceiros é realizado exclusivamente por <strong>link de convite individual</strong> emitido pela diretoria.
                    </p>
                  </div>
                  <div className="space-y-3">
                    <button
                      onClick={() => router.push("/login")}
                      className="w-full py-3 bg-[#E2B042] hover:bg-[#D69E2E] text-black font-bold rounded-lg text-xs tracking-wider uppercase shadow-[0_0_15px_rgba(226,176,66,0.3)] transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <span>🔑</span> ENTRAR NO PORTAL (LOGIN)
                    </button>
                    <p className="text-[11px] text-gray-500">
                      Já é um parceiro condômino? Acesse com seu e-mail cadastrado.
                    </p>
                  </div>
                </div>
              );
            }
          }

          return (
            <div className="max-w-2xl mx-auto bg-[#1A1D29] border border-[#E2B042]/20 p-8 rounded-2xl mystic-glow relative overflow-hidden">
            <div className="absolute top-0 right-0 h-40 w-40 bg-purple-500/10 rounded-full blur-3xl"></div>
            
            {isOnboardingCompleted ? (
              <div className="text-center py-8">
                <div className="text-5xl mb-4">✨</div>
                <h3 className="text-2xl font-semibold text-[#E2B042] mb-2 font-[family-name:var(--font-josefin-sans)]">Bem-vindo à Egrégora!</h3>
                 <p className="text-sm text-gray-300 mb-4">
                  Seu cadastro foi recebido com sucesso e o contrato V3 foi assinado digitalmente.
                  Uma assinatura de cota fixa mensal de R$ 100,00 foi criada no Asaas.
                </p>
                
                <div className="bg-[#111622] border border-purple-500/30 p-5 rounded-xl mb-6 text-left space-y-3">
                  <h4 className="text-[#E2B042] text-xs font-bold uppercase tracking-wider">Próximo Passo para Acessar seu Painel:</h4>
                  <p className="text-xs text-gray-300 leading-relaxed">
                    Para acessar seu painel de controle e acompanhar seu faturamento, você precisará efetuar login no sistema usando o e-mail cadastrado (<strong>{formData.email}</strong>).
                  </p>
                  <div className="pt-1 flex flex-col sm:flex-row gap-2">
                    <button
                      onClick={async () => {
                        const condominoEmail = formData.email;
                        if (!condominoEmail) {
                          alert("E-mail não informado.");
                          return;
                        }
                        try {
                          const res = await fetch(`${API_BASE_URL}/api/auth/magic-link`, {
                            method: "POST",
                            credentials: "include",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ email: condominoEmail }),
                          });
                          const data = await res.json().catch(() => ({}));
                          if (!res.ok) throw new Error(data.detail || "Falha ao enviar link.");
                          alert(`Link de acesso mágico enviado para ${condominoEmail}! Verifique sua caixa de entrada.`);
                        } catch (err: any) {
                          alert(`Erro ao enviar link de acesso: ${err.message}`);
                        }
                      }}
                      className="px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      📧 Receber Link de Acesso por E-mail
                    </button>
                    <a
                      href="/login"
                      className="px-4 py-2.5 border border-gray-700 hover:bg-[#1A1D29] text-gray-300 rounded-lg text-xs font-bold text-center transition-all flex items-center justify-center"
                    >
                      Ir para Login
                    </a>
                  </div>
                </div>

                <div className="mb-6">
                  <a
                    href={`${API_BASE_URL}/api/condominos/${selectedCreatorId}/contrato${
                      contractDownloadToken ? `?token=${encodeURIComponent(contractDownloadToken)}` : ""
                    }`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 border border-[#E2B042]/40 rounded-lg text-xs font-semibold text-[#E2B042] hover:bg-[#E2B042]/10 transition-all cursor-pointer"
                  >
                    📥 Baixar Contrato DOCX Assinado
                  </a>
                </div>
                <div className="flex justify-center gap-4">
                  <button
                    onClick={() => {
                      if (!currentUser) {
                        alert("Por favor, faça login com o link de acesso enviado para seu e-mail para visualizar seu painel.");
                        router.push("/login");
                      } else {
                        setActiveTab("creator");
                      }
                    }}
                    className="px-6 py-2.5 bg-[#E2B042] hover:bg-[#D69E2E] text-black font-semibold rounded-lg text-sm transition-all cursor-pointer"
                  >
                    Acessar Painel do Criador
                  </button>
                  <button
                    onClick={() => setIsOnboardingCompleted(false)}
                    className="px-6 py-2.5 border border-gray-600 rounded-lg text-sm hover:bg-[#111622] transition-all cursor-pointer"
                  >
                    Nova Inscrição
                  </button>
                </div>
              </div>
            ) : signingContract ? (
              <div>
                <h3 className="text-lg font-semibold text-[#E2B042] mb-4">Assinatura do Contrato V3 no Assinafy</h3>
                <p className="text-xs text-gray-300 mb-4">
                  O contrato oficial da Cosmo Alma TV foi compilado com seus dados e gerado no **Assinafy**. 
                  Clique no botão abaixo para abrir a tela de assinatura e assinar digitalmente.
                </p>
                <div className="mb-6 text-center">
                  <a
                    href={formData.zapsign_sign_url || "#"}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-6 py-3 bg-[#E2B042] hover:bg-[#D69E2E] text-black font-bold rounded-lg text-xs tracking-wider uppercase shadow-[0_0_15px_rgba(226,176,66,0.3)] transition-all cursor-pointer"
                  >
                    🖊️ Abrir Contrato no Assinafy
                  </a>
                </div>
                <div className="border-t border-gray-800 pt-4 mt-4 flex justify-between items-center">
                  <span className="text-[10px] text-gray-500 font-mono">
                    ID Assinafy: {formData.zapsign_doc_id || "Carregando..."}
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setSigningContract(false)}
                      className="px-4 py-2 text-xs font-semibold text-gray-400 hover:text-white"
                    >
                      Corrigir Cadastro
                    </button>
                    {userRole === "admin" ? (
                      <button
                        onClick={confirmSignature}
                        className="px-4 py-2 border border-purple-500/40 hover:bg-purple-950/20 text-purple-300 font-bold rounded-lg text-xs tracking-wider uppercase transition-all"
                        title="Ferramenta administrativa de testes"
                      >
                        ⚡ Simular Assinatura (Admin)
                      </button>
                    ) : (
                      <span className="text-[11px] text-gray-400 italic">
                        ⏳ Aguardando assinatura oficial no Assinafy...
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleOnboardingSubmit} className="space-y-6">
                {inviteValidation.status === "valid" && (
                  <div className="mb-6 bg-gradient-to-r from-[#E2B042]/10 to-purple-900/20 border border-[#E2B042]/30 p-4 rounded-xl flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">🎟️</span>
                      <div>
                        <span className="text-xs font-bold text-[#E2B042] uppercase tracking-wider block">
                          Convite Exclusivo Validado
                        </span>
                        <span className="text-[11px] text-gray-300">
                          {inviteValidation.nome_destinatario
                            ? `Bem-vindo(a), ${inviteValidation.nome_destinatario}! Preencha seus dados para ativar sua parceria.`
                            : "Seu link de acesso exclusivo foi verificado com sucesso."}
                        </span>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 bg-green-500/20 text-green-400 border border-green-500/30 rounded-full text-[10px] font-bold">
                      AUTORIZADO
                    </span>
                  </div>
                )}

                <div className="text-center mb-8">
                  <h2 className="text-2xl font-bold tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-amber-800 dark:from-[#E2B042] to-purple-800 dark:to-purple-400 font-[family-name:var(--font-josefin-sans)]">
                    Inscrição e Onboarding Cósmico
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-gray-400 mt-1 font-medium">Preencha seus dados para geração e assinatura do Contrato V3</p>
                </div>

                <div className="bg-surface-low/60 dark:bg-surface-card border border-outline-variant p-5 rounded-xl text-sm text-on-surface-variant leading-relaxed mb-6 space-y-3.5">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">auto_awesome</span>
                    <h3 className="font-display font-semibold text-base text-on-surface">
                      Bem-vindo ao portal da Egrégora Cosmo Alma TV!
                    </h3>
                  </div>
                  <p className="text-xs sm:text-sm text-on-surface-variant">
                    Estamos felizes em ter você como parceiro do nosso condomínio audiovisual. O processo de onboarding é simples, rápido e composto por 3 etapas principais:
                  </p>
                  <ol className="space-y-2.5 list-none pl-0 text-xs sm:text-sm">
                    <li className="flex items-start gap-3">
                      <span className="w-5 h-5 rounded-full bg-cta text-on-cta text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        1
                      </span>
                      <p className="text-on-surface-variant">
                        <strong className="text-on-surface font-semibold">Cadastro:</strong> Preencha o formulário abaixo com as informações do seu canal e dados para faturamento.
                      </p>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="w-5 h-5 rounded-full bg-cta text-on-cta text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        2
                      </span>
                      <p className="text-on-surface-variant">
                        <strong className="text-on-surface font-semibold">Assinatura:</strong> Assine o contrato de parceria digitalmente pelo{" "}
                        <strong className="text-on-surface font-semibold">Assinafy</strong> (o link será gerado imediatamente após o cadastro).
                      </p>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="w-5 h-5 rounded-full bg-cta text-on-cta text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        3
                      </span>
                      <p className="text-on-surface-variant">
                        <strong className="text-on-surface font-semibold">Ativação:</strong> Realize o primeiro pagamento da cota de condomínio via Pix ou boleto no painel do Asaas para liberar seu acesso à comunidade e repasses de AdSense.
                      </p>
                    </li>
                  </ol>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-1">
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">Nome do Responsável</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Many Xavier"
                      value={formData.nome_completo}
                      onChange={e => setFormData({ ...formData, nome_completo: e.target.value })}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">Gênero</label>
                    <select
                      value={formData.genero}
                      onChange={e => setFormData({ ...formData, genero: e.target.value })}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none text-white transition-colors"
                    >
                      <option value="M">Masculino</option>
                      <option value="F">Feminino</option>
                      <option value="Não declarado">Não declarado</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">Estado Civil</label>
                    <select
                      value={formData.estado_civil}
                      onChange={e => setFormData({ ...formData, estado_civil: e.target.value })}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none text-white transition-colors"
                    >
                      <option value="solteiro">Solteiro(a)</option>
                      <option value="casado">Casado(a)</option>
                      <option value="divorciado">Divorciado(a)</option>
                      <option value="viuvo">Viúvo(a)</option>
                      <option value="separado">Separado(a) Judicialmente</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">Nome Fantasia / Canal</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Tarot Cósmico"
                      value={formData.nome_comercial}
                      onChange={e => setFormData({ ...formData, nome_comercial: e.target.value })}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none transition-colors"
                    />
                    <p className="mt-2 flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-warning-container text-on-warning-container text-[11px] font-medium leading-relaxed">
                      <span className="material-symbols-outlined text-[15px] shrink-0 mt-0.5" aria-hidden="true">info</span>
                      <span>
                        <strong>Atenção:</strong> Este nome será utilizado exatamente como o título da sua Playlist oficial dentro do canal principal da Cosmo Alma TV.
                      </span>
                    </p>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">Razão Social (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ex: Tarot e Midia LTDA"
                      value={formData.razao_social}
                      onChange={e => setFormData({ ...formData, razao_social: e.target.value })}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-[10px] uppercase tracking-wider text-gray-400">CPF / CNPJ</label>
                      <div className="flex gap-2 text-[9px]">
                        <button
                          type="button"
                          onClick={() => { setDocType("CPF"); setFormData({ ...formData, cnpj_cpf: "" }); }}
                          className={`px-1.5 py-0.5 rounded cursor-pointer ${docType === "CPF" ? "bg-[#E2B042] text-black" : "bg-gray-800 text-gray-400"}`}
                        >
                          CPF
                        </button>
                        <button
                          type="button"
                          onClick={() => { setDocType("CNPJ"); setFormData({ ...formData, cnpj_cpf: "" }); }}
                          className={`px-1.5 py-0.5 rounded cursor-pointer ${docType === "CNPJ" ? "bg-[#E2B042] text-black" : "bg-gray-800 text-gray-400"}`}
                        >
                          CNPJ
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder={docType === "CPF" ? "000.000.000-00" : "00.000.000/0001-00"}
                      value={formData.cnpj_cpf}
                      onChange={e => {
                        setFormData({ ...formData, cnpj_cpf: formatCnpjCpf(e.target.value, docType) });
                        if (formErrors.cnpj_cpf) {
                          setFormErrors(prev => ({ ...prev, cnpj_cpf: undefined }));
                        }
                      }}
                      className={`w-full bg-[#111622] border rounded-lg p-2.5 text-sm focus:outline-none transition-colors ${
                        formErrors.cnpj_cpf ? "border-red-500 focus:border-red-500 text-red-200" : "border-gray-800 focus:border-[#E2B042]"
                      }`}
                    />
                    {formErrors.cnpj_cpf && (
                      <p className="text-red-500 text-[10px] mt-1 font-semibold">{formErrors.cnpj_cpf}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">E-mail de Contato</label>
                    <input
                      type="email"
                      required
                      placeholder="seuemail@exemplo.com"
                      value={formData.email}
                      onChange={e => {
                        setFormData({ ...formData, email: e.target.value });
                        if (formErrors.email) {
                          setFormErrors(prev => ({ ...prev, email: undefined }));
                        }
                      }}
                      className={`w-full bg-[#111622] border rounded-lg p-2.5 text-sm focus:outline-none transition-colors ${
                        formErrors.email ? "border-red-500 focus:border-red-500 text-red-200" : "border-gray-800 focus:border-[#E2B042]"
                      }`}
                    />
                    {formErrors.email && (
                      <p className="text-red-500 text-[10px] mt-1 font-semibold">{formErrors.email}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">WhatsApp / Celular</label>
                    <input
                      type="tel"
                      required
                      placeholder="(00) 00000-0000"
                      value={formData.telefone}
                      onChange={e => {
                        setFormData({ ...formData, telefone: formatTelefone(e.target.value) });
                        if (formErrors.telefone) {
                          setFormErrors(prev => ({ ...prev, telefone: undefined }));
                        }
                      }}
                      className={`w-full bg-[#111622] border rounded-lg p-2.5 text-sm focus:outline-none transition-colors ${
                        formErrors.telefone ? "border-red-500 focus:border-red-500 text-red-200" : "border-gray-800 focus:border-[#E2B042]"
                      }`}
                    />
                    {formErrors.telefone && (
                      <p className="text-red-500 text-[10px] mt-1 font-semibold">{formErrors.telefone}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">CEP</label>
                    <input
                      type="text"
                      required
                      placeholder="00000-000"
                      value={formData.cep}
                      onChange={e => {
                        const formatted = formatCEP(e.target.value);
                        setFormData({ ...formData, cep: formatted });
                        handleCEPLookup(e.target.value);
                      }}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none transition-colors"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">Logradouro / Bairro</label>
                    <input
                      type="text"
                      required
                      placeholder="Rua, Avenida, Bairro..."
                      value={formData.endereco}
                      onChange={e => setFormData({ ...formData, endereco: e.target.value })}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">Número</label>
                    <input
                      type="text"
                      required
                      placeholder="N°"
                      value={formData.numero}
                      onChange={e => setFormData({ ...formData, numero: e.target.value })}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none transition-colors"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">Complemento (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Apto, Bloco, Casa..."
                      value={formData.complemento}
                      onChange={e => setFormData({ ...formData, complemento: e.target.value })}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">Cidade</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Rio de Janeiro"
                      value={formData.cidade}
                      onChange={e => setFormData({ ...formData, cidade: e.target.value })}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">Estado (UF)</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: RJ"
                      value={formData.uf}
                      onChange={e => setFormData({ ...formData, uf: e.target.value })}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">País</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Brasil"
                      value={formData.pais}
                      onChange={e => setFormData({ ...formData, pais: e.target.value })}
                      className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">Chave PIX de Recebimento</label>
                  <input
                    type="text"
                    required
                    placeholder="Chave Pix (E-mail, CNPJ, Celular)"
                    value={formData.chave_pix}
                    onChange={e => setFormData({ ...formData, chave_pix: e.target.value })}
                    className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2.5 text-sm focus:border-[#E2B042] focus:outline-none transition-colors"
                  />
                </div>

                {/* Cloudflare Turnstile Widget */}
                <div className="flex justify-center py-2">
                  <div ref={turnstileContainerRef}></div>
                </div>

                <div className="pt-4">
                  <button
                    type="submit"
                    className="w-full py-3 bg-[#E2B042] hover:bg-[#D69E2E] text-black font-bold rounded-lg text-sm tracking-wider uppercase transition-all shadow-[0_4px_12px_rgba(226,176,66,0.2)]"
                  >
                    Gerar Minuta de Contrato V3
                  </button>
                </div>
              </form>
            )}
          </div>
        );
      })()}

        {/* Tab 2: Admin Dashboard (Stitch Minimalist Executive Layout) */}
        {mounted && activeTab === "admin" && currentUser && userRole === "admin" && (
          <div className="space-y-6">
            {/* Page Header */}
            <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-semibold text-on-surface tracking-tight">
                  Visão Geral do Condomínio
                </h1>
                <p className="text-sm text-on-surface-variant">
                  Acompanhe receitas, saúde do canal principal e situação dos condôminos.
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("financeiro");
                    fetchTransacoes();
                    fetchAsaasBalance();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface-card text-on-surface border border-outline-variant text-xs font-medium hover:bg-surface-low transition-colors duration-150 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">account_balance</span>
                  <span>Ver Financeiro</span>
                </button>
                <button
                  type="button"
                  disabled={loadingYoutubeStats}
                  onClick={() => {
                    fetchYoutubeStats(true);
                    fetchCondominos();
                    fetchFechamentos();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cta hover:bg-cta-hover text-on-cta text-xs font-semibold transition-colors duration-150 cursor-pointer shadow-2xs disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">sync</span>
                  <span>{loadingYoutubeStats ? "Atualizando..." : "Atualizar dados"}</span>
                </button>
              </div>
            </header>

            {/* View Switcher Tabs (Progressive Disclosure) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Visões do painel"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface-container border border-outline-variant"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={adminViewTab === "operacao"}
                  onClick={() => setAdminViewTab("operacao")}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer ${
                    adminViewTab === "operacao"
                      ? "bg-surface-card text-on-surface font-semibold shadow-2xs"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  Operação &amp; Financeiro
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={adminViewTab === "sistema"}
                  onClick={() => setAdminViewTab("sistema")}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer ${
                    adminViewTab === "sistema"
                      ? "bg-surface-card text-on-surface font-semibold shadow-2xs"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  Sistema &amp; APIs
                </button>
              </div>
              <span className="text-xs text-on-surface-variant">
                {countEligible} de {condominos.length} condôminos ativos adimplentes
              </span>
            </div>

            {adminViewTab === "operacao" && (
              <div className="space-y-6">
            {/* Top Cards - Financial Audit (Stitch KPI Strip) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
              <article className="bg-surface-card border border-outline-variant p-5 rounded-xl flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-on-surface-variant">Receita Bruta AdSense</span>
                  <span className="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true">payments</span>
                </div>
                <div>
                  <span className="font-display text-2xl font-semibold text-on-surface tabular-nums block">
                    R$ {totalAdsense.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-xs text-on-surface-variant block mt-1">
                    {latestFechamento
                      ? `Ref: ${formatMesLabel(latestFechamento.mes_referencia)} • Acum. 6m: R$ ${acumuladoAdsense6m.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
                      : "Canal monetizado • Aguardando 1º registro"}
                  </span>
                </div>
              </article>

              <article className="bg-surface-card border border-outline-variant p-5 rounded-xl flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-on-surface-variant">Fundo de Caixa (30%)</span>
                  <span className="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true">savings</span>
                </div>
                <div>
                  <span className="font-display text-2xl font-semibold text-on-surface tabular-nums block">
                    R$ {retencao30.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-xs text-on-surface-variant block mt-1">
                    {latestFechamento
                      ? `Retenção ADM • Ref: ${formatMesLabel(latestFechamento.mes_referencia)}`
                      : "Reserva operacional do portal"}
                  </span>
                </div>
              </article>

              <article className="bg-surface-card border border-outline-variant p-5 rounded-xl flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-on-surface-variant">Repasse Condôminos (70%)</span>
                  <span className="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true">account_balance_wallet</span>
                </div>
                <div>
                  <span className="font-display text-2xl font-semibold text-on-surface tabular-nums block">
                    R$ {(fundoPartilha70 + lojaPartilha70).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-xs text-on-surface-variant block mt-1">
                    {lojaPartilha70 > 0
                      ? `AdSense R$ ${fundoPartilha70.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} + Loja R$ ${lojaPartilha70.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
                      : "Distribuição proporcional do rateio"}
                  </span>
                </div>
              </article>

              <article className="bg-surface-card border border-outline-variant p-5 rounded-xl flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-on-surface-variant">Cota por Condômino Ativo</span>
                  <span className="material-symbols-outlined text-[18px] text-success" aria-hidden="true">verified</span>
                </div>
                <div>
                  <span className="font-display text-2xl font-semibold text-success tabular-nums block">
                    R$ {totalSharePerEligible.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-xs text-on-surface-variant block mt-1">
                    Dividido por {countEligible} ativos adimplentes
                  </span>
                </div>
              </article>
            </div>

            {/* YouTube Channel Stats & Monetization YPP (4.000h Alcançada) */}
            {(() => {
              const watchGoal = youtubeStats?.watchHoursGoal || 4000;
              const liveHours =
                typeof youtubeStats?.watchHours365d === "number"
                  ? youtubeStats.watchHours365d
                  : null;
              const tier2Reached =
                youtubeStats?.yppTier2Approved !== false ||
                (liveHours !== null && liveHours >= watchGoal);
              const displayedHours =
                liveHours !== null && liveHours >= watchGoal
                  ? `${Math.round(liveHours).toLocaleString("pt-BR")}h`
                  : tier2Reached
                    ? "4.000h+"
                    : liveHours !== null
                      ? `${Math.round(liveHours).toLocaleString("pt-BR")}h`
                      : "4.000h+";
              const hoursPct =
                tier2Reached
                  ? 100
                  : liveHours !== null
                    ? Math.min(100, Math.round((liveHours / watchGoal) * 100))
                    : 100;
              const sourceLabel =
                youtubeStats?.watchHoursSource === "youtube_analytics_oauth"
                  ? "YouTube Analytics 12m (OAuth ao vivo)"
                  : youtubeStats?.watchHoursSource === "config_override"
                    ? "Horas configuradas pela Gestão"
                    : youtubeStats?.watchHoursSource === "analytics_cache"
                      ? "Cache YouTube Analytics + Meta 4.000h confirmada"
                      : "Meta 4.000h confirmada oficialmente no YPP";

              return (
            <div className="bg-[#1A1D29] border border-gray-800 p-6 rounded-xl mystic-glow space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-3 border-b border-gray-200 dark:border-gray-800 pb-3">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-amber-800 dark:text-[#E2B042] font-[family-name:var(--font-josefin-sans)]">
                    Métricas em Tempo Real do Canal (Cosmo Alma TV)
                  </h3>
                  <p className="text-[10px] text-slate-600 dark:text-gray-400 font-medium">
                    Sincronizado via YouTube Data API v3 &amp; Analytics • ID: {portalConfigs.youtube_channel_id}
                  </p>
                  {youtubeStats?.apiError && (
                    <span className="inline-block mt-1 text-[10px] text-red-700 dark:text-red-400 bg-red-100 dark:bg-red-950/30 border border-red-300 dark:border-red-500/30 px-2 py-1 rounded-md max-w-md font-semibold">
                      ⚠️ Erro de API: {youtubeStats.apiError}. (Usando fallback de simulação)
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={loadingYoutubeStats}
                  onClick={() => fetchYoutubeStats(true)}
                  className="px-3 py-1.5 border border-purple-300 dark:border-purple-500/30 bg-purple-50 hover:bg-purple-100 dark:bg-transparent dark:hover:bg-purple-950/20 text-purple-900 dark:text-purple-300 text-[10px] font-bold rounded-lg uppercase transition-all cursor-pointer shadow-sm disabled:opacity-60"
                >
                  {loadingYoutubeStats ? "⏳ Atualizando..." : "🔄 Atualizar Dados"}
                </button>
              </div>

              {youtubeStats ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Stats counters */}
                  <div className="grid grid-cols-2 gap-3 content-start">
                    <div className="bg-slate-50 dark:bg-[#111622] p-3 rounded-lg border border-slate-200 dark:border-gray-850 shadow-sm">
                      <span className="text-[9px] uppercase tracking-wider text-slate-600 dark:text-gray-400 block mb-0.5 font-bold">Inscritos</span>
                      <span className="text-xl font-extrabold text-slate-900 dark:text-white font-mono">
                        {youtubeStats.subscriberCount.toLocaleString("pt-BR")}
                      </span>
                    </div>
                    <div className="bg-slate-50 dark:bg-[#111622] p-3 rounded-lg border border-slate-200 dark:border-gray-850 shadow-sm">
                      <span className="text-[9px] uppercase tracking-wider text-slate-600 dark:text-gray-400 block mb-0.5 font-bold">Visualizações</span>
                      <span className="text-xl font-extrabold text-slate-900 dark:text-white font-mono">
                        {youtubeStats.viewCount.toLocaleString("pt-BR")}
                      </span>
                    </div>
                    <div className="bg-slate-50 dark:bg-[#111622] p-3 rounded-lg border border-slate-200 dark:border-gray-850 shadow-sm">
                      <span className="text-[9px] uppercase tracking-wider text-slate-600 dark:text-gray-400 block mb-0.5 font-bold">Vídeos Postados</span>
                      <span className="text-xl font-extrabold text-slate-900 dark:text-white font-mono">
                        {youtubeStats.videoCount.toLocaleString("pt-BR")}
                      </span>
                    </div>
                    <div className="bg-emerald-50/70 dark:bg-emerald-950/25 p-3 rounded-lg border border-emerald-300 dark:border-emerald-500/40 shadow-sm">
                      <span className="text-[9px] uppercase tracking-wider text-emerald-800 dark:text-emerald-300 block mb-0.5 font-bold">Horas Públicas (12m)</span>
                      <span className="text-xl font-extrabold text-emerald-800 dark:text-emerald-400 font-mono">
                        {displayedHours}
                      </span>
                      <span className="block text-[9px] text-emerald-700 dark:text-emerald-300/80 font-semibold mt-0.5">
                        Meta 4.000h ✅
                      </span>
                    </div>
                  </div>

                  {/* Monetization YPP Progress Card */}
                  <div className="md:col-span-2 bg-slate-100/70 dark:bg-[#111622] p-4 rounded-lg border border-emerald-300/80 dark:border-emerald-500/30 space-y-4 flex flex-col justify-between shadow-sm">
                    <div>
                      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-gray-200 dark:border-gray-800/60 pb-2 mb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] uppercase font-bold text-amber-800 dark:text-[#E2B042]">Jornada de Monetização (YPP)</span>
                          <span className="text-[9px] bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-400 dark:border-emerald-500/40 px-2 py-0.5 rounded-full font-bold flex items-center gap-1.5 shadow-sm">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"></span>
                            🎉 Monetização Completa Ativa (4.000h+ Alcançadas)
                          </span>
                        </div>
                        <span className="text-[10px] bg-emerald-100/80 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/40 px-2 py-0.5 rounded font-mono font-bold">
                          AdSense Liberado
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* Tier 1: Apoio de Fãs (APROVADO) */}
                        <div className="bg-white dark:bg-[#161B29] p-3.5 rounded-lg border border-emerald-300 dark:border-emerald-500/30 space-y-2.5 relative overflow-hidden shadow-sm">
                          <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-xl pointer-events-none"></div>
                          <div className="flex justify-between items-center">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-400 uppercase">1. Apoio de Fãs</span>
                              <span className="text-[8px] bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-900/60 dark:text-emerald-300 dark:border-emerald-600/40 px-1.5 py-0.2 rounded font-bold uppercase">
                                Ativo &amp; Aprovado
                              </span>
                            </div>
                            <span className="text-[9px] font-mono text-emerald-800 dark:text-emerald-400 font-extrabold">
                              100% ✅
                            </span>
                          </div>
                          
                          <div className="space-y-2 text-[11px]">
                            <div className="space-y-1">
                              <div className="flex justify-between text-[10px] text-slate-700 dark:text-gray-300 font-medium">
                                <span>Inscritos: {youtubeStats.subscriberCount.toLocaleString("pt-BR")}/500</span>
                                <span className="text-emerald-800 dark:text-emerald-400 font-bold">✅ Superado</span>
                              </div>
                              <div className="w-full bg-slate-200 dark:bg-gray-800 rounded-full h-1.5 overflow-hidden">
                                <div className="bg-emerald-600 dark:bg-emerald-500 h-1.5 rounded-full" style={{ width: "100%" }} />
                              </div>
                            </div>

                            <div className="space-y-1">
                              <div className="flex justify-between text-[10px] text-slate-700 dark:text-gray-300 font-medium">
                                <span>Vídeos públicos (90 dias): {youtubeStats.videoCount}/3</span>
                                <span className="text-emerald-800 dark:text-emerald-400 font-bold">✅ Superado</span>
                              </div>
                              <div className="w-full bg-slate-200 dark:bg-gray-800 rounded-full h-1.5 overflow-hidden">
                                <div className="bg-emerald-600 dark:bg-emerald-500 h-1.5 rounded-full" style={{ width: "100%" }} />
                              </div>
                            </div>

                            <div className="text-[10px] text-slate-600 dark:text-gray-400 border-t border-gray-200 dark:border-gray-800 pt-1.5 space-y-1.5">
                              <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/30 rounded p-1.5 text-[9px] text-emerald-900 dark:text-emerald-300 flex items-center justify-between font-semibold">
                                <span>✨ 3.000 horas superadas</span>
                                <span className="font-bold text-emerald-800 dark:text-emerald-400">YPP Nível 1 ✅</span>
                              </div>
                              <p className="text-[8.5px] text-slate-600 dark:text-gray-400 leading-tight">
                                Recursos ativos: Clubes de Canais (Membros), Super Chats, Stickers, Valeu Demais e Shopping.
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Tier 2: Receita de Anúncios (4.000h ALCANÇADA!) */}
                        <div className="bg-white dark:bg-[#161B29] p-3.5 rounded-lg border border-emerald-400 dark:border-emerald-500/40 space-y-2.5 relative overflow-hidden shadow-sm">
                          <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/8 rounded-full blur-xl pointer-events-none"></div>
                          <div className="flex justify-between items-center">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-400 uppercase">2. Receitas de Anúncios</span>
                              <span className="text-[8px] bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-900/60 dark:text-emerald-300 dark:border-emerald-600/40 px-1.5 py-0.2 rounded font-bold uppercase">
                                Meta Batida
                              </span>
                            </div>
                            <span className="text-[9px] font-mono text-emerald-800 dark:text-emerald-400 font-extrabold">
                              {hoursPct}% ✅
                            </span>
                          </div>
                          
                          <div className="space-y-2 text-[11px]">
                            <div className="space-y-1">
                              <div className="flex justify-between text-[10px] text-slate-700 dark:text-gray-300 font-medium">
                                <span>Inscritos: {youtubeStats.subscriberCount.toLocaleString("pt-BR")}/1.000</span>
                                <span className="text-emerald-800 dark:text-emerald-400 font-bold">✅ Superado</span>
                              </div>
                              <div className="w-full bg-slate-200 dark:bg-gray-800 rounded-full h-1.5 overflow-hidden">
                                <div className="bg-emerald-600 dark:bg-emerald-500 h-1.5 rounded-full" style={{ width: "100%" }} />
                              </div>
                            </div>

                            <div className="text-[10px] text-slate-600 dark:text-gray-400 border-t border-gray-200 dark:border-gray-800 pt-1.5 space-y-1.5">
                              <div className="flex justify-between text-[10px] text-slate-700 dark:text-gray-300 font-medium">
                                <span>Horas públicas (12 meses): {displayedHours} / 4.000h</span>
                                <span className="text-emerald-800 dark:text-emerald-400 font-mono font-bold">
                                  {liveHours !== null && liveHours >= watchGoal
                                    ? `${Math.round((liveHours / watchGoal) * 100)}% ✅`
                                    : "100% ✅"}
                                </span>
                              </div>
                              <div className="w-full bg-slate-200 dark:bg-gray-800 rounded-full h-1.5 overflow-hidden">
                                <div
                                  className="bg-gradient-to-r from-emerald-500 to-[#E2B042] h-1.5 rounded-full transition-all"
                                  style={{ width: `${hoursPct}%` }}
                                />
                              </div>
                              <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/30 rounded p-1.5 text-[9px] text-emerald-900 dark:text-emerald-300 flex items-center justify-between font-semibold">
                                <span>💰 AdSense em Vídeos Longos &amp; Shorts</span>
                                <span className="font-bold text-emerald-800 dark:text-emerald-400">Liberado</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="text-[9.5px] text-slate-600 dark:text-gray-400 font-medium italic pt-2 border-t border-gray-200 dark:border-gray-800 flex flex-col sm:flex-row justify-between gap-1">
                      <span>* Status Oficial: Meta de 4.000 horas alcançada — Monetização Completa (YPP + AdSense) ativa para rateio 70/30.</span>
                      <span className="text-slate-500 dark:text-gray-500 font-mono not-italic">{sourceLabel}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 text-xs text-gray-400 font-mono">
                  Carregando estatísticas do canal do YouTube...
                </div>
              )}
            </div>
              );
            })()}

            {/* Charts Section */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Chart 1: AdSense Revenue (Real Data + Split 70/30 Stacked Bars + Quick Register) */}
              <div className="bg-surface-card border border-outline-variant p-6 rounded-xl space-y-4 relative overflow-hidden">
                <div className="flex flex-wrap justify-between items-start gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold uppercase tracking-wider text-amber-800 dark:text-[#E2B042] font-[family-name:var(--font-josefin-sans)]">
                        Faturamento AdSense Real
                      </h4>
                      <span className="text-[9px] bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700/50 px-1.5 py-0.5 rounded font-mono font-bold">
                        4.000h+ • Split 70/30
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-0.5">
                      Clique em uma barra para editar o mês ou registre um novo fechamento mensal.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openAdsenseModal()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E2B042] hover:bg-[#D69E2E] text-slate-950 text-[11px] font-bold transition-colors cursor-pointer shadow-2xs shrink-0"
                  >
                    <span>＋</span>
                    <span>Registrar AdSense</span>
                  </button>
                </div>

                <div className="h-48 w-full flex items-center justify-center relative pt-2">
                  {hasAnyRealAdsense ? (
                    <svg className="w-full h-full relative z-10" viewBox="0 0 420 165" role="img" aria-label="Gráfico de Faturamento AdSense dos últimos 6 meses">
                      {/* Horizontal grid lines */}
                      <line x1="16" y1="22" x2="404" y2="22" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3" />
                      <line x1="16" y1="62" x2="404" y2="62" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3" />
                      <line x1="16" y1="102" x2="404" y2="102" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3" />
                      <line x1="16" y1="142" x2="404" y2="142" stroke="currentColor" strokeOpacity="0.2" />

                      {(() => {
                        const maxVal = Math.max(...adsenseChartMonths.map((m) => m.bruto), 100);
                        const barWidth = 36;
                        const spacing = (420 - 44) / adsenseChartMonths.length;
                        return adsenseChartMonths.map((m, idx) => {
                          const x = 28 + idx * spacing;
                          const totalH = m.bruto > 0 ? Math.max(10, (m.bruto / maxVal) * 108) : 3;
                          const partilhaH = m.bruto > 0 ? totalH * 0.7 : 0;
                          const admH = m.bruto > 0 ? totalH * 0.3 : 0;
                          const yTop = 142 - totalH;
                          const yPartilha = 142 - partilhaH;

                          return (
                            <g
                              key={m.mesKey}
                              className="cursor-pointer group"
                              onClick={() =>
                                openAdsenseModal(
                                  m.record || {
                                    mes_referencia: m.mesKey,
                                    receita_bruta_adsense: "",
                                    receita_liquida_loja: 0,
                                    observacoes: "",
                                  }
                                )
                              }
                            >
                              <title>
                                {`${m.label}: Bruto R$ ${m.bruto.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} | 70% Criadores: R$ ${m.partilha70.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} | 30% ADM: R$ ${m.retencao30.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} | Cota/Criador: R$ ${m.cotaCriador.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`}
                              </title>
                              {/* Área clicável de fundo */}
                              <rect x={x - 6} y={14} width={barWidth + 12} height={144} rx={6} fill="transparent" />

                              {m.bruto > 0 ? (
                                <>
                                  {/* 30% Retenção ADM (Topo) */}
                                  <rect
                                    x={x}
                                    y={yTop}
                                    width={barWidth}
                                    height={Math.max(3, admH)}
                                    rx={4}
                                    fill="#3B82F6"
                                    className="transition-opacity group-hover:opacity-85"
                                  />
                                  {/* 70% Fundo de Partilha (Base Ouro) */}
                                  <rect
                                    x={x}
                                    y={yPartilha}
                                    width={barWidth}
                                    height={Math.max(4, partilhaH)}
                                    rx={3}
                                    fill="#E2B042"
                                    className="transition-opacity group-hover:opacity-85"
                                  />
                                  {/* Valor Total acima da barra */}
                                  <text
                                    x={x + barWidth / 2}
                                    y={Math.max(13, yTop - 5)}
                                    textAnchor="middle"
                                    fill="currentColor"
                                    fontSize="9.5"
                                    fontFamily="monospace"
                                    fontWeight="bold"
                                  >
                                    R${m.bruto >= 1000 ? `${(m.bruto / 1000).toFixed(1)}k` : m.bruto.toFixed(0)}
                                  </text>
                                </>
                              ) : (
                                <rect
                                  x={x}
                                  y={138}
                                  width={barWidth}
                                  height={4}
                                  rx={2}
                                  fill="currentColor"
                                  opacity="0.18"
                                />
                              )}

                              {/* Rótulo do mês */}
                              <text
                                x={x + barWidth / 2}
                                y={157}
                                textAnchor="middle"
                                fill="currentColor"
                                opacity={m.bruto > 0 ? "0.9" : "0.5"}
                                fontSize="9.5"
                                fontFamily="monospace"
                                fontWeight={m.bruto > 0 ? "bold" : "normal"}
                              >
                                {m.label}
                              </text>
                            </g>
                          );
                        });
                      })()}
                    </svg>
                  ) : (
                    <div className="relative z-10 flex flex-col items-center justify-center text-center space-y-2.5 p-5 bg-surface-low border border-emerald-500/30 rounded-xl mx-auto max-w-[330px]">
                      <div className="w-9 h-9 rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-600 dark:text-emerald-400 text-base">
                        💰
                      </div>
                      <div>
                        <h5 className="text-xs font-bold text-on-surface uppercase">
                          Canal Monetizado (4.000h+ Alcançadas)
                        </h5>
                        <p className="text-[11px] text-on-surface-variant mt-1 leading-relaxed">
                          O AdSense está ativo! Registre o faturamento real do mês para atualizar o gráfico e liberar o rateio 70/30 no painel dos criadores.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openAdsenseModal()}
                        className="px-3.5 py-1.5 rounded-lg bg-[#E2B042] hover:bg-[#D69E2E] text-slate-950 font-bold text-[11px] uppercase tracking-wider cursor-pointer transition-colors"
                      >
                        ＋ Registrar 1º Faturamento AdSense
                      </button>
                    </div>
                  )}
                </div>

                {/* Legenda & Resumo Real 6 meses */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant text-[10px]">
                  <div className="flex items-center gap-3 text-on-surface-variant font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#E2B042] inline-block" />
                      <span>70% Criadores (R$ {acumuladoPartilha6m.toLocaleString("pt-BR", { minimumFractionDigits: 2 })})</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#3B82F6] inline-block" />
                      <span>30% ADM (R$ {acumuladoRetencao6m.toLocaleString("pt-BR", { minimumFractionDigits: 2 })})</span>
                    </span>
                  </div>
                  <span className="font-mono font-bold text-on-surface">
                    Total 6m: R$ {acumuladoAdsense6m.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Chart 2: Paid Traffic (Real Financial Module Integration) */}
              <div className="bg-[#1A1D29] border border-gray-800 p-6 rounded-xl mystic-glow space-y-3 relative overflow-hidden">
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold uppercase tracking-wider text-purple-900 dark:text-purple-400 font-[family-name:var(--font-josefin-sans)]">
                      Investimento em Tráfego Pago
                    </h4>
                    <span className="text-[9px] bg-purple-100 text-purple-900 border border-purple-300 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/40 px-1.5 py-0.2 rounded font-mono font-bold">
                      Módulo Financeiro
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-700 dark:text-gray-400 font-bold font-mono">Últimos 6 meses</span>
                </div>

                <div className="h-44 w-full flex items-center justify-center relative pt-4">
                  {/* Background Grid lines */}
                  <svg className="absolute inset-0 w-full h-full" viewBox="0 0 400 150">
                    <line x1="0" y1="20" x2="400" y2="20" stroke="rgba(255,255,255,0.05)" strokeDasharray="3" />
                    <line x1="0" y1="60" x2="400" y2="60" stroke="rgba(255,255,255,0.05)" strokeDasharray="3" />
                    <line x1="0" y1="100" x2="400" y2="100" stroke="rgba(255,255,255,0.05)" strokeDasharray="3" />
                  </svg>

                  {historicoTrafego.length > 0 && historicoTrafego.some(p => p.total > 0) ? (
                    <svg className="w-full h-full relative z-10" viewBox="0 0 400 150">
                      <defs>
                        <linearGradient id="trafficBarGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                          <stop offset="0%" stopColor="#E2B042" />
                          <stop offset="100%" stopColor="#7B1FA2" />
                        </linearGradient>
                      </defs>
                      {(() => {
                        const maxVal = Math.max(...historicoTrafego.map(p => p.total), 500);
                        return historicoTrafego.map((p, idx) => {
                          const barWidth = 28;
                          const spacing = (400 - 40) / historicoTrafego.length;
                          const x = 25 + idx * spacing;
                          const barHeight = Math.max(4, (p.total / maxVal) * 105);
                          const y = 135 - barHeight;
                          return (
                            <g key={idx}>
                              <rect
                                x={x}
                                y={y}
                                width={barWidth}
                                height={barHeight}
                                rx={4}
                                fill="url(#trafficBarGrad)"
                                opacity={p.total > 0 ? 0.95 : 0.25}
                              />
                              {p.total > 0 && (
                                <text
                                  x={x + barWidth / 2}
                                  y={Math.max(15, y - 5)}
                                  textAnchor="middle"
                                  fill="#E2B042"
                                  fontSize="9"
                                  fontFamily="monospace"
                                  fontWeight="bold"
                                >
                                  R${p.total >= 1000 ? `${(p.total / 1000).toFixed(1)}k` : p.total}
                                </text>
                              )}
                            </g>
                          );
                        });
                      })()}
                    </svg>
                  ) : (
                    <div className="relative z-10 flex flex-col items-center justify-center text-center space-y-2 p-4 bg-[#111622]/85 border border-purple-500/10 rounded-lg backdrop-blur-sm mx-auto max-w-[280px] shadow-[0_0_20px_rgba(123,31,162,0.1)]">
                      <div className="w-8 h-8 rounded-full bg-purple-950/50 border border-purple-500/30 flex items-center justify-center text-purple-400">
                        📢
                      </div>
                      <div>
                        <h5 className="text-[11px] font-bold text-gray-200 uppercase">Sem Investimento Registrado</h5>
                        <p className="text-[9px] text-gray-400 mt-1 leading-relaxed">
                          Nenhum lançamento de "Tráfego Pago" registrado nos últimos 6 meses no módulo Financeiro.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex justify-between text-[9px] text-slate-700 dark:text-gray-400 font-mono font-bold px-2">
                  {historicoTrafego.length > 0 ? (
                    historicoTrafego.map((p, idx) => (
                      <span key={idx} className={p.total > 0 ? "text-amber-800 dark:text-[#E2B042] font-bold" : "text-slate-600 dark:text-gray-500"}>
                        {p.label} {p.total > 0 ? `(R$ ${p.total.toLocaleString("pt-BR")})` : "(R$ 0)"}
                      </span>
                    ))
                  ) : (
                    <span className="w-full text-center text-[10px] text-slate-600 dark:text-gray-500 font-medium">
                      Sincronizando com módulo financeiro...
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Creator List (Full-Width Clean Table in Operação & Financeiro) */}
            {(() => {
              const expiradosCount = condominos.filter((c) => c.contrato_vigencia?.situacao === "expirado").length;
              const expirandoCount = condominos.filter((c) => c.contrato_vigencia?.situacao === "expirando").length;
              const fmtShortDate = (iso?: string | null) => {
                if (!iso) return "—";
                const d = new Date(iso);
                if (Number.isNaN(d.getTime())) return "—";
                return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
              };

              return (
              <div className="bg-surface-card border border-outline-variant p-6 rounded-xl space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="font-display text-lg font-semibold text-on-surface">
                      Condôminos Registrados
                    </h3>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-xs font-medium tabular-nums">
                      {condominos.length} canais
                    </span>
                    {expiradosCount > 0 && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container text-xs font-semibold tabular-nums">
                        <span className="w-1.5 h-1.5 rounded-full bg-error" />
                        {expiradosCount} contrato{expiradosCount > 1 ? "s" : ""} vencido{expiradosCount > 1 ? "s" : ""}
                      </span>
                    )}
                    {expirandoCount > 0 && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container text-xs font-semibold tabular-nums">
                        <span className="w-1.5 h-1.5 rounded-full bg-warning" />
                        {expirandoCount} vence{expirandoCount > 1 ? "m" : ""} em até 30 dias
                      </span>
                    )}
                  </div>
                  <button
                    onClick={resetDB}
                    className="text-[10px] uppercase tracking-wider text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 font-bold px-2.5 py-1 bg-red-50 hover:bg-red-100 dark:bg-transparent rounded-lg border border-red-200 dark:border-red-900/40 transition-all cursor-pointer"
                  >
                    Reiniciar Banco
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-outline-variant text-on-surface-variant uppercase tracking-wider text-[11px] font-semibold">
                        <th className="pb-3 pr-3 font-semibold">Nome Canal / Comercial</th>
                        <th className="pb-3 px-2 font-semibold">Status Operacional</th>
                        <th className="pb-3 px-2 font-semibold">Vigência Contrato (6m)</th>
                        <th className="pb-3 px-2 font-semibold text-center">Vídeos/Sem.</th>
                        <th className="pb-3 px-2 font-semibold text-right">Cota Rateio (70%)</th>
                        <th className="pb-3 pl-2 font-semibold text-center">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {condominos.map(c => {
                        const statusColors = {
                          AGUARDANDO_ASSINATURA: "border-slate-300 text-slate-700 bg-slate-100 dark:border-gray-500 dark:text-gray-400 dark:bg-gray-900/40",
                          ATIVO_PENDENTE_PAGAMENTO: "border-amber-400 text-amber-900 bg-amber-50 dark:border-yellow-600 dark:text-yellow-400 dark:bg-yellow-950/20",
                          ATIVO_ADIMPLENTE: "border-emerald-500 text-emerald-800 bg-emerald-50 dark:border-[#38A169] dark:text-[#38A169] dark:bg-green-950/20",
                          SUSPENSO_INADIMPLENCIA: "border-rose-400 text-rose-800 bg-rose-50 dark:border-[#E53E3E] dark:text-[#E53E3E] dark:bg-red-950/20",
                          BLOQUEADO_ASSIDUIDADE: "border-orange-400 text-orange-900 bg-orange-50 dark:border-orange-500 dark:text-orange-400 dark:bg-orange-950/20"
                        };

                        const vig = c.contrato_vigencia;
                        const dias = vig?.dias_restantes;
                        let vigBadgeClass = "bg-surface-container text-on-surface-variant";
                        let vigDotClass = "bg-outline";
                        let vigLabel = "Sem data";

                        if (vig?.situacao === "pendente_assinatura") {
                          vigBadgeClass = "bg-surface-container text-on-surface-variant";
                          vigDotClass = "bg-outline";
                          vigLabel = "Aguardando assinatura";
                        } else if (vig?.situacao === "expirado" && typeof dias === "number") {
                          vigBadgeClass = "bg-error-container text-on-error-container";
                          vigDotClass = "bg-error";
                          vigLabel = dias === 0 ? "Vence hoje" : `Vencido há ${Math.abs(dias)}d`;
                        } else if (vig?.situacao === "expirando" && typeof dias === "number") {
                          vigBadgeClass = "bg-warning-container text-on-warning-container";
                          vigDotClass = "bg-warning";
                          vigLabel = `Faltam ${dias} ${dias === 1 ? "dia" : "dias"}`;
                        } else if (vig?.situacao === "vigente" && typeof dias === "number") {
                          vigBadgeClass = "bg-success-container text-on-success-container";
                          vigDotClass = "bg-success";
                          vigLabel = `Faltam ${dias} dias`;
                        }

                        return (
                          <tr key={c.id} className="hover:bg-surface-low/60 transition-colors">
                            <td className="py-3.5 pr-3">
                              <span className="font-semibold text-on-surface block">{c.nome_comercial}</span>
                              <span className="text-[11px] text-on-surface-variant">{c.email}</span>
                            </td>
                            <td className="py-3.5 px-2">
                              <span className={`px-2 py-0.5 border rounded-full text-[10px] font-semibold uppercase whitespace-nowrap ${statusColors[c.status_operacional]}`}>
                                {c.status_operacional.replace(/_/g, " ")}
                              </span>
                            </td>
                            <td className="py-3.5 px-2">
                              <div className="flex flex-col gap-1 items-start">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums whitespace-nowrap ${vigBadgeClass}`}
                                  title={
                                    vig?.assinafy_doc_name
                                      ? `Assinafy: ${vig.assinafy_doc_name} (${vig.assinafy_status})`
                                      : "Baseado na data de onboarding"
                                  }
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${vigDotClass}`} />
                                  {vigLabel}
                                </span>
                                {vig?.vence_em && (
                                  <span className="font-mono text-[10px] text-on-surface-variant tabular-nums whitespace-nowrap">
                                    Vence {fmtShortDate(vig.vence_em)}
                                    {vig.fonte === "assinafy" && (
                                      <span className="ml-1 text-success font-sans font-semibold">• Assinafy ✓</span>
                                    )}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-2 text-center font-mono tabular-nums">
                              <span className={`font-bold ${c.videos_entregues_esta_semana >= 1 ? "text-success" : "text-error"}`}>
                                {c.videos_entregues_esta_semana} / 3
                              </span>
                            </td>
                            <td className="py-3.5 px-2 text-right font-semibold font-mono tabular-nums">
                              {c.status_operacional === "ATIVO_ADIMPLENTE" ? (
                                <div className="flex flex-col items-end">
                                  <span className="text-success font-bold">
                                    R$ {totalSharePerEligible.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </span>
                                  <span className="text-[10px] font-sans font-normal text-on-surface-variant">
                                    {latestFechamento ? `Ref: ${formatMesLabel(latestFechamento.mes_referencia)}` : "Elegível"}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex flex-col items-end">
                                  <span className="text-on-surface-variant">R$ 0,00</span>
                                  <span className="text-[10px] font-sans font-normal text-on-surface-variant/75">Inelegível</span>
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 pl-2 text-center">
                              <div className="flex gap-1 justify-center">
                                <button
                                  onClick={() => triggerAsaasWebhook(c.id, "PAYMENT_RECEIVED")}
                                  title="Simular pagamento Asaas"
                                  className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded shadow-sm text-[10px] transition-all cursor-pointer"
                                >
                                  💲 Pago
                                </button>
                                <button
                                   onClick={() => triggerAsaasWebhook(c.id, "PAYMENT_OVERDUE")}
                                   title="Simular atraso > 10 dias"
                                   className="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded shadow-sm text-[10px] transition-all cursor-pointer"
                                 >
                                   ⚠️ Atraso
                                 </button>
                                 <button
                                   onClick={() => {
                                     const pId = prompt(`Insira o ID da Playlist do YouTube para "${c.nome_comercial}":`, c.youtube_channel_id || "");
                                     if (pId !== null) handleSavePlaylistId(c.id, pId);
                                   }}
                                   title="Associar Playlist do YouTube"
                                   className="px-2 py-1 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded shadow-sm text-[10px] transition-all cursor-pointer"
                                 >
                                   ✏️ Playlist
                                 </button>
                                 <button
                                    onClick={() => handleDeleteCondomino(c.id, c.nome_comercial)}
                                    title="Deletar condomínio de teste"
                                    className="px-2 py-1 bg-rose-700 hover:bg-rose-800 text-white font-bold rounded shadow-sm text-[10px] transition-all cursor-pointer"
                                  >
                                    🗑️ Excluir
                                  </button>
                               </div>
                             </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              );
            })()}
              </div>
            )}

            {/* TAB 2: Sistema & APIs (Secondary technical tools tucked away cleanly) */}
            {adminViewTab === "sistema" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                
                {/* System Triggers */}
                <div className="bg-[#1A1D29] border border-gray-800 p-6 rounded-xl space-y-4">
                  <h3 className="text-sm font-semibold tracking-wider uppercase text-[#E2B042] font-[family-name:var(--font-josefin-sans)]">
                    Centro de Simulações Cron
                  </h3>
                  
                  <div className="space-y-3">
                    <div>
                      <p className="text-[10px] text-gray-400 mb-2">
                        Audita uploads semanais de todos os parceiros na API do YouTube (Regra Domingo 23:59).
                      </p>
                      <button
                        onClick={triggerYoutubeAudit}
                        className="w-full py-2 bg-purple-900/50 hover:bg-purple-800/60 border border-purple-500/30 text-purple-200 text-xs font-semibold rounded-lg transition-all"
                      >
                        🚀 Disparar Job Auditoria YouTube
                      </button>
                    </div>

                    <div className="border-t border-gray-800 my-4 pt-3">
                      <p className="text-[10px] text-gray-400 mb-2">
                        Ajuste rápido de posts semanais dos criadores para testar a trava de assiduidade:
                      </p>
                      <div className="flex gap-2">
                        {condominos.map(c => (
                          <button
                            key={c.id}
                            onClick={() => {
                              const updated = condominos.map(item => {
                                if (item.id === c.id) {
                                  return { ...item, videos_entregues_esta_semana: item.videos_entregues_esta_semana === 0 ? 2 : 0 };
                                }
                                return item;
                              });
                              saveState(updated, logs);
                              addLog("SISTEMA", `Quantidade de vídeos de ${c.nome_comercial} alterada para ${c.videos_entregues_esta_semana === 0 ? 2 : 0}.`, updated);
                            }}
                            className="flex-1 py-1 px-2 bg-gray-800 hover:bg-gray-700 rounded text-[9px] truncate"
                          >
                            {c.nome_comercial}: {c.videos_entregues_esta_semana === 0 ? "✨ 2 vídeos" : "❌ 0 vídeos"}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Hub de Homologação de APIs */}
                <div className="bg-[#1A1D29] border border-gray-800 p-6 rounded-xl space-y-4">
                  <h3 className="text-sm font-semibold tracking-wider uppercase text-[#E2B042] font-[family-name:var(--font-josefin-sans)]">
                    Homologação de APIs (Live Tests)
                  </h3>
                  <div className="space-y-4">
                    {/* Assinafy Test */}
                    <div className="space-y-2 pb-3 border-b border-gray-800/60">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-semibold text-gray-200">API Assinafy</span>
                        {testZapSignResult && (
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${testZapSignResult.success ? 'bg-green-950 text-green-400 border border-green-800' : 'bg-red-950 text-red-400 border border-red-800'}`}>
                            {testZapSignResult.success ? 'Sucesso' : 'Erro'}
                          </span>
                        )}
                      </div>
                      <p className="text-[9px] text-gray-400">Gera minuta do contrato e cria documento para assinatura.</p>
                      <button
                        onClick={runTestZapSign}
                        disabled={isTestingZapSign}
                        className="w-full py-1.5 bg-[#111622] hover:bg-gray-800 border border-gray-700 hover:border-gray-600 disabled:opacity-50 text-white text-[11px] font-semibold rounded transition-all cursor-pointer"
                      >
                        {isTestingZapSign ? "Executando..." : "Testar Integração Assinafy"}
                      </button>
                      {testZapSignResult && (
                        <div className="bg-[#111622] p-2 rounded text-[9px] font-mono text-gray-300 break-all space-y-1">
                          <div><strong>Modo:</strong> {testZapSignResult.mode}</div>
                          {testZapSignResult.success ? (
                            <>
                              <div><strong>Doc ID:</strong> {testZapSignResult.doc_id}</div>
                              <div><strong>URL:</strong> <a href={testZapSignResult.sign_url} target="_blank" rel="noreferrer" className="text-[#E2B042] hover:underline">{testZapSignResult.sign_url}</a></div>
                            </>
                          ) : (
                            <div className="text-red-400"><strong>Erro:</strong> {testZapSignResult.error}</div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Asaas Test */}
                    <div className="space-y-2 pb-3 border-b border-gray-800/60">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-semibold text-gray-200">API Asaas (Sandbox)</span>
                        {testAsaasResult && (
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${testAsaasResult.success ? 'bg-green-950 text-green-400 border border-green-800' : 'bg-red-950 text-red-400 border border-red-800'}`}>
                            {testAsaasResult.success ? 'Sucesso' : 'Erro'}
                          </span>
                        )}
                      </div>
                      <p className="text-[9px] text-gray-400">Cadastra cliente e cria assinatura de cota de R$ 100,00 no Sandbox.</p>
                      <button
                        onClick={runTestAsaas}
                        disabled={isTestingAsaas}
                        className="w-full py-1.5 bg-[#111622] hover:bg-gray-800 border border-gray-700 hover:border-gray-600 disabled:opacity-50 text-white text-[11px] font-semibold rounded transition-all cursor-pointer"
                      >
                        {isTestingAsaas ? "Executando..." : "Testar Integração Asaas"}
                      </button>
                      {testAsaasResult && (
                        <div className="bg-[#111622] p-2 rounded text-[9px] font-mono text-gray-300 break-all space-y-1">
                          <div><strong>Modo:</strong> {testAsaasResult.mode}</div>
                          {testAsaasResult.success ? (
                            <>
                              <div><strong>Cliente ID:</strong> {testAsaasResult.customer_id}</div>
                              <div><strong>Assinatura ID:</strong> {testAsaasResult.subscription_id}</div>
                            </>
                          ) : (
                            <div className="text-red-400"><strong>Erro:</strong> {testAsaasResult.error}</div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* YouTube Test */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-semibold text-gray-200">API YouTube (Google Cloud)</span>
                        {testYoutubeResult && (
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${testYoutubeResult.success ? 'bg-green-950 text-green-400 border border-green-800' : 'bg-red-950 text-red-400 border border-red-800'}`}>
                            {testYoutubeResult.success ? 'Sucesso' : 'Erro'}
                          </span>
                        )}
                      </div>
                      <p className="text-[9px] text-gray-400">Pesquisa vídeos enviados nos últimos 7 dias por ID do Canal.</p>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={testYoutubeChannelId}
                          onChange={e => setTestYoutubeChannelId(e.target.value)}
                          placeholder="Channel ID do YouTube"
                          className="flex-1 bg-[#111622] border border-gray-800 rounded px-2 py-1 text-[10px] text-white focus:outline-none focus:border-[#E2B042]"
                        />
                        <button
                          onClick={runTestYoutube}
                          disabled={isTestingYoutube}
                          className="px-3 py-1 bg-[#111622] hover:bg-gray-800 border border-gray-700 hover:border-gray-600 disabled:opacity-50 text-white text-[10px] font-semibold rounded transition-all cursor-pointer"
                        >
                          {isTestingYoutube ? "Consultando..." : "Testar"}
                        </button>
                      </div>
                      {testYoutubeResult && (
                        <div className="bg-[#111622] p-2 rounded text-[9px] font-mono text-gray-300 break-all space-y-1">
                          <div><strong>Modo:</strong> {testYoutubeResult.mode}</div>
                          {testYoutubeResult.success ? (
                            <>
                              <div><strong>Playlist ID:</strong> {testYoutubeResult.channel_id}</div>
                              <div><strong>Vídeos na Semana:</strong> <span className={testYoutubeResult.uploads_count >= 1 ? "text-green-400 font-bold" : "text-red-400 font-bold"}>{testYoutubeResult.uploads_count}</span></div>
                            </>
                          ) : (
                            <div className="text-red-400"><strong>Erro:</strong> {testYoutubeResult.error}</div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Fechamento Mensal Trigger */}
                <div className="bg-[#1A1D29] border border-gray-800 p-6 rounded-xl space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold tracking-wider uppercase text-[#E2B042] font-[family-name:var(--font-josefin-sans)]">
                      Fechamento Financeiro (70/30)
                    </h3>
                    <button
                      type="button"
                      onClick={() => openAdsenseModal()}
                      className="text-[10px] font-bold px-2.5 py-1 rounded bg-[#E2B042]/15 text-[#E2B042] border border-[#E2B042]/40 hover:bg-[#E2B042]/25 cursor-pointer"
                    >
                      Abrir Modal Completo
                    </button>
                  </div>
                  <form onSubmit={handleRunClosing} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[9px] uppercase text-gray-400">Mês Referência</label>
                        <input
                          type="month"
                          required
                          value={closingMonth}
                          onChange={e => setClosingMonth(e.target.value)}
                          className="w-full bg-[#111622] border border-gray-800 rounded p-1.5 text-xs text-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[9px] uppercase text-gray-400">AdSense Bruto (R$)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={closingAdsense}
                          onChange={e => setClosingAdsense(e.target.value)}
                          placeholder="0.00"
                          className="w-full bg-[#111622] border border-gray-800 rounded p-1.5 text-xs text-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[9px] uppercase text-gray-400">Loja Líq. (R$)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={closingLoja}
                          onChange={e => setClosingLoja(e.target.value)}
                          placeholder="0.00"
                          className="w-full bg-[#111622] border border-gray-800 rounded p-1.5 text-xs text-white focus:outline-none"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={savingClosing}
                      className="w-full py-2 bg-[#E2B042] hover:bg-[#D69E2E] text-black text-xs font-bold rounded-lg transition-all cursor-pointer disabled:opacity-60"
                    >
                      {savingClosing ? "Salvando..." : "💰 Salvar Fechamento & Atualizar Rateio"}
                    </button>
                  </form>

                  {fechamentosOrdenados.length > 0 && (
                    <div className="border-t border-gray-800 pt-3">
                      <h4 className="text-[10px] uppercase text-gray-400 mb-2 font-semibold">Histórico de Fechamentos</h4>
                      <div className="max-h-36 overflow-y-auto space-y-1.5 text-[10px] font-mono text-gray-300">
                        {fechamentosOrdenados.map(f => (
                          <div key={f.id} className="bg-[#111622] p-2 rounded border border-gray-800 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-bold text-white">{formatMesLabel(f.mes_referencia)}</span>
                              <span className="ml-2 text-gray-400">Bruto R$ {Number(f.receita_bruta_adsense || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
                              <span className="ml-2 text-[#38A169]">Cota R$ {Number(f.valor_por_condomino || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} ({f.qtd_condominos_ativos} at.)</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openAdsenseModal(f)}
                                className="px-1.5 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-[#E2B042] cursor-pointer"
                                title="Editar fechamento"
                              >
                                ✏️
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteFechamento(f.id, f.mes_referencia)}
                                className="px-1.5 py-0.5 rounded bg-gray-800 hover:bg-red-950 text-red-400 cursor-pointer"
                                title="Excluir fechamento"
                              >
                                🗑️
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Event Logs */}
                <div className="bg-[#1A1D29] border border-gray-800 p-6 rounded-xl space-y-4">
                  <div className="flex justify-between items-center border-b border-gray-800 pb-2">
                    <h3 className="text-sm font-semibold tracking-wider uppercase text-gray-400">
                      Logs da Egrégora
                    </h3>
                    <div className="flex items-center gap-2">
                      <span className="text-[9px] text-gray-600 font-mono">v3.2.1-debug</span>
                      <button
                        type="button"
                        onClick={() => addLog("SISTEMA", `Log de teste manual acionado | User: ${currentUser?.email}`)}
                        className="text-[8px] uppercase tracking-wider bg-purple-900/50 hover:bg-purple-800 text-purple-300 px-2 py-0.5 rounded border border-purple-800 transition-colors cursor-pointer"
                      >
                        Testar Log
                      </button>
                    </div>
                  </div>
                  <div className="h-44 overflow-y-auto space-y-2 text-[10px] font-mono pr-2">
                    {logs.map(log => {
                      const logColors = {
                        SISTEMA: "text-blue-400",
                        ASAAS: "text-yellow-400",
                        YOUTUBE: "text-red-400",
                        CONTRATO: "text-green-400"
                      };

                      return (
                        <div key={log.id} className="border-b border-gray-800/50 pb-1.5">
                          <span className="text-gray-500 mr-1.5">[{log.timestamp}]</span>
                          <span className={`font-semibold mr-1.5 uppercase ${logColors[log.tipo]}`}>{log.tipo}:</span>
                          <span className="text-gray-300">{log.mensagem}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

              </div>
            )}

            {/* Modal: Registrar / Atualizar Faturamento Real AdSense & Rateio 70/30 */}
            {isAdsenseModalOpen && (() => {
              const previewAdsense = Math.max(0, parseFloat(String(closingAdsense || "0").replace(",", ".")) || 0);
              const previewLoja = Math.max(0, parseFloat(String(closingLoja || "0").replace(",", ".")) || 0);
              const previewAdm30 = previewAdsense * 0.30;
              const previewPartilha70 = previewAdsense * 0.70;
              const previewLoja70 = previewLoja * 0.70;
              const previewEligible = Math.max(liveEligibleCount, 0);
              const previewCotaAdsense = previewEligible > 0 ? previewPartilha70 / previewEligible : 0;
              const previewCotaTotal = previewEligible > 0 ? (previewPartilha70 + previewLoja70) / previewEligible : 0;
              const isUpdatingExisting = fechamentosOrdenados.some((f) => f.mes_referencia === closingMonth);

              return (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
                  <div className="bg-surface-card border border-outline-variant rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
                    <div className="flex items-start justify-between gap-3 border-b border-outline-variant pb-3">
                      <div>
                        <h3 className="font-display text-lg font-semibold text-on-surface">
                          {isUpdatingExisting ? "Atualizar Faturamento AdSense" : "Registrar Faturamento AdSense Real"}
                        </h3>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                          Lança o faturamento real do mês, atualiza o gráfico e sincroniza o rateio 70/30 no painel dos criadores.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsAdsenseModalOpen(false)}
                        className="w-8 h-8 rounded-lg hover:bg-surface-low flex items-center justify-center text-on-surface-variant font-bold cursor-pointer"
                        aria-label="Fechar modal"
                      >
                        ×
                      </button>
                    </div>

                    <form onSubmit={handleRunClosing} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
                            Mês de Referência
                          </label>
                          <input
                            type="month"
                            required
                            value={closingMonth}
                            onChange={(e) => {
                              const nextMes = e.target.value;
                              setClosingMonth(nextMes);
                              const existing = fechamentosOrdenados.find((f) => f.mes_referencia === nextMes);
                              if (existing) {
                                setClosingAdsense(String(existing.receita_bruta_adsense ?? ""));
                                setClosingLoja(String(existing.receita_liquida_loja ?? 0));
                                setClosingObs(existing.observacoes || "");
                              }
                            }}
                            className="w-full bg-surface-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:border-primary"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
                            Receita Bruta AdSense (R$)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            placeholder="Ex: 1250.00"
                            value={closingAdsense}
                            onChange={(e) => setClosingAdsense(e.target.value)}
                            className="w-full bg-surface-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface font-mono focus:outline-none focus:border-primary"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
                            Receita Líquida Loja POD (R$ • Opcional)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            value={closingLoja}
                            onChange={(e) => setClosingLoja(e.target.value)}
                            className="w-full bg-surface-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface font-mono focus:outline-none focus:border-primary"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
                            Observação (Opcional)
                          </label>
                          <input
                            type="text"
                            placeholder="Ex: Fechamento YouTube Studio"
                            value={closingObs}
                            onChange={(e) => setClosingObs(e.target.value)}
                            className="w-full bg-surface-low border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:outline-none focus:border-primary"
                          />
                        </div>
                      </div>

                      {/* Prévia ao vivo do Split 70/30 */}
                      <div className="bg-surface-low border border-outline-variant rounded-xl p-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold uppercase tracking-wider text-[10px] text-on-surface-variant">
                            Prévia do Rateio ({formatMesLabel(closingMonth)})
                          </span>
                          <span className="text-[11px] font-semibold text-primary">
                            {previewEligible} condôminos ativos adimplentes
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <div className="bg-surface-card border border-outline-variant rounded-lg p-2.5">
                            <span className="text-[10px] text-on-surface-variant block">Retenção ADM (30%)</span>
                            <span className="font-mono font-bold text-on-surface text-sm">
                              R$ {previewAdm30.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </div>
                          <div className="bg-surface-card border border-outline-variant rounded-lg p-2.5">
                            <span className="text-[10px] text-on-surface-variant block">Fundo Partilha (70%)</span>
                            <span className="font-mono font-bold text-amber-700 dark:text-[#E2B042] text-sm">
                              R$ {(previewPartilha70 + previewLoja70).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </div>
                          <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-2.5">
                            <span className="text-[10px] text-emerald-800 dark:text-emerald-300 block font-semibold">Cota / Criador</span>
                            <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400 text-sm">
                              R$ {previewCotaTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                            {previewLoja > 0 && (
                              <span className="text-[9px] text-emerald-700/80 dark:text-emerald-300/80 block">
                                AdSense: R$ {previewCotaAdsense.toFixed(2)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setIsAdsenseModalOpen(false)}
                          className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold text-on-surface hover:bg-surface-low cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={savingClosing}
                          className="px-5 py-2 rounded-lg bg-[#E2B042] hover:bg-[#D69E2E] text-slate-950 text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-60 shadow-2xs"
                        >
                          {savingClosing
                            ? "Salvando..."
                            : isUpdatingExisting
                              ? "Atualizar Fechamento"
                              : "Salvar & Publicar Rateio"}
                        </button>
                      </div>
                    </form>

                    {/* Histórico já registrado para edição/exclusão rápida */}
                    {fechamentosOrdenados.length > 0 && (
                      <div className="border-t border-outline-variant pt-4 space-y-2">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                          Meses Registrados ({fechamentosOrdenados.length})
                        </h4>
                        <div className="max-h-40 overflow-y-auto divide-y divide-outline-variant border border-outline-variant rounded-xl bg-surface-low/50">
                          {fechamentosOrdenados.map((f) => (
                            <div key={f.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <span className="font-bold text-on-surface">{formatMesLabel(f.mes_referencia)}</span>
                                <span className="ml-2 font-mono text-on-surface-variant">
                                  Bruto: R$ {Number(f.receita_bruta_adsense || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                                </span>
                                <span className="ml-2 font-mono font-semibold text-success">
                                  Cota: R$ {Number(f.valor_por_condomino || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} ({f.qtd_condominos_ativos} at.)
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openAdsenseModal(f)}
                                  className="px-2 py-1 rounded-md text-[11px] font-semibold bg-surface-card border border-outline-variant hover:border-primary cursor-pointer"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteFechamento(f.id, f.mes_referencia)}
                                  className="px-2 py-1 rounded-md text-[11px] font-semibold text-error hover:bg-error-container/60 cursor-pointer"
                                  title="Excluir mês"
                                >
                                  🗑️
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

          </div>
        )}

        {/* Tab 2b: Gerenciador de Convites de Onboarding (Rota dedicada /convites) */}
        {mounted && activeTab === "convites" && currentUser && userRole === "admin" && (
          <div className="space-y-6 animate-fadeIn">
            <div className="border-b border-gray-800 pb-4">
              <h2 className="text-xl font-bold text-[#E2B042] tracking-wider uppercase font-[family-name:var(--font-josefin-sans)] flex items-center gap-2">
                <span>🎟️</span> Gerenciador de Convites
              </h2>
              <p className="text-xs text-gray-400 mt-1">
                Emita, copie e revogue links seguros com token único para entrada de novos criadores no condomínio.
              </p>
            </div>

            {/* Gerenciador de Convites de Onboarding (Admin) */}
            <div className="bg-[#1A1D29] border border-purple-500/30 p-6 rounded-xl mystic-glow space-y-6">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 border-b border-gray-800 pb-4">
                <div>
                  <h3 className="text-base font-bold text-[#E2B042] uppercase tracking-wider font-[family-name:var(--font-josefin-sans)] flex items-center gap-2">
                    <span>🎟️</span> Gerenciador de Convites de Onboarding
                  </h3>
                  <p className="text-xs text-gray-400 mt-1">
                    Gere links seguros com token exclusivo para convidar novos criadores para o condomínio.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchConvites}
                  className="px-3 py-1.5 border border-gray-700 hover:border-[#E2B042]/40 rounded-lg text-xs text-gray-300 hover:text-white transition-all self-start sm:self-auto cursor-pointer flex items-center gap-1.5"
                >
                  <span>🔄</span> Atualizar Lista
                </button>
              </div>

              {/* Form de Criação de Convite */}
              <form onSubmit={handleCriarConvite} className="bg-[#111622] p-5 rounded-xl border border-gray-800/80 space-y-4">
                <h4 className="text-xs font-bold text-[#E2B042] uppercase tracking-wider">
                  ➕ Gerar Novo Link de Convite
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">
                      Nome do Criador / Canal (Opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Canal Místico"
                      value={novoConviteNome}
                      onChange={e => setNovoConviteNome(e.target.value)}
                      className="w-full bg-[#1A1D29] border border-gray-800 rounded-lg p-2.5 text-xs focus:border-[#E2B042] focus:outline-none text-white transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">
                      E-mail do Criador (Opcional - Restringe o Convite)
                    </label>
                    <input
                      type="email"
                      placeholder="criador@exemplo.com"
                      value={novoConviteEmail}
                      onChange={e => setNovoConviteEmail(e.target.value)}
                      className="w-full bg-[#1A1D29] border border-gray-800 rounded-lg p-2.5 text-xs focus:border-[#E2B042] focus:outline-none text-white transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-gray-400 mb-1">
                      Validade do Convite
                    </label>
                    <select
                      value={novoConviteDias}
                      onChange={e => setNovoConviteDias(Number(e.target.value))}
                      className="w-full bg-[#1A1D29] border border-gray-800 rounded-lg p-2.5 text-xs focus:border-[#E2B042] focus:outline-none text-white transition-colors"
                    >
                      <option value={3}>3 dias</option>
                      <option value={7}>7 dias (Padrão)</option>
                      <option value={15}>15 dias</option>
                      <option value={30}>30 dias</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={gerandoConvite}
                    className="px-5 py-2.5 bg-[#E2B042] hover:bg-[#D69E2E] text-black font-bold text-xs uppercase tracking-wider rounded-lg transition-all shadow-[0_0_12px_rgba(226,176,66,0.3)] disabled:opacity-50 cursor-pointer"
                  >
                    {gerandoConvite ? "Gerando Token..." : "⚡ Criar Link de Convite Seguro"}
                  </button>
                </div>
              </form>

              {/* Caixa de Destaque com o Último Link Gerado */}
              {ultimoLinkGerado && (
                <div className="bg-gradient-to-r from-[#E2B042]/10 via-purple-900/20 to-transparent border border-[#E2B042]/40 p-4 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-fade-in">
                  <div className="overflow-hidden">
                    <span className="text-[10px] uppercase tracking-wider text-[#E2B042] font-bold block mb-1">
                      🎉 Link de Convite Gerado com Sucesso:
                    </span>
                    <span className="text-xs font-mono text-gray-200 select-all break-all">
                      {ultimoLinkGerado}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(ultimoLinkGerado);
                      setCopiadoId("recente");
                      setTimeout(() => setCopiadoId(null), 2500);
                    }}
                    className="px-4 py-2 bg-[#E2B042] text-black font-bold text-xs rounded-lg uppercase tracking-wider shrink-0 transition-all hover:bg-[#D69E2E] cursor-pointer"
                  >
                    {copiadoId === "recente" ? "✅ Copiado!" : "📋 Copiar Link"}
                  </button>
                </div>
              )}

              {/* Tabela de Convites */}
              <div className="overflow-x-auto border border-outline-variant rounded-xl bg-surface-card">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface text-on-surface-variant uppercase text-[10px] font-semibold tracking-wider border-b border-outline-variant">
                    <tr>
                      <th className="py-3 px-4">Destinatário</th>
                      <th className="py-3 px-4">Token</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Expira em</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant bg-surface-card">
                    {loadingConvites ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-on-surface-variant">
                          Carregando convites...
                        </td>
                      </tr>
                    ) : convitesList.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-on-surface-variant font-medium">
                          Nenhum convite emitido até o momento.
                        </td>
                      </tr>
                    ) : (
                      convitesList.map((conv) => {
                        const isExpired = new Date(conv.expira_em) < new Date();
                        const isUsed = conv.usado;
                        const statusBadge = isUsed ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40">
                            UTILIZADO
                          </span>
                        ) : isExpired ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-400 border border-red-500/40">
                            EXPIRADO
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-500/20 text-green-400 border border-green-500/40">
                            ATIVO
                          </span>
                        );

                        return (
                          <tr key={conv.id} className="hover:bg-[#111622]/60 transition-colors">
                            <td className="py-3 px-4">
                              <span className="font-semibold text-white block">
                                {conv.nome_destinatario || "— (Qualquer Criador)"}
                              </span>
                              {conv.email && (
                                <span className="text-[10px] text-gray-400 block font-mono">
                                  {conv.email}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono text-[11px] text-[#E2B042]">
                              {conv.token.substring(0, 10)}...{conv.token.substring(conv.token.length - 6)}
                            </td>
                            <td className="py-3 px-4">{statusBadge}</td>
                            <td className="py-3 px-4 text-gray-400">
                              {new Date(conv.expira_em).toLocaleDateString("pt-BR")}
                            </td>
                            <td className="py-3 px-4 text-right space-x-2">
                              {!isUsed && !isExpired && (
                                <button
                                  type="button"
                                  onClick={() => copiarLinkConvite(conv.token, conv.id)}
                                  className="px-2.5 py-1 bg-gray-800 hover:bg-[#E2B042]/20 hover:text-[#E2B042] text-gray-300 rounded text-[10px] font-semibold transition-all cursor-pointer"
                                >
                                  {copiadoId === conv.id ? "✅ Copiado!" : "📋 Copiar Link"}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeletarConvite(conv.id)}
                                className="px-2 py-1 text-red-400 hover:text-red-300 hover:bg-red-950/30 rounded text-[10px] transition-all cursor-pointer"
                                title="Revogar convite"
                              >
                                🗑️
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Financeiro Dashboard */}
        {mounted && activeTab === "financeiro" && currentUser && userRole === "admin" && (() => {
          const transacoesPagas = transacoes.filter((t) => t.status === "PAGO");
          const transacoesPendentes = transacoes.filter((t) => t.status === "PENDENTE_APROVACAO");

          const ITENS_POR_PAGINA = 8;
          const totalPaginasTransacoes = Math.ceil(transacoes.length / ITENS_POR_PAGINA) || 1;
          const transacoesExibidas = transacoes.slice(
            (paginaAtualTransacoes - 1) * ITENS_POR_PAGINA,
            paginaAtualTransacoes * ITENS_POR_PAGINA
          );

          const totalEntradas = transacoesPagas.reduce((acc, t) => t.tipo === "ENTRADA" ? acc + t.valor : acc, 0);
          const totalSaidas = transacoesPagas.reduce((acc, t) => t.tipo === "SAIDA" ? acc + t.valor : acc, 0);
          const saldoLiquido = totalEntradas - totalSaidas;

          // Breakdown of expenses by category
          const categoryMap: { [cat: string]: number } = {};
          transacoesPagas.filter(t => t.tipo === "SAIDA").forEach(t => {
            const cat = t.categoria || "Outros";
            categoryMap[cat] = (categoryMap[cat] || 0) + (Number(t.valor) || 0);
          });

          const PALETTE = ["#E2B042", "#805AD5", "#3182CE", "#38A169", "#DD6B20", "#E53E3E", "#D53F8C", "#4FD1C5", "#718096"];

          const despesasPorCategoria = Object.keys(categoryMap).map((catName, idx) => ({
            nome: catName,
            total: categoryMap[catName],
            percentual: totalSaidas > 0 ? (categoryMap[catName] / totalSaidas) * 100 : 0,
            cor: PALETTE[idx % PALETTE.length]
          })).sort((a, b) => b.total - a.total);

          // Income Breakdown
          const totalCotas = transacoesPagas
            .filter(t => t.tipo === "ENTRADA" && (t.categoria === "Cota Condominial" || (t.descricao && t.descricao.toLowerCase().includes("cota"))))
            .reduce((sum, t) => sum + (Number(t.valor) || 0), 0);

          const totalAdsense = transacoesPagas
            .filter(t => t.tipo === "ENTRADA" && t.categoria === "Retenção 30% Adsense")
            .reduce((sum, t) => sum + (Number(t.valor) || 0), 0);

          const totalOutrasEntradas = Math.max(0, totalEntradas - totalCotas - totalAdsense);

          // Cotas compliance
          const cotasPagasCount = transacoesPagas.filter(t => t.tipo === "ENTRADA" && (t.categoria === "Cota Condominial" || (t.descricao && t.descricao.toLowerCase().includes("cota")))).length;
          const totalCondominosCount = condominos.length || 1;
          const taxaAdimplencia = Math.min(100, Math.round((cotasPagasCount / totalCondominosCount) * 100));

          // Reconciliation & Asaas data
          const saldoAsaasReal = asaasBalance?.saldoAsaasReal ?? saldoLiquido;
          const saldoSistemaAcumulado = asaasBalance?.saldoSistemaAcumulado ?? saldoLiquido;
          const diferencaConciliacao = asaasBalance?.diferencaConciliacao ?? 0;
          const isConciliado = asaasBalance ? asaasBalance.isConciliado : true;

          // Donut chart calculations (Circumference of r=38 is ~238.76)
          const donutCircumference = 238.76;
          let currentOffset = 0;

          return (
            <div className="space-y-6 animate-fadeIn print:hidden">
              {/* Stitch Page Header */}
              <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="font-display text-2xl font-semibold text-on-surface tracking-tight">
                      Controle Financeiro e Conciliação
                    </h1>
                    {asaasBalance && (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          isConciliado
                            ? "bg-success-container text-on-success-container"
                            : "bg-warning-container text-on-warning-container"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${isConciliado ? "bg-success" : "bg-warning"}`}
                        />
                        {isConciliado ? "100% Conciliado" : "Divergência de Caixa"}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-on-surface-variant">
                    Prestação de contas integrada ao banco Asaas e relatórios executivos para sócios.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <input
                    type="month"
                    value={filtroMes}
                    onChange={(e) => {
                      setFiltroMes(e.target.value);
                      fetchTransacoes(e.target.value);
                    }}
                    className="bg-surface-card border border-outline-variant text-on-surface rounded-lg px-3 py-2 text-xs font-medium"
                  />
                  <button
                    type="button"
                    onClick={handleExportCSV}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface-card text-on-surface border border-outline-variant text-xs font-medium hover:bg-surface-low transition-colors duration-150 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">download</span>
                    <span>Exportar CSV</span>
                  </button>
                  <button
                    type="button"
                    disabled={syncingAsaas}
                    onClick={handleSincronizarAsaas}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cta hover:bg-cta-hover text-on-cta text-xs font-semibold transition-colors duration-150 cursor-pointer disabled:opacity-50 shadow-2xs"
                  >
                    <span className="material-symbols-outlined text-[17px]" aria-hidden="true">sync</span>
                    <span>{syncingAsaas ? "Sincronizando..." : "Sincronizar Asaas"}</span>
                  </button>
                </div>
              </header>

              {/* Stitch KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
                {/* 1. Saldo Real em Conta Asaas */}
                <article className="bg-surface-card border border-outline-variant p-5 rounded-xl flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-on-surface-variant">Saldo em Conta (Asaas)</span>
                    <button
                      type="button"
                      onClick={fetchAsaasBalance}
                      disabled={loadingAsaasBalance}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer disabled:opacity-50"
                      title="Atualizar saldo bancário do Asaas agora"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">account_balance</span>
                    </button>
                  </div>
                  <div>
                    <span className="font-display text-2xl font-semibold text-on-surface tabular-nums block">
                      {loadingAsaasBalance && !asaasBalance ? (
                        <span className="text-xs text-on-surface-variant animate-pulse">Consultando...</span>
                      ) : (
                        `R$ ${(asaasBalance?.saldoAsaasReal ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      )}
                    </span>
                    <span className={`text-xs block mt-1 tabular-nums ${isConciliado ? "text-success" : "text-warning"}`}>
                      {isConciliado
                        ? "Conciliação 100% em dia"
                        : `Dif. conciliação: R$ ${Math.abs(diferencaConciliacao).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`}
                    </span>
                  </div>
                </article>

                {/* 2. Total de Entradas do Mês */}
                <article className="bg-surface-card border border-outline-variant p-5 rounded-xl flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-on-surface-variant">Entradas ({filtroMes})</span>
                    <span className="material-symbols-outlined text-[18px] text-success" aria-hidden="true">arrow_downward</span>
                  </div>
                  <div>
                    <span className="font-display text-2xl font-semibold text-success tabular-nums block">
                      R$ {totalEntradas.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    <span className="text-xs text-on-surface-variant block mt-1 tabular-nums">
                      Cotas: R$ {totalCotas.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} • AdSense: R$ {totalAdsense.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </article>

                {/* 3. Total de Saídas do Mês */}
                <article className="bg-surface-card border border-outline-variant p-5 rounded-xl flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-on-surface-variant">Saídas ({filtroMes})</span>
                    <span className="material-symbols-outlined text-[18px] text-error" aria-hidden="true">arrow_upward</span>
                  </div>
                  <div>
                    <span className="font-display text-2xl font-semibold text-on-surface tabular-nums block">
                      R$ {totalSaidas.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    <span className="text-xs text-on-surface-variant block mt-1 tabular-nums">
                      {transacoesPagas.filter((t) => t.tipo === "SAIDA").length} lançamentos pagos
                    </span>
                  </div>
                </article>

                {/* 4. Resultado do Mês */}
                <article className="bg-surface-card border border-outline-variant p-5 rounded-xl flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-on-surface-variant">Resultado do Mês</span>
                    <span className="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true">analytics</span>
                  </div>
                  <div>
                    <span className={`font-display text-2xl font-semibold tabular-nums block ${saldoLiquido >= 0 ? "text-on-surface" : "text-error"}`}>
                      R$ {saldoLiquido.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    <span className="text-xs text-on-surface-variant block mt-1 tabular-nums">
                      Acumulado: R$ {saldoSistemaAcumulado.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </article>
              </div>

              {/* Stitch 3-Tab Focused Financial Workflow + Secondary Links */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Seções financeiras"
                  className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-surface-container border border-outline-variant"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={financeiroViewTab === "conciliacao"}
                    onClick={() => setFinanceiroViewTab("conciliacao")}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer flex items-center gap-1.5 ${
                      financeiroViewTab === "conciliacao"
                        ? "bg-surface-card text-on-surface font-semibold shadow-2xs"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    <span>Conciliação &amp; Extrato</span>
                    {transacoesPendentes.length > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-warning-container text-on-warning-container text-[10px] font-semibold tabular-nums">
                        {transacoesPendentes.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={financeiroViewTab === "dre"}
                    onClick={() => setFinanceiroViewTab("dre")}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer ${
                      financeiroViewTab === "dre"
                        ? "bg-surface-card text-on-surface font-semibold shadow-2xs"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    DRE &amp; Adimplência
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={financeiroViewTab === "lancamento"}
                    onClick={() => setFinanceiroViewTab("lancamento")}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer ${
                      financeiroViewTab === "lancamento"
                        ? "bg-surface-card text-on-surface font-semibold shadow-2xs"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Lançamento Manual
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deduplicandoLoading}
                    onClick={handleDeduplicarTransacoes}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-primary hover:bg-surface-low transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {deduplicandoLoading ? "Auditando..." : "Auditar duplicidades"}
                  </button>
                  <button
                    type="button"
                    disabled={migratingAsaas}
                    onClick={handleMigrarAsaasPJ}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-primary hover:bg-surface-low transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {migratingAsaas ? "Migrando..." : "Migrar Asaas PJ"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsExecutiveReportOpen(true)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-primary hover:bg-surface-low transition-colors cursor-pointer"
                  >
                    Apresentação Sócios (PDF)
                  </button>
                </div>
              </div>

              {/* TAB 2: DRE & Adimplência (Visual Analytics & Executive Charts Section) */}
              {financeiroViewTab === "dre" && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Chart 1: Donut de Despesas por Categoria */}
                <div className="bg-[#1A1D29] border border-gray-800 p-5 rounded-xl space-y-4">
                  <div className="flex justify-between items-center border-b border-gray-800 pb-3">
                    <h3 className="text-xs font-bold text-[#E2B042] uppercase tracking-wider font-[family-name:var(--font-josefin-sans)] flex items-center gap-1.5">
                      <span>🍩</span> Despesas por Categoria
                    </h3>
                    <span className="text-[10px] text-gray-400 font-mono bg-[#111622] px-2 py-0.5 rounded border border-gray-800">
                      Total: R$ {totalSaidas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  {despesasPorCategoria.length === 0 ? (
                    <div className="py-12 text-center text-gray-500 text-xs italic">
                      Nenhuma despesa lançada para {filtroMes}.
                    </div>
                  ) : (
                    <div className="space-y-4 pt-1">
                      {/* Top Visual Section: Donut + Highlight */}
                      <div className="flex items-center justify-around bg-[#111622]/60 p-3 rounded-xl border border-gray-850">
                        {/* SVG Donut */}
                        <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
                          <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                            <circle
                              cx="50"
                              cy="50"
                              r="38"
                              fill="transparent"
                              stroke="#1E2333"
                              strokeWidth="14"
                            />
                            {despesasPorCategoria.map((item) => {
                              const strokeDash = (item.percentual / 100) * donutCircumference;
                              const strokeGap = donutCircumference - strokeDash;
                              const strokeOffset = -currentOffset;
                              currentOffset += strokeDash;

                              return (
                                <circle
                                  key={item.nome}
                                  cx="50"
                                  cy="50"
                                  r="38"
                                  fill="transparent"
                                  stroke={item.cor}
                                  strokeWidth="14"
                                  strokeDasharray={`${strokeDash} ${strokeGap}`}
                                  strokeDashoffset={strokeOffset}
                                  className="transition-all duration-500"
                                />
                              );
                            })}
                          </svg>
                          <div className="absolute flex flex-col items-center justify-center text-center pointer-events-none">
                            <span className="text-[9px] uppercase tracking-wider text-gray-400 font-medium">Saídas</span>
                            <span className="text-xs font-bold text-white font-mono">
                              {despesasPorCategoria.length} cat.
                            </span>
                          </div>
                        </div>

                        <div className="space-y-1 text-right">
                          <span className="text-[10px] text-gray-400 block uppercase">Maior Custo</span>
                          <span className="text-xs font-bold text-[#E2B042] block truncate max-w-[140px]" title={despesasPorCategoria[0]?.nome}>
                            {despesasPorCategoria[0]?.nome || "N/A"}
                          </span>
                          <span className="text-xs font-mono font-bold text-white">
                            R$ {(despesasPorCategoria[0]?.total || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>

                      {/* Detailed Category List with Full Names and Progress Bars */}
                      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                        {despesasPorCategoria.map((item) => (
                          <div key={item.nome} className="bg-[#111622] p-2.5 rounded-lg border border-gray-800 space-y-1.5 hover:border-gray-700 transition-colors">
                            <div className="flex justify-between items-center text-xs">
                              <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full shrink-0 shadow-[0_0_6px_rgba(226,176,66,0.3)]" style={{ backgroundColor: item.cor }}></span>
                                <span className="text-white font-medium text-xs">{item.nome}</span>
                              </div>
                              <div className="text-right font-mono text-xs">
                                <span className="text-white font-bold">R$ {item.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                <span className="text-gray-400 text-[10px] ml-1.5 font-semibold">({item.percentual.toFixed(1)}%)</span>
                              </div>
                            </div>
                            {/* Progress bar */}
                            <div className="w-full bg-gray-900 rounded-full h-1.5 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{ width: `${item.percentual}%`, backgroundColor: item.cor }}
                              ></div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Chart 2: Composição de Receitas & Adimplência de Cotas */}
                <div className="bg-[#1A1D29] border border-gray-800 p-5 rounded-xl space-y-4">
                  <div className="flex justify-between items-center border-b border-gray-800 pb-3">
                    <h3 className="text-xs font-bold text-[#38A169] uppercase tracking-wider font-[family-name:var(--font-josefin-sans)] flex items-center gap-1.5">
                      <span>🎯</span> Adimplência & Receitas
                    </h3>
                    <span className="text-[10px] text-gray-500 font-mono">{cotasPagasCount} de {totalCondominosCount} cotas</span>
                  </div>

                  {/* Adimplência Card */}
                  <div className="bg-[#111622] p-4 rounded-xl border border-gray-800 space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-gray-300 font-medium">Taxa de Adimplência de Cotas</span>
                      <span className={`font-bold font-mono text-sm ${taxaAdimplencia >= 80 ? 'text-green-400' : taxaAdimplencia >= 50 ? 'text-amber-400' : 'text-red-400'}`}>
                        {taxaAdimplencia}%
                      </span>
                    </div>
                    {/* Progress Bar */}
                    <div className="w-full bg-gray-900 rounded-full h-3 overflow-hidden border border-gray-800">
                      <div
                        className={`h-full transition-all duration-700 ${taxaAdimplencia >= 80 ? 'bg-gradient-to-r from-green-500 to-emerald-400' : taxaAdimplencia >= 50 ? 'bg-gradient-to-r from-amber-500 to-yellow-400' : 'bg-gradient-to-r from-red-600 to-rose-400'}`}
                        style={{ width: `${taxaAdimplencia}%` }}
                      ></div>
                    </div>
                    <div className="flex justify-between text-[10px] text-gray-500">
                      <span>{cotasPagasCount} condôminos adimplentes</span>
                      <span>{Math.max(0, totalCondominosCount - cotasPagasCount)} pendentes</span>
                    </div>
                  </div>

                  {/* Income Composition Bars */}
                  <div className="space-y-2.5 pt-1">
                    <span className="text-[10px] uppercase tracking-wider text-gray-400 block font-semibold">Composição das Entradas</span>
                    
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs text-gray-300">
                        <span className="flex items-center gap-1.5"><span>🏛️</span> Cotas Condominiais:</span>
                        <span className="font-mono text-green-400 font-bold">R$ {totalCotas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div className="w-full bg-gray-900 rounded-full h-2 overflow-hidden border border-gray-800">
                        <div className="bg-[#38A169] h-full" style={{ width: `${totalEntradas > 0 ? (totalCotas / totalEntradas) * 100 : 0}%` }}></div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs text-gray-300">
                        <span className="flex items-center gap-1.5"><span>🎬</span> Retenção 30% Adsense:</span>
                        <span className="font-mono text-purple-400 font-bold">R$ {totalAdsense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div className="w-full bg-gray-900 rounded-full h-2 overflow-hidden border border-gray-800">
                        <div className="bg-[#805AD5] h-full" style={{ width: `${totalEntradas > 0 ? (totalAdsense / totalEntradas) * 100 : 0}%` }}></div>
                      </div>
                    </div>

                    {totalOutrasEntradas > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs text-gray-300">
                          <span className="flex items-center gap-1.5"><span>✨</span> Outras Entradas:</span>
                          <span className="font-mono text-blue-400 font-bold">R$ {totalOutrasEntradas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                        </div>
                        <div className="w-full bg-gray-900 rounded-full h-2 overflow-hidden border border-gray-800">
                          <div className="bg-[#3182CE] h-full" style={{ width: `${totalEntradas > 0 ? (totalOutrasEntradas / totalEntradas) * 100 : 0}%` }}></div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Chart 3: DRE Sintético do Exercício */}
                <div className="bg-[#1A1D29] border border-gray-800 p-5 rounded-xl space-y-3">
                  <div className="flex justify-between items-center border-b border-gray-800 pb-3">
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider font-[family-name:var(--font-josefin-sans)] flex items-center gap-1.5">
                      <span>📑</span> DRE Gerencial Sintético
                    </h3>
                    <span className="text-[10px] text-gray-500 font-mono">Exercício {filtroMes}</span>
                  </div>

                  <div className="space-y-2 text-xs divide-y divide-gray-200 dark:divide-gray-800/60 font-mono">
                    <div className="flex justify-between py-1.5 text-slate-700 dark:text-gray-300 font-medium">
                      <span className="font-sans">(+) Cotas Condominiais</span>
                      <span className="text-emerald-700 dark:text-green-400 font-bold">+ R$ {totalCotas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between py-1.5 text-slate-700 dark:text-gray-300 font-medium">
                      <span className="font-sans">(+) Retenção Adsense 30%</span>
                      <span className="text-emerald-700 dark:text-green-400 font-bold">+ R$ {totalAdsense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between py-1.5 bg-slate-100 dark:bg-[#111622] px-2 rounded font-bold text-slate-900 dark:text-white">
                      <span className="font-sans">(=) Receita Operacional Bruta</span>
                      <span className="text-emerald-700 dark:text-green-400 font-bold">R$ {totalEntradas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between py-1.5 text-slate-700 dark:text-gray-300 font-medium">
                      <span className="font-sans">(-) Custos & Despesas Operacionais</span>
                      <span className="text-rose-700 dark:text-red-400 font-bold">- R$ {totalSaidas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between py-2.5 bg-amber-50 dark:bg-gradient-to-r dark:from-amber-950/30 dark:to-[#1A1D29] px-3 rounded-lg border border-amber-300 dark:border-[#E2B042]/30 font-bold shadow-sm">
                      <span className="font-sans text-amber-950 dark:text-[#E2B042] font-extrabold text-xs">(=) Resultado Líquido do Mês</span>
                      <span className={saldoLiquido >= 0 ? "text-amber-950 dark:text-[#E2B042] font-black" : "text-rose-700 dark:text-red-400 font-black"}>
                        R$ {saldoLiquido.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 text-[10px] text-slate-600 dark:text-gray-500 font-medium flex justify-between items-center">
                    <span>Margem Operacional Líquida:</span>
                    <span className={`font-bold font-mono ${saldoLiquido >= 0 ? 'text-amber-800 dark:text-[#E2B042]' : 'text-rose-700 dark:text-red-400'}`}>
                      {totalEntradas > 0 ? ((saldoLiquido / totalEntradas) * 100).toFixed(1) : "0.0"}%
                    </span>
                  </div>
                </div>

              </div>
              )}

              {/* TAB 1: Conciliação & Extrato — Movimentações Pendentes de Aprovação */}
              {financeiroViewTab === "conciliacao" && transacoesPendentes.length > 0 && (
                <div className="bg-amber-50/80 dark:bg-[#1A1D29] border border-amber-300 dark:border-amber-800/40 p-6 rounded-xl space-y-4 dark:bg-gradient-to-r dark:from-[#1A1D29] dark:via-[#241F1A] dark:to-[#1A1D29] shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="relative flex h-3 w-3">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-500 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-600"></span>
                      </span>
                      <h3 className="text-sm font-bold tracking-wider uppercase text-amber-900 dark:text-amber-400 font-[family-name:var(--font-josefin-sans)]">
                        Movimentações Asaas Pendentes de Aprovação ({transacoesPendentes.length})
                      </h3>
                    </div>
                    <span className="text-[10px] text-amber-900 dark:text-amber-300/80 bg-amber-100 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/40 px-2.5 py-1 rounded-full font-bold">
                      Ação Manual Requerida
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-amber-200 dark:border-gray-800 text-slate-700 dark:text-gray-400 font-bold">
                          <th className="pb-2 font-bold">Origem</th>
                          <th className="pb-2 font-bold">Data</th>
                          <th className="pb-2 font-bold">Descrição</th>
                          <th className="pb-2 font-bold">Categoria</th>
                          <th className="pb-2 font-bold text-right">Valor</th>
                          <th className="pb-2 font-bold text-center">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-200/60 dark:divide-gray-800/50">
                        {transacoesPendentes.map((t) => (
                          <tr key={t.id} className="hover:bg-amber-100/50 dark:hover:bg-[#111622]/50 transition-colors">
                            <td className="py-3 font-mono text-[10px]">
                              <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-900 border border-blue-300 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/40 font-bold uppercase">
                                {t.origem || "ASAAS"}
                              </span>
                            </td>
                            <td className="py-3 font-mono text-[10px] text-slate-600 dark:text-gray-400 font-medium">
                              {new Date(t.data_transacao).toLocaleDateString("pt-BR", { timeZone: "UTC" })}
                            </td>
                            <td className="py-3 font-medium text-slate-900 dark:text-white max-w-[220px] truncate" title={t.descricao}>
                              {t.descricao}
                            </td>
                            <td className="py-3">
                              <select
                                value={t.categoria}
                                onChange={(e) => handleUpdateTransactionCategory(t.id, e.target.value)}
                                className="text-[10px] bg-white text-purple-900 border border-purple-300 dark:bg-[#111622] dark:text-purple-300 dark:border-purple-800/40 px-2 py-1 rounded font-medium focus:outline-none focus:border-purple-600 cursor-pointer max-w-[140px] truncate"
                              >
                                <option value="Cota Condominial">Cota Condominial</option>
                                <option value="Retenção 30% Adsense">Retenção 30% Adsense</option>
                                <option value="Tráfego Pago">Tráfego Pago</option>
                                <option value="Ferramentas IA">Ferramentas IA</option>
                                <option value="Impostos">Impostos</option>
                                <option value="Design/Edição">Design/Edição</option>
                                <option value="Outros">Outros</option>
                                {categorias.map((cat) => (
                                  !["Cota Condominial", "Retenção 30% Adsense", "Tráfego Pago", "Ferramentas IA", "Impostos", "Design/Edição", "Outros"].includes(cat.nome) && (
                                    <option key={cat.id} value={cat.nome}>{cat.nome}</option>
                                  )
                                ))}
                              </select>
                            </td>
                            <td className={`py-3 text-right font-bold font-mono ${t.tipo === "ENTRADA" ? "text-emerald-700 dark:text-green-400" : "text-rose-700 dark:text-red-400"}`}>
                              {t.tipo === "ENTRADA" ? "+ " : "- "}R$ {t.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-3 text-center space-x-2">
                              <button
                                onClick={() => handleAprovarTransaction(t.id, t.categoria)}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold rounded uppercase transition-colors cursor-pointer shadow-sm"
                              >
                                ✅ Aprovar
                              </button>
                              <button
                                onClick={() => handleRejeitarTransaction(t.id)}
                                className="px-2.5 py-1 bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-300 dark:bg-red-950/50 dark:hover:bg-red-900/60 dark:text-red-300 dark:border-red-800/40 text-[10px] font-bold rounded uppercase transition-colors cursor-pointer"
                              >
                                ❌ Rejeitar
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 3: Lançamento Manual */}
              {financeiroViewTab === "lancamento" && (
                <div className="max-w-2xl bg-surface-card border border-outline-variant p-6 rounded-xl space-y-4">
                  <h3 className="text-sm font-semibold tracking-wider uppercase text-[#E2B042] font-[family-name:var(--font-josefin-sans)]">
                    Lançar Transação Manual
                  </h3>
                  <form onSubmit={handleLaunchTransaction} className="space-y-4">
                    <div>
                      <label className="block text-[10px] uppercase text-gray-400 mb-1">Tipo de Fluxo</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => { setNovaTransacaoTipo("ENTRADA"); setNovaTransacaoCategoria("Cota Condominial"); }}
                          className={`py-2 rounded-lg text-xs font-bold transition-all border cursor-pointer ${
                            novaTransacaoTipo === "ENTRADA"
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-sm font-extrabold"
                              : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300 dark:bg-[#111622] dark:text-gray-400 dark:border-gray-850 dark:hover:bg-[#161B29]"
                          }`}
                        >
                          🟢 Entrada (Receita)
                        </button>
                        <button
                          type="button"
                          onClick={() => { setNovaTransacaoTipo("SAIDA"); setNovaTransacaoCategoria("Tráfego Pago"); }}
                          className={`py-2 rounded-lg text-xs font-bold transition-all border cursor-pointer ${
                            novaTransacaoTipo === "SAIDA"
                              ? "bg-rose-600 text-white border-rose-600 shadow-sm font-extrabold"
                              : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300 dark:bg-[#111622] dark:text-gray-400 dark:border-gray-850 dark:hover:bg-[#161B29]"
                          }`}
                        >
                          🔴 Saída (Despesa)
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] uppercase text-slate-700 dark:text-gray-400 mb-1 font-bold">Descrição</label>
                      <input
                        type="text"
                        required
                        value={novaTransacaoDescricao}
                        onChange={(e) => setNovaTransacaoDescricao(e.target.value)}
                        placeholder="Ex: Assinatura ChatGPT, Anúncio Facebook Ads"
                        className="w-full bg-white dark:bg-[#111622] border border-gray-300 dark:border-gray-800 rounded-lg p-2 text-xs text-slate-900 dark:text-white focus:border-[#E2B042] focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] uppercase text-slate-700 dark:text-gray-400 mb-1 font-bold">Valor (R$)</label>
                        <input
                          type="number"
                          step="0.01"
                          required
                          value={novaTransacaoValor}
                          onChange={(e) => setNovaTransacaoValor(e.target.value)}
                          placeholder="0,00"
                          className="w-full bg-white dark:bg-[#111622] border border-gray-300 dark:border-gray-800 rounded-lg p-2 text-xs text-slate-900 dark:text-white focus:border-[#E2B042] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase text-slate-700 dark:text-gray-400 mb-1 font-bold">Data</label>
                        <input
                          type="date"
                          required
                          value={novaTransacaoData}
                          onChange={(e) => setNovaTransacaoData(e.target.value)}
                          className="w-full bg-white dark:bg-[#111622] border border-gray-300 dark:border-gray-800 rounded-lg p-2 text-xs text-slate-900 dark:text-white focus:border-[#E2B042] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label className="block text-[10px] uppercase text-slate-700 dark:text-gray-400 font-bold">Categoria</label>
                          <button
                            type="button"
                            onClick={() => { setIsCategoriasModalOpen(true); fetchCategorias(); }}
                            className="text-[9px] text-[#E2B042] hover:text-[#D69E2E] font-bold uppercase transition-colors cursor-pointer"
                          >
                            ⚙️ Gerenciar
                          </button>
                        </div>
                        <select
                          value={novaTransacaoCategoria}
                          onChange={(e) => setNovaTransacaoCategoria(e.target.value)}
                          className="w-full bg-white dark:bg-[#111622] border border-gray-300 dark:border-gray-800 rounded-lg p-2 text-xs text-slate-900 dark:text-white focus:border-[#E2B042] focus:outline-none"
                        >
                          {categorias.length > 0 ? (
                            categorias
                              .filter((cat) => cat.tipo === novaTransacaoTipo)
                              .map((cat) => (
                                <option key={cat.id} value={cat.nome}>{cat.nome}</option>
                              ))
                          ) : (
                            novaTransacaoTipo === "SAIDA" ? (
                              <>
                                <option value="Tráfego Pago">Tráfego Pago</option>
                                <option value="Ferramentas IA">Ferramentas IA</option>
                                <option value="Impostos">Impostos</option>
                                <option value="Design/Edição">Design/Edição</option>
                                <option value="Outros">Outros</option>
                              </>
                            ) : (
                              <>
                                <option value="Cota Condominial">Cota Condominial</option>
                                <option value="Retenção 30% Adsense">Retenção 30% Adsense</option>
                                <option value="Outros">Outros</option>
                              </>
                            )
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase text-slate-700 dark:text-gray-400 mb-1 font-bold">Status</label>
                        <select
                          value={novaTransacaoStatus}
                          onChange={(e) => setNovaTransacaoStatus(e.target.value as any)}
                          className="w-full bg-white dark:bg-[#111622] border border-gray-300 dark:border-gray-800 rounded-lg p-2 text-xs text-slate-900 dark:text-white focus:border-[#E2B042] focus:outline-none"
                        >
                          <option value="PAGO">Pago / Liquidado</option>
                          <option value="PENDENTE">Pendente</option>
                        </select>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={novaTransacaoLoading}
                      className="w-full py-2.5 bg-[#E2B042] hover:bg-[#D69E2E] disabled:bg-gray-850 text-black text-xs font-bold rounded-lg uppercase tracking-wider transition-all cursor-pointer"
                    >
                      {novaTransacaoLoading ? "Processando..." : "🚀 Lançar no Caixa"}
                    </button>
                  </form>
                </div>
              )}

              {/* TAB 1: Conciliação & Extrato — Histórico de Lançamentos */}
              {financeiroViewTab === "conciliacao" && (
                <div className="bg-surface-card border border-outline-variant p-6 rounded-xl space-y-4">
                  <div className="flex justify-between items-center">
                    <h3 className="text-sm font-bold tracking-wider uppercase text-slate-900 dark:text-gray-400">
                      Histórico de Lançamentos ({filtroMes})
                    </h3>
                    <span className="text-[10px] text-slate-600 dark:text-gray-500 font-mono font-medium">{transacoes.length} transação(ões) no período</span>
                  </div>

                  {financeiroLoading ? (
                    <div className="text-center py-10 text-gray-500 text-xs italic">
                      Buscando movimentações no cosmos...
                    </div>
                  ) : transacoes.length === 0 ? (
                    <div className="text-center py-10 bg-slate-50 dark:bg-[#111622] rounded-xl border border-slate-200 dark:border-gray-850 text-gray-500 text-xs italic">
                      Nenhuma transação lançada para este mês de referência.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-gray-200 dark:border-gray-800 text-slate-700 dark:text-gray-400 font-bold">
                            <th className="pb-2 font-bold">Data</th>
                            <th className="pb-2 font-bold">Descrição</th>
                            <th className="pb-2 font-bold">Categoria</th>
                            <th className="pb-2 font-bold text-right">Valor</th>
                            <th className="pb-2 font-bold text-center">Status</th>
                            <th className="pb-2 font-bold text-center">Ações</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200 dark:divide-gray-800/50">
                          {transacoesExibidas.map((t) => (
                            <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-[#111622]/30 transition-colors">
                              <td className="py-3 font-mono text-[10px] text-slate-600 dark:text-gray-400 font-medium">
                                {new Date(t.data_transacao).toLocaleDateString("pt-BR", { timeZone: "UTC" })}
                              </td>
                              <td className="py-3 font-medium text-slate-900 dark:text-white max-w-[200px] truncate" title={t.descricao}>
                                {t.descricao}
                              </td>
                              <td className="py-3">
                                <select
                                  value={t.categoria}
                                  onChange={(e) => handleUpdateTransactionCategory(t.id, e.target.value)}
                                  className="text-[10px] bg-white text-purple-900 border border-purple-300 dark:bg-[#111622] dark:text-purple-300 dark:border-purple-800/40 px-2 py-1 rounded font-medium focus:outline-none focus:border-purple-600 cursor-pointer max-w-[140px] truncate"
                                >
                                  <option value="Cota Condominial">Cota Condominial</option>
                                  <option value="Retenção 30% Adsense">Retenção 30% Adsense</option>
                                  <option value="Tráfego Pago">Tráfego Pago</option>
                                  <option value="Ferramentas IA">Ferramentas IA</option>
                                  <option value="Impostos">Impostos</option>
                                  <option value="Design/Edição">Design/Edição</option>
                                  <option value="Outros">Outros</option>
                                  {categorias.map((cat) => (
                                    !["Cota Condominial", "Retenção 30% Adsense", "Tráfego Pago", "Ferramentas IA", "Impostos", "Design/Edição", "Outros"].includes(cat.nome) && (
                                      <option key={cat.id} value={cat.nome}>{cat.nome}</option>
                                    )
                                  ))}
                                  {!["Cota Condominial", "Retenção 30% Adsense", "Tráfego Pago", "Ferramentas IA", "Impostos", "Design/Edição", "Outros", ...categorias.map(c => c.nome)].includes(t.categoria) && (
                                    <option value={t.categoria}>{t.categoria}</option>
                                  )}
                                </select>
                              </td>
                              <td className={`py-3 text-right font-bold font-mono ${t.tipo === "ENTRADA" ? "text-emerald-700 dark:text-green-400" : "text-rose-700 dark:text-red-400"}`}>
                                {t.tipo === "ENTRADA" ? "+ " : "- "}R$ {t.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="py-3 text-center">
                                <button
                                  onClick={() => handleToggleTransactionStatus(t.id, t.status)}
                                  className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase transition-colors cursor-pointer border ${
                                    t.status === "PAGO"
                                      ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-green-950/40 dark:text-green-400 dark:border-green-800/40 hover:bg-emerald-200 dark:hover:bg-green-900/40"
                                      : t.status === "REJEITADO"
                                      ? "bg-rose-100 text-rose-800 border-rose-300 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800/40 hover:bg-rose-200 dark:hover:bg-red-900/40"
                                      : "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800/40 hover:bg-amber-200 dark:hover:bg-amber-900/40"
                                  }`}
                                >
                                  {t.status === "PAGO" ? "Pago" : t.status === "REJEITADO" ? "Rejeitado" : "Aguardando Aprovação"}
                                </button>
                              </td>
                              <td className="py-3 text-center">
                                <button
                                  onClick={() => handleDeleteTransaction(t.id)}
                                  className="text-[10px] bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-red-950/30 dark:hover:bg-red-900/50 dark:text-red-400 dark:border-red-800/30 px-2 py-1 rounded transition-colors cursor-pointer font-medium"
                                >
                                  Excluir
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Controles de Paginação */}
                  {totalPaginasTransacoes > 1 && (
                    <div className="flex flex-col sm:flex-row items-center justify-between pt-4 border-t border-gray-200 dark:border-gray-800 text-xs text-slate-600 dark:text-gray-400 gap-3">
                      <span>
                        Mostrando {(paginaAtualTransacoes - 1) * ITENS_POR_PAGINA + 1} a {Math.min(paginaAtualTransacoes * ITENS_POR_PAGINA, transacoes.length)} de {transacoes.length} lançamentos
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={paginaAtualTransacoes <= 1}
                          onClick={() => setPaginaAtualTransacoes(prev => Math.max(prev - 1, 1))}
                          className="px-3 py-1 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 border border-slate-300 dark:bg-[#111622] dark:hover:bg-[#182030] dark:text-gray-300 dark:border-gray-800 rounded font-medium transition-colors cursor-pointer"
                        >
                          ← Anterior
                        </button>
                        <span className="font-mono text-slate-900 dark:text-white px-2 font-bold">
                          Página {paginaAtualTransacoes} de {totalPaginasTransacoes}
                        </span>
                        <button
                          type="button"
                          disabled={paginaAtualTransacoes >= totalPaginasTransacoes}
                          onClick={() => setPaginaAtualTransacoes(prev => Math.min(prev + 1, totalPaginasTransacoes))}
                          className="px-3 py-1 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 border border-slate-300 dark:bg-[#111622] dark:hover:bg-[#182030] dark:text-gray-300 dark:border-gray-800 rounded font-medium transition-colors cursor-pointer"
                        >
                          Próximo →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Modal de Gerenciamento de Categorias */}
              {isCategoriasModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
                  <div className="bg-[#1A1D29] border border-gray-800 rounded-xl p-6 max-w-md w-full space-y-4 shadow-2xl relative">
                    <button
                      type="button"
                      onClick={() => setIsCategoriasModalOpen(false)}
                      className="absolute right-4 top-4 text-gray-400 hover:text-white text-md focus:outline-none cursor-pointer"
                    >
                      ✕
                    </button>
                    <h3 className="text-md font-semibold text-[#E2B042] uppercase tracking-wider font-[family-name:var(--font-josefin-sans)]">
                      Gerenciar Categorias
                    </h3>

                    {/* Form to create new category */}
                    <form onSubmit={handleCreateCategory} className="space-y-3 border-b border-gray-800 pb-4">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[9px] uppercase text-gray-400 mb-1">Nova Categoria</label>
                          <input
                            type="text"
                            required
                            placeholder="Ex: Marketing, IA Avançada"
                            value={novaCategoriaNome}
                            onChange={(e) => setNovaCategoriaNome(e.target.value)}
                            className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2 text-xs text-white focus:outline-none focus:border-[#E2B042]"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] uppercase text-gray-400 mb-1">Tipo de Categoria</label>
                          <select
                            value={novaCategoriaTipo}
                            onChange={(e) => setNovaCategoriaTipo(e.target.value as any)}
                            className="w-full bg-[#111622] border border-gray-800 rounded-lg p-2 text-xs text-white focus:outline-none"
                          >
                            <option value="SAIDA">🔴 Saída (Despesa)</option>
                            <option value="ENTRADA">🟢 Entrada (Receita)</option>
                          </select>
                        </div>
                      </div>
                      <button
                        type="submit"
                        className="w-full py-1.5 bg-[#E2B042] hover:bg-[#D69E2E] text-black text-xs font-bold rounded-lg uppercase tracking-wider transition-all cursor-pointer"
                      >
                        ➕ Adicionar Categoria
                      </button>
                    </form>

                    {/* List categories with delete button */}
                    <div className="space-y-2">
                      <h4 className="text-[10px] uppercase text-gray-400 font-semibold">Categorias Cadastradas</h4>
                      <div className="max-h-60 overflow-y-auto space-y-2 pr-1 scrollbar-none">
                        {categoriasLoading ? (
                          <p className="text-[10px] text-gray-500 italic text-center py-4">Buscando categorias...</p>
                        ) : categorias.length === 0 ? (
                          <p className="text-[10px] text-gray-500 italic text-center py-4">Nenhuma categoria customizada cadastrada.</p>
                        ) : (
                          categorias.map((cat) => (
                            <div key={cat.id} className="flex justify-between items-center bg-[#111622] p-2 rounded border border-gray-850">
                              <div className="flex items-center gap-2">
                                <span className={cat.tipo === "ENTRADA" ? "text-green-400" : "text-red-400"}>
                                  {cat.tipo === "ENTRADA" ? "🟢" : "🔴"}
                                </span>
                                <span className="text-xs text-white font-medium">{cat.nome}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteCategory(cat.id)}
                                className="text-[9px] bg-red-950/20 hover:bg-red-900/40 text-red-400 border border-red-800/30 px-2 py-0.5 rounded transition-all cursor-pointer"
                              >
                                Excluir
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Modal Executivo: Apresentação para os Sócios & Parecer da Diretoria */}
              {isExecutiveReportOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-4 md:p-6 overflow-hidden">
                  <div className="bg-[#161922] border border-[#E2B042]/40 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl relative overflow-hidden my-auto">
                    
                    {/* Modal Header (Sticky) */}
                    <div className="flex justify-between items-start border-b border-gray-800 p-4 sm:p-6 shrink-0 bg-[#161922]">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 bg-[#E2B042]/20 text-[#E2B042] border border-[#E2B042]/40 rounded text-[10px] font-extrabold uppercase tracking-wider">
                            Relatório Executivo
                          </span>
                          <span className="text-xs text-gray-400 font-mono">Mês de Referência: {filtroMes}</span>
                        </div>
                        <h2 className="text-lg sm:text-xl font-bold text-white uppercase tracking-wider font-[family-name:var(--font-josefin-sans)] mt-1">
                          Demonstrativo Financeiro para Sócios & Diretoria
                        </h2>
                        <p className="text-xs text-gray-400">Portal Egrégora • Cosmo Alma TV</p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof window !== "undefined") {
                              localStorage.setItem("egregora_relatorio_comentarios", relatorioComentarios);
                              window.print();
                            }
                          }}
                          className="hidden sm:flex px-3.5 py-2 bg-[#E2B042] hover:bg-[#D69E2E] text-black font-extrabold text-xs rounded-lg uppercase tracking-wider transition-all cursor-pointer items-center gap-1.5 shadow-[0_0_15px_rgba(226,176,66,0.3)]"
                        >
                          🖨️ Imprimir / PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsExecutiveReportOpen(false)}
                          className="p-2 text-gray-400 hover:text-white rounded-lg hover:bg-gray-800 transition-colors cursor-pointer text-lg"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {/* Scrollable Body */}
                    <div className="p-4 sm:p-6 overflow-y-auto space-y-6 grow scrollbar-thin">
                      
                      {/* Executive KPIs Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                        <div className="bg-[#111622] p-3.5 sm:p-4 rounded-xl border border-gray-800">
                          <span className="text-[10px] uppercase text-gray-400 block mb-1">Receita Bruta Total</span>
                          <span className="text-base sm:text-lg font-bold font-mono text-green-400">
                            R$ {totalEntradas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        </div>

                        <div className="bg-[#111622] p-3.5 sm:p-4 rounded-xl border border-gray-800">
                          <span className="text-[10px] uppercase text-gray-400 block mb-1">Custos Operacionais</span>
                          <span className="text-base sm:text-lg font-bold font-mono text-red-400">
                            R$ {totalSaidas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        </div>

                        <div className="bg-[#111622] p-3.5 sm:p-4 rounded-xl border border-[#E2B042]/30">
                          <span className="text-[10px] uppercase text-gray-400 block mb-1">Resultado Líquido</span>
                          <span className={`text-base sm:text-lg font-bold font-mono ${saldoLiquido >= 0 ? 'text-[#E2B042]' : 'text-red-400'}`}>
                            R$ {saldoLiquido.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        </div>

                        <div className="bg-[#111622] p-3.5 sm:p-4 rounded-xl border border-blue-900/40">
                          <span className="text-[10px] uppercase text-blue-300 block mb-1">Saldo em Caixa Asaas</span>
                          <span className="text-base sm:text-lg font-bold font-mono text-blue-400">
                            R$ {(asaasBalance?.saldoAsaasReal ?? saldoLiquido).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>

                      {/* Breakdown & Summary Cards */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        
                        {/* Despesas por Categoria */}
                        <div className="bg-[#111622] p-4 rounded-xl border border-gray-800 space-y-3">
                          <h4 className="text-xs font-bold text-gray-300 uppercase tracking-wider flex items-center justify-between">
                            <span>Distribuição de Custos</span>
                            <span className="text-gray-500 font-mono text-[10px]">{despesasPorCategoria.length} centros de custo</span>
                          </h4>
                          <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                            {despesasPorCategoria.length === 0 ? (
                              <p className="text-xs text-gray-500 italic py-4 text-center">Nenhuma despesa no período.</p>
                            ) : (
                              despesasPorCategoria.map(item => (
                                <div key={item.nome} className="space-y-1">
                                  <div className="flex justify-between text-xs">
                                    <span className="text-gray-300 font-medium">{item.nome}</span>
                                    <span className="font-mono text-white font-semibold">
                                      R$ {item.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} ({item.percentual.toFixed(1)}%)
                                    </span>
                                  </div>
                                  <div className="w-full bg-gray-900 rounded-full h-1.5 overflow-hidden">
                                    <div className="h-full rounded-full" style={{ width: `${item.percentual}%`, backgroundColor: item.cor }}></div>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>

                        {/* Parecer / Comentários da Diretoria */}
                        <div className="bg-[#111622] p-4 rounded-xl border border-[#E2B042]/30 space-y-2 flex flex-col">
                          <div className="flex justify-between items-center">
                            <label className="text-xs font-bold text-[#E2B042] uppercase tracking-wider flex items-center gap-1.5">
                              <span>✍️</span> Parecer da Diretoria / Notas aos Sócios
                            </label>
                            <span className="text-[10px] text-gray-500">Editável antes do PDF</span>
                          </div>
                          <p className="text-[10px] text-gray-400">
                            Insira notas explicativas sobre os resultados do mês, investimentos ou metas futuras:
                          </p>
                          <textarea
                            rows={5}
                            value={relatorioComentarios}
                            onChange={(e) => {
                              setRelatorioComentarios(e.target.value);
                              if (typeof window !== "undefined") {
                                localStorage.setItem("egregora_relatorio_comentarios", e.target.value);
                              }
                            }}
                            placeholder="Ex: Neste mês de referência, alocamos maior parte dos recursos em campanhas de tráfego para expansão da audiência dos canais parceiros. O saldo em caixa permanece saudável e em conformidade com as diretrizes aprovadas..."
                            className="w-full grow bg-[#0B0E17] border border-gray-800 rounded-lg p-3 text-xs text-white focus:border-[#E2B042] focus:outline-none transition-colors leading-relaxed font-sans resize-none min-h-[110px]"
                          />
                        </div>

                      </div>

                      {/* Resumo de Cotas & Transações Recentes do Mês */}
                      <div className="bg-[#111622] p-4 rounded-xl border border-gray-800 space-y-3">
                        <h4 className="text-xs font-bold text-gray-300 uppercase tracking-wider">
                          Extrato Consolidado das Transações ({transacoesPagas.length} movimentações liquidadas)
                        </h4>
                        <div className="max-h-56 overflow-y-auto pr-1">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-gray-800 text-gray-400 font-semibold text-[10px]">
                                <th className="pb-1.5">Data</th>
                                <th className="pb-1.5">Descrição</th>
                                <th className="pb-1.5">Categoria</th>
                                <th className="pb-1.5 text-right">Valor (R$)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-800/40 text-[11px]">
                              {transacoesPagas.map(t => (
                                <tr key={t.id}>
                                  <td className="py-2 text-gray-400 font-mono">{new Date(t.data_transacao).toLocaleDateString("pt-BR", { timeZone: "UTC" })}</td>
                                  <td className="py-2 text-white max-w-[280px] truncate">{t.descricao}</td>
                                  <td className="py-2 text-gray-300">{t.categoria}</td>
                                  <td className={`py-2 text-right font-mono font-bold ${t.tipo === "ENTRADA" ? "text-green-400" : "text-red-400"}`}>
                                    {t.tipo === "ENTRADA" ? "+ " : "- "}R$ {t.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                    </div>

                    {/* Modal Footer (Sticky) */}
                    <div className="border-t border-gray-800 p-4 sm:p-5 shrink-0 bg-[#161922] flex flex-col sm:flex-row justify-between items-center gap-3 text-xs text-gray-400">
                      <div>
                        <span>Documento gerado automaticamente pelo Portal Egrégora em {new Date().toLocaleDateString('pt-BR')}.</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIsExecutiveReportOpen(false)}
                          className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                        >
                          Fechar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof window !== "undefined") {
                              localStorage.setItem("egregora_relatorio_comentarios", relatorioComentarios);
                              window.print();
                            }
                          }}
                          className="px-5 py-2 bg-[#E2B042] hover:bg-[#D69E2E] text-black font-extrabold text-xs rounded-lg uppercase tracking-wider transition-all cursor-pointer shadow-[0_0_15px_rgba(226,176,66,0.3)] flex items-center gap-1.5"
                        >
                          🖨️ Gerar PDF Executivo
                        </button>
                      </div>
                    </div>

                  </div>
                </div>
              )}

            </div>
          );
        })()}

        {/* Tab 3: Creator Dashboard View */}
        {mounted && activeTab === "creator" && currentUser && (userRole === "admin" || userRole === "creator") && (
          <div className="space-y-6">
            {(() => {
              const current = condominos.find(c => c.id === selectedCreatorId) || associatedCreator;
              if (!current) {
                return (
                  <div className="bg-surface-card border border-outline-variant p-8 rounded-2xl text-center text-on-surface-variant text-sm">
                    Nenhum criador selecionado.
                  </div>
                );
              }

              const isEligible = current.status_operacional === "ATIVO_ADIMPLENTE";
              const isSuspended = current.status_operacional === "SUSPENSO_INADIMPLENCIA";
              const isBlockedAssiduidade = current.status_operacional === "BLOQUEADO_ASSIDUIDADE";

              return (
                <div className="space-y-6">
                  {/* BARRA SUPERIOR UNIFICADA DA ÁREA DO CRIADOR (100% LARGURA LIVRE PARA O CONTEÚDO) */}
                  <div className="bg-surface-card border border-outline-variant rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#E2B042]/15 border border-[#E2B042]/35 flex items-center justify-center text-[#B78219] dark:text-[#E2B042] shrink-0">
                          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                            person_play
                          </span>
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-lg font-semibold text-on-surface tracking-tight">
                              Área do Criador
                            </h2>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                                isEligible
                                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                  : isSuspended
                                  ? "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30"
                                  : "bg-amber-500/15 text-amber-800 dark:text-[#E2B042] border-amber-500/30"
                              }`}
                            >
                              {isEligible
                                ? "Ativo & Adimplente"
                                : isSuspended
                                ? "Suspenso (Financeiro)"
                                : isBlockedAssiduidade
                                ? "Atenção Assiduidade"
                                : current.status_operacional || "Em Onboarding"}
                            </span>
                          </div>
                          <p className="text-xs text-on-surface-variant">
                            {userRole === "admin"
                              ? "Modo visualização da gestão — alterne entre criadores e abas sem perder espaço na tela."
                              : `Canal: ${associatedCreator?.nome_comercial || current.nome_comercial}`}
                          </p>
                        </div>
                      </div>

                      {userRole === "admin" ? (
                        <div className="flex items-center gap-2.5 bg-surface-low px-3 py-2 rounded-xl border border-outline-variant shrink-0">
                          <label className="text-[11px] text-on-surface-variant uppercase tracking-wider font-semibold whitespace-nowrap">
                            Criador:
                          </label>
                          <select
                            value={selectedCreatorId}
                            onChange={e => setSelectedCreatorId(e.target.value)}
                            className="bg-surface-card border border-outline-variant text-on-surface rounded-lg px-2.5 py-1.5 text-xs font-semibold focus:border-[#E2B042] focus:outline-none min-w-[180px]"
                          >
                            {condominos.map(c => (
                              <option key={c.id} value={c.id}>{c.nome_comercial}</option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 bg-surface-low px-3.5 py-2 rounded-xl border border-outline-variant shrink-0">
                          <span className="text-[11px] text-on-surface-variant uppercase tracking-wider font-semibold">
                            Canal:
                          </span>
                          <span className="text-xs text-on-surface font-bold">
                            {associatedCreator?.nome_comercial}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* MENU HORIZONTAL SUPERIOR (3 SEÇÕES) */}
                    <div
                      role="tablist"
                      aria-label="Seções da Área do Criador"
                      className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t border-outline-variant"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={creatorSubTab === "gerais"}
                        onClick={() => setCreatorSubTab("gerais")}
                        className={`text-left px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-3 border ${
                          creatorSubTab === "gerais"
                            ? "bg-[#E2B042] text-slate-950 border-[#D69E2E] shadow-sm"
                            : "bg-surface-low text-on-surface-variant hover:text-on-surface border-outline-variant hover:border-[#E2B042]/50"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
                          monitoring
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="leading-snug font-bold uppercase tracking-wider truncate">
                            Visão Geral
                          </span>
                          <span
                            className={`text-[10px] font-medium truncate ${
                              creatorSubTab === "gerais" ? "text-slate-900/80" : "text-on-surface-variant"
                            }`}
                          >
                            Repasses, contrato & adimplência
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        role="tab"
                        aria-selected={creatorSubTab === "cosmica"}
                        onClick={() => setCreatorSubTab("cosmica")}
                        className={`text-left px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-3 border ${
                          creatorSubTab === "cosmica"
                            ? "bg-[#E2B042] text-slate-950 border-[#D69E2E] shadow-sm"
                            : "bg-surface-low text-on-surface-variant hover:text-on-surface border-outline-variant hover:border-[#E2B042]/50"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
                          auto_graph
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="leading-snug font-bold uppercase tracking-wider truncate">
                            Evolução Cósmica
                          </span>
                          <span
                            className={`text-[10px] font-medium truncate ${
                              creatorSubTab === "cosmica" ? "text-slate-900/80" : "text-on-surface-variant"
                            }`}
                          >
                            Retenção, Watch Time & Mentor IA
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        role="tab"
                        aria-selected={creatorSubTab === "roteiros"}
                        onClick={() => setCreatorSubTab("roteiros")}
                        className={`text-left px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-3 border ${
                          creatorSubTab === "roteiros"
                            ? "bg-[#E2B042] text-slate-950 border-[#D69E2E] shadow-sm"
                            : "bg-surface-low text-on-surface-variant hover:text-on-surface border-outline-variant hover:border-[#E2B042]/50"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
                          calendar_month
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="leading-snug font-bold uppercase tracking-wider truncate">
                            Laboratório & Calendário
                          </span>
                          <span
                            className={`text-[10px] font-medium truncate ${
                              creatorSubTab === "roteiros" ? "text-slate-900/80" : "text-on-surface-variant"
                            }`}
                          >
                            Calendário Editorial, Pautas & Roteiros IA
                          </span>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* ÁREA PRINCIPAL DA SEÇÃO ATIVA (100% DA LARGURA) */}
                  <div className="w-full min-w-0">
                    
                    {creatorSubTab === "gerais" && (
                      <div className="space-y-6">
                        
                        {/* Banner / Card de Acesso & Lembrete da Academia Cosmo */}
                        <div className="bg-white dark:bg-gradient-to-r dark:from-[#1A1D29] dark:via-[#1c2236] dark:to-[#161d30] border border-amber-300 dark:border-[#E2B042]/30 p-5 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm dark:shadow-[0_4px_20px_rgba(0,0,0,0.2)]">
                          <div className="flex items-center gap-3.5">
                            <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-[#E2B042]/10 border border-amber-300 dark:border-[#E2B042]/30 flex items-center justify-center text-2xl shrink-0">
                              🎓
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:text-[#E2B042] bg-amber-100 dark:bg-[#E2B042]/10 px-2 py-0.5 rounded border border-amber-300 dark:border-[#E2B042]/20">
                                  Treinamentos Oficiais
                                </span>
                                <span className="text-[11px] text-slate-600 dark:text-gray-400 font-mono font-medium">4 Módulos Práticos</span>
                              </div>
                              <h4 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                                Academia Cosmo Alma TV
                              </h4>
                              <p className="text-xs text-slate-600 dark:text-gray-400 mt-0.5 leading-relaxed">
                                Masterclasses de roteiro magnético, retenção de 15 segundos, templates no Canva, vinhetas 4K e normas da egrégora.
                              </p>
                            </div>
                          </div>
                          <button
                            onClick={() => router.push('/treinamentos')}
                            className="px-4 py-2.5 bg-gradient-to-r from-[#E2B042] to-[#F6E05E] hover:from-[#D69E2E] hover:to-[#ECC94B] text-slate-950 font-extrabold text-xs rounded-lg uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 shrink-0 shadow-md"
                          >
                            <span>🚀 Acessar Academia</span>
                            <span>→</span>
                          </button>
                        </div>

                        {/* Status banner e Adimplência */}
                        <div className="bg-white dark:bg-[#1A1D29] border border-slate-200 dark:border-gray-800 p-6 rounded-xl shadow-sm mystic-glow relative overflow-hidden">
                          <div className="flex justify-between items-start">
                            <div>
                              <h3 className="text-2xl font-bold font-[family-name:var(--font-josefin-sans)] text-amber-800 dark:text-[#E2B042]">
                                {current.nome_comercial}
                              </h3>
                              <p className="text-xs text-slate-600 dark:text-gray-400 font-mono mt-1 flex items-center gap-3">
                                <span>ID Playlist: {current.youtube_channel_id}</span>
                                <a
                                  href={`${API_BASE_URL}/api/condominos/${current.id}/contrato`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[10px] text-amber-800 dark:text-[#E2B042] font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                                >
                                  📄 Contrato
                                </a>
                              </p>
                            </div>
                            <div>
                              <span className={`px-3 py-1 border rounded-full text-xs font-bold uppercase tracking-wider ${
                                isEligible
                                  ? "border-emerald-500 text-emerald-700 dark:text-[#38A169] bg-emerald-50 dark:bg-green-950/20"
                                  : "border-red-500 text-red-700 dark:text-red-500 bg-red-50 dark:bg-red-950/20"
                              }`}>
                                {current.status_operacional.replace(/_/g, " ")}
                              </span>
                            </div>
                          </div>

                          {/* Status Warnings */}
                          {isSuspended && (
                            <div className="mt-6 p-4 bg-rose-50 border border-rose-300 text-rose-900 dark:bg-red-950/40 dark:border-red-500/30 dark:text-red-200 rounded-lg text-xs font-medium">
                              <strong>⚠️ Trava de Inadimplência Asaas Ativada (Cláusula 11ª):</strong> 
                              Sua assinatura de R$ 100,00 está atrasada há mais de 10 dias. Todos os repasses de AdSense e novas postagens estão congelados até a regularização do débito.
                            </div>
                          )}

                          {isBlockedAssiduidade && (
                            <div className="mt-6 p-4 bg-amber-50 border border-amber-300 text-amber-900 dark:bg-orange-950/40 dark:border-orange-500/30 dark:text-orange-200 rounded-lg text-xs font-medium">
                              <strong>⚠️ Trava de Inassiduidade YouTube Ativada (Cláusula 10ª):</strong>
                              Você não publicou vídeos na semana correspondente. Você foi suspenso do rateio do Fundo de Partilha (70%) do mês corrente. Retome as postagens para voltar a participar dos próximos fechamentos.
                            </div>
                          )}

                          {isEligible && (
                            <div className="mt-6 p-4 bg-emerald-50 border border-emerald-300 text-emerald-900 dark:bg-green-950/40 dark:border-green-500/30 dark:text-green-200 rounded-lg text-xs font-medium">
                              <strong>✨ Egrégora Ativa e Alinhada:</strong>
                              Seu canal está em adimplência financeira e cumprindo a cota algorítmica de posts semanais. Você está elegível para o rateio do Fundo de Partilha.
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          
                          {/* Termômetro de Assiduidade Semanal */}
                          <div className="bg-white dark:bg-[#1A1D29] border border-slate-200 dark:border-gray-800 p-6 rounded-xl space-y-4 shadow-sm">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-gray-400">
                              Termômetro de Assiduidade Semanal
                            </h4>
                            <div className="flex items-center gap-3">
                              <div className="flex-1 bg-slate-100 dark:bg-[#111622] h-3.5 rounded-full overflow-hidden border border-slate-200 dark:border-gray-800">
                                <div
                                  className="bg-gradient-to-r from-amber-500 to-[#E2B042] h-full rounded-full transition-all duration-500"
                                  style={{ width: `${Math.min((current.videos_entregues_esta_semana / 3) * 100, 100)}%` }}
                                ></div>
                              </div>
                              <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                                {current.videos_entregues_esta_semana}/3 vídeos
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-600 dark:text-gray-400 leading-relaxed font-medium">
                              Meta semanal exigida pelo algoritmo: <strong className="text-slate-900 dark:text-white">mínimo de 1 vídeo</strong> e máximo de 3.
                            </p>
                            
                            <div className="bg-slate-50 dark:bg-[#111622] p-3 rounded-lg border border-slate-200 dark:border-gray-800 text-[10px] space-y-1.5 font-mono text-slate-800 dark:text-slate-200">
                              <div className="flex justify-between">
                                <span className="font-semibold">V1: {current.videos_entregues_esta_semana >= 1 ? "✅ Publicado" : "❌ Pendente"}</span>
                                <span className="text-slate-500 dark:text-gray-500">Semana Corrente</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="font-semibold">V2: {current.videos_entregues_esta_semana >= 2 ? "✅ Publicado" : "⚪ Opcional"}</span>
                                <span className="text-slate-500 dark:text-gray-500">Impulsionamento</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="font-semibold">V3: {current.videos_entregues_esta_semana >= 3 ? "✅ Publicado" : "⚪ Opcional"}</span>
                                <span className="text-slate-500 dark:text-gray-500">Grade Cheia</span>
                              </div>
                            </div>
                          </div>

                          {/* Cota Mensal Asaas */}
                          <div className="bg-white dark:bg-[#1A1D29] border border-slate-200 dark:border-gray-800 p-6 rounded-xl space-y-4 shadow-sm">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-gray-400">
                              Cota Mensal Asaas
                            </h4>

                            <div className="bg-slate-50 dark:bg-[#111622] p-4 rounded-lg border border-slate-200 dark:border-gray-800 text-center">
                              <span className="text-[10px] uppercase text-slate-500 dark:text-gray-500 block mb-1 font-semibold">Vencimento: Dia 10</span>
                              <span className="text-2xl font-bold font-mono text-amber-800 dark:text-[#E2B042]">R$ 100,00</span>
                              
                              {isEligible ? (
                                <div className="mt-3">
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-green-950 dark:text-green-400 dark:border-green-800">
                                    Adimplente (Pago)
                                  </span>
                                  <p className="text-[9px] text-slate-500 dark:text-gray-500 mt-2 font-medium">Cota condominial regularizada.</p>
                                </div>
                              ) : (
                                <div className="mt-4 space-y-3">
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-300 dark:bg-red-950 dark:text-red-400 dark:border-red-800">
                                    Aguardando Pagamento
                                  </span>
                                  
                                  {loadingPixQr ? (
                                    <div className="flex flex-col items-center justify-center py-4">
                                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-amber-600 dark:border-[#E2B042]"></div>
                                      <span className="text-[10px] text-slate-500 dark:text-gray-400 mt-2">Buscando QR Code...</span>
                                    </div>
                                  ) : pixQrCode?.success ? (
                                    <div className="space-y-3">
                                      <div className="bg-white p-2 rounded-lg inline-block my-2 shadow-[0_4px_12px_rgba(0,0,0,0.08)] border border-slate-200">
                                        <img 
                                          src={`data:image/png;base64,${pixQrCode.encodedImage}`} 
                                          alt="Pix QR Code" 
                                          className="h-32 w-32 object-contain"
                                        />
                                      </div>
                                      
                                      <div className="space-y-2">
                                        <button
                                          onClick={() => {
                                            navigator.clipboard.writeText(pixQrCode.payload);
                                            alert("Código Pix Copia e Cola copiado!");
                                          }}
                                          className="w-full py-1.5 px-3 bg-amber-100 hover:bg-amber-200 dark:bg-[#E2B042]/10 dark:hover:bg-[#E2B042]/20 border border-amber-300 dark:border-[#E2B042]/30 text-amber-900 dark:text-[#E2B042] text-[10px] font-bold rounded transition-colors uppercase tracking-wider cursor-pointer"
                                        >
                                          📋 Copiar Copia e Cola
                                        </button>
                                        
                                        {pixQrCode.invoiceUrl && (
                                          <a
                                            href={pixQrCode.invoiceUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="block text-center w-full py-1.5 px-3 bg-slate-100 hover:bg-slate-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-slate-700 dark:text-gray-300 text-[10px] font-bold rounded transition-colors uppercase tracking-wider border border-slate-300 dark:border-gray-700"
                                          >
                                            📄 Ver Fatura no Asaas
                                          </a>
                                        )}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="text-center py-4 text-slate-500 dark:text-gray-500">
                                      <p className="text-[10px]">{pixQrCode?.detail || "Nenhum pagamento pendente encontrado."}</p>
                                      <p className="text-[8px] mt-1">Verifique seu e-mail ou o status da sua assinatura no Asaas.</p>
                                    </div>
                                  )}

                                  <p className="text-[9px] text-slate-500 dark:text-gray-400 pt-2 border-t border-slate-200 dark:border-gray-800/40">
                                    Chave PIX: <code className="text-amber-800 dark:text-[#E2B042] font-semibold">{current.chave_pix || "Chave PIX não cadastrada"}</code>
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>

                        </div>

                        {/* Demonstrativo de Receitas e Divisão 70/30 (Sincronizado com Dados Reais) */}
                        {(() => {
                          const creatorMonthlyShare = isEligible ? totalSharePerEligible : 0;
                          const creatorAccumulated = isEligible
                            ? fechamentosOrdenados.reduce((acc, f) => {
                                const ativos = Number(f.qtd_condominos_ativos || 0);
                                const cotaAdsense = Number(f.valor_por_condomino || 0);
                                const cotaLoja =
                                  ativos > 0 ? (Number(f.receita_liquida_loja || 0) * 0.7) / ativos : 0;
                                return acc + cotaAdsense + cotaLoja;
                              }, 0)
                            : 0;

                          return (
                            <div className="bg-surface-card border border-outline-variant p-6 rounded-xl space-y-6 shadow-sm">
                              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-4">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h4 className="text-sm font-bold uppercase tracking-wider text-amber-800 dark:text-[#E2B042] font-[family-name:var(--font-josefin-sans)]">
                                      Demonstrativo de Receitas &amp; Fundo de Partilha (70/30)
                                    </h4>
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700/50">
                                      ✅ Canal Monetizado (4.000h+)
                                    </span>
                                  </div>
                                  <p className="text-xs text-on-surface-variant">
                                    {latestFechamento
                                      ? `Último fechamento oficial: ${formatMesLabel(latestFechamento.mes_referencia)} • AdSense + Loja Oficial (WooCommerce/Dimona)`
                                      : "Meta de 4.000 horas alcançada! Os valores reais de rateio serão exibidos aqui assim que o 1º fechamento mensal for publicado."}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={fetchFechamentos}
                                  className="px-3 py-1.5 rounded-lg border border-outline-variant bg-surface-low hover:bg-surface-container text-xs font-semibold text-on-surface transition-colors cursor-pointer shrink-0"
                                >
                                  🔄 Atualizar Rateio
                                </button>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                                {/* 1. AdSense Bruto do Canal */}
                                <div className="bg-surface-low p-4 rounded-xl border border-outline-variant">
                                  <span className="text-[11px] font-medium text-on-surface-variant block mb-1">
                                    1. AdSense Bruto do Canal
                                  </span>
                                  <span className="text-xl font-bold font-mono text-on-surface tabular-nums block">
                                    R$ {totalAdsense.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </span>
                                  <span className="text-[10px] text-on-surface-variant mt-1 block">
                                    {latestFechamento
                                      ? `Receita global (${formatMesLabel(latestFechamento.mes_referencia)})`
                                      : "Receita global de anúncios"}
                                  </span>
                                </div>

                                {/* 2. Fundo de Partilha (70%) */}
                                <div className="bg-surface-low p-4 rounded-xl border border-outline-variant">
                                  <span className="text-[11px] font-medium text-on-surface-variant block mb-1">
                                    2. Fundo de Partilha (70%)
                                  </span>
                                  <span className="text-xl font-bold font-mono text-amber-800 dark:text-[#E2B042] tabular-nums block">
                                    R$ {(fundoPartilha70 + lojaPartilha70).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </span>
                                  <span className="text-[10px] text-on-surface-variant mt-1 block">
                                    Dividido entre {countEligible} criadores elegíveis
                                  </span>
                                </div>

                                {/* 3. Sua Cota no Rateio */}
                                <div className={`p-4 rounded-xl border ${
                                  isEligible
                                    ? "bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-500/40"
                                    : "bg-surface-low border-outline-variant"
                                }`}>
                                  <span className="text-[11px] font-medium text-on-surface-variant block mb-1">
                                    3. Sua Cota no Rateio (70%)
                                  </span>
                                  <span className={`text-xl font-bold font-mono tabular-nums block ${
                                    isEligible ? "text-emerald-700 dark:text-emerald-400" : "text-on-surface-variant"
                                  }`}>
                                    R$ {creatorMonthlyShare.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </span>
                                  <span className={`text-[10px] mt-1 block font-medium ${
                                    isEligible ? "text-emerald-700 dark:text-emerald-300" : "text-error"
                                  }`}>
                                    {isEligible
                                      ? latestFechamento
                                        ? `Elegível • Repasse PIX (${formatMesLabel(latestFechamento.mes_referencia)})`
                                        : "Elegível para o próximo fechamento"
                                      : "Inelegível (regularize pendências)"}
                                  </span>
                                </div>

                                {/* 4. Taxa Condominial Mensal */}
                                <div className="bg-surface-low p-4 rounded-xl border border-outline-variant">
                                  <span className="text-[11px] font-medium text-on-surface-variant block mb-1">
                                    4. Taxa Condominial Mensal
                                  </span>
                                  <span className="text-xl font-bold font-mono text-on-surface tabular-nums block">
                                    R$ 100,00
                                  </span>
                                  <span className="text-[10px] text-on-surface-variant mt-1 block">
                                    Vencimento dia 10 (Asaas)
                                  </span>
                                </div>
                              </div>

                              {/* Memória de Cálculo Oficial */}
                              <div className="border-t border-outline-variant pt-4 text-xs space-y-2 text-on-surface-variant">
                                <div className="flex justify-between gap-2">
                                  <span>(+) Receita Bruta Total AdSense do Canal {latestFechamento ? `(${formatMesLabel(latestFechamento.mes_referencia)})` : ""}:</span>
                                  <span className="font-mono font-semibold text-on-surface tabular-nums">
                                    R$ {totalAdsense.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span>(-) Retenção Operacional Administração (30% AdSense):</span>
                                  <span className="font-mono font-semibold text-error tabular-nums">
                                    - R$ {retencao30.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span>(=) Fundo de Partilha AdSense (70%):</span>
                                  <span className="font-mono font-semibold text-on-surface tabular-nums">
                                    R$ {fundoPartilha70.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </span>
                                </div>
                                {totalLojaLiquida > 0 && (
                                  <div className="flex justify-between gap-2">
                                    <span>(+) Fundo de Partilha Loja Oficial (70% de R$ {totalLojaLiquida.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}):</span>
                                    <span className="font-mono font-semibold text-success tabular-nums">
                                      + R$ {lojaPartilha70.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  </div>
                                )}
                                <div className="flex justify-between gap-2">
                                  <span>(÷) Condôminos Ativos &amp; Adimplentes no Rateio:</span>
                                  <span className="font-mono font-semibold text-on-surface tabular-nums">
                                    {countEligible} {countEligible === 1 ? "criador" : "criadores"}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-2 font-bold text-on-surface border-t border-outline-variant pt-2.5 text-sm">
                                  <span>(=) Seu Repasse Proporcional {latestFechamento ? `(${formatMesLabel(latestFechamento.mes_referencia)})` : ""}:</span>
                                  <span className={`font-mono tabular-nums ${isEligible ? "text-success" : "text-on-surface-variant"}`}>
                                    R$ {creatorMonthlyShare.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </span>
                                </div>
                              </div>

                              {/* Histórico de Rateios do Criador */}
                              <div className="border-t border-outline-variant pt-5 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h5 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                                    Histórico de Rateios Mensais (AdSense + Loja)
                                  </h5>
                                  {fechamentosOrdenados.length > 0 && (
                                    <span className="text-xs font-mono font-bold text-success">
                                      Acumulado estimado: R$ {creatorAccumulated.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  )}
                                </div>

                                {fechamentosOrdenados.length === 0 ? (
                                  <div className="bg-surface-low border border-emerald-500/30 rounded-xl p-4 text-xs text-on-surface-variant flex items-start gap-3">
                                    <span className="text-lg shrink-0">🎉</span>
                                    <div>
                                      <strong className="text-on-surface block mb-0.5">
                                        Meta de 4.000 horas batida — Canal Monetizado!
                                      </strong>
                                      Assim que a administração registrar o 1º fechamento mensal real do AdSense, você acompanhará aqui o histórico completo de faturamento do canal e a sua cota de rateio mês a mês.
                                    </div>
                                  </div>
                                ) : (
                                  <div className="overflow-x-auto border border-outline-variant rounded-xl">
                                    <table className="w-full text-left text-xs border-collapse">
                                      <thead className="bg-surface-low text-on-surface-variant uppercase text-[10px] font-semibold border-b border-outline-variant">
                                        <tr>
                                          <th className="py-2.5 px-3">Mês Ref.</th>
                                          <th className="py-2.5 px-3 text-right">AdSense Bruto Canal</th>
                                          <th className="py-2.5 px-3 text-right">Fundo Partilha (70%)</th>
                                          <th className="py-2.5 px-3 text-center">Elegíveis</th>
                                          <th className="py-2.5 px-3 text-right">Sua Cota</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-outline-variant bg-surface-card">
                                        {fechamentosOrdenados.slice(0, 12).map((f) => {
                                          const ativos = Number(f.qtd_condominos_ativos || 0);
                                          const cotaAdsense = Number(f.valor_por_condomino || 0);
                                          const cotaLoja =
                                            ativos > 0 ? (Number(f.receita_liquida_loja || 0) * 0.7) / ativos : 0;
                                          const cotaTotalMes = isEligible ? cotaAdsense + cotaLoja : 0;
                                          const fundoTotalMes =
                                            Number(f.fundo_partilha_70 || 0) + Number(f.receita_liquida_loja || 0) * 0.7;

                                          return (
                                            <tr key={f.id} className="hover:bg-surface-low/60">
                                              <td className="py-2.5 px-3 font-semibold text-on-surface">
                                                {formatMesLabel(f.mes_referencia)}
                                                {f.observacoes && (
                                                  <span className="block text-[10px] font-normal text-on-surface-variant truncate max-w-[180px]" title={f.observacoes}>
                                                    {f.observacoes}
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-on-surface">
                                                R$ {Number(f.receita_bruta_adsense || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                              </td>
                                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-on-surface-variant">
                                                R$ {fundoTotalMes.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                              </td>
                                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-on-surface-variant">
                                                {ativos}
                                              </td>
                                              <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                                                {isEligible ? (
                                                  <span className="text-success">
                                                    R$ {cotaTotalMes.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                  </span>
                                                ) : (
                                                  <span className="text-on-surface-variant">R$ 0,00</span>
                                                )}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                      </div>
                    )}

                    {creatorSubTab === "cosmica" && (
                      <div className="space-y-6">
                        {performanceData ? (
                          <div className="space-y-6">
                            <PlaylistPerformanceCard
                              playlist={performanceData.playlist}
                              periodLabel="Últimos 90 dias"
                            />
                            <CosmicChecklistCard
                              cosmicChecklist={performanceData.cosmicChecklist}
                              periodLabel="90 dias"
                            />
                            <CosmicGuidelinesCard
                              pilares={performanceData.pilares}
                              academyRecs={academyRecs}
                              loadingAcademyRecs={loadingAcademyRecs}
                              onRefreshAcademyRecs={
                                selectedCreatorId
                                  ? () => fetchAcademyRecs(selectedCreatorId)
                                  : undefined
                              }
                              onOpenAcademy={() => router.push("/treinamentos")}
                            />
                          </div>
                        ) : (
                          <div className="bg-surface-card border border-outline-variant p-6 rounded-xl text-center text-on-surface-variant text-xs">
                            {loadingPerformance
                              ? "Buscando relatórios cósmicos..."
                              : "Nenhum insight disponível para esta playlist."}
                          </div>
                        )}
                      </div>
                    )}

                    {creatorSubTab === "roteiros" && (
                      <EstudioPautasV2
                        creatorId={current.id}
                        creatorName={current.nome_comercial}
                      />
                    )}
                  </div>

                </div>
              );
            })()}

          </div>
        )}

      </main>

      {/* ========================================================================= */}
      {/* DEDICATED PRINTABLE EXECUTIVE REPORT FOR PARTNERS & DIRECTORS (A4 PRINT) */}
      {/* ========================================================================= */}
      <div className="hidden print:block w-full min-h-screen bg-white text-gray-900 p-8 font-sans">
        {/* Letterhead Header */}
        <div className="border-b-2 border-[#E2B042] pb-6 mb-6 flex justify-between items-start">
          <div className="flex items-center gap-4">
            <img
              src="/logo.png"
              alt="Cosmo Alma TV"
              className="h-16 w-16 object-contain"
            />
            <div>
              <h1 className="text-2xl font-black text-gray-900 tracking-wider font-[family-name:var(--font-josefin-sans)] uppercase">
                COSMO ALMA TV
              </h1>
              <p className="text-xs font-bold uppercase tracking-widest text-[#B7791F]">
                Egrégora de Criadores de Conteúdo • Portal CMS
              </p>
              <p className="text-[11px] text-gray-500 mt-0.5">
                CNPJ: 12.345.678/0001-99 • financeiro@cosmoalmatv.com.br
              </p>
            </div>
          </div>
          <div className="text-right">
            <span className="inline-block bg-gray-100 text-gray-800 text-xs font-bold uppercase px-3 py-1 rounded border border-gray-300">
              Relatório Executivo Mensal
            </span>
            <div className="text-xs text-gray-600 mt-2 font-mono">
              <p><strong>Mês de Referência:</strong> {filtroMes}</p>
              <p><strong>Data de Emissão:</strong> {new Date().toLocaleDateString('pt-BR')}</p>
            </div>
          </div>
        </div>

        {/* Resumo Executivo - Cards Principais */}
        <div className="grid grid-cols-4 gap-4 mb-6">
          <div className="bg-gray-50 border border-gray-200 p-4 rounded-lg">
            <span className="text-[10px] uppercase font-bold text-gray-500 block mb-1">Receita Bruta Total</span>
            <span className="text-xl font-bold font-mono text-green-700">
              R$ {transacoes.filter(t => t.status === "PAGO" && t.tipo === "ENTRADA").reduce((a, b) => a + b.valor, 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="bg-gray-50 border border-gray-200 p-4 rounded-lg">
            <span className="text-[10px] uppercase font-bold text-gray-500 block mb-1">Custos & Despesas</span>
            <span className="text-xl font-bold font-mono text-red-700">
              R$ {transacoes.filter(t => t.status === "PAGO" && t.tipo === "SAIDA").reduce((a, b) => a + b.valor, 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="bg-amber-50 border border-amber-300 p-4 rounded-lg">
            <span className="text-[10px] uppercase font-bold text-amber-900 block mb-1">Resultado Líquido</span>
            <span className="text-xl font-bold font-mono text-amber-800">
              R$ {(
                transacoes.filter(t => t.status === "PAGO" && t.tipo === "ENTRADA").reduce((a, b) => a + b.valor, 0) -
                transacoes.filter(t => t.status === "PAGO" && t.tipo === "SAIDA").reduce((a, b) => a + b.valor, 0)
              ).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="bg-blue-50 border border-blue-200 p-4 rounded-lg">
            <span className="text-[10px] uppercase font-bold text-blue-900 block mb-1">Saldo em Caixa (Asaas)</span>
            <span className="text-xl font-bold font-mono text-blue-800">
              R$ {(asaasBalance?.saldoAsaasReal || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>

        {/* Parecer / Comentários da Diretoria aos Sócios */}
        {relatorioComentarios && (
          <div className="bg-amber-50/60 border-l-4 border-[#E2B042] p-4 rounded-r-lg mb-6">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-900 mb-1.5 flex items-center gap-1.5">
              <span>✍️</span> Parecer da Diretoria & Notas Explicativas aos Sócios
            </h3>
            <p className="text-xs text-gray-800 leading-relaxed whitespace-pre-wrap">
              {relatorioComentarios}
            </p>
          </div>
        )}

        {/* Demonstrativo Sintético de Resultados (DRE) & Centros de Custo */}
        <div className="grid grid-cols-2 gap-6 mb-6">
          {/* DRE Simplificado */}
          <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-900 mb-3 border-b pb-2">
              Demonstrativo de Resultado do Exercício (DRE)
            </h3>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-gray-200">
                <tr>
                  <td className="py-1.5 text-gray-700">(+) Cotas Condominiais Recebidas</td>
                  <td className="py-1.5 text-right font-mono font-semibold text-green-700">
                    R$ {transacoes.filter(t => t.status === "PAGO" && t.tipo === "ENTRADA" && (t.categoria === "Cota Condominial" || (t.descricao && t.descricao.toLowerCase().includes("cota")))).reduce((a, b) => a + b.valor, 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
                <tr>
                  <td className="py-1.5 text-gray-700">(+) Retenção Operacional Adsense (30%)</td>
                  <td className="py-1.5 text-right font-mono font-semibold text-green-700">
                    R$ {transacoes.filter(t => t.status === "PAGO" && t.tipo === "ENTRADA" && t.categoria === "Retenção 30% Adsense").reduce((a, b) => a + b.valor, 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
                <tr className="font-bold bg-gray-100">
                  <td className="py-1.5 px-2 text-gray-900">(=) Receita Operacional Bruta</td>
                  <td className="py-1.5 px-2 text-right font-mono text-green-800">
                    R$ {transacoes.filter(t => t.status === "PAGO" && t.tipo === "ENTRADA").reduce((a, b) => a + b.valor, 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
                <tr>
                  <td className="py-1.5 text-gray-700">(-) Custos Operacionais & Despesas</td>
                  <td className="py-1.5 text-right font-mono font-semibold text-red-700">
                    - R$ {transacoes.filter(t => t.status === "PAGO" && t.tipo === "SAIDA").reduce((a, b) => a + b.valor, 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
                <tr className="font-bold bg-amber-100">
                  <td className="py-2 px-2 text-amber-900">(=) Saldo / Resultado Líquido</td>
                  <td className="py-2 px-2 text-right font-mono text-amber-900">
                    R$ {(
                      transacoes.filter(t => t.status === "PAGO" && t.tipo === "ENTRADA").reduce((a, b) => a + b.valor, 0) -
                      transacoes.filter(t => t.status === "PAGO" && t.tipo === "SAIDA").reduce((a, b) => a + b.valor, 0)
                    ).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Despesas por Categoria */}
          <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-900 mb-3 border-b pb-2">
              Detalhamento de Custos por Categoria
            </h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-gray-500 font-semibold border-b text-[10px]">
                  <th className="pb-1 text-left">Centro de Custo</th>
                  <th className="pb-1 text-right">Valor (R$)</th>
                  <th className="pb-1 text-right">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {(() => {
                  const saídas = transacoes.filter(t => t.status === "PAGO" && t.tipo === "SAIDA");
                  const totalS = saídas.reduce((a, b) => a + b.valor, 0);
                  const catMap: { [c: string]: number } = {};
                  saídas.forEach(t => catMap[t.categoria] = (catMap[t.categoria] || 0) + t.valor);
                  return Object.keys(catMap).map(c => (
                    <tr key={c}>
                      <td className="py-1 text-gray-800">{c}</td>
                      <td className="py-1 text-right font-mono text-gray-900">R$ {catMap[c].toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                      <td className="py-1 text-right font-mono text-gray-600">{totalS > 0 ? ((catMap[c] / totalS) * 100).toFixed(1) : 0}%</td>
                    </tr>
                  ));
                })()}
              </tbody>
            </table>
          </div>
        </div>

        {/* Extrato Detalhado das Transações Pagas */}
        <div className="border border-gray-200 rounded-lg p-4 bg-gray-50 mb-8">
          <h3 className="text-xs font-bold uppercase tracking-wider text-gray-900 mb-3 border-b pb-2">
            Extrato Analítico de Lançamentos ({filtroMes})
          </h3>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-gray-300 text-gray-600 font-semibold text-[10px]">
                <th className="pb-1.5 text-left">Data</th>
                <th className="pb-1.5 text-left">Descrição do Lançamento</th>
                <th className="pb-1.5 text-left">Categoria</th>
                <th className="pb-1.5 text-left">Origem</th>
                <th className="pb-1.5 text-right">Valor Líquido</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-[11px]">
              {transacoes.filter(t => t.status === "PAGO").map(t => (
                <tr key={t.id}>
                  <td className="py-1.5 font-mono text-gray-600">{new Date(t.data_transacao).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}</td>
                  <td className="py-1.5 text-gray-900 font-medium">{t.descricao}</td>
                  <td className="py-1.5 text-gray-600">{t.categoria}</td>
                  <td className="py-1.5 text-gray-600 font-mono text-[10px]">{t.origem || "MANUAL"}</td>
                  <td className={`py-1.5 text-right font-mono font-bold ${t.tipo === "ENTRADA" ? "text-green-700" : "text-red-700"}`}>
                    {t.tipo === "ENTRADA" ? "+ " : "- "}R$ {t.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Assinaturas dos Sócios / Conselho */}
        <div className="grid grid-cols-2 gap-12 pt-12 border-t-2 border-gray-300 text-center text-xs text-gray-800">
          <div>
            <div className="border-t border-gray-400 pt-2 font-bold uppercase">
              Diretoria Executiva / Financeira
            </div>
            <p className="text-[10px] text-gray-500">Portal Egrégora • Cosmo Alma TV</p>
          </div>
          <div>
            <div className="border-t border-gray-400 pt-2 font-bold uppercase">
              Conselho Fiscal / Representante dos Sócios
            </div>
            <p className="text-[10px] text-gray-500">Aprovação de Prestação de Contas</p>
          </div>
        </div>
      </div>
      
      {/* Footer */}
      <footer className="border-t border-outline-variant py-5 px-6 text-center text-xs text-on-surface-variant bg-surface-card mt-auto print:hidden">
        <p className="font-medium text-on-surface">
          © 2026 Cosmo Alma TV. Todos os direitos reservados à Egrégora de Criadores.
        </p>
        <p className="mt-1 text-[11px] text-on-surface-variant">
          Desenvolvido em conformidade com o Contrato V3 e regulamentos do Asaas/YouTube.
        </p>
      </footer>
      </div>
    </div>
  );
}

function isValidCpf(cpf: string): boolean {
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) sum += parseInt(cpf.charAt(i)) * (10 - i);
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(cpf.charAt(9))) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(cpf.charAt(i)) * (11 - i);
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(cpf.charAt(10))) return false;

  return true;
}

function isValidCnpj(cnpj: string): boolean {
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;

  let size = cnpj.length - 2;
  let numbers = cnpj.substring(0, size);
  const digits = cnpj.substring(size);
  let sum = 0;
  let pos = size - 7;
  for (let i = size; i >= 1; i--) {
    sum += parseInt(numbers.charAt(size - i)) * pos--;
    if (pos < 2) pos = 9;
  }
  let result = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  if (result !== parseInt(digits.charAt(0))) return false;

  size = size + 1;
  numbers = cleanCnpjOrCpf(cnpj).substring(0, size); // helper to get digits only
  sum = 0;
  pos = size - 7;
  for (let i = size; i >= 1; i--) {
    sum += parseInt(numbers.charAt(size - i)) * pos--;
    if (pos < 2) pos = 9;
  }
  result = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  if (result !== parseInt(digits.charAt(1))) return false;

  return true;
}

function cleanCnpjOrCpf(val: string): string {
  return val.replace(/\D/g, "");
}

function getYouTubeEmbedUrl(url: string): string | null {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
  const match = url.match(regExp);
  if (match && match[2].length === 11) {
    return `https://www.youtube.com/embed/${match[2]}`;
  }
  return null;
}

