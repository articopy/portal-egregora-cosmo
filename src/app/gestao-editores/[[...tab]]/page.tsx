"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { supabase } from "@/lib/supabase";

interface Editor {
  id: string;
  nome: string;
  email: string;
  telefone?: string;
  chave_pix?: string;
  valor_padrao: number;
  status: "ativo" | "inativo";
  observacoes?: string;
}

interface CondominoOption {
  id: string;
  nome_comercial: string;
  nome_completo: string;
  email: string;
  drive_folder_url?: string;
}

interface Demanda {
  id: string;
  condomino_id?: string;
  editor_id?: string;
  titulo: string;
  drive_folder_url: string;
  prazo_estimado?: string;
  valor: number;
  instrucoes?: string;
  status: "BRUTOS_DISPONIVEIS" | "EM_EDICAO" | "AJUSTES_REVISAO" | "PRONTO_PUBLICACAO" | "PUBLICADO";
  check_transcricao: boolean;
  check_aprovado_criador: boolean;
  concluido_em?: string;
  mes_competencia: string;
  notificacao_email_enviada: boolean;
  notificacao_email_enviada_em?: string;
  created_at: string;
  condomino?: {
    id: string;
    nome_comercial: string;
    nome_completo: string;
    email: string;
    drive_folder_url?: string;
  };
  editor?: {
    id: string;
    nome: string;
    email: string;
    telefone?: string;
    chave_pix?: string;
    valor_padrao?: number;
  };
}

interface FechamentoResumo {
  editor: Editor;
  mes_competencia: string;
  qtd_videos: number;
  valor_total: number;
  videos: Array<{
    id: string;
    titulo: string;
    canal: string;
    valor: number;
    concluido_em: string;
  }>;
  fechamento: {
    status_pagamento: "PENDENTE" | "PAGO";
    pago_em?: string | null;
    comprovante_url?: string | null;
    observacoes?: string | null;
    extrato_enviado_em?: string | null;
    transacao_id?: string | null;
  };
}

