# Motor de Vídeo Desacoplado — Portal Egrégora (`video-worker`)

Container Docker portável (Python 3.11 + FFmpeg + Google Drive API + Gemini API) para executar a **Skill 7 (Edição Automatizada Cosmo Alma TV)**.

- **Padrão oficial de pastas no Google Drive:** lê vídeos em `VIDEOS` (com fallback legado) e entrega automaticamente em `VIDEOS > EDITADOS IA > {YYYY-MM-DD}_{programa}_{slug}/`.
- **Artefatos suportados (configurados na UI do Portal igual ao Otimizador YouTube):** Chancela Cosmo Alma TV, Logo do Criador, Vinheta de Abertura (`.mp4`), Vinheta de Encerramento (`.mp4`), Avatares animados `.mp4` com fundo verde (`chromakey`) e Trilha ambiente opcional.
- **Portabilidade total:** o mesmo container roda no **Google Cloud Run Jobs** (Fase 1) e depois na **Oracle Cloud Always Free** (Fase 2) trocando apenas `WORKER_MODE=poll`.

---

## 1. Deploy Inicial — Google Cloud Run Jobs (Cota Always Free)

### Passo 1: Ativar APIs e criar Service Account
No Google Cloud Console (mesmo projeto da Cosmo Alma TV):
1. Ative as APIs: **Google Drive API**, **Cloud Run Admin API**, **Cloud Build API** e **Artifact Registry API**.
2. Crie uma Service Account (ex.: `egregora-video-worker@SEU_PROJETO.iam.gserviceaccount.com`) com o papel **Cloud Run Invoker** (`roles/run.invoker`).
3. Gere a chave JSON da Service Account e converta para Base64:
   ```bash
   base64 -w 0 service-account.json
   ```
4. No **Google Drive**, compartilhe **apenas a pasta raiz dos criadores** (e a pasta global de artefatos, se houver) com o e-mail dessa Service Account como **Editor**.
5. Em **Faturamento > Orçamentos e alertas**, crie um alerta de **US\$ 5/mês** para controle total.

### Passo 2: Build e Deploy do Job no Cloud Run (`us-central1`)
```bash
export PROJECT_ID="SEU_PROJETO_GCP"
export REGION="us-central1"
export IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/egregora/video-worker:latest"

# 1. Criar repositório Artifact Registry (uma única vez)
gcloud artifacts repositories create egregora \
  --repository-format=docker \
  --location="${REGION}" \
  --project="${PROJECT_ID}"

# 2. Build da imagem na nuvem (a partir da pasta video-worker/)
gcloud builds submit ./video-worker \
  --tag "${IMAGE}" \
  --project="${PROJECT_ID}"

# 3. Criar o Cloud Run Job (4 vCPU, 8 GiB RAM, timeout 30 min)
gcloud run jobs create egregora-video-worker \
  --image "${IMAGE}" \
  --region "${REGION}" \
  --project="${PROJECT_ID}" \
  --cpu 4 \
  --memory 8Gi \
  --task-timeout 1800s \
  --max-retries 0 \
  --service-account "egregora-video-worker@${PROJECT_ID}.iam.gserviceaccount.com" \
  --set-env-vars "WORKER_MODE=cloud_run_job,PORTAL_API_BASE_URL=https://portal.cosmoalmatv.com.br,VIDEO_WORKER_SECRET=SEU_SEGREDO,PAUTAS_GEMINI_API_KEY=SUA_CHAVE_GEMINI"
```

### Passo 3: Variáveis no hPanel da Hostinger (Portal Egrégora)
```env
VIDEO_WORKER_SECRET=MESMO_SEGREDO_FORTE
VIDEO_WORKER_DISPATCH_MODE=cloud_run_job
GOOGLE_DRIVE_SERVICE_ACCOUNT_B64=BASE64_DA_SERVICE_ACCOUNT
GCP_PROJECT_ID=SEU_PROJETO_GCP
GCP_REGION=us-central1
GCP_CLOUD_RUN_JOB_NAME=egregora-video-worker
```

---

## 2. Migração Futura para Oracle Cloud Always Free (5 minutos — Zero mudança no Portal)

Quando quiser migrar para uma VM **Oracle Cloud Always Free (ARM Ampere 4 vCPUs / 24 GB RAM / 200 GB disco / 10 TB banda)**:

1. No hPanel da Hostinger, altere **apenas 1 variável**:
   ```env
   VIDEO_WORKER_DISPATCH_MODE=poll
   ```
2. Na VM Ubuntu da Oracle Cloud, rode o **mesmo container** em modo daemon:
   ```bash
   docker build -t egregora-video-worker ./video-worker
   docker run -d --name egregora-video-worker --restart unless-stopped \
     -e WORKER_MODE=poll \
     -e POLL_INTERVAL_SEC=15 \
     -e PORTAL_API_BASE_URL="https://portal.cosmoalmatv.com.br" \
     -e VIDEO_WORKER_SECRET="MESMO_SEGREDO_FORTE" \
     -e PAUTAS_GEMINI_API_KEY="SUA_CHAVE_GEMINI" \
     -e GOOGLE_DRIVE_SERVICE_ACCOUNT_B64="BASE64_DA_SERVICE_ACCOUNT" \
     egregora-video-worker
   ```
Pronto! A fila no MySQL passa a ser consumida automaticamente pela Oracle Cloud com 24 GB de RAM e custo zero.
