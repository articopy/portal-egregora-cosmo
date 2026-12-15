import { createCustomer, createSubscription } from "./asaas";

const ASSINAFY_API_KEY = (process.env.ASSINAFY_API_KEY || "").trim();
const ASSINAFY_ACCOUNT_ID = (process.env.ASSINAFY_ACCOUNT_ID || "").trim();
const ASSINAFY_API_URL = (process.env.ASSINAFY_API_URL || "https://api.assinafy.com.br/v1").trim();

export async function createAssinafyDocument(
  nomeCompleto: string,
  email: string,
  nomeComercial: string,
  contratoBase64: string,
  filename: string
): Promise<{ status: string; doc_id: string; sign_url: string }> {
  // Simulation Mode if credentials are not provided
  if (!ASSINAFY_API_KEY || !ASSINAFY_ACCOUNT_ID) {
    console.warn("[Assinafy Integration] Running in Simulation Mode (Credentials missing).");
    const simulatedDocId = "assinafy-sim-doc-123456789";
    const simulatedSignUrl = `https://sandbox.assinafy.com.br/sign/${simulatedDocId}`;
    return {
      status: "simulated",
      doc_id: simulatedDocId,
      sign_url: simulatedSignUrl,
    };
  }

  // 1. Construct multipart/form-data body manually using Buffer to support all Node.js versions
  const boundary = `----WebKitFormBoundary${Math.random().toString(36).substring(2, 15)}`;
  const fileBuffer = Buffer.from(contratoBase64, "base64");

  const header = 
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
    `Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document\r\n\r\n`;

  const footer = `\r\n--${boundary}--\r\n`;

  const bodyBuffer = Buffer.concat([
    Buffer.from(header, "utf-8"),
    fileBuffer,
    Buffer.from(footer, "utf-8")
  ]);

  // 2. Upload Document
  console.log(`[Assinafy] Uploading document: ${filename}`);
  const uploadRes = await fetch(`${ASSINAFY_API_URL}/accounts/${ASSINAFY_ACCOUNT_ID}/documents`, {
    method: "POST",
    headers: {
      "X-Api-Key": ASSINAFY_API_KEY,
      "Content-Type": `multipart/form-data; boundary=${boundary}`,
    },
    body: bodyBuffer,
  });

  if (!uploadRes.ok) {
    const errorText = await uploadRes.text();
    throw new Error(`Assinafy Upload Error: ${errorText}`);
  }

  const uploadData = await uploadRes.json();
  // Depending on response wrapper status / data
  const docData = uploadData.data || uploadData;
  const documentId = docData.id;

  if (!documentId) {
    throw new Error(`Assinafy Upload response does not contain a document ID: ${JSON.stringify(uploadData)}`);
  }

  // 3. Helper to create or get signer
  const getOrCreateSigner = async (name: string, emailAddr: string): Promise<string> => {
    console.log(`[Assinafy] Getting or creating signer: ${name} (${emailAddr})`);
    const signerRes = await fetch(`${ASSINAFY_API_URL}/accounts/${ASSINAFY_ACCOUNT_ID}/signers`, {
      method: "POST",
      headers: {
        "X-Api-Key": ASSINAFY_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        full_name: name,
        email: emailAddr,
      }),
    });

    let sId = "";

    if (!signerRes.ok) {
      const errorText = await signerRes.text();
      let isAlreadyExists = false;
      try {
        const errJson = JSON.parse(errorText);
        if (errJson.message && errJson.message.toLowerCase().includes("já existe")) {
          isAlreadyExists = true;
        }
      } catch (_) {}

      if (isAlreadyExists) {
        console.log(`[Assinafy] Signer with email ${emailAddr} already exists. Searching to reuse ID...`);
        const searchRes = await fetch(`${ASSINAFY_API_URL}/accounts/${ASSINAFY_ACCOUNT_ID}/signers?search=${encodeURIComponent(emailAddr)}`, {
          method: "GET",
          headers: {
            "X-Api-Key": ASSINAFY_API_KEY,
          },
        });
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          const list = searchData.data || [];
          const matchedSigner = list.find((s: any) => s.email && s.email.toLowerCase() === emailAddr.toLowerCase());
          if (matchedSigner) {
            sId = matchedSigner.id;
            console.log(`[Assinafy] Reusing existing signer ID: ${sId}`);
          }
        }
      }

      if (!sId) {
        throw new Error(`Assinafy Signer Creation Error: ${errorText}`);
      }
    } else {
      const signerData = await signerRes.json();
      const signerObj = signerData.data || signerData;
      sId = signerObj.id;
    }

    if (!sId) {
      throw new Error(`Assinafy Signer response does not contain a signer ID.`);
    }

    return sId;
  };

  // Get both Signer IDs
  const creatorSignerId = await getOrCreateSigner(nomeCompleto, email);
  const repSignerId = await getOrCreateSigner("Alexandre Parreira Bernabé", "alexandre.tjk@gmail.com");

  // 4. Request Signatures (Assignment)
  console.log(`[Assinafy] Requesting signature (assignment) for document ${documentId} with signers: ${creatorSignerId}, ${repSignerId}`);
  const assignmentRes = await fetch(`${ASSINAFY_API_URL}/documents/${documentId}/assignments`, {
    method: "POST",
    headers: {
      "X-Api-Key": ASSINAFY_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      method: "virtual",
      signerIds: [creatorSignerId, repSignerId],
    }),
  });

  if (!assignmentRes.ok) {
    const errorText = await assignmentRes.text();
    throw new Error(`Assinafy Assignment Error: ${errorText}`);
  }

  const assignmentData = await assignmentRes.json();
  const assignObj = assignmentData.data || assignmentData;
  
  // Extract signing URL for the Creator specifically
  const signingUrls = assignObj.signing_urls || assignObj.assignment?.signing_urls || [];
  const signingUrlObj = signingUrls.find((u: any) => u.signer_id === creatorSignerId) || signingUrls[0];
  const signUrl = signingUrlObj?.url || "";

  if (!signUrl) {
    throw new Error(`Assinafy signing URL not found in response: ${JSON.stringify(assignmentData)}`);
  }

  console.log(`[Assinafy] Document ready. ID: ${documentId}, URL: ${signUrl}`);

  return {
    status: "success",
    doc_id: documentId,
    sign_url: signUrl,
  };
}