export default function GestaoEditoresPage() {
  const router = useRouter();
  const pathname = usePathname();
  type GestaoTab = "demandas" | "financeiro" | "editores" | "pastas_drive";
  const tabFromSlug = (slug?: string): GestaoTab =>
    slug === "financeiro" ? "financeiro" : slug === "editores" ? "editores" : slug === "pastas-drive" ? "pastas_drive" : "demandas";
  const [activeTab, setActiveTabState] = useState<GestaoTab>(() => tabFromSlug((pathname || "").split("/").filter(Boolean)[1]));
  const setActiveTab = (tab: GestaoTab) => {
    setActiveTabState(tab);
    router.push(`/gestao-editores/${tab === "pastas_drive" ? "pastas-drive" : tab}`);
  };
  // Voltar/avançar do navegador: URL -> aba
  useEffect(() => {
    setActiveTabState(tabFromSlug((pathname || "").split("/").filter(Boolean)[1]));
  }, [pathname]);

  // Competência padrão (Ano-Mês atual)
  const [mesCompetencia, setMesCompetencia] = useState<string>(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  });

  // Dados principais
  const [editores, setEditores] = useState<Editor[]>([]);
  const [condominos, setCondominos] = useState<CondominoOption[]>([]);
  const [demandas, setDemandas] = useState<Demanda[]>([]);
  const [loading, setLoading] = useState(true);

  // Filtros da Esteira
  const [filtroEditorId, setFiltroEditorId] = useState<string>("");
  const [filtroStatus, setFiltroStatus] = useState<string>("");
  const [filtroBusca, setFiltroBusca] = useState<string>("");

  // Modais de Demandas
  const [isNewDemandaModalOpen, setIsNewDemandaModalOpen] = useState(false);
  const [selectedDemanda, setSelectedDemanda] = useState<Demanda | null>(null);

  // Form Nova Demanda
  const [formCondominoId, setFormCondominoId] = useState("");
  const [formEditorId, setFormEditorId] = useState("");
  const [formTitulo, setFormTitulo] = useState("");
  const [formDriveUrl, setFormDriveUrl] = useState("");
  const [formPrazo, setFormPrazo] = useState("");
  const [formValor, setFormValor] = useState<number>(80);
  const [formInstrucoes, setFormInstrucoes] = useState("");
  const [formDispararEmail, setFormDispararEmail] = useState(true);
  const [formSalvarDrivePadrao, setFormSalvarDrivePadrao] = useState(true);
  const [salvandoDemanda, setSalvandoDemanda] = useState(false);

  // Modal Sucesso Demanda com Botão WhatsApp
  const [demandaCriadaSucesso, setDemandaCriadaSucesso] = useState<Demanda | null>(null);

  // Modais de Editores
  const [isEditorModalOpen, setIsEditorModalOpen] = useState(false);
  const [editingEditor, setEditingEditor] = useState<Editor | null>(null);
  const [formEditorNome, setFormEditorNome] = useState("");
  const [formEditorEmail, setFormEditorEmail] = useState("");
  const [formEditorTelefone, setFormEditorTelefone] = useState("");
  const [formEditorPix, setFormEditorPix] = useState("");
  const [formEditorValor, setFormEditorValor] = useState<number>(80);
  const [formEditorStatus, setFormEditorStatus] = useState<"ativo" | "inativo">("ativo");
  const [formEditorObs, setFormEditorObs] = useState("");
  const [salvandoEditor, setSalvandoEditor] = useState(false);

  // Financeiro States
  const [selectedEditorFinanceiro, setSelectedEditorFinanceiro] = useState<string>("");
  const [fechamentoData, setFechamentoData] = useState<FechamentoResumo | null>(null);
  const [loadingFechamento, setLoadingFechamento] = useState(false);
  const [isLiquidarModalOpen, setIsLiquidarModalOpen] = useState(false);
  const [liquidarObs, setLiquidarObs] = useState("");
  const [liquidarComprovante, setLiquidarComprovante] = useState("");
  const [liquidando, setLiquidando] = useState(false);
  const [liquidadoSucesso, setLiquidadoSucesso] = useState(false);
  const [enviandoExtratoEmail, setEnviandoExtratoEmail] = useState(false);

  // Modal Gerenciador de Pastas do Drive dos Criadores
  const [salvandoDriveCanalId, setSalvandoDriveCanalId] = useState<string | null>(null);

  // Notificações / Feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Obter headers com token de autenticação
  const getAuthHeaders = async (): Promise<HeadersInit> => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (token) {
        return {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        };
      }
    } catch (e) {
      console.warn("Erro ao ler sessão local:", e);
    }
    return {
      "Content-Type": "application/json"
    };
  };

  // Carregar dados principais
  const fetchData = async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();

      // 1. Condôminos / Criadores diretamente do Supabase (com drive_folder_url)
      const { data: condData, error: condErr } = await supabase
        .from("condominos")
        .select("id, nome_comercial, nome_completo, email, drive_folder_url")
        .order("nome_comercial", { ascending: true });

      if (condData && condData.length > 0) {
        setCondominos(condData);
        if (!formCondominoId) {
          setFormCondominoId(condData[0].id);
          if (condData[0].drive_folder_url) {
            setFormDriveUrl(condData[0].drive_folder_url);
          }
        }
      }

      // 2. Editores
      const resEd = await fetch("/api/admin/editores", { headers });
      if (resEd.ok) {
        const dataEd = await resEd.json();
        setEditores(dataEd);
        if (dataEd.length > 0 && !formEditorId) {
          setFormEditorId(dataEd[0].id);
        }
        if (dataEd.length > 0 && !selectedEditorFinanceiro) {
          setSelectedEditorFinanceiro(dataEd[0].id);
        }
      }

      // 3. Demandas
      const resDem = await fetch("/api/admin/demandas-edicao", { headers });
      if (resDem.ok) {
        const dataDem = await resDem.json();
        setDemandas(dataDem);
      }
    } catch (err) {
      console.error("Erro ao carregar dados:", err);
      showToast("Erro ao carregar dados do servidor.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Quando trocar o condômino selecionado no formulário, sincroniza a pasta do Drive automaticamente
  const handleSelectCondomino = (canalId: string) => {
    setFormCondominoId(canalId);
    const criador = condominos.find((c) => c.id === canalId);
    if (criador?.drive_folder_url) {
      setFormDriveUrl(criador.drive_folder_url);
    } else {
      setFormDriveUrl("");
    }
  };

  // Carregar dados de Fechamento Financeiro
  const fetchFechamento = async (editorId: string, mes: string) => {
    if (!editorId || !mes) return;
    setLoadingFechamento(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/admin/editores-fechamento?editor_id=${editorId}&mes_competencia=${mes}`,
        { headers }
      );
      if (res.ok) {
        const data = await res.json();
        setFechamentoData(data);
      } else {
        setFechamentoData(null);
      }
    } catch (err) {
      console.error("Erro ao carregar fechamento:", err);
    } finally {
      setLoadingFechamento(false);
    }
  };

  useEffect(() => {
    if (activeTab === "financeiro" && selectedEditorFinanceiro) {
      fetchFechamento(selectedEditorFinanceiro, mesCompetencia);
    }
  }, [activeTab, selectedEditorFinanceiro, mesCompetencia]);

  // Formatar Telefone para WhatsApp wa.me (DDI + DDD + Número)
  const formatPhoneForWa = (phone?: string) => {
    if (!phone) return "";
    const cleaned = phone.replace(/\D/g, "");
    if (cleaned.startsWith("55")) return cleaned;
    return `55${cleaned}`;
  };

  // Gerar Link do WhatsApp para Nova Pauta / Demanda
  const generateWhatsAppDemandaUrl = (demanda: Demanda) => {
    const telefone = formatPhoneForWa(demanda.editor?.telefone);
    const canal = demanda.condomino?.nome_comercial || "Canal Parceiro";
    const prazo = demanda.prazo_estimado
      ? demanda.prazo_estimado.split("-").reverse().join("/")
      : "A combinar";

    const text =
      `🎬 *NOVA PAUTA DISPONÍVEL PARA EDIÇÃO*\n` +
      `*Portal Egrégora | Cosmo Alma TV*\n\n` +
      `Olá, *${demanda.editor?.nome || "Editor"}*!\n` +
      `Um novo material bruto foi liberado para edição:\n\n` +
      `📺 *Canal:* ${canal}\n` +
      `📝 *Vídeo / Pauta:* ${demanda.titulo}\n` +
      `📅 *Prazo de Entrega:* ${prazo}\n` +
      `💰 *Valor da Peça:* R$ ${Number(demanda.valor || 80).toFixed(2).replace(".", ",")}\n\n` +
      `📁 *Pasta Oficial no Google Drive:*\n` +
      `${demanda.drive_folder_url}\n\n` +
      (demanda.instrucoes ? `📌 *Orientações:* ${demanda.instrucoes}\n\n` : "") +
      `⚠️ *Requisitos para Homologação:*\n` +
      `1. Inserir a transcrição do áudio na pasta do Drive.\n` +
      `2. Garantir a aprovação do corte final pelo Criador.\n\n` +
      `Bom trabalho!`;

    return `https://wa.me/${telefone}?text=${encodeURIComponent(text)}`;
  };

  // Gerar Link do WhatsApp para Extrato Financeiro
  const generateWhatsAppExtratoUrl = (data: FechamentoResumo) => {
    const telefone = formatPhoneForWa(data.editor.telefone);
    const totalFormatado = data.valor_total.toFixed(2).replace(".", ",");

    let text =
      `💰 *EXTRATO DE PRODUÇÃO & FECHAMENTO*\n` +
      `*Portal Egrégora | Cosmo Alma TV*\n\n` +
      `Olá, *${data.editor.nome}*!\n` +
      `Consolidamos o fechamento da sua produção audiovisual referente a *${data.mes_competencia}*:\n\n` +
      `📊 *Total de Peças Entregues:* ${data.qtd_videos} vídeos\n` +
      `💵 *Total a Receber:* R$ ${totalFormatado}\n` +
      (data.editor.chave_pix ? `🔑 *Chave PIX:* ${data.editor.chave_pix}\n\n` : "\n") +
      `📋 *Relação de Vídeos Homologados:*\n`;

    if (data.videos.length > 0) {
      data.videos.forEach((v, idx) => {
        text += `${idx + 1}. ${v.titulo} (${v.canal}) — R$ ${v.valor.toFixed(2).replace(".", ",")}\n`;
      });
    } else {
      text += `Nenhum vídeo registrado no período.\n`;
    }

    text += `\nPor favor, confira os dados. Havendo conformidade, o pagamento será efetuado conforme contrato!`;

    return `https://wa.me/${telefone}?text=${encodeURIComponent(text)}`;
  };

  // Gerar Mensagem Formatada para o WhatsApp dos Sócios
  const generateWhatsAppSociosMsg = (data: FechamentoResumo) => {
    const totalFormatado = data.valor_total.toFixed(2).replace(".", ",");
    const isPago = data.fechamento.status_pagamento === "PAGO";
    const dataPagamento = data.fechamento.pago_em 
      ? new Date(data.fechamento.pago_em).toLocaleDateString("pt-BR")
      : null;

    let text =
      (isPago ? `📢 *PAGAMENTO DE EDITOR LIQUIDADO*\n` : `📊 *FECHAMENTO DE PRODUÇÃO — PREVISÃO*\n`) +
      `*Portal Egrégora | Cosmo Alma TV*\n\n` +
      (isPago
        ? `Prezados sócios, informamos que o fechamento da produção foi liquidado via PIX e registrado no Financeiro Geral:\n\n`
        : `Prezados sócios, segue o fechamento da produção apurado na competência para conhecimento:\n\n`) +
      `👤 *Editor:* ${data.editor.nome}\n` +
      `📅 *Competência:* ${data.mes_competencia}\n` +
      `🎬 *Peças Homologadas:* ${data.qtd_videos} vídeos\n` +
      (isPago
        ? `💰 *Total Liquidado:* R$ ${totalFormatado} (PIX)\n`
        : `💰 *Total a Liquidar:* R$ ${totalFormatado}\n`) +
      (dataPagamento ? `🗓️ *Data do Pagamento:* ${dataPagamento}\n` : "") +
      (data.editor.chave_pix ? `🔑 *Chave PIX:* ${data.editor.chave_pix}\n` : "") +
      (data.fechamento.comprovante_url ? `📎 *Comprovante:* ${data.fechamento.comprovante_url}\n` : "") +
      (data.fechamento.observacoes ? `📝 *Obs:* ${data.fechamento.observacoes}\n` : "") +
      `\n📋 *Canais / Peças Atendidas:*\n`;

    if (data.videos.length > 0) {
      data.videos.forEach((v, idx) => {
        text += `${idx + 1}. ${v.titulo} (${v.canal}) — R$ ${v.valor.toFixed(2).replace(".", ",")}\n`;
      });
    } else {
      text += `Nenhum vídeo registrado no período.\n`;
    }

    text += `\n_Aviso informativo de fluxo de caixa (não requer aprovação)._`;
    return text;
  };

  const handleShareWhatsAppSocios = (data: FechamentoResumo) => {
    const text = generateWhatsAppSociosMsg(data);
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank");
  };

  const handleCopyWhatsAppSocios = (data: FechamentoResumo) => {
    const text = generateWhatsAppSociosMsg(data);
    navigator.clipboard.writeText(text);
    showToast("Resumo para os sócios copiado para a área de transferência!");
  };

  // Criar Nova Demanda
  const handleSaveDemanda = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitulo.trim() || !formDriveUrl.trim()) {
      alert("Título e link do Google Drive são obrigatórios.");
      return;
    }

    setSalvandoDemanda(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/demandas-edicao", {
        method: "POST",
        headers,
        body: JSON.stringify({
          condomino_id: formCondominoId || null,
          editor_id: formEditorId || null,
          titulo: formTitulo,
          drive_folder_url: formDriveUrl,
          prazo_estimado: formPrazo || null,
          valor: formValor,
          instrucoes: formInstrucoes,
          mes_competencia: mesCompetencia,
          disparar_email: formDispararEmail,
          salvar_como_drive_padrao: formSalvarDrivePadrao,
        }),
      });

      if (res.ok) {
        const nova = await res.json();
        setDemandas([nova, ...demandas]);
        setIsNewDemandaModalOpen(false);
        setDemandaCriadaSucesso(nova);

        // Se marcou para salvar como padrão, atualiza também a lista local de condôminos
        if (formSalvarDrivePadrao && formCondominoId) {
          setCondominos(
            condominos.map((c) =>
              c.id === formCondominoId ? { ...c, drive_folder_url: formDriveUrl } : c
            )
          );
        }

        // Reset form
        setFormTitulo("");
        setFormPrazo("");
        setFormInstrucoes("");
        showToast("Pauta cadastrada com sucesso!");
      } else {
        const err = await res.json();
        alert(`Erro ao criar demanda: ${err.error || err.detail || "Tente novamente"}`);
      }
    } catch (err: any) {
      alert(`Erro: ${err.message}`);
    } finally {
      setSalvandoDemanda(false);
    }
  };

  // Atualizar Pasta do Drive de um Canal
  const handleUpdateCanalDriveUrl = async (canalId: string, url: string) => {
    setSalvandoDriveCanalId(canalId);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/condominos-drive", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          condomino_id: canalId,
          drive_folder_url: url.trim(),
        }),
      });

      if (res.ok) {
        setCondominos(
          condominos.map((c) =>
            c.id === canalId ? { ...c, drive_folder_url: url.trim() } : c
          )
        );
        showToast("Pasta do Drive atualizada com sucesso para o canal!");
      } else {
        const err = await res.json();
        alert(`Erro: ${err.error || "Falha ao salvar pasta do Drive"}`);
      }
    } catch (err: any) {
      alert(`Erro: ${err.message}`);
    } finally {
      setSalvandoDriveCanalId(null);
    }
  };

  // Atualizar Checks de Homologação
  const handleUpdateChecks = async (
    demandaId: string,
    checkTranscricao: boolean,
    checkAprovado: boolean
  ) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/demandas-edicao", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          id: demandaId,
          check_transcricao: checkTranscricao,
          check_aprovado_criador: checkAprovado,
        }),
      });

      if (res.ok) {
        const atualizada = await res.json();
        setDemandas(demandas.map((d) => (d.id === atualizada.id ? atualizada : d)));
        if (selectedDemanda && selectedDemanda.id === atualizada.id) {
          setSelectedDemanda(atualizada);
        }
        showToast("Checks de entrega atualizados com sucesso!");
      }
    } catch (err) {
      console.error("Erro ao atualizar checks:", err);
    }
  };

  // Alterar Status Direto
  const handleChangeStatus = async (demandaId: string, novoStatus: Demanda["status"]) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/demandas-edicao", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          id: demandaId,
          status: novoStatus,
        }),
      });

      if (res.ok) {
        const atualizada = await res.json();
        setDemandas(demandas.map((d) => (d.id === atualizada.id ? atualizada : d)));
        showToast(`Status alterado para: ${novoStatus.replace("_", " ")}`);
      }
    } catch (err) {
      console.error("Erro ao atualizar status:", err);
    }
  };

  // Reenviar E-mail da Demanda
  const handleReenviarEmailDemanda = async (demanda: Demanda) => {
    if (!demanda.editor?.email) {
      alert("O editor selecionado não possui e-mail cadastrado.");
      return;
    }
    try {
      showToast("Disparando e-mail...");
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/demandas-edicao", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          id: demanda.id,
          disparar_email: true,
        }),
      });

      if (res.ok) {
        const atualizada = await res.json();
        setDemandas(demandas.map((d) => (d.id === atualizada.id ? atualizada : d)));
        showToast(`E-mail enviado com sucesso para ${demanda.editor.email}!`);
      } else {
        alert("Erro ao disparar e-mail.");
      }
    } catch (err) {
      console.error("Erro ao disparar e-mail:", err);
    }
  };

  // Excluir Demanda
  const handleDeleteDemanda = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir esta pauta?")) return;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/demandas-edicao?id=${id}`, {
        method: "DELETE",
        headers,
      });
      if (res.ok) {
        setDemandas(demandas.filter((d) => d.id !== id));
        showToast("Demanda removida.");
      }
    } catch (err) {
      console.error("Erro ao excluir demanda:", err);
    }
  };

  // Salvar Editor (Criar ou Editar)
  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formEditorNome.trim() || !formEditorEmail.trim()) {
      alert("Nome e e-mail do editor são obrigatórios.");
      return;
    }

    setSalvandoEditor(true);
    try {
      const isEdit = Boolean(editingEditor?.id);
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/editores", {
        method: isEdit ? "PUT" : "POST",
        headers,
        body: JSON.stringify({
          id: editingEditor?.id,
          nome: formEditorNome.trim(),
          email: formEditorEmail.trim(),
          telefone: formEditorTelefone.trim(),
          chave_pix: formEditorPix.trim(),
          valor_padrao: formEditorValor,
          status: formEditorStatus,
          observacoes: formEditorObs.trim(),
        }),
      });

      if (res.ok) {
        const salvo = await res.json();
        if (isEdit) {
          setEditores(editores.map((ed) => (ed.id === salvo.id ? salvo : ed)));
        } else {
          setEditores([...editores, salvo]);
        }
        setIsEditorModalOpen(false);
        setEditingEditor(null);
        showToast("Editor salvo com sucesso!");
      } else {
        const err = await res.json();
        alert(`Erro: ${err.error || err.detail || "Falha ao salvar editor"}`);
      }
    } catch (err: any) {
      alert(`Erro: ${err.message}`);
    } finally {
      setSalvandoEditor(false);
    }
  };

  // Liquidar Pagamento PIX
  const handleLiquidarPagamento = async () => {
    if (!selectedEditorFinanceiro || !mesCompetencia) return;
    setLiquidando(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/editores-fechamento", {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "liquidar_pagamento",
          editor_id: selectedEditorFinanceiro,
          mes_competencia: mesCompetencia,
          status_pagamento: "PAGO",
          pago_em: new Date().toISOString(),
          comprovante_url: liquidarComprovante || null,
          observacoes: liquidarObs || null,
        }),
      });

      if (res.ok) {
        showToast("Pagamento PAGO, lançado no Financeiro e sócios notificados!");
        setLiquidadoSucesso(true);
        fetchFechamento(selectedEditorFinanceiro, mesCompetencia);
      } else {
        alert("Erro ao liquidar pagamento.");
      }
    } catch (err) {
      console.error("Erro ao liquidar:", err);
    } finally {
      setLiquidando(false);
    }
  };

  // Enviar Extrato Mensal por E-mail
  const handleEnviarExtratoEmail = async () => {
    if (!selectedEditorFinanceiro || !mesCompetencia) return;
    setEnviandoExtratoEmail(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/editores-fechamento", {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "disparar_extrato_email",
          editor_id: selectedEditorFinanceiro,
          mes_competencia: mesCompetencia,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        showToast(data.message || "Extrato enviado com sucesso!");
        fetchFechamento(selectedEditorFinanceiro, mesCompetencia);
      } else {
        alert("Erro ao disparar extrato por e-mail.");
      }
    } catch (err) {
      console.error("Erro ao enviar extrato:", err);
    } finally {
      setEnviandoExtratoEmail(false);
    }
  };

  // Demandas filtradas
  const demandasFiltradas = useMemo(() => {
    return demandas.filter((d) => {
      if (filtroEditorId && d.editor_id !== filtroEditorId) return false;
      if (filtroStatus && d.status !== filtroStatus) return false;
      if (filtroBusca) {
        const query = filtroBusca.toLowerCase();
        const matchTitulo = d.titulo.toLowerCase().includes(query);
        const matchCanal = d.condomino?.nome_comercial?.toLowerCase().includes(query);
        const matchEditor = d.editor?.nome?.toLowerCase().includes(query);
        if (!matchTitulo && !matchCanal && !matchEditor) return false;
      }
      return true;
    });
  }, [demandas, filtroEditorId, filtroStatus, filtroBusca]);

  // Status badges helper
  const renderStatusBadge = (status: Demanda["status"]) => {
    switch (status) {
      case "BRUTOS_DISPONIVEIS":
        return (
          <span className="px-2.5 py-1 text-[11px] font-bold rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
            📦 Brutos Liberados
          </span>
        );
      case "EM_EDICAO":
        return (
          <span className="px-2.5 py-1 text-[11px] font-bold rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
            ✂️ Em Edição
          </span>
        );
      case "AJUSTES_REVISAO":
        return (
          <span className="px-2.5 py-1 text-[11px] font-bold rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20">
            🔄 Ajustes / Revisão
          </span>
        );
      case "PRONTO_PUBLICACAO":
        return (
          <span className="px-2.5 py-1 text-[11px] font-bold rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-[0_0_8px_rgba(16,185,129,0.2)]">
            ✨ Pronto p/ Publicação
          </span>
        );
      case "PUBLICADO":
        return (
          <span className="px-2.5 py-1 text-[11px] font-bold rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
            🚀 Publicado no YouTube
          </span>
        );
      default:
        return null;
    }
  };

  // Encontrar o canal atualmente selecionado no form de Nova Pauta
  const canalSelecionadoAtual = useMemo(() => {
    return condominos.find((c) => c.id === formCondominoId);
  }, [condominos, formCondominoId]);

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
      <header className="border-b border-[#2D3142] bg-[#111622]/80 backdrop-blur sticky top-0 z-30 px-4 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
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
              <span className="text-xl">🎬</span>
              <h1 className="font-bold text-base sm:text-lg tracking-wide text-white flex items-center gap-2">
                Gestão de Editores & Pautas
                <span className="text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 rounded bg-[#E2B042]/10 text-[#E2B042] border border-[#E2B042]/20">
                  Rota 2
                </span>
              </h1>
            </div>
            <p className="text-xs text-gray-400 hidden sm:block">
              Controle centralizado da esteira audiovisual, validação de cortes e pagamentos (sem login para o prestador)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <ThemeToggle />
          <button
            onClick={() => {
              setFormTitulo("");
              setFormPrazo("");
              setFormInstrucoes("");
              // Se tiver condômino selecionado com drive, já preenche
              if (canalSelecionadoAtual?.drive_folder_url) {
                setFormDriveUrl(canalSelecionadoAtual.drive_folder_url);
              }
              setIsNewDemandaModalOpen(true);
            }}
            className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#E2B042] to-[#F6E05E] hover:from-[#D69E2E] hover:to-[#ECC94B] text-black shadow-[0_0_15px_rgba(226,176,66,0.3)] transition-all cursor-pointer flex items-center gap-2"
          >
            <span>+</span>
            <span>Nova Pauta / Vídeo</span>
          </button>
        </div>
      </header>

      {/* Navegação de Abas */}
      <div className="border-b border-[#2D3142] bg-[#0E121B] px-4 sm:px-8 flex items-center justify-between overflow-x-auto">
        <nav className="flex space-x-1 sm:space-x-4 py-2">
          <button
            onClick={() => setActiveTab("demandas")}
            className={`px-4 py-2 rounded-lg text-xs font-bold tracking-wider uppercase transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "demandas"
                ? "bg-[#1A1D29] text-[#E2B042] border border-[#E2B042]/40 shadow-sm"
                : "text-gray-400 hover:text-white hover:bg-[#141824]"
            }`}
          >
            <span>📦</span>
            <span>Esteira de Demandas</span>
            <span className="ml-1 text-[10px] bg-[#111622] px-2 py-0.5 rounded-full text-gray-300">
              {demandas.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("pastas_drive")}
            className={`px-4 py-2 rounded-lg text-xs font-bold tracking-wider uppercase transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "pastas_drive"
                ? "bg-[#1A1D29] text-[#E2B042] border border-[#E2B042]/40 shadow-sm"
                : "text-gray-400 hover:text-white hover:bg-[#141824]"
            }`}
          >
            <span>📁</span>
            <span>Pastas do Drive dos Criadores</span>
            <span className="ml-1 text-[10px] bg-[#111622] px-2 py-0.5 rounded-full text-gray-300">
              {condominos.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("financeiro")}
            className={`px-4 py-2 rounded-lg text-xs font-bold tracking-wider uppercase transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "financeiro"
                ? "bg-[#1A1D29] text-[#E2B042] border border-[#E2B042]/40 shadow-sm"
                : "text-gray-400 hover:text-white hover:bg-[#141824]"
            }`}
          >
            <span>💰</span>
            <span>Financeiro & Extratos</span>
          </button>

          <button
            onClick={() => setActiveTab("editores")}
            className={`px-4 py-2 rounded-lg text-xs font-bold tracking-wider uppercase transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === "editores"
                ? "bg-[#1A1D29] text-[#E2B042] border border-[#E2B042]/40 shadow-sm"
                : "text-gray-400 hover:text-white hover:bg-[#141824]"
            }`}
          >
            <span>👥</span>
            <span>Cadastro de Editores</span>
            <span className="ml-1 text-[10px] bg-[#111622] px-2 py-0.5 rounded-full text-gray-300">
              {editores.length}
            </span>
          </button>
        </nav>

        {/* Competência Rápida */}
        <div className="flex items-center gap-2 py-2">
          <span className="text-[11px] text-gray-400 font-mono hidden md:inline">Competência:</span>
          <input
            type="month"
            value={mesCompetencia}
            onChange={(e) => setMesCompetencia(e.target.value)}
            className="bg-[#1A1D29] border border-[#2D3142] text-xs font-mono text-[#E2B042] px-3 py-1.5 rounded-lg focus:outline-none focus:border-[#E2B042]"
          />
        </div>
      </div>

      {/* Conteúdo Principal */}
      <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
        {/* ============================================================ */}
        {/* ABA 1: ESTEIRA DE DEMANDAS */}
        {/* ============================================================ */}
        {activeTab === "demandas" && (
          <div className="space-y-6">
            {/* Barra de Filtros e Busca */}
            <div className="bg-[#1A1D29] p-4 rounded-xl border border-[#2D3142] flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
                <div className="relative flex-1 min-w-[200px]">
                  <input
                    type="text"
                    placeholder="Buscar por pauta, canal ou editor..."
                    value={filtroBusca}
                    onChange={(e) => setFiltroBusca(e.target.value)}
                    className="w-full bg-[#111622] border border-[#2D3142] text-xs text-gray-200 placeholder-gray-500 rounded-lg pl-9 pr-3 py-2 focus:outline-none focus:border-[#E2B042]"
                  />
                  <span className="absolute left-3 top-2.5 text-xs text-gray-500">🔍</span>
                </div>

                <select
                  value={filtroEditorId}
                  onChange={(e) => setFiltroEditorId(e.target.value)}
                  className="bg-[#111622] border border-[#2D3142] text-xs text-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-[#E2B042]"
                >
                  <option value="">Todos os Editores</option>
                  {editores.map((ed) => (
                    <option key={ed.id} value={ed.id}>
                      {ed.nome}
                    </option>
                  ))}
                </select>

                <select
                  value={filtroStatus}
                  onChange={(e) => setFiltroStatus(e.target.value)}
                  className="bg-[#111622] border border-[#2D3142] text-xs text-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-[#E2B042]"
                >
                  <option value="">Todos os Status</option>
                  <option value="BRUTOS_DISPONIVEIS">Brutos Liberados</option>
                  <option value="EM_EDICAO">Em Edição</option>
                  <option value="AJUSTES_REVISAO">Ajustes / Revisão</option>
                  <option value="PRONTO_PUBLICACAO">Pronto p/ Publicação</option>
                  <option value="PUBLICADO">Publicado</option>
                </select>
              </div>

              <div className="text-xs text-gray-400">
                Mostrando <strong className="text-white">{demandasFiltradas.length}</strong> de{" "}
                <strong className="text-white">{demandas.length}</strong> demandas
              </div>
            </div>

            {/* Listagem de Demandas */}
            {loading ? (
              <div className="p-12 text-center text-gray-500">
                <div className="inline-block animate-spin text-2xl mb-2">⏳</div>
                <p className="text-sm">Carregando esteira de produção...</p>
              </div>
            ) : demandasFiltradas.length === 0 ? (
              <div className="p-12 text-center bg-[#1A1D29]/50 rounded-2xl border border-[#2D3142] space-y-3">
                <span className="text-4xl">🎬</span>
                <h3 className="text-base font-bold text-gray-200">Nenhuma demanda encontrada</h3>
                <p className="text-xs text-gray-400 max-w-md mx-auto">
                  Cadastre uma nova pauta para disponibilizar os brutos ao editor e disparar os avisos automáticos por E-mail e WhatsApp.
                </p>
                <button
                  onClick={() => setIsNewDemandaModalOpen(true)}
                  className="mt-2 px-4 py-2 bg-[#E2B042] text-black text-xs font-bold uppercase rounded-lg hover:bg-[#d69e2e] transition-all cursor-pointer"
                >
                  + Cadastrar Primeira Pauta
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {demandasFiltradas.map((demanda) => (
                  <div
                    key={demanda.id}
                    className="bg-[#1A1D29] border border-[#2D3142] hover:border-[#E2B042]/30 rounded-xl p-5 transition-all shadow-md space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      {/* Título e Canal */}
                      <div className="space-y-1.5 flex-1 min-w-[280px]">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold uppercase tracking-wider text-[#E2B042] bg-[#E2B042]/10 px-2.5 py-0.5 rounded border border-[#E2B042]/20">
                            {demanda.condomino?.nome_comercial || "Canal Parceiro"}
                          </span>
                          {renderStatusBadge(demanda.status)}
                          {demanda.notificacao_email_enviada && (
                            <span
                              title="E-mail de notificação enviado ao editor"
                              className="text-[11px] text-gray-400 flex items-center gap-1 bg-[#111622] px-2 py-0.5 rounded"
                            >
                              ✉️ E-mail enviado
                            </span>
                          )}
                        </div>
                        <h2 className="text-base font-bold text-white tracking-wide">
                          {demanda.titulo}
                        </h2>
                        {demanda.instrucoes && (
                          <p className="text-xs text-gray-400 italic">
                            &ldquo;{demanda.instrucoes}&rdquo;
                          </p>
                        )}
                      </div>

                      {/* Dados Financeiros e Editor */}
                      <div className="text-right space-y-1 shrink-0">
                        <div className="text-lg font-bold text-[#34D399] font-mono">
                          R$ {Number(demanda.valor || 80).toFixed(2).replace(".", ",")}
                        </div>
                        <div className="text-xs text-gray-300 font-medium">
                          Editor: <strong className="text-white">{demanda.editor?.nome || "Não atribuído"}</strong>
                        </div>
                        <div className="text-[11px] text-gray-400">
                          Prazo:{" "}
                          <span className="font-mono text-amber-300">
                            {demanda.prazo_estimado
                              ? demanda.prazo_estimado.split("-").reverse().join("/")
                              : "A combinar"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Barra de Ações Rápidas */}
                    <div className="pt-3 border-t border-[#2D3142] flex flex-wrap items-center justify-between gap-3">
                      {/* Checks Contratuais de Homologação */}
                      <div className="flex flex-wrap items-center gap-4 text-xs">
                        <label className="flex items-center gap-2 cursor-pointer select-none text-gray-300 hover:text-white">
                          <input
                            type="checkbox"
                            checked={demanda.check_transcricao}
                            onChange={(e) =>
                              handleUpdateChecks(
                                demanda.id,
                                e.target.checked,
                                demanda.check_aprovado_criador
                              )
                            }
                            className="w-4 h-4 rounded text-[#E2B042] bg-[#111622] border-gray-600 focus:ring-0 cursor-pointer"
                          />
                          <span>1. Transcrição no Drive</span>
                        </label>

                        <label className="flex items-center gap-2 cursor-pointer select-none text-gray-300 hover:text-white">
                          <input
                            type="checkbox"
                            checked={demanda.check_aprovado_criador}
                            onChange={(e) =>
                              handleUpdateChecks(
                                demanda.id,
                                demanda.check_transcricao,
                                e.target.checked
                              )
                            }
                            className="w-4 h-4 rounded text-[#E2B042] bg-[#111622] border-gray-600 focus:ring-0 cursor-pointer"
                          />
                          <span>2. Corte Aprovado pelo Criador</span>
                        </label>
                      </div>

                      {/* Botões de Ação */}
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Botão WhatsApp 1-Clique */}
                        {demanda.editor?.telefone && (
                          <a
                            href={generateWhatsAppDemandaUrl(demanda)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#22C55E]/15 text-[#22C55E] hover:bg-[#22C55E]/25 border border-[#22C55E]/30 transition-all flex items-center gap-1.5"
                            title="Abrir WhatsApp com texto formatado pronto para enviar"
                          >
                            <span>💬</span>
                            <span>WhatsApp (1 Clique)</span>
                          </a>
                        )}

                        {/* Botão E-mail */}
                        <button
                          onClick={() => handleReenviarEmailDemanda(demanda)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-300 hover:text-white bg-[#111622] hover:bg-[#222736] border border-[#2D3142] transition-all cursor-pointer flex items-center gap-1.5"
                          title="Enviar ou reenviar notificação por e-mail"
                        >
                          <span>✉️</span>
                          <span>E-mail</span>
                        </button>

                        {/* Botão Pasta do Drive */}
                        <a
                          href={demanda.drive_folder_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#E2B042] hover:text-white bg-[#E2B042]/10 hover:bg-[#E2B042]/20 border border-[#E2B042]/30 transition-all flex items-center gap-1.5"
                        >
                          <span>📁</span>
                          <span>Abrir Drive</span>
                        </a>

                        {/* Status Select */}
                        <select
                          value={demanda.status}
                          onChange={(e) =>
                            handleChangeStatus(demanda.id, e.target.value as Demanda["status"])
                          }
                          className="bg-[#111622] border border-[#2D3142] text-xs text-gray-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#E2B042]"
                        >
                          <option value="BRUTOS_DISPONIVEIS">Brutos Liberados</option>
                          <option value="EM_EDICAO">Em Edição</option>
                          <option value="AJUSTES_REVISAO">Ajustes / Revisão</option>
                          <option value="PRONTO_PUBLICACAO">Pronto p/ Publicação</option>
                          <option value="PUBLICADO">Publicado</option>
                        </select>

                        {/* Excluir */}
                        <button
                          onClick={() => handleDeleteDemanda(demanda.id)}
                          className="p-1.5 text-gray-500 hover:text-red-400 rounded-lg hover:bg-red-500/10 transition-all"
                          title="Excluir pauta"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* ABA 2: PASTAS DO DRIVE DOS CRIADORES */}
        {/* ============================================================ */}
        {activeTab === "pastas_drive" && (
          <div className="space-y-6">
            <div className="bg-[#1A1D29] p-5 rounded-xl border border-[#2D3142] flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <span>📁</span>
                  <span>Diretórios Oficiais do Google Drive por Criador</span>
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Vincule a pasta raiz oficial do Google Drive de cada parceiro. Ao criar uma nova pauta para o canal, o link será preenchido automaticamente!
                </p>
              </div>
              <button
                onClick={fetchData}
                className="px-3 py-1.5 text-xs text-gray-300 hover:text-white bg-[#111622] hover:bg-[#222736] border border-[#2D3142] rounded-lg transition-all"
              >
                🔄 Atualizar Lista
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {condominos.map((c) => (
                <div
                  key={c.id}
                  className="bg-[#1A1D29] border border-[#2D3142] hover:border-[#E2B042]/30 p-4 rounded-xl space-y-3 transition-all"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-white text-sm">{c.nome_comercial}</h3>
                      <div className="text-[11px] text-gray-400">{c.email}</div>
                    </div>
                    {c.drive_folder_url ? (
                      <a
                        href={c.drive_folder_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 text-[11px] font-bold text-[#E2B042] bg-[#E2B042]/10 hover:bg-[#E2B042]/20 border border-[#E2B042]/30 rounded-lg flex items-center gap-1"
                      >
                        <span>📁</span>
                        <span>Testar Link</span>
                      </a>
                    ) : (
                      <span className="px-2 py-0.5 text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded">
                        Sem pasta cadastrada
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase font-bold text-gray-400 mb-1">
                      Link da Pasta do Google Drive:
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        placeholder="https://drive.google.com/drive/folders/..."
                        defaultValue={c.drive_folder_url || ""}
                        id={`input-drive-${c.id}`}
                        className="flex-1 bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg px-3 py-2 focus:outline-none focus:border-[#E2B042]"
                      />
                      <button
                        disabled={salvandoDriveCanalId === c.id}
                        onClick={() => {
                          const input = document.getElementById(`input-drive-${c.id}`) as HTMLInputElement;
                          if (input) {
                            handleUpdateCanalDriveUrl(c.id, input.value);
                          }
                        }}
                        className="px-3 py-2 bg-[#E2B042] text-black text-xs font-bold rounded-lg hover:bg-[#d69e2e] transition-all cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {salvandoDriveCanalId === c.id ? "Salvando..." : "Salvar"}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* ABA 3: FINANCEIRO & EXTRATOS */}
        {/* ============================================================ */}
        {activeTab === "financeiro" && (
          <div className="space-y-6">
            {/* Seletor de Editor e Competência */}
            <div className="bg-[#1A1D29] p-5 rounded-xl border border-[#2D3142] flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-gray-400 mb-1">
                    Selecionar Editor:
                  </label>
                  <select
                    value={selectedEditorFinanceiro}
                    onChange={(e) => setSelectedEditorFinanceiro(e.target.value)}
                    className="bg-[#111622] border border-[#2D3142] text-sm text-white font-medium rounded-lg px-3 py-2 focus:outline-none focus:border-[#E2B042]"
                  >
                    {editores.map((ed) => (
                      <option key={ed.id} value={ed.id}>
                        {ed.nome} ({ed.email})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-gray-400 mb-1">
                    Competência (Mês/Ano):
                  </label>
                  <input
                    type="month"
                    value={mesCompetencia}
                    onChange={(e) => setMesCompetencia(e.target.value)}
                    className="bg-[#111622] border border-[#2D3142] text-sm text-[#E2B042] font-mono rounded-lg px-3 py-2 focus:outline-none focus:border-[#E2B042]"
                  />
                </div>
              </div>

              {/* Botões de Ação do Fechamento */}
              {fechamentoData && (
                <div className="flex flex-wrap items-center gap-2">
                  {fechamentoData.editor.telefone && (
                    <a
                      href={generateWhatsAppExtratoUrl(fechamentoData)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-[#22C55E]/20 text-[#22C55E] hover:bg-[#22C55E]/30 border border-[#22C55E]/40 transition-all flex items-center gap-2"
                    >
                      <span>💬</span>
                      <span>Enviar Extrato no WhatsApp</span>
                    </a>
                  )}

                  <button
                    disabled={enviandoExtratoEmail}
                    onClick={handleEnviarExtratoEmail}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-[#111622] text-[#E2B042] hover:bg-[#1A1D29] border border-[#E2B042]/40 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <span>✉️</span>
                    <span>{enviandoExtratoEmail ? "Disparando..." : "Enviar por E-mail"}</span>
                  </button>

                  <button
                    onClick={() => {
                      setLiquidadoSucesso(false);
                      setIsLiquidarModalOpen(true);
                    }}
                    className={`px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 ${
                      fechamentoData.fechamento.status_pagamento === "PAGO"
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : "bg-gradient-to-r from-[#E2B042] to-[#F6E05E] text-black shadow-[0_0_15px_rgba(226,176,66,0.2)]"
                    }`}
                  >
                    <span>{fechamentoData.fechamento.status_pagamento === "PAGO" ? "✓" : "💳"}</span>
                    <span>
                      {fechamentoData.fechamento.status_pagamento === "PAGO"
                        ? "Liquidado (Pago)"
                        : "Liquidar Pagamento PIX"}
                    </span>
                  </button>

                  <button
                    onClick={() => handleShareWhatsAppSocios(fechamentoData)}
                    title="Compartilhar aviso com os sócios no WhatsApp"
                    className="px-3.5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30 border border-emerald-500/40 transition-all flex items-center gap-2 cursor-pointer shadow-sm"
                  >
                    <span>📱</span>
                    <span>WhatsApp Sócios</span>
                  </button>

                  <button
                    onClick={() => handleCopyWhatsAppSocios(fechamentoData)}
                    title="Copiar resumo executivo para colar no WhatsApp"
                    className="px-3.5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-[#111622] text-gray-300 hover:text-white hover:bg-[#1A1D29] border border-[#2D3142] transition-all flex items-center gap-2 cursor-pointer"
                  >
                    <span>📋</span>
                    <span>Copiar Resumo</span>
                  </button>
                </div>
              )}
            </div>

            {/* Cards Indicadores */}
            {loadingFechamento ? (
              <div className="p-12 text-center text-gray-500">
                <div className="inline-block animate-spin text-2xl mb-2">⏳</div>
                <p className="text-sm">Calculando extrato financeiro...</p>
              </div>
            ) : fechamentoData ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-[#1A1D29] border border-[#2D3142] p-5 rounded-xl space-y-1">
                    <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                      Vídeos Homologados
                    </span>
                    <div className="text-2xl font-extrabold text-white">
                      {fechamentoData.qtd_videos}
                    </div>
                    <span className="text-[11px] text-gray-400">Peças com 2 checks cumpridos</span>
                  </div>

                  <div className="bg-[#1A1D29] border border-[#2D3142] p-5 rounded-xl space-y-1">
                    <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                      Valor Unitário Acordado
                    </span>
                    <div className="text-2xl font-extrabold text-[#E2B042] font-mono">
                      R$ {Number(fechamentoData.editor.valor_padrao || 80).toFixed(2).replace(".", ",")}
                    </div>
                    <span className="text-[11px] text-gray-400">Padrão contratual por corte</span>
                  </div>

                  <div className="bg-[#1A1D29] border border-[#2D3142] p-5 rounded-xl space-y-1">
                    <span className="text-[11px] font-bold text-[#34D399] uppercase tracking-wider">
                      Total a Pagar ao Editor
                    </span>
                    <div className="text-3xl font-extrabold text-[#34D399] font-mono">
                      R$ {fechamentoData.valor_total.toFixed(2).replace(".", ",")}
                    </div>
                    <span className="text-[11px] text-gray-400">Competência {mesCompetencia}</span>
                  </div>

                  <div className="bg-[#1A1D29] border border-[#2D3142] p-5 rounded-xl space-y-1">
                    <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                      Status da Liquidação
                    </span>
                    <div className="pt-1">
                      {fechamentoData.fechamento.status_pagamento === "PAGO" ? (
                        <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          ✓ PAGO
                        </span>
                      ) : (
                        <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                          ⏳ PENDENTE
                        </span>
                      )}
                    </div>
                    {fechamentoData.fechamento.pago_em && (
                      <span className="text-[11px] text-gray-400 block pt-1">
                        Pago em: {new Date(fechamentoData.fechamento.pago_em).toLocaleDateString("pt-BR")}
                      </span>
                    )}
                    {fechamentoData.fechamento.status_pagamento === "PAGO" && (
                      <span className="text-[10px] text-emerald-400 font-medium block pt-0.5">
                        💳 Lançado no Financeiro
                      </span>
                    )}
                  </div>
                </div>

                {/* Box com Dados de Pagamento PIX */}
                <div className="bg-[#111622] border border-[#2D3142] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs text-[#E2B042] uppercase font-bold tracking-wider">
                      Dados Cadastrados para Transferência PIX:
                    </div>
                    <div className="text-sm font-semibold text-white">
                      Favorecido: {fechamentoData.editor.nome}
                    </div>
                    <div className="text-xs text-gray-300 font-mono">
                      Chave PIX: <strong className="text-white">{fechamentoData.editor.chave_pix || "Não informada"}</strong>
                    </div>
                  </div>

                  {fechamentoData.fechamento.extrato_enviado_em && (
                    <div className="text-right text-xs text-gray-400">
                      Último extrato por e-mail enviado em:{" "}
                      <span className="text-gray-300 font-mono">
                        {new Date(fechamentoData.fechamento.extrato_enviado_em).toLocaleString("pt-BR")}
                      </span>
                    </div>
                  )}
                </div>

                {/* Tabela de Vídeos Concluídos no Mês */}
                <div className="bg-[#1A1D29] border border-[#2D3142] rounded-xl overflow-hidden">
                  <div className="p-4 border-b border-[#2D3142] flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                      Detalhamento das Peças Homologadas na Competência ({fechamentoData.videos.length})
                    </h3>
                  </div>

                  {fechamentoData.videos.length === 0 ? (
                    <div className="p-8 text-center text-gray-500 text-xs">
                      Nenhum vídeo concluído ou com os 2 checks aprovados nesta competência.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#111622] text-gray-400 font-semibold uppercase tracking-wider border-b border-[#2D3142]">
                          <tr>
                            <th className="p-3.5">#</th>
                            <th className="p-3.5">Título da Pauta / Vídeo</th>
                            <th className="p-3.5">Canal Atendido</th>
                            <th className="p-3.5">Data de Homologação</th>
                            <th className="p-3.5 text-right">Valor Unitário</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#2D3142]">
                          {fechamentoData.videos.map((v, idx) => (
                            <tr key={v.id} className="hover:bg-[#111622]/50 transition-all">
                              <td className="p-3.5 text-gray-500 font-mono">{idx + 1}</td>
                              <td className="p-3.5 font-bold text-white">{v.titulo}</td>
                              <td className="p-3.5 text-[#E2B042] font-semibold">{v.canal}</td>
                              <td className="p-3.5 text-gray-400 font-mono">
                                {new Date(v.concluido_em).toLocaleDateString("pt-BR")}
                              </td>
                              <td className="p-3.5 text-right font-mono font-bold text-[#34D399]">
                                R$ {v.valor.toFixed(2).replace(".", ",")}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-[#111622] border-t-2 border-[#2D3142] font-bold">
                          <tr>
                            <td colSpan={4} className="p-3.5 text-right uppercase text-gray-300">
                              Total Consolidado a Pagar:
                            </td>
                            <td className="p-3.5 text-right text-base font-mono text-[#34D399]">
                              R$ {fechamentoData.valor_total.toFixed(2).replace(".", ",")}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* ============================================================ */}
        {/* ABA 4: CADASTRO DE EDITORES */}
        {/* ============================================================ */}
        {activeTab === "editores" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white">Prestadores de Edição Cadastrados</h2>
                <p className="text-xs text-gray-400">
                  Gerencie os editores autônomos, seus canais habituais, dados PIX e valor padrão por corte.
                </p>
              </div>
              <button
                onClick={() => {
                  setEditingEditor(null);
                  setFormEditorNome("");
                  setFormEditorEmail("");
                  setFormEditorTelefone("");
                  setFormEditorPix("");
                  setFormEditorValor(80);
                  setFormEditorStatus("ativo");
                  setFormEditorObs("");
                  setIsEditorModalOpen(true);
                }}
                className="px-4 py-2 bg-[#E2B042] text-black text-xs font-bold uppercase rounded-xl hover:bg-[#d69e2e] transition-all cursor-pointer shadow-md flex items-center gap-1.5"
              >
                <span>+</span>
                <span>Adicionar Editor</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {editores.map((ed) => (
                <div
                  key={ed.id}
                  className="bg-[#1A1D29] border border-[#2D3142] rounded-xl p-5 space-y-4 hover:border-[#E2B042]/40 transition-all shadow-md"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <h3 className="font-bold text-white text-base">{ed.nome}</h3>
                      <div className="text-xs text-gray-400 flex items-center gap-1">
                        <span>✉️</span>
                        <span>{ed.email}</span>
                      </div>
                      {ed.telefone && (
                        <div className="text-xs text-gray-400 flex items-center gap-1">
                          <span>📱</span>
                          <span>{ed.telefone}</span>
                        </div>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded ${
                        ed.status === "ativo"
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                          : "bg-red-500/10 text-red-400 border border-red-500/20"
                      }`}
                    >
                      {ed.status}
                    </span>
                  </div>

                  <div className="bg-[#111622] rounded-lg p-3 space-y-1 text-xs">
                    <div className="flex justify-between text-gray-400">
                      <span>Valor Padrão / Corte:</span>
                      <strong className="text-[#34D399] font-mono">
                        R$ {Number(ed.valor_padrao || 80).toFixed(2).replace(".", ",")}
                      </strong>
                    </div>
                    <div className="flex justify-between text-gray-400">
                      <span>Chave PIX:</span>
                      <strong className="text-white font-mono truncate max-w-[150px]">
                        {ed.chave_pix || "Não informada"}
                      </strong>
                    </div>
                  </div>

                  {ed.observacoes && (
                    <p className="text-xs text-gray-400 italic">&ldquo;{ed.observacoes}&rdquo;</p>
                  )}

                  <div className="pt-2 border-t border-[#2D3142] flex items-center justify-between">
                    {ed.telefone ? (
                      <a
                        href={`https://wa.me/${formatPhoneForWa(ed.telefone)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-[#22C55E] hover:underline flex items-center gap-1"
                      >
                        <span>💬</span>
                        <span>Abrir WhatsApp</span>
                      </a>
                    ) : (
                      <span className="text-xs text-gray-500">Sem telefone</span>
                    )}

                    <button
                      onClick={() => {
                        setEditingEditor(ed);
                        setFormEditorNome(ed.nome);
                        setFormEditorEmail(ed.email);
                        setFormEditorTelefone(ed.telefone || "");
                        setFormEditorPix(ed.chave_pix || "");
                        setFormEditorValor(ed.valor_padrao || 80);
                        setFormEditorStatus(ed.status);
                        setFormEditorObs(ed.observacoes || "");
                        setIsEditorModalOpen(true);
                      }}
                      className="px-3 py-1.5 bg-[#111622] hover:bg-[#222736] border border-[#2D3142] text-xs font-semibold text-gray-300 hover:text-white rounded-lg transition-all"
                    >
                      Editar Dados
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* ============================================================ */}
      {/* MODAL: NOVA DEMANDA / PAUTA */}
      {/* ============================================================ */}
      {isNewDemandaModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#1A1D29] border border-[#2D3142] rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between border-b border-[#2D3142] pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>🎬</span>
                <span>Liberar Nova Pauta para Edição</span>
              </h3>
              <button
                onClick={() => setIsNewDemandaModalOpen(false)}
                className="text-gray-400 hover:text-white text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveDemanda} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                    Criador / Canal Parceiro *
                  </label>
                  <select
                    value={formCondominoId}
                    onChange={(e) => handleSelectCondomino(e.target.value)}
                    className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                  >
                    {condominos.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome_comercial} {c.drive_folder_url ? "✓ (Drive Sincronizado)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                    Editor Responsável *
                  </label>
                  <select
                    value={formEditorId}
                    onChange={(e) => setFormEditorId(e.target.value)}
                    className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                  >
                    {editores.map((ed) => (
                      <option key={ed.id} value={ed.id}>
                        {ed.nome} ({ed.email})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                  Título Provisório / Identificação da Pauta *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Pauta 14 - Como Superar o Medo do Futuro"
                  value={formTitulo}
                  onChange={(e) => setFormTitulo(e.target.value)}
                  className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-gray-400 uppercase font-bold text-[10px]">
                    Link da Pasta no Google Drive (Brutos & Decupagem) *
                  </label>
                  {canalSelecionadoAtual?.drive_folder_url && (
                    <span className="text-[10px] text-[#34D399] font-medium">
                      ✓ Pasta oficial do canal sincronizada
                    </span>
                  )}
                </div>
                <input
                  type="url"
                  required
                  placeholder="https://drive.google.com/drive/folders/..."
                  value={formDriveUrl}
                  onChange={(e) => setFormDriveUrl(e.target.value)}
                  className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                />
                <label className="flex items-center gap-2 mt-1.5 cursor-pointer text-gray-400 hover:text-gray-300">
                  <input
                    type="checkbox"
                    checked={formSalvarDrivePadrao}
                    onChange={(e) => setFormSalvarDrivePadrao(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-[#E2B042] bg-[#111622] border-gray-600 focus:ring-0 cursor-pointer"
                  />
                  <span className="text-[11px]">
                    Definir / atualizar como a pasta oficial de brutos deste canal no Drive
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                    Prazo Limite de Entrega
                  </label>
                  <input
                    type="date"
                    value={formPrazo}
                    onChange={(e) => setFormPrazo(e.target.value)}
                    className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                  />
                </div>

                <div>
                  <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                    Valor Unitário (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formValor}
                    onChange={(e) => setFormValor(Number(e.target.value))}
                    className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                  Orientações Específicas / Observações para o Editor
                </label>
                <textarea
                  rows={2}
                  placeholder="Ex: Dar ênfase no gancho dos primeiros 15 segundos, vinheta padrão Cosmo 2..."
                  value={formInstrucoes}
                  onChange={(e) => setFormInstrucoes(e.target.value)}
                  className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                />
              </div>

              <div className="bg-[#111622] p-3 rounded-lg border border-[#2D3142]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formDispararEmail}
                    onChange={(e) => setFormDispararEmail(e.target.checked)}
                    className="w-4 h-4 text-[#E2B042] rounded bg-[#0B0E14] border-gray-600 focus:ring-0 cursor-pointer"
                  />
                  <span className="text-gray-200 text-xs font-medium">
                    ✉️ Disparar e-mail de notificação oficial imediatamente ao editor
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewDemandaModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-400 hover:text-white transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoDemanda}
                  className="px-5 py-2.5 bg-[#E2B042] text-black font-bold uppercase rounded-xl hover:bg-[#d69e2e] transition-all cursor-pointer shadow-md disabled:opacity-50"
                >
                  {salvandoDemanda ? "Salvando..." : "Liberar Pauta & Salvar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* POPUP SUCESSO: BOTÃO DIRETO WHATSAPP 1-CLIQUE */}
      {/* ============================================================ */}
      {demandaCriadaSucesso && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#1A1D29] border border-[#22C55E]/50 rounded-2xl max-w-md w-full p-6 text-center space-y-4 shadow-2xl animate-scale-up">
            <div className="w-12 h-12 bg-[#22C55E]/20 text-[#22C55E] rounded-full flex items-center justify-center text-2xl mx-auto border border-[#22C55E]/40">
              ✓
            </div>
            <h3 className="text-base font-bold text-white">Pauta Liberada com Sucesso!</h3>
            <p className="text-xs text-gray-300">
              O vídeo <strong>&ldquo;{demandaCriadaSucesso.titulo}&rdquo;</strong> já está na esteira de produção.
              {demandaCriadaSucesso.notificacao_email_enviada && " O e-mail de notificação foi disparado."}
            </p>

            {demandaCriadaSucesso.editor?.telefone && (
              <a
                href={generateWhatsAppDemandaUrl(demandaCriadaSucesso)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setDemandaCriadaSucesso(null)}
                className="w-full py-3 px-4 bg-[#22C55E] hover:bg-[#16a34a] text-black font-extrabold text-xs uppercase tracking-wider rounded-xl transition-all shadow-[0_0_15px_rgba(34,197,94,0.3)] flex items-center justify-center gap-2"
              >
                <span>💬</span>
                <span>Disparar Mensagem no WhatsApp (1 Clique)</span>
              </a>
            )}

            <button
              onClick={() => setDemandaCriadaSucesso(null)}
              className="w-full py-2 text-xs text-gray-400 hover:text-white transition-all"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: CADASTRO / EDIÇÃO DE EDITOR */}
      {/* ============================================================ */}
      {isEditorModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#1A1D29] border border-[#2D3142] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#2D3142] pb-3">
              <h3 className="text-base font-bold text-white">
                {editingEditor ? "Editar Dados do Editor" : "Cadastrar Novo Editor"}
              </h3>
              <button
                onClick={() => setIsEditorModalOpen(false)}
                className="text-gray-400 hover:text-white text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditor} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Cleiton Alberto de Souza Cruz"
                  value={formEditorNome}
                  onChange={(e) => setFormEditorNome(e.target.value)}
                  className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                />
              </div>

              <div>
                <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                  E-mail para Notificações *
                </label>
                <input
                  type="email"
                  required
                  placeholder="exemplo@gmail.com"
                  value={formEditorEmail}
                  onChange={(e) => setFormEditorEmail(e.target.value)}
                  className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                    WhatsApp (com DDD)
                  </label>
                  <input
                    type="text"
                    placeholder="11999999999"
                    value={formEditorTelefone}
                    onChange={(e) => setFormEditorTelefone(e.target.value)}
                    className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                  />
                </div>

                <div>
                  <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                    Valor Padrão (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formEditorValor}
                    onChange={(e) => setFormEditorValor(Number(e.target.value))}
                    className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                  Chave PIX para Liquidação
                </label>
                <input
                  type="text"
                  placeholder="CPF, E-mail ou Telefone"
                  value={formEditorPix}
                  onChange={(e) => setFormEditorPix(e.target.value)}
                  className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                />
              </div>

              <div>
                <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                  Status
                </label>
                <select
                  value={formEditorStatus}
                  onChange={(e) => setFormEditorStatus(e.target.value as "ativo" | "inativo")}
                  className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                >
                  <option value="ativo">Ativo</option>
                  <option value="inativo">Inativo</option>
                </select>
              </div>

              <div>
                <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  placeholder="Ex: Especialista em cortes dinâmicos..."
                  value={formEditorObs}
                  onChange={(e) => setFormEditorObs(e.target.value)}
                  className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditorModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-400 hover:text-white transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoEditor}
                  className="px-5 py-2.5 bg-[#E2B042] text-black font-bold uppercase rounded-xl hover:bg-[#d69e2e] transition-all cursor-pointer shadow-md disabled:opacity-50"
                >
                  {salvandoEditor ? "Salvando..." : "Salvar Editor"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: LIQUIDAR PAGAMENTO PIX */}
      {/* ============================================================ */}
      {isLiquidarModalOpen && fechamentoData && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#1A1D29] border border-[#2D3142] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#2D3142] pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>💳</span>
                <span>{liquidadoSucesso ? "Liquidação Concluída" : "Liquidar Fechamento via PIX"}</span>
              </h3>
              <button
                onClick={() => {
                  setIsLiquidarModalOpen(false);
                  setLiquidadoSucesso(false);
                }}
                className="text-gray-400 hover:text-white text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {liquidadoSucesso ? (
              <div className="space-y-4 py-2">
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center text-2xl mx-auto border border-emerald-500/40">
                    ✓
                  </div>
                  <h4 className="text-base font-bold text-white">Pagamento Liquidado com Sucesso!</h4>
                  <p className="text-xs text-gray-400 leading-relaxed">
                    A despesa foi lançada no <strong>Financeiro Geral</strong> e o e-mail informativo foi enviado aos <strong>Sócios</strong>.
                  </p>
                </div>

                <div className="bg-[#111622] p-4 rounded-xl space-y-3 border border-[#2D3142]">
                  <span className="text-[10px] font-bold text-[#E2B042] uppercase tracking-wider block">
                    Notificar Sócios no WhatsApp:
                  </span>
                  
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => handleShareWhatsAppSocios(fechamentoData)}
                      className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
                    >
                      <span>📱</span>
                      <span>Compartilhar no Grupo dos Sócios</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyWhatsAppSocios(fechamentoData)}
                      className="w-full py-2 px-4 bg-[#1A1D29] hover:bg-[#222736] text-gray-300 hover:text-white border border-[#2D3142] font-semibold rounded-xl text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>📋</span>
                      <span>Copiar Resumo para WhatsApp</span>
                    </button>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsLiquidarModalOpen(false);
                      setLiquidadoSucesso(false);
                    }}
                    className="px-5 py-2.5 bg-[#2D3142] hover:bg-[#3A3F55] text-white font-semibold text-xs rounded-xl transition-all cursor-pointer"
                  >
                    Concluir e Fechar
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="bg-[#111622] p-4 rounded-xl space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Favorecido:</span>
                    <strong className="text-white">{fechamentoData.editor.nome}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Chave PIX:</span>
                    <strong className="text-[#E2B042] font-mono">
                      {fechamentoData.editor.chave_pix || "Não informada"}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Total a Pagar:</span>
                    <strong className="text-[#34D399] font-mono text-sm">
                      R$ {fechamentoData.valor_total.toFixed(2).replace(".", ",")}
                    </strong>
                  </div>
                  <div className="pt-2 border-t border-[#2D3142]/60 text-[11px] text-gray-300">
                    ✨ Ao confirmar, uma despesa de <strong>R$ {fechamentoData.valor_total.toFixed(2).replace(".", ",")}</strong> (Design/Edição) será lançada automaticamente no <strong>Financeiro Geral</strong> e os sócios serão notificados por e-mail.
                  </div>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                      Link do Comprovante PIX / Recibo (Opcional)
                    </label>
                    <input
                      type="url"
                      placeholder="https://drive.google.com/comprovante.pdf"
                      value={liquidarComprovante}
                      onChange={(e) => setLiquidarComprovante(e.target.value)}
                      className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                    />
                  </div>

                  <div>
                    <label className="block text-gray-400 uppercase font-bold text-[10px] mb-1">
                      Observações da Transferência (Opcional)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Ex: Transferido via Banco Inter, autenticação..."
                      value={liquidarObs}
                      onChange={(e) => setLiquidarObs(e.target.value)}
                      className="w-full bg-[#111622] border border-[#2D3142] text-xs text-white rounded-lg p-2.5 focus:outline-none focus:border-[#E2B042]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsLiquidarModalOpen(false);
                      setLiquidadoSucesso(false);
                    }}
                    className="px-4 py-2 text-xs font-semibold text-gray-400 hover:text-white transition-all cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={liquidando}
                    onClick={handleLiquidarPagamento}
                    className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-bold uppercase rounded-xl transition-all cursor-pointer shadow-md disabled:opacity-50"
                  >
                    {liquidando ? "Confirmando..." : "Confirmar Pagamento PIX"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
