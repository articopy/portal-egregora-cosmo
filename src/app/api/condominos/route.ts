import { NextResponse } from "next/server";
import { execute, newId, parseJson, query, queryOne, toBool, toMysqlDatetime } from "@/lib/db";
import { generateContractDocxBuffer } from "@/lib/services/contract";
import {
  computeContractValidity,
  createAssinafyDocument,
  listAssinafyDocumentsCached,
} from "@/lib/services/assinafy";
import {
  createContractDownloadToken,
  getAuthenticatedUser,
  isEmailAdmin,
  isUserAdmin,
} from "@/lib/auth";
import { fetchWeeklyUploadsCount } from "@/lib/services/youtube";
import { checkPaymentStatus } from "@/lib/services/asaas";
import {
  sendCreatorRegisteredNotification,
  sendCreatorWelcomeAndTrainingNotification,
} from "@/lib/services/email";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

function normalizeCondomino(c: any) {
  return {
    ...c,
    boas_vindas_enviada: toBool(c.boas_vindas_enviada),
    perfil_editorial: parseJson(c.perfil_editorial, null),
  };
}

async function enrichCondominoWithDeliveries(c: any, semanaCodigo: string, publishedAfterStr: string) {
  if (!c.youtube_id) {
    return { ...c, videos_entregues_esta_semana: 0 };
  }

  let uploadsCount = 0;
  let fetchFailed = false;

  try {
    const youtubeId = c.youtube_id || `mock_chan_${c.nome_comercial.toLowerCase()}`;
    uploadsCount = await fetchWeeklyUploadsCount(youtubeId, publishedAfterStr);
  } catch (err) {
    console.error(`Error fetching live uploads for condomino ${c.id}:`, err);
    fetchFailed = true;
  }

  const existingDelivery = await queryOne<any>(
    `SELECT * FROM entregas_video WHERE condomino_id = ? AND semana_codigo = ? LIMIT 1`,
    [c.id, semanaCodigo]
  );

  if (fetchFailed) {
    const count = existingDelivery ? Number(existingDelivery.qtd_entregue) : 2;
    return { ...c, videos_entregues_esta_semana: count };
  }

  const isValid = uploadsCount >= 1;

  if (existingDelivery) {
    if (existingDelivery.qtd_entregue !== uploadsCount || toBool(existingDelivery.status_valido) !== isValid) {
      await execute(
        `UPDATE entregas_video SET qtd_entregue = ?, status_valido = ? WHERE id = ?`,
        [uploadsCount, isValid ? 1 : 0, existingDelivery.id]
      );
    }
  } else {
    await execute(
      `INSERT INTO entregas_video (condomino_id, semana_codigo, qtd_entregue, status_valido)
       VALUES (?, ?, ?, ?)`,
      [c.id, semanaCodigo, uploadsCount, isValid ? 1 : 0]
    );
  }

  return { ...c, videos_entregues_esta_semana: uploadsCount };
}

async function syncCondominoPayment(c: any) {
  if (c.status === "ATIVO_PENDENTE_PAGAMENTO" && c.asaas_id) {
    try {
      const hasPaid = await checkPaymentStatus(c.asaas_id);
      if (hasPaid) {
        const shouldSendWelcome = !toBool(c.boas_vindas_enviada);
        if (shouldSendWelcome) {
          const now = new Date();
          await execute(
            `UPDATE condominos SET status = 'ATIVO_ADIMPLENTE', boas_vindas_enviada = 1, boas_vindas_enviada_em = ? WHERE id = ?`,
            [toMysqlDatetime(now), c.id]
          );
          c.status = "ATIVO_ADIMPLENTE";
          c.boas_vindas_enviada = true;
          c.boas_vindas_enviada_em = now.toISOString();

          (async () => {
            try {
              const mandatoryModules = await query<any>(
                `SELECT * FROM treinamento_modulos WHERE ativo = 1 AND obrigatorio = 1 ORDER BY ordem ASC`
              );
              await sendCreatorWelcomeAndTrainingNotification({
                creator: c,
                mandatoryModules,
              });
            } catch (mailErr) {
              console.error("[Auto-Sync Payment] Erro ao enviar e-mail de boas-vindas:", mailErr);
            }
          })();
        } else {
          await execute(`UPDATE condominos SET status = 'ATIVO_ADIMPLENTE' WHERE id = ?`, [c.id]);
          c.status = "ATIVO_ADIMPLENTE";
        }
      }
    } catch (err) {
      console.error(`[Auto-Sync Payment Error] for condomino ${c.id}:`, err);
    }
  }
  return c;
}

