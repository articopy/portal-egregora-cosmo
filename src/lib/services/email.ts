import nodemailer from "nodemailer";
import { query } from "@/lib/db";

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || "").trim();
  const port = parseInt((process.env.SMTP_PORT || "465").trim(), 10);
  const user = (process.env.SMTP_USER || "").trim();
  const pass = process.env.SMTP_PASS || "";
  const rawFrom = (process.env.SMTP_FROM || "").trim();
  const from = rawFrom
    ? rawFrom.replace("EgrÃ©gora", "Egrégora")
    : `"Portal Egrégora" <${user}>`;
  return { host, port, user, pass, from };
}

function getAdminEmailsList(): string[] {
  return process.env.ADMIN_EMAILS
    ? process.env.ADMIN_EMAILS.split(",").map((e) => e.trim()).filter(Boolean)
    : [];
}

const adminEmails = getAdminEmailsList();

interface SendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
}

export async function sendEmail({ to, subject, html }: SendEmailParams) {
  const { host, port, user, pass, from } = getSmtpConfig();

  if (!host || !user || !pass) {
    const missingMsg = "[SMTP] Configurações de SMTP ausentes (SMTP_HOST, SMTP_USER ou SMTP_PASS). E-mail não enviado.";
    console.warn(missingMsg);
    throw new Error(missingMsg);
  }

  const secure = port === 465;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user,
      pass,
    },
    tls: {
      rejectUnauthorized: false,
    },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
  });

  try {
    const info = await transporter.sendMail({
      from,
      to,
      subject,
      html,
    });
    console.log(`[SMTP] E-mail enviado para ${Array.isArray(to) ? to.join(", ") : to}: ${info.messageId}`);
    return { ...info, success: true };
  } catch (error) {
    console.error("[SMTP] Erro ao enviar e-mail:", error);
    throw error;
  }
}