export interface AssinafyDocSummary {
  id: string;
  name: string;
  status: string;
  created_at: string | null;
  updated_at: string | null;
  signer_emails: string[];
}

export interface ContractValidityInfo {
  assinafy_doc_id: string | null;
  assinafy_doc_name: string | null;
  assinafy_status: string;
  fonte: "assinafy" | "onboarding";
  assinado_em: string | null;
  vence_em: string | null;
  dias_restantes: number | null;
  prazo_meses: number;
  situacao: "expirado" | "expirando" | "vigente" | "pendente_assinatura" | "sem_data";
}

let cachedAssinafyDocs: { fetchedAt: number; docs: AssinafyDocSummary[] } | null = null;
const ASSINAFY_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos

/**
 * Lista os documentos da conta Assinafy com cache em memória (10 min)
 * para enriquecer o painel de Condôminos sem sobrecarregar a API externa.
 */
export async function listAssinafyDocumentsCached(): Promise<AssinafyDocSummary[]> {
  const apiKey = (process.env.ASSINAFY_API_KEY || "").trim();
  const accountId = (process.env.ASSINAFY_ACCOUNT_ID || "").trim();
  const baseUrl = (process.env.ASSINAFY_API_URL || "https://api.assinafy.com.br/v1").trim();

  if (!apiKey || !accountId) return [];

  const now = Date.now();
  if (cachedAssinafyDocs && now - cachedAssinafyDocs.fetchedAt < ASSINAFY_CACHE_TTL_MS) {
    return cachedAssinafyDocs.docs;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${baseUrl}/accounts/${accountId}/documents?per-page=100`, {
      method: "GET",
      headers: { "X-Api-Key": apiKey },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return cachedAssinafyDocs?.docs || [];
    }

    const payload = await res.json().catch(() => ({}));
    const rawList: any[] = Array.isArray(payload?.data) ? payload.data : [];

    const docs: AssinafyDocSummary[] = rawList.map((d) => {
      const signers: any[] = d.assignment?.signers || d.signers || [];
      return {
        id: String(d.id || ""),
        name: String(d.name || ""),
        status: String(d.status || ""),
        created_at: d.created_at || null,
        updated_at: d.updated_at || null,
        signer_emails: signers
          .map((s) => String(s?.email || "").trim().toLowerCase())
          .filter(Boolean),
      };
    });

    cachedAssinafyDocs = { fetchedAt: now, docs };
    return docs;
  } catch (err) {
    console.warn("[Assinafy Cache] Falha ao consultar documentos (usando fallback):", (err as Error).message);
    return cachedAssinafyDocs?.docs || [];
  }
}

/**
 * Calcula vigência contratual de 6 meses (Cláusula 13ª do Contrato V3)
 * cruzando o documento certificado no Assinafy (por ID ou e-mail) com fallback em `data_onboarding`.
 */
export function computeContractValidity(
  condomino: {
    email?: string | null;
    status?: string | null;
    data_onboarding?: string | Date | null;
    zapsign_doc_id?: string | null;
  },
  assinafyDocs: AssinafyDocSummary[],
  prazoMeses = 6
): ContractValidityInfo {
  const docId = (condomino.zapsign_doc_id || "").trim();
  const emailLower = (condomino.email || "").trim().toLowerCase();

  let matchedDoc: AssinafyDocSummary | undefined;
  if (docId) {
    matchedDoc = assinafyDocs.find((d) => d.id === docId);
  }
  if (!matchedDoc && emailLower) {
    // Escolhe o contrato de criador mais recente cujo signatário tem o mesmo e-mail
    // (ignorando contratos de edição de vídeo quando houver contrato de condômino)
    const emailMatches = assinafyDocs
      .filter((d) => d.signer_emails.includes(emailLower) && !d.name.toLowerCase().includes("edicao"))
      .sort((a, b) => new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime());
    matchedDoc = emailMatches[0];
  }

  const assinafyStatus = matchedDoc?.status || (condomino.status === "AGUARDANDO_ASSINATURA" ? "pending_signature" : "desconhecido");

  if (condomino.status === "AGUARDANDO_ASSINATURA" || assinafyStatus === "pending_signature" || assinafyStatus === "draft") {
    return {
      assinafy_doc_id: matchedDoc?.id || docId || null,
      assinafy_doc_name: matchedDoc?.name || null,
      assinafy_status: assinafyStatus,
      fonte: matchedDoc ? "assinafy" : "onboarding",
      assinado_em: null,
      vence_em: null,
      dias_restantes: null,
      prazo_meses: prazoMeses,
      situacao: "pendente_assinatura",
    };
  }

  const baseDateRaw =
    (matchedDoc && matchedDoc.status === "certificated" ? matchedDoc.updated_at || matchedDoc.created_at : null) ||
    condomino.data_onboarding ||
    null;

  if (!baseDateRaw) {
    return {
      assinafy_doc_id: matchedDoc?.id || docId || null,
      assinafy_doc_name: matchedDoc?.name || null,
      assinafy_status: assinafyStatus,
      fonte: matchedDoc ? "assinafy" : "onboarding",
      assinado_em: null,
      vence_em: null,
      dias_restantes: null,
      prazo_meses: prazoMeses,
      situacao: "sem_data",
    };
  }

  const signedDate = new Date(baseDateRaw);
  if (Number.isNaN(signedDate.getTime())) {
    return {
      assinafy_doc_id: matchedDoc?.id || docId || null,
      assinafy_doc_name: matchedDoc?.name || null,
      assinafy_status: assinafyStatus,
      fonte: matchedDoc ? "assinafy" : "onboarding",
      assinado_em: null,
      vence_em: null,
      dias_restantes: null,
      prazo_meses: prazoMeses,
      situacao: "sem_data",
    };
  }

  const expiresDate = new Date(signedDate.getTime());
  expiresDate.setMonth(expiresDate.getMonth() + prazoMeses);

  // Comparação em dias inteiros (meia-noite UTC para evitar oscilação de fuso)
  const nowUtcDay = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  const expUtcDay = Date.UTC(expiresDate.getUTCFullYear(), expiresDate.getUTCMonth(), expiresDate.getUTCDate());
  const diasRestantes = Math.round((expUtcDay - nowUtcDay) / 86_400_000);

  const situacao: ContractValidityInfo["situacao"] =
    diasRestantes <= 0 ? "expirado" : diasRestantes <= 30 ? "expirando" : "vigente";

  return {
    assinafy_doc_id: matchedDoc?.id || docId || null,
    assinafy_doc_name: matchedDoc?.name || null,
    assinafy_status: matchedDoc?.status || "certificated",
    fonte: matchedDoc ? "assinafy" : "onboarding",
    assinado_em: signedDate.toISOString(),
    vence_em: expiresDate.toISOString(),
    dias_restantes: diasRestantes,
    prazo_meses: prazoMeses,
    situacao,
  };
}