export async function GET(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json(
        { detail: "Acesso não autorizado. Sessão inválida ou expirada." },
        { status: 401 }
      );
    }

    const isAdmin = isUserAdmin(user);

    const today = new Date();
    const target = new Date(today.valueOf());
    const dayNr = (today.getDay() + 6) % 7;
    target.setDate(target.getDate() - dayNr + 3);
    const firstThursday = target.valueOf();
    target.setMonth(0, 1);
    if (target.getDay() !== 4) {
      target.setMonth(0, 1 + ((4 - target.getDay() + 7) % 7));
    }
    const weekNum = 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
    const semanaCodigo = `${today.getFullYear()}-W${String(weekNum).padStart(2, "0")}`;
    const publishedAfterStr = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [rows, assinafyDocs] = await Promise.all([
      isAdmin
        ? query<any>(`SELECT * FROM condominos ORDER BY data_onboarding DESC`)
        : query<any>(
            `SELECT * FROM condominos WHERE LOWER(email) = LOWER(?) ORDER BY data_onboarding DESC`,
            [user.email]
          ),
      listAssinafyDocumentsCached().catch(() => []),
    ]);

    const normalized = rows.map(normalizeCondomino);
    const synced = await Promise.all(normalized.map(syncCondominoPayment));
    const enriched = await Promise.all(
      synced.map(async (c) => {
        const withDeliveries = await enrichCondominoWithDeliveries(c, semanaCodigo, publishedAfterStr);
        return {
          ...withDeliveries,
          contrato_vigencia: computeContractValidity(c, assinafyDocs, 6),
        };
      })
    );

    return NextResponse.json(enriched);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!rateLimit(`condominos-post:${getClientIp(request)}`, 10, 60_000)) {
    return NextResponse.json(
      { detail: "Muitas tentativas de cadastro. Aguarde um minuto e tente novamente." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  try {
    const body = await request.json();
    const {
      convite_token,
      nome_completo,
      nome_comercial,
      razao_social,
      cnpj_cpf,
      email,
      telefone,
      youtube_id,
      chave_pix,
      genero,
      estado_civil,
      cep,
      endereco,
      cidade,
      uf,
      pais,
      turnstileToken,
    } = body;

    const authUser = await getAuthenticatedUser(request);
    const isAdminUser = isUserAdmin(authUser);

    let convite: any = null;
    if (!isAdminUser) {
      if (!convite_token || typeof convite_token !== "string" || !convite_token.trim()) {
        return NextResponse.json(
          {
            detail:
              "Acesso restrito. O onboarding exige um link de convite válido emitido pela administração da Cosmo Alma TV.",
          },
          { status: 403 }
        );
      }

      const conviteData = await queryOne<any>(
        `SELECT * FROM convites_onboarding WHERE token = ? LIMIT 1`,
        [convite_token.trim()]
      );

      if (!conviteData) {
        return NextResponse.json(
          { detail: "Convite de onboarding não encontrado ou inválido." },
          { status: 403 }
        );
      }
      if (toBool(conviteData.usado)) {
        return NextResponse.json(
          { detail: "Este link de convite já foi utilizado para outro cadastro." },
          { status: 403 }
        );
      }
      if (new Date() > new Date(conviteData.expira_em)) {
        return NextResponse.json(
          { detail: "Este link de convite expirou. Solicite um novo à administração." },
          { status: 403 }
        );
      }
      if (
        conviteData.email &&
        String(conviteData.email).toLowerCase() !== (email || "").trim().toLowerCase()
      ) {
        return NextResponse.json(
          { detail: `Este convite foi emitido exclusivamente para o e-mail: ${conviteData.email}.` },
          { status: 403 }
        );
      }
      convite = conviteData;
    }

    // Validação rigorosa do Cloudflare Turnstile (sem bypass hardcoded)
    const secretKey = (process.env.TURNSTILE_SECRET_KEY || "").trim();
    const shouldVerifyTurnstile = Boolean(secretKey) || process.env.NODE_ENV === "production";

    if (shouldVerifyTurnstile && !isAdminUser) {
      if (!turnstileToken) {
        return NextResponse.json({ detail: "Token de verificação (Captcha) ausente." }, { status: 400 });
      }
      if (!secretKey) {
        console.error("[Turnstile] TURNSTILE_SECRET_KEY ausente em produção.");
        return NextResponse.json({ detail: "Configuração de verificação ausente no servidor." }, { status: 500 });
      }

      try {
        const verificationResponse = await fetch(
          "https://challenges.cloudflare.com/turnstile/v0/siteverify",
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: `secret=${encodeURIComponent(secretKey)}&response=${encodeURIComponent(turnstileToken)}`,
          }
        );
        const verificationResult = await verificationResponse.json();
        if (!verificationResult.success) {
          return NextResponse.json(
            { detail: "Falha na validação do Captcha. Por favor, tente novamente." },
            { status: 400 }
          );
        }
      } catch (verifyError) {
        console.error("Error verifying Turnstile token:", verifyError);
        return NextResponse.json({ detail: "Erro de servidor ao validar o Captcha." }, { status: 500 });
      }
    }

    const cleanEmail = (email || "").trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ detail: "Formato de e-mail inválido." }, { status: 400 });
    }

    const cleanDoc = (cnpj_cpf || "").replace(/\D/g, "");
    if (cleanDoc.length === 11) {
      if (!isValidCpf(cleanDoc)) {
        return NextResponse.json({ detail: "CPF informado é inválido matematicamente." }, { status: 400 });
      }
    } else if (cleanDoc.length === 14) {
      if (!isValidCnpj(cleanDoc)) {
        return NextResponse.json({ detail: "CNPJ informado é inválido matematicamente." }, { status: 400 });
      }
    } else {
      return NextResponse.json(
        { detail: "Documento deve ser um CPF (11 dígitos) ou CNPJ (14 dígitos) válido." },
        { status: 400 }
      );
    }

    const existingCnpjCpf = await queryOne<any>(
      `SELECT id FROM condominos WHERE cnpj_cpf = ? LIMIT 1`,
      [cnpj_cpf]
    );
    if (existingCnpjCpf) {
      return NextResponse.json({ detail: "CNPJ/CPF já cadastrado." }, { status: 400 });
    }

    const existingEmail = await queryOne<any>(
      `SELECT id FROM condominos WHERE LOWER(email) = ? LIMIT 1`,
      [cleanEmail]
    );
    if (existingEmail) {
      return NextResponse.json({ detail: "E-mail já cadastrado." }, { status: 400 });
    }

    let docBuffer: Buffer;
    try {
      docBuffer = generateContractDocxBuffer({
        nomeCompleto: nome_completo,
        nomeComercial: nome_comercial,
        razaoSocial: razao_social,
        cnpjCpf: cnpj_cpf,
        email: cleanEmail,
        chavePix: chave_pix,
        youtubeId: youtube_id,
        genero,
        estadoCivil: estado_civil,
        cep,
        endereco,
        cidade,
        uf,
        pais,
      });
    } catch (e: any) {
      console.error("Error generating contract DOCX:", e);
      return NextResponse.json({ detail: `Erro ao gerar minuta do contrato: ${e.message}` }, { status: 500 });
    }

    const base64Content = docBuffer.toString("base64");
    const filename = `contrato_${String(nome_comercial || "criador").toLowerCase().replace(/\s+/g, "_")}.docx`;

    let zapsignDocId = null;
    let zapsignSignUrl = null;
    try {
      const zapRes = await createAssinafyDocument(
        nome_completo,
        cleanEmail,
        nome_comercial,
        base64Content,
        filename
      );
      zapsignDocId = zapRes.doc_id;
      zapsignSignUrl = zapRes.sign_url;
    } catch (e: any) {
      console.error("Error creating Assinafy document:", e);
      return NextResponse.json(
        {
          detail: `Erro ao criar documento no Assinafy. Verifique as credenciais ASSINAFY_API_KEY e ASSINAFY_ACCOUNT_ID. Detalhes: ${e.message}`,
        },
        { status: 500 }
      );
    }

    const id = newId();
    await execute(
      `INSERT INTO condominos (
         id, nome_completo, nome_comercial, razao_social, cnpj_cpf, email, telefone,
         status, zapsign_doc_id, zapsign_sign_url, youtube_id, chave_pix, contrato_path,
         genero, estado_civil, cep, endereco, cidade, uf, pais
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'AGUARDANDO_ASSINATURA', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        nome_completo,
        nome_comercial,
        razao_social || nome_completo,
        cnpj_cpf,
        cleanEmail,
        telefone || null,
        zapsignDocId,
        zapsignSignUrl,
        youtube_id || null,
        chave_pix || null,
        filename,
        genero || null,
        estado_civil || null,
        cep || null,
        endereco || null,
        cidade || null,
        uf || null,
        pais || "Brasil",
      ]
    );

    // Provisionar conta correspondente em auth_users para login por Magic Link
    try {
      const role = isEmailAdmin(cleanEmail) ? "admin" : "creator";
      await execute(
        `INSERT INTO auth_users (id, email, nome, role, condomino_id, ativo)
         VALUES (?, ?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE condomino_id = VALUES(condomino_id)`,
        [newId(), cleanEmail, nome_comercial || nome_completo, role, id]
      );
    } catch (authErr) {
      console.error("[Onboarding] Aviso ao provisionar auth_users:", authErr);
    }

    if (convite) {
      try {
        await execute(
          `UPDATE convites_onboarding SET usado = 1, usado_em = ?, condomino_id = ? WHERE id = ?`,
          [toMysqlDatetime(new Date()), id, convite.id]
        );
      } catch (inviteUpdateErr) {
        console.error("Erro ao marcar convite como usado:", inviteUpdateErr);
      }
    }

    const newCondomino = await queryOne<any>(`SELECT * FROM condominos WHERE id = ? LIMIT 1`, [id]);

    try {
      await sendCreatorRegisteredNotification(newCondomino);
    } catch (mailErr) {
      console.error("Failed to send creator registration email notification:", mailErr);
    }

    const contractDownloadToken = createContractDownloadToken(id);

    return NextResponse.json(
      {
        ...normalizeCondomino(newCondomino),
        contract_download_token: contractDownloadToken,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("Endpoint crash:", err);
    return NextResponse.json({ detail: err.message }, { status: 500 });
  }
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
  numbers = cnpj.substring(0, size);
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