// Templates helper with "Mística Corporativa" look: dark mode, golden highlight (#E2B042), purple card (#1A1D29)
function getBaseTemplate(title: string, contentHtml: string): string {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <title>${title}</title>
        <style>
          body {
            background-color: #111622;
            color: #FFFFFF;
            font-family: 'Josefin Sans', 'Inter', Arial, sans-serif;
            margin: 0;
            padding: 20px;
          }
          .container {
            max-width: 600px;
            margin: 0 auto;
            background-color: #1A1D29;
            border: 1px solid #2D3142;
            border-radius: 12px;
            padding: 30px;
            box-shadow: 0 4px 15px rgba(0,0,0,0.5);
          }
          .header {
            text-align: center;
            border-bottom: 2px solid #E2B042;
            padding-bottom: 20px;
            margin-bottom: 20px;
          }
          .logo {
            font-size: 24px;
            font-weight: bold;
            color: #E2B042;
            text-transform: uppercase;
            letter-spacing: 2px;
          }
          .title {
            color: #E2B042;
            font-size: 20px;
            margin-top: 10px;
            text-align: center;
          }
          .content {
            line-height: 1.6;
            font-size: 15px;
            color: #ECE8F5;
          }
          .details-table {
            width: 100%;
            border-collapse: collapse;
            margin: 20px 0;
            background-color: #111622;
            border-radius: 8px;
            overflow: hidden;
          }
          .details-table th, .details-table td {
            padding: 12px;
            text-align: left;
            border-bottom: 1px solid #2D3142;
          }
          .details-table th {
            color: #E2B042;
            font-weight: 600;
            width: 35%;
            border-right: 1px solid #2D3142;
          }
          .badge {
            display: inline-block;
            padding: 4px 10px;
            border-radius: 20px;
            font-size: 12px;
            font-weight: bold;
            text-transform: uppercase;
          }
          .badge-pending {
            background-color: #D69E2E;
            color: #111622;
          }
          .badge-signed {
            background-color: #38A169;
            color: #FFFFFF;
          }
          .footer {
            margin-top: 30px;
            border-top: 1px solid #2D3142;
            padding-top: 20px;
            font-size: 12px;
            color: #718096;
            text-align: center;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <div class="logo">COSMO ALMA TV</div>
            <div class="title">${title}</div>
          </div>
          <div class="content">
            ${contentHtml}
          </div>
          <div class="footer">
            Este é um e-mail automático enviado pelo Portal Egrégora Cosmo Alma TV.
          </div>
        </div>
      </body>
    </html>
  `;
}

export async function sendCreatorRegisteredNotification(creator: any) {
  if (adminEmails.length === 0) {
    console.warn("[SMTP] Lista de ADMIN_EMAILS vazia. Notificação de cadastro não enviada.");
    return null;
  }

  const subject = `✨ Novo Criador Cadastrado: ${creator.nome_comercial}`;
  
  const contentHtml = `
    <p>Olá, administradores,</p>
    <p>Um novo criador de conteúdo acabou de se cadastrar no portal e a minuta do contrato foi gerada. Ele está aguardando a assinatura eletrônica para prosseguir.</p>
    
    <table class="details-table">
      <tr>
        <th>Nome Comercial</th>
        <td><strong>${creator.nome_comercial}</strong></td>
      </tr>
      <tr>
        <th>Nome Completo</th>
        <td>${creator.nome_completo}</td>
      </tr>
      <tr>
        <th>CNPJ / CPF</th>
        <td>${creator.cnpj_cpf}</td>
      </tr>
      <tr>
        <th>E-mail</th>
        <td>${creator.email}</td>
      </tr>
      <tr>
        <th>Telefone</th>
        <td>${creator.telefone}</td>
      </tr>
      <tr>
        <th>ID do YouTube</th>
        <td><code>${creator.youtube_id || "Não informado"}</code></td>
      </tr>
      <tr>
        <th>Chave PIX</th>
        <td><code>${creator.chave_pix || "Não informada"}</code></td>
      </tr>
      <tr>
        <th>Status Atual</th>
        <td><span class="badge badge-pending">Aguardando Assinatura</span></td>
      </tr>
    </table>
    
    <p>O link do documento para assinatura no Assinafy foi enviado para o e-mail do criador.</p>
  `;

  return sendEmail({
    to: adminEmails,
    subject,
    html: getBaseTemplate("Novo Onboarding Iniciado", contentHtml),
  });
}

export async function sendCreatorSignedNotification(creator: any) {
  if (adminEmails.length === 0) {
    console.warn("[SMTP] Lista de ADMIN_EMAILS vazia. Notificação de assinatura não enviada.");
    return null;
  }

  const subject = `✍️ Contrato Assinado por: ${creator.nome_comercial}`;

  const contentHtml = `
    <p>Olá, administradores,</p>
    <p>Excelente notícia! O criador de conteúdo assinou o contrato. O motor financeiro já realizou a integração com o Asaas, criando o cadastro do cliente e a assinatura da cota recorrente.</p>
    
    <table class="details-table">
      <tr>
        <th>Nome Comercial</th>
        <td><strong>${creator.nome_comercial}</strong></td>
      </tr>
      <tr>
        <th>Nome Completo</th>
        <td>${creator.nome_completo}</td>
      </tr>
      <tr>
        <th>E-mail</th>
        <td>${creator.email}</td>
      </tr>
      <tr>
        <th>ID do Cliente Asaas</th>
        <td><code>${creator.asaas_id || "Criado no Asaas"}</code></td>
      </tr>
      <tr>
        <th>Status Atual</th>
        <td><span class="badge badge-signed">Ativo - Pendente Pagamento</span></td>
      </tr>
    </table>
    
    <p>O criador agora aguarda a compensação do primeiro pagamento mensal para se tornar <strong>ATIVO ADIMPLENTE</strong>.</p>
  `;

  return sendEmail({
    to: adminEmails,
    subject,
    html: getBaseTemplate("Contrato Assinado & Integrado", contentHtml),
  });
}

export async function sendNewTrainingNotification({
  modulo,
  aulas = [],
  recipients
}: {
  modulo: any;
  aulas?: any[];
  recipients: string[];
}) {
  if (!recipients || recipients.length === 0) {
    console.warn("[SMTP] Lista de destinatários vazia. Notificação de treinamento não enviada.");
    return null;
  }

  const subject = `🎬 Novo Treinamento Disponível: ${modulo.icone || "✨"} ${modulo.titulo}`;

  const lessonsListHtml = aulas.length > 0
    ? `
      <div style="margin: 20px 0; background-color: #111622; border-radius: 8px; padding: 15px; border: 1px solid #2D3142;">
        <h4 style="color: #E2B042; margin-top: 0; margin-bottom: 10px; font-size: 14px; text-transform: uppercase;">Aulas Inclusas nesta Trilha:</h4>
        <ul style="margin: 0; padding-left: 20px; color: #ECE8F5; font-size: 14px;">
          ${aulas.map((a, i) => `
            <li style="margin-bottom: 6px;">
              <strong>Aula #${a.ordem || i + 1}:</strong> ${a.titulo} 
              <span style="color: #E2B042; font-size: 12px;">(${a.duracao_minutos || 0} min)</span>
            </li>
          `).join("")}
        </ul>
      </div>
    `
    : "";

  const contentHtml = `
    <p>Olá, Criador da Egrégora Cosmo Alma TV,</p>
    <p>Uma nova trilha de capacitação acabou de ser publicada na <strong>Academia do Criador</strong> com novas diretrizes, materiais e recomendações para o seu canal:</p>
    
    <div style="background: linear-gradient(135deg, rgba(226,176,66,0.1) 0%, rgba(138,43,226,0.1) 100%); border: 1px solid #E2B042; border-radius: 10px; padding: 20px; margin: 20px 0; text-align: center;">
      <div style="font-size: 32px; margin-bottom: 5px;">${modulo.icone || "🎬"}</div>
      <h2 style="color: #FFFFFF; margin: 0 0 10px 0; font-size: 20px;">${modulo.titulo}</h2>
      <p style="color: #D1D5DB; margin: 0; font-size: 14px; line-height: 1.5;">${modulo.descricao || "Confira o conteúdo gravado e os materiais de apoio anexados."}</p>
      ${modulo.obrigatorio ? `
        <div style="margin-top: 12px;">
          <span style="background-color: #EF4444; color: #FFFFFF; padding: 4px 12px; border-radius: 20px; font-size: 11px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px;">
            ⚠️ Treinamento Obrigatório para Condôminos
          </span>
        </div>
      ` : ""}
    </div>

    ${lessonsListHtml}

    <p style="text-align: center; margin: 30px 0;">
      <a href="https://portal.cosmoalmatv.com.br/treinamentos" style="background-color: #E2B042; color: #0B0E14; padding: 14px 28px; text-decoration: none; border-radius: 30px; font-weight: bold; font-size: 15px; display: inline-block; box-shadow: 0 0 15px rgba(226,176,66,0.4);">
        ▶ Acessar Academia & Iniciar Treinamento
      </a>
    </p>

    <p style="font-size: 13px; color: #9CA3AF;">
      Ao assistir às aulas, lembre-se de clicar em <strong>"Marcar como Concluída"</strong> para registrar sua assiduidade e conformidade com o canal.
    </p>
  `;

  return sendEmail({
    to: recipients,
    subject,
    html: getBaseTemplate("Nova Capacitação Disponível", contentHtml),
  });
}

/**
 * Notificação disparada quando um criador envia uma dúvida/comentário no fórum da aula:
 * 1. Envia alerta para os administradores responderem
 * 2. Envia confirmação de recebimento para o criador
 */
export async function sendDoubtSubmittedNotification({
  creatorName,
  creatorEmail,
  aulaTitulo,
  moduloTitulo,
  duvidaTexto
}: {
  creatorName: string;
  creatorEmail?: string;
  aulaTitulo: string;
  moduloTitulo?: string;
  duvidaTexto: string;
}) {
  // 1. Notificar Administradores
  const adminSubject = `💬 Nova Dúvida no Treinamento: ${creatorName} em "${aulaTitulo}"`;
  const adminContentHtml = `
    <p>Olá, Administrador da Cosmo Alma TV,</p>
    <p>O criador <strong>${creatorName}</strong> (${creatorEmail || "E-mail não informado"}) acabou de enviar uma nova dúvida no fórum da Academia de Treinamentos:</p>

    <div style="background-color: #111622; border-left: 4px solid #E2B042; border-radius: 6px; padding: 15px 20px; margin: 20px 0;">
      <div style="font-size: 12px; color: #E2B042; text-transform: uppercase; font-weight: bold; margin-bottom: 5px;">
        ${moduloTitulo ? `Trilha: ${moduloTitulo} | ` : ""}Aula: ${aulaTitulo}
      </div>
      <div style="color: #ECE8F5; font-size: 15px; line-height: 1.6; font-style: italic; white-space: pre-line;">
        "${duvidaTexto}"
      </div>
    </div>

    <p style="text-align: center; margin: 25px 0;">
      <a href="https://portal.cosmoalmatv.com.br/treinamentos" style="background-color: #E2B042; color: #0B0E14; padding: 12px 24px; text-decoration: none; border-radius: 25px; font-weight: bold; font-size: 14px; display: inline-block;">
        ▶ Acessar Fórum & Responder
      </a>
    </p>
  `;

  if (adminEmails && adminEmails.length > 0) {
    try {
      await sendEmail({
        to: adminEmails,
        subject: adminSubject,
        html: getBaseTemplate("Nova Dúvida de Criador", adminContentHtml)
      });
    } catch (err) {
      console.error("[SMTP] Erro ao notificar admins sobre dúvida:", err);
    }
  }

  // 2. Notificar o próprio Criador (Confirmação de Envio)
  if (creatorEmail && creatorEmail.includes("@")) {
    const creatorSubject = `✓ Dúvida Registrada: ${aulaTitulo} | Cosmo Alma TV`;
    const creatorContentHtml = `
      <p>Olá, <strong>${creatorName}</strong>,</p>
      <p>Sua dúvida sobre a aula <strong>"${aulaTitulo}"</strong> foi registrada com sucesso pela equipe de gestão da Cosmo Alma TV!</p>

      <div style="background-color: #111622; border: 1px solid #2D3142; border-radius: 8px; padding: 15px; margin: 20px 0;">
        <div style="font-size: 12px; color: #E2B042; text-transform: uppercase; margin-bottom: 5px;">Sua Mensagem Enviada:</div>
        <div style="color: #ECE8F5; font-size: 14px; line-height: 1.5; font-style: italic; white-space: pre-line;">
          "${duvidaTexto}"
        </div>
      </div>

      <p style="color: #D1D5DB; font-size: 14px; line-height: 1.6;">
        Nossa equipe já foi notificada e responderá diretamente no fórum da aula. Assim que respondermos, você receberá um novo aviso com a resposta completa.
      </p>

      <p style="text-align: center; margin: 25px 0;">
        <a href="https://portal.cosmoalmatv.com.br/treinamentos" style="background-color: #E2B042; color: #0B0E14; padding: 12px 24px; text-decoration: none; border-radius: 25px; font-weight: bold; font-size: 14px; display: inline-block;">
          ▶ Acompanhar na Academia
        </a>
      </p>
    `;

    try {
      await sendEmail({
        to: creatorEmail,
        subject: creatorSubject,
        html: getBaseTemplate("Dúvida Registrada com Sucesso", creatorContentHtml)
      });
    } catch (err) {
      console.error("[SMTP] Erro ao enviar confirmação para o criador:", err);
    }
  }
}

/**
 * Notificação disparada quando um Administrador responde a uma dúvida no fórum:
 * Envia e-mail para o criador com a pergunta original e a resposta da administração
 */
export async function sendDoubtAnsweredNotification({
  creatorName,
  creatorEmail,
  aulaTitulo,
  moduloTitulo,
  duvidaTexto,
  respostaTexto,
  adminName
}: {
  creatorName: string;
  creatorEmail: string;
  aulaTitulo: string;
  moduloTitulo?: string;
  duvidaTexto?: string;
  respostaTexto: string;
  adminName?: string;
}) {
  if (!creatorEmail || !creatorEmail.includes("@")) {
    console.warn("[SMTP] E-mail do criador inválido. Notificação de resposta não enviada.");
    return null;
  }

  const subject = `✨ Sua Dúvida foi Respondida: "${aulaTitulo}" | Cosmo Alma TV`;

  const questionBlockHtml = duvidaTexto
    ? `
      <div style="background-color: #111622; border-left: 3px solid #718096; border-radius: 6px; padding: 12px 15px; margin: 15px 0;">
        <div style="font-size: 11px; color: #9CA3AF; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">Sua Pergunta:</div>
        <div style="color: #D1D5DB; font-size: 13px; line-height: 1.5; font-style: italic;">
          "${duvidaTexto}"
        </div>
      </div>
    `
    : "";

  const contentHtml = `
    <p>Olá, <strong>${creatorName}</strong>,</p>
    <p>A equipe de gestão da Cosmo Alma TV acabou de responder à sua dúvida na aula <strong>"${aulaTitulo}"</strong>:</p>

    ${questionBlockHtml}

    <div style="background: linear-gradient(135deg, rgba(226,176,66,0.15) 0%, rgba(138,43,226,0.15) 100%); border: 1px solid #E2B042; border-radius: 10px; padding: 20px; margin: 20px 0;">
      <div style="font-size: 12px; color: #E2B042; font-weight: bold; text-transform: uppercase; margin-bottom: 8px;">
        💬 Resposta da Administração (${adminName || "Equipe Cosmo Alma TV"}):
      </div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.6; white-space: pre-line;">
        ${respostaTexto}
      </div>
    </div>

    <p style="text-align: center; margin: 30px 0;">
      <a href="https://portal.cosmoalmatv.com.br/treinamentos" style="background-color: #E2B042; color: #0B0E14; padding: 14px 28px; text-decoration: none; border-radius: 30px; font-weight: bold; font-size: 15px; display: inline-block; box-shadow: 0 0 15px rgba(226,176,66,0.4);">
        ▶ Acessar Academia & Ver no Fórum
      </a>
    </p>

    <p style="font-size: 12px; color: #9CA3AF; text-align: center;">
      Se ainda tiver alguma dúvida adicional, você pode continuar a conversa respondendo diretamente no fórum da aula.
    </p>
  `;

  return sendEmail({
    to: creatorEmail,
    subject,
    html: getBaseTemplate("Resposta da Administração", contentHtml)
  });
}

/**
 * Notificação disparada automaticamente UMA ÚNICA VEZ quando o criador tem seu primeiro pagamento
 * compensado e se torna ATIVO_ADIMPLENTE.
 */
export async function sendCreatorWelcomeAndTrainingNotification({
  creator,
  mandatoryModules = []
}: {
  creator: any;
  mandatoryModules?: any[];
}) {
  const creatorEmail = creator.email?.trim();
  if (!creatorEmail || !creatorEmail.includes("@")) {
    console.warn("[SMTP] E-mail do criador inválido. Boas-vindas não enviadas.");
    return null;
  }

  const creatorName = creator.nome_comercial || creator.nome_completo || "Criador";
  const subject = `🌟 Bem-vindo(a) à Cosmo Alma TV! Inicie seu Treinamento Obrigatório`;

  const modulesHtml = mandatoryModules.length > 0
    ? `
      <div style="margin: 20px 0; background-color: #111622; border-radius: 8px; padding: 15px; border: 1px solid #2D3142;">
        <h4 style="color: #E2B042; margin-top: 0; margin-bottom: 10px; font-size: 13px; text-transform: uppercase;">Trilhas Obrigatórias de Onboarding:</h4>
        <ul style="margin: 0; padding-left: 20px; color: #ECE8F5; font-size: 14px;">
          ${mandatoryModules.map((m) => `
            <li style="margin-bottom: 8px;">
              <strong>${m.icone || "📜"} ${m.titulo}</strong>
              ${m.descricao ? `<div style="font-size: 12px; color: #9CA3AF; margin-top: 2px;">${m.descricao}</div>` : ""}
            </li>
          `).join("")}
        </ul>
      </div>
    `
    : "";

  const contentHtml = `
    <p>Olá, <strong>${creatorName}</strong>,</p>
    <p>É uma alegria imensa dar as boas-vindas oficiais a você na <strong>Egrégora Cosmo Alma TV</strong>!</p>
    
    <div style="background: linear-gradient(135deg, rgba(56,161,105,0.15) 0%, rgba(226,176,66,0.15) 100%); border: 1px solid #38A169; border-radius: 10px; padding: 20px; margin: 20px 0;">
      <div style="color: #38A169; font-weight: bold; font-size: 13px; text-transform: uppercase; margin-bottom: 5px;">
        ✓ Adesão & Pagamento Confirmados
      </div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.6;">
        Seu contrato e a primeira cota condominial foram processados com sucesso. Seu canal está agora no status <strong>ATIVO ADIMPLENTE</strong>.
      </div>
    </div>

    <h3 style="color: #E2B042; font-size: 16px; margin-top: 25px; margin-bottom: 10px;">
      🚀 Próximo Passo Obrigatório: Capacitação & Alinhamento
    </h3>
    <p style="color: #D1D5DB; font-size: 14px; line-height: 1.6;">
      Para garantir a conformidade técnica, o padrão editorial cósmico e a sua elegibilidade no rateio 70/30, você deve assistir às aulas obrigatórias na nossa <strong>Academia do Criador</strong>:
    </p>

    ${modulesHtml}

    <p style="text-align: center; margin: 30px 0;">
      <a href="https://portal.cosmoalmatv.com.br/treinamentos" style="background-color: #E2B042; color: #0B0E14; padding: 14px 30px; text-decoration: none; border-radius: 30px; font-weight: bold; font-size: 15px; display: inline-block; box-shadow: 0 0 20px rgba(226,176,66,0.4);">
        ▶ Acessar Academia & Iniciar Treinamentos
      </a>
    </p>

    <div style="background-color: #111622; border-left: 3px solid #E2B042; border-radius: 6px; padding: 12px 15px; margin: 20px 0;">
      <div style="font-size: 12px; color: #E2B042; font-weight: bold; margin-bottom: 3px;">📌 Lembrete Importante:</div>
      <div style="font-size: 13px; color: #D1D5DB; line-height: 1.5;">
        Conforme Cláusula Contratual, mantenha a frequência de 1 a 3 envios semanais e marque cada aula como <em>"Concluída"</em> no portal para validar sua assiduidade.
      </div>
    </div>

    <p style="font-size: 13px; color: #9CA3AF; text-align: center;">
      Se tiver qualquer dúvida durante as aulas, utilize o fórum integrado na própria plataforma para falar com a equipe de gestão.
    </p>
  `;

  return sendEmail({
    to: creatorEmail,
    subject,
    html: getBaseTemplate("Boas-Vindas à Cosmo Alma TV", contentHtml)
  });
}

/**
 * Notificação disparada individualmente pelo Administrador cobrando a conclusão
 * dos treinamentos pendentes de um criador específico.
 */
export async function sendIndividualTrainingReminderNotification({
  creator,
  pendingModules = [],
  adminName
}: {
  creator: any;
  pendingModules?: any[];
  adminName?: string;
}) {
  const creatorEmail = creator.email?.trim();
  if (!creatorEmail || !creatorEmail.includes("@")) {
    console.warn("[SMTP] E-mail do criador inválido. Lembrete não enviado.");
    return null;
  }

  const creatorName = creator.nome_comercial || creator.nome_completo || "Criador";
  const subject = `🔔 Lembrete de Treinamento Obrigatório: ${creatorName} | Cosmo Alma TV`;

  const pendingHtml = pendingModules.length > 0
    ? `
      <div style="margin: 20px 0; background-color: #111622; border-radius: 8px; padding: 15px; border: 1px solid #2D3142;">
        <h4 style="color: #E2B042; margin-top: 0; margin-bottom: 10px; font-size: 13px; text-transform: uppercase;">Módulos Obrigatórios Pendentes:</h4>
        <ul style="margin: 0; padding-left: 20px; color: #ECE8F5; font-size: 14px;">
          ${pendingModules.map((m) => `
            <li style="margin-bottom: 8px;">
              <strong>${m.icone || "📜"} ${m.titulo}</strong>
              ${m.descricao ? `<div style="font-size: 12px; color: #9CA3AF; margin-top: 2px;">${m.descricao}</div>` : ""}
            </li>
          `).join("")}
        </ul>
      </div>
    `
    : "";

  const contentHtml = `
    <p>Olá, <strong>${creatorName}</strong>,</p>
    <p>Este é um lembrete da equipe de gestão da <strong>Cosmo Alma TV</strong> referente à sua capacitação na Academia do Criador.</p>

    <div style="background: linear-gradient(135deg, rgba(239,68,68,0.1) 0%, rgba(226,176,66,0.1) 100%); border: 1px solid #EF4444; border-radius: 10px; padding: 18px; margin: 20px 0;">
      <div style="color: #EF4444; font-weight: bold; font-size: 12px; text-transform: uppercase; margin-bottom: 4px;">
        ⚠️ Treinamento Obrigatório Pendente de Conclusão
      </div>
      <div style="color: #ECE8F5; font-size: 14px; line-height: 1.6;">
        Identificamos que você ainda possui trilhas de capacitação obrigatórias não finalizadas no portal. A conformidade com os procedimentos e diretrizes técnicas é indispensável para a sua regularidade operacional.
      </div>
    </div>

    ${pendingHtml}

    <p style="text-align: center; margin: 30px 0;">
      <a href="https://portal.cosmoalmatv.com.br/treinamentos" style="background-color: #E2B042; color: #0B0E14; padding: 14px 30px; text-decoration: none; border-radius: 30px; font-weight: bold; font-size: 15px; display: inline-block; box-shadow: 0 0 20px rgba(226,176,66,0.4);">
        ▶ Acessar Academia & Concluir Aulas
      </a>
    </p>

    <p style="font-size: 12px; color: #9CA3AF; text-align: center;">
      Ao finalizar cada vídeo, lembre-se de clicar em <strong>"Marcar como Concluída"</strong> para atualizar seu índice de conformidade na plataforma.
      ${adminName ? `<br><span style="color: #D1D5DB;">Solicitado por: ${adminName}</span>` : ""}
    </p>
  `;

  return sendEmail({
    to: creatorEmail,
    subject,
    html: getBaseTemplate("Lembrete de Capacitação", contentHtml)
  });
}

/**
 * Notificação disparada quando o Administrador cadastra/libera uma nova pauta para o Editor
 */
export async function sendEditorNewDemandNotification({
  editorName,
  editorEmail,
  canalNome,
  tituloPauta,
  driveUrl,
  prazoFormatado,
  valorUnitario = 80,
  instrucoes
}: {
  editorName: string;
  editorEmail: string;
  canalNome: string;
  tituloPauta: string;
  driveUrl: string;
  prazoFormatado?: string;
  valorUnitario?: number;
  instrucoes?: string;
}) {
  if (!editorEmail || !editorEmail.includes("@")) {
    console.warn("[SMTP] E-mail do editor inválido. Notificação de demanda não enviada.");
    return null;
  }

  const subject = `🎬 [Portal Egrégora] Novo Material Disponível para Edição — ${canalNome}`;

  const contentHtml = `
    <p>Olá, <strong>${editorName}</strong>,</p>
    <p>Um novo material bruto foi disponibilizado pela gestão da <strong>Cosmo Alma TV</strong> para edição e pós-produção audiovisual:</p>

    <div style="background: linear-gradient(135deg, rgba(226,176,66,0.12) 0%, rgba(138,43,226,0.12) 100%); border: 1px solid #E2B042; border-radius: 10px; padding: 20px; margin: 20px 0;">
      <div style="font-size: 11px; color: #E2B042; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 5px;">
        Canal / Criador:
      </div>
      <h3 style="color: #FFFFFF; font-size: 18px; margin: 0 0 12px 0;">${canalNome}</h3>

      <div style="font-size: 11px; color: #E2B042; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 5px;">
        Pauta / Título Provisório:
      </div>
      <div style="color: #ECE8F5; font-size: 16px; font-weight: 600; margin-bottom: 12px;">
        ${tituloPauta}
      </div>

      <table style="width: 100%; border-collapse: collapse; margin-top: 10px;">
        <tr>
          <td style="color: #9CA3AF; font-size: 13px; padding: 4px 0;">Prazo de Entrega:</td>
          <td style="color: #FBBF24; font-size: 13px; font-weight: bold; padding: 4px 0; text-align: right;">${prazoFormatado || "A combinar"}</td>
        </tr>
        <tr>
          <td style="color: #9CA3AF; font-size: 13px; padding: 4px 0;">Valor da Peça:</td>
          <td style="color: #34D399; font-size: 13px; font-weight: bold; padding: 4px 0; text-align: right;">R$ ${valorUnitario.toFixed(2).replace(".", ",")}</td>
        </tr>
      </table>

      ${instrucoes ? `
        <div style="margin-top: 15px; padding-top: 12px; border-top: 1px solid #2D3142;">
          <div style="font-size: 11px; color: #E2B042; text-transform: uppercase; font-weight: bold; margin-bottom: 4px;">Orientações Específicas:</div>
          <div style="font-size: 13px; color: #D1D5DB; line-height: 1.5; white-space: pre-line;">${instrucoes}</div>
        </div>
      ` : ""}
    </div>

    <p style="text-align: center; margin: 25px 0;">
      <a href="${driveUrl}" target="_blank" style="background-color: #E2B042; color: #0B0E14; padding: 14px 28px; text-decoration: none; border-radius: 30px; font-weight: bold; font-size: 15px; display: inline-block; box-shadow: 0 0 15px rgba(226,176,66,0.4);">
        📁 Acessar Pasta no Google Drive
      </a>
    </p>

    <div style="background-color: #111622; border-left: 3px solid #E2B042; border-radius: 6px; padding: 12px 16px; margin: 20px 0;">
      <div style="font-size: 12px; color: #E2B042; font-weight: bold; margin-bottom: 4px;">📌 Procedimento Obrigatório para Homologação:</div>
      <ul style="margin: 0; padding-left: 18px; color: #D1D5DB; font-size: 13px; line-height: 1.6;">
        <li>Inserir o arquivo de <strong>transcrição do áudio</strong> na mesma pasta do Google Drive.</li>
        <li>Garantir que a versão final do corte foi <strong>revisada e aprovada pelo Criador</strong>.</li>
      </ul>
    </div>
  `;

  return sendEmail({
    to: editorEmail,
    subject,
    html: getBaseTemplate("Novo Material para Edição", contentHtml)
  });
}

/**
 * Notificação de Fechamento Mensal / Extrato de Produção do Editor
 */
export async function sendEditorMonthlyClosingNotification({
  editorName,
  editorEmail,
  chavePix,
  mesCompetencia,
  qtdVideos,
  valorTotal,
  videos = []
}: {
  editorName: string;
  editorEmail: string;
  chavePix?: string;
  mesCompetencia: string;
  qtdVideos: number;
  valorTotal: number;
  videos?: Array<{ titulo: string; canal: string; valor: number }>;
}) {
  if (!editorEmail || !editorEmail.includes("@")) {
    console.warn("[SMTP] E-mail do editor inválido. Extrato não enviado.");
    return null;
  }

  const subject = `💰 [Portal Egrégora] Extrato de Produção & Fechamento — Competência ${mesCompetencia}`;

  const videoListHtml = videos.length > 0 ? `
    <table class="details-table" style="margin-top: 15px;">
      <thead>
        <tr>
          <th style="color: #E2B042; width: 60%;">Vídeo / Canal</th>
          <th style="color: #E2B042; text-align: right; width: 40%;">Valor Unitário</th>
        </tr>
      </thead>
      <tbody>
        ${videos.map((v) => `
          <tr>
            <td style="color: #ECE8F5; font-size: 13px;">
              <strong>${v.titulo}</strong>
              <div style="color: #9CA3AF; font-size: 11px;">${v.canal}</div>
            </td>
            <td style="color: #34D399; font-size: 13px; font-weight: bold; text-align: right;">
              R$ ${v.valor.toFixed(2).replace(".", ",")}
            </td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  ` : "";

  const contentHtml = `
    <p>Olá, <strong>${editorName}</strong>,</p>
    <p>A gestão da <strong>Cosmo Alma TV</strong> consolidou o fechamento da sua produção audiovisual referente à competência <strong>${mesCompetencia}</strong>.</p>

    <div style="background: linear-gradient(135deg, rgba(56,161,105,0.15) 0%, rgba(226,176,66,0.15) 100%); border: 1px solid #38A169; border-radius: 10px; padding: 20px; margin: 20px 0;">
      <div style="color: #38A169; font-weight: bold; font-size: 12px; text-transform: uppercase; margin-bottom: 5px;">
        Fechamento Consolidado
      </div>
      <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px;">
        <span style="font-size: 14px; color: #ECE8F5;">Total de Peças Entregues:</span>
        <strong style="font-size: 18px; color: #FFFFFF;">${qtdVideos} vídeos</strong>
      </div>
      <div style="display: flex; justify-content: space-between; align-items: baseline; border-top: 1px solid #2D3142; padding-top: 10px;">
        <span style="font-size: 15px; color: #E2B042; font-weight: bold;">Total Líquido Apurado:</span>
        <strong style="font-size: 24px; color: #34D399;">R$ ${valorTotal.toFixed(2).replace(".", ",")}</strong>
      </div>
      ${chavePix ? `
        <div style="margin-top: 12px; padding: 8px 12px; background-color: #111622; border-radius: 6px; font-size: 12px; color: #9CA3AF;">
          Chave PIX para Liquidação: <strong style="color: #ECE8F5;">${chavePix}</strong>
        </div>
      ` : ""}
    </div>

    ${videoListHtml}

    <p style="font-size: 13px; color: #9CA3AF; margin-top: 25px; line-height: 1.5;">
      Por favor, confira a relação das peças acima. O pagamento será efetuado conforme os termos do seu contrato de prestação de serviços. Caso haja qualquer divergência, entre em contato imediatamente com a administração.
    </p>
  `;

  return sendEmail({
    to: editorEmail,
    subject,
    html: getBaseTemplate("Extrato Mensal de Edição", contentHtml)
  });
}

/**
 * Notificação Executiva aos Sócios: Pagamento de Editor Liquidado
 */
export async function sendSociosEditorPaymentNotification({
  editorName,
  chavePix,
  mesCompetencia,
  qtdVideos,
  valorTotal,
  comprovanteUrl,
  observacoes,
  dataPagamento,
  videos = [],
}: {
  editorName: string;
  chavePix?: string;
  mesCompetencia: string;
  qtdVideos: number;
  valorTotal: number;
  comprovanteUrl?: string;
  observacoes?: string;
  dataPagamento?: string;
  videos?: Array<{ titulo: string; canal: string; valor: number }>;
}) {
  // 1. Obter e-mails dos sócios cadastrados na tabela 'socios' (ativos e com notificar_email = true)
  let recipientEmails: string[] = [];
  try {
    const sociosDb = await query<{ email: string }>(
      `SELECT email FROM socios WHERE ativo = 1 AND notificar_email = 1`
    );

    if (sociosDb && sociosDb.length > 0) {
      recipientEmails = sociosDb.map((s) => s.email.trim()).filter(Boolean);
    }
  } catch (err) {
    console.error("[SMTP] Erro ao buscar lista de sócios na tabela:", err);
  }

  // Fallback para adminEmails se tabela não retornar dados
  if (recipientEmails.length === 0) {
    recipientEmails = adminEmails;
  }

  if (recipientEmails.length === 0) {
    console.warn("[SMTP] Nenhum sócio/administrador configurado para receber notificações.");
    return null;
  }

  const subject = `📢 [Financeiro] Pagamento Liquidado — Editor ${editorName} (${mesCompetencia})`;

  const dataFormatada = dataPagamento
    ? new Date(dataPagamento).toLocaleDateString("pt-BR")
    : new Date().toLocaleDateString("pt-BR");

  const videoListHtml = videos.length > 0 ? `
    <table class="details-table" style="margin-top: 15px; width: 100%; border-collapse: collapse;">
      <thead>
        <tr style="border-bottom: 1px solid #2D3142;">
          <th style="color: #E2B042; text-align: left; padding: 8px 4px; font-size: 12px; width: 65%;">Vídeo Homologado / Canal</th>
          <th style="color: #E2B042; text-align: right; padding: 8px 4px; font-size: 12px; width: 35%;">Valor</th>
        </tr>
      </thead>
      <tbody>
        ${videos.map((v) => `
          <tr style="border-bottom: 1px solid #1A1D29;">
            <td style="color: #ECE8F5; font-size: 12px; padding: 6px 4px;">
              <strong>${v.titulo}</strong>
              <div style="color: #9CA3AF; font-size: 11px;">${v.canal}</div>
            </td>
            <td style="color: #34D399; font-size: 12px; font-weight: bold; text-align: right; padding: 6px 4px;">
              R$ ${v.valor.toFixed(2).replace(".", ",")}
            </td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  ` : "";

  const contentHtml = `
    <p>Prezados Sócios,</p>
    <p>Informamos que o fechamento da produção do editor foi <strong>liquidado via PIX</strong> e automaticamente lançado como despesa no <strong>Financeiro Geral</strong> (categoria: <em>Design/Edição</em>):</p>

    <div style="background: linear-gradient(135deg, rgba(226,176,66,0.12) 0%, rgba(56,161,105,0.12) 100%); border: 1px solid #E2B042; border-radius: 10px; padding: 18px; margin: 18px 0;">
      <div style="color: #E2B042; font-weight: bold; font-size: 12px; text-transform: uppercase; margin-bottom: 10px; letter-spacing: 1px;">
        Resumo Executivo da Liquidação
      </div>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
        <tr>
          <td style="padding: 4px 0; color: #9CA3AF;">Favorecido:</td>
          <td style="padding: 4px 0; color: #FFFFFF; font-weight: bold; text-align: right;">${editorName}</td>
        </tr>
        <tr>
          <td style="padding: 4px 0; color: #9CA3AF;">Competência:</td>
          <td style="padding: 4px 0; color: #ECE8F5; text-align: right;">${mesCompetencia}</td>
        </tr>
        <tr>
          <td style="padding: 4px 0; color: #9CA3AF;">Peças Homologadas:</td>
          <td style="padding: 4px 0; color: #ECE8F5; text-align: right;">${qtdVideos} vídeos</td>
        </tr>
        <tr>
          <td style="padding: 4px 0; color: #9CA3AF;">Data do Pagamento:</td>
          <td style="padding: 4px 0; color: #ECE8F5; text-align: right;">${dataFormatada}</td>
        </tr>
        ${chavePix ? `
        <tr>
          <td style="padding: 4px 0; color: #9CA3AF;">Chave PIX:</td>
          <td style="padding: 4px 0; color: #E2B042; font-family: monospace; text-align: right;">${chavePix}</td>
        </tr>
        ` : ""}
        <tr style="border-top: 1px solid #2D3142;">
          <td style="padding: 10px 0 0 0; color: #34D399; font-size: 15px; font-weight: bold;">Total Liquidado:</td>
          <td style="padding: 10px 0 0 0; color: #34D399; font-size: 22px; font-weight: bold; text-align: right;">
            R$ ${valorTotal.toFixed(2).replace(".", ",")}
          </td>
        </tr>
      </table>

      ${comprovanteUrl ? `
        <div style="margin-top: 15px; text-align: center; border-top: 1px dashed #2D3142; padding-top: 12px;">
          <a href="${comprovanteUrl}" target="_blank" style="display: inline-block; background-color: #111622; border: 1px solid #E2B042; color: #E2B042; padding: 8px 16px; border-radius: 6px; font-size: 12px; font-weight: bold; text-decoration: none;">
            📎 Visualizar Comprovante PIX / Recibo
          </a>
        </div>
      ` : ""}

      ${observacoes ? `
        <div style="margin-top: 12px; padding: 10px; background-color: #111622; border-radius: 6px; font-size: 12px; color: #9CA3AF;">
          <strong style="color: #ECE8F5;">Observações:</strong> ${observacoes}
        </div>
      ` : ""}
    </div>

    ${videoListHtml}

    <p style="font-size: 11px; color: #9CA3AF; margin-top: 25px; line-height: 1.5; border-top: 1px solid #2D3142; padding-top: 15px;">
      ℹ️ <strong>Nota Informativa:</strong> Este comunicado é enviado automaticamente para conhecimento e controle financeiro dos sócios. Não requer aprovação.
    </p>
  `;

  return sendEmail({
    to: recipientEmails,
    subject,
    html: getBaseTemplate("Aviso de Pagamento Realizado — Editores", contentHtml),
  });
}

/**
 * Envia link mágico de acesso único (expira em 15 minutos) para login sem senha.
 */
export async function sendMagicLinkEmail({
  email,
  userName,
  magicLinkUrl,
}: {
  email: string;
  userName: string;
  magicLinkUrl: string;
}) {
  const subject = "🔑 Seu link de acesso seguro — Portal Egrégora (Cosmo Alma TV)";
  const contentHtml = `
    <p style="font-size: 15px; line-height: 1.6; color: #ECE8F5;">
      Olá, <strong>${userName}</strong>!
    </p>
    <p style="font-size: 14px; line-height: 1.6; color: #D1D5DB;">
      Recebemos uma solicitação de acesso ao <strong>Portal Egrégora</strong> com este e-mail.
      Clique no botão abaixo para entrar imediatamente (este link é pessoal, de uso único e expira em <strong>15 minutos</strong>):
    </p>
    <div style="text-align: center; margin: 28px 0;">
      <a href="${magicLinkUrl}" style="display: inline-block; background-color: #E2B042; color: #0B0E17; font-weight: bold; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-size: 14px; letter-spacing: 0.5px;">
        ✨ ENTRAR NO PORTAL EGRÉGORA
      </a>
    </div>
    <p style="font-size: 12px; color: #9CA3AF; line-height: 1.5;">
      Se você não solicitou este acesso, basta ignorar este e-mail — nenhuma alteração foi feita na sua conta.
    </p>
  `;

  return sendEmail({
    to: email,
    subject,
    html: getBaseTemplate("Acesso Seguro ao Portal Egrégora", contentHtml),
  });
}

export interface EditorialPautaNotificationItem {
  formato: string;
  semana: number;
  titulo: string;
  sinopse?: string | null;
  gancho_inicial?: string | null;
  referenced_video_title?: string | null;
  referenced_youtube_video_id?: string | null;
}

export function formatCompetenciaPtBr(competencia: string): string {
  const [y, m] = String(competencia || "").split("-");
  const months = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
  ];
  const idx = parseInt(m || "0", 10) - 1;
  if (idx >= 0 && idx < 12 && y) {
    return `${months[idx]} de ${y}`;
  }
  return competencia;
}

export function buildCreatorStudioAccessUrl(creatorEmail: string): string {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://portal.cosmoalmatv.com.br").replace(/\/+$/, "");
  const params = new URLSearchParams({
    mode: "creator",
    email: creatorEmail.trim().toLowerCase(),
    next: "/creator/roteiros",
  });
  return `${appUrl}/login?${params.toString()}`;
}

/**
 * Formato ideal para WhatsApp: curto, escaneável, com negrito nativo,
 * lista rápida dos 4 Vídeos Longos + resumo dos 12 Shorts + link direto de acesso.
 */
export function buildEditorialCycleWhatsAppMessage({
  creatorName,
  creatorEmail,
  competencia,
  pautas,
}: {
  creatorName: string;
  creatorEmail: string;
  competencia: string;
  pautas: EditorialPautaNotificationItem[];
}): string {
  const mesLabel = formatCompetenciaPtBr(competencia);
  const longs = pautas.filter((p) => p.formato === "long_4_month").sort((a, b) => a.semana - b.semana);
  const shorts = pautas.filter((p) => p.formato === "short_12_month").sort((a, b) => a.semana - b.semana);
  const studioUrl = buildCreatorStudioAccessUrl(creatorEmail);

  const lines: string[] = [
    `✨ *Cosmo Alma TV — Grade Editorial de ${mesLabel} Liberada!*`,
    "",
    `Olá, *${creatorName}*! Suas pautas do mês já foram revisadas pela produção e estão prontas no seu Estúdio:`,
    "",
  ];

  if (longs.length > 0) {
    lines.push(`🎬 *Vídeos Longos (${longs.length}):*`);
    for (const l of longs) {
      lines.push(`• *Semana ${l.semana}:* ${l.titulo}`);
    }
    lines.push("");
  }

  if (shorts.length > 0) {
    lines.push(`⚡ *Shorts Inéditos (${shorts.length}):* 3 por semana, já conectados a vídeos publicados do canal para puxar audiência.`);
    lines.push("");
  }

  lines.push("📲 *Como acessar (sem precisar de senha):*");
  lines.push("1. Abra o link abaixo");
  lines.push("2. Clique em *Enviar Link de Acesso* para receber seu acesso instantâneo no e-mail");
  lines.push("3. Gere seus roteiros com Teleprompter e clique em *Enviar p/ Edição* ao gravar!");
  lines.push("");
  lines.push(`🔗 ${studioUrl}`);
  lines.push("");
  lines.push(`📧 _O roteiro completo da grade (títulos, sinopses e conexões) também foi enviado para ${creatorEmail}._`);

  return lines.join("\n");
}

/**
 * Formato ideal para E-mail: documento executivo completo da grade mensal (Semanas 1 a 4),
 * separando Vídeos Longos (com sinopse/gancho) e Shorts (com vídeo referenciado) + acesso direto.
 * Nunca inclui menção a thumbnail.
 */
export async function sendEditorialCycleEmail({
  creatorName,
  creatorEmail,
  competencia,
  pautas,
}: {
  creatorName: string;
  creatorEmail: string;
  competencia: string;
  pautas: EditorialPautaNotificationItem[];
}) {
  const mesLabel = formatCompetenciaPtBr(competencia);
  const longs = pautas.filter((p) => p.formato === "long_4_month").sort((a, b) => a.semana - b.semana);
  const shorts = pautas.filter((p) => p.formato === "short_12_month").sort((a, b) => a.semana - b.semana);
  const studioUrl = buildCreatorStudioAccessUrl(creatorEmail);

  const escapeHtml = (s: string | null | undefined) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const weeksHtml = [1, 2, 3, 4]
    .map((week) => {
      const wLongs = longs.filter((p) => p.semana === week);
      const wShorts = shorts.filter((p) => p.semana === week);
      if (wLongs.length === 0 && wShorts.length === 0) return "";

      return `
        <div style="background-color:#111622; border:1px solid #2D3142; border-radius:10px; padding:16px; margin:16px 0;">
          <div style="color:#E2B042; font-weight:bold; font-size:13px; text-transform:uppercase; letter-spacing:1px; margin-bottom:10px; border-bottom:1px solid #2D3142; padding-bottom:6px;">
            📅 Semana ${week} — ${mesLabel}
          </div>
          ${wLongs
            .map(
              (l) => `
            <div style="margin-bottom:12px; padding:10px 12px; background-color:#1A1D29; border-left:3px solid #E2B042; border-radius:6px;">
              <div style="font-size:11px; color:#E2B042; font-weight:bold; text-transform:uppercase;">🎬 Vídeo Longo</div>
              <div style="font-size:15px; font-weight:bold; color:#FFFFFF; margin:4px 0;">${escapeHtml(l.titulo)}</div>
              ${l.sinopse ? `<div style="font-size:13px; color:#D1D5DB; line-height:1.5;">${escapeHtml(l.sinopse)}</div>` : ""}
              ${l.gancho_inicial ? `<div style="font-size:12px; color:#FBBF24; margin-top:6px; font-style:italic;">🎯 Gancho: "${escapeHtml(l.gancho_inicial)}"</div>` : ""}
            </div>
          `
            )
            .join("")}
          ${wShorts.length > 0 ? `
            <div style="margin-top:8px;">
              <div style="font-size:11px; color:#C084FC; font-weight:bold; text-transform:uppercase; margin-bottom:6px;">⚡ Shorts Inéditos (${wShorts.length})</div>
              <ul style="margin:0; padding-left:18px; color:#ECE8F5; font-size:13px; line-height:1.6;">
                ${wShorts
                  .map(
                    (s) => `
                  <li style="margin-bottom:6px;">
                    <strong>${escapeHtml(s.titulo)}</strong>
                    ${
                      s.referenced_video_title || (s.referenced_youtube_video_id && s.referenced_youtube_video_id !== "CATALOGO_PENDENTE")
                        ? `<div style="font-size:11px; color:#A78BFA;">🔗 Conecta ao vídeo: ${escapeHtml(s.referenced_video_title || s.referenced_youtube_video_id)}</div>`
                        : ""
                    }
                  </li>
                `
                  )
                  .join("")}
              </ul>
            </div>
          ` : ""}
        </div>
      `;
    })
    .filter(Boolean)
    .join("");

  const contentHtml = `
    <p>Olá, <strong>${escapeHtml(creatorName)}</strong>!</p>
    <p>A produção da <strong>Cosmo Alma TV</strong> revisou e liberou sua <strong>Grade Editorial de ${mesLabel}</strong> no Portal Egrégora:</p>

    <table class="details-table">
      <tr>
        <th>Competência</th>
        <td><strong>${mesLabel}</strong> (${competencia})</td>
      </tr>
      <tr>
        <th>Vídeos Longos</th>
        <td><strong>${longs.length}</strong> pauta(s) focada(s) em retenção e Watch Time</td>
      </tr>
      <tr>
        <th>Shorts Inéditos</th>
        <td><strong>${shorts.length}</strong> pauta(s) conectadas ao catálogo publicado</td>
      </tr>
    </table>

    ${weeksHtml}

    <div style="background-color:#111622; border:1px solid #2D3142; border-radius:10px; padding:16px; margin:22px 0;">
      <div style="color:#E2B042; font-weight:bold; font-size:13px; margin-bottom:8px;">🚀 Como usar seu Estúdio de Pautas (3 passos):</div>
      <ol style="margin:0; padding-left:18px; color:#D1D5DB; font-size:13px; line-height:1.7;">
        <li>Clique no botão dourado abaixo e informe/confirme seu e-mail <strong>${escapeHtml(creatorEmail)}</strong> na aba <strong>Criador</strong> para receber o link de entrada (sem senha).</li>
        <li>Dentro de <strong>Meu Kanban</strong>, clique em <strong>Gerar Roteiro</strong> (com Teleprompter e exportação em .DOCX/.TXT) ou proponha uma <strong>Nova Ideia Original</strong> com o Copiloto IA.</li>
        <li>Assim que gravar, clique em <strong>Enviar p/ Edição</strong> para acompanhar em tempo real o andamento com o editor.</li>
      </ol>
    </div>

    <div style="text-align:center; margin:28px 0;">
      <a href="${studioUrl}" style="display:inline-block; background-color:#E2B042; color:#111622; font-weight:bold; text-decoration:none; padding:14px 28px; border-radius:10px; font-size:15px;">
        ✨ Acessar Meu Estúdio de Pautas
      </a>
    </div>
  `;

  return sendEmail({
    to: creatorEmail,
    subject: `✨ Grade Editorial de ${mesLabel} liberada — ${creatorName} | Cosmo Alma TV`,
    html: getBaseTemplate(`Grade Editorial — ${mesLabel}`, contentHtml),
  });
}



