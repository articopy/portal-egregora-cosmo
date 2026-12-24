import { getGoogleCloudPlatformAccessToken, getGoogleServiceAccountCreds } from "./google-drive";

export type VideoWorkerDispatchMode = "cloud_run_job" | "poll";

export interface DispatchVideoJobResult {
  dispatched: boolean;
  mode: VideoWorkerDispatchMode;
  executionId: string | null;
  message: string;
}

export function getVideoWorkerDispatchMode(): VideoWorkerDispatchMode {
  const raw = (process.env.VIDEO_WORKER_DISPATCH_MODE || "cloud_run_job").trim().toLowerCase();
  return raw === "poll" ? "poll" : "cloud_run_job";
}

/**
 * Despacha um job de edição de vídeo para o motor externo:
 * - `cloud_run_job` (Fase Inicial — Google Cloud Run Jobs): dispara o container sob demanda via API v2.
 * - `poll` (Migração Futura — Oracle Cloud Always Free): mantém `QUEUED` no MySQL para o daemon puxar.
 */
export async function dispatchVideoEditJob(params: {
  jobId: string;
  phase: "full" | "plan_only" | "render_only";
}): Promise<DispatchVideoJobResult> {
  const mode = getVideoWorkerDispatchMode();

  if (mode === "poll") {
    return {
      dispatched: true,
      mode: "poll",
      executionId: null,
      message: "Job enfileirado no MySQL aguardando worker em modo poll (Oracle/Local).",
    };
  }

  const creds = getGoogleServiceAccountCreds();
  const projectId = (process.env.GCP_PROJECT_ID || creds?.project_id || "").trim();
  const region = (process.env.GCP_REGION || "us-central1").trim();
  const jobName = (process.env.GCP_CLOUD_RUN_JOB_NAME || "egregora-video-worker").trim();

  if (!projectId || !creds) {
    return {
      dispatched: false,
      mode: "cloud_run_job",
      executionId: null,
      message:
        "Job criado na fila do MySQL, mas Cloud Run Jobs ainda não está configurado (defina GCP_PROJECT_ID e GOOGLE_DRIVE_SERVICE_ACCOUNT_B64).",
    };
  }

  const token = await getGoogleCloudPlatformAccessToken();
  const endpoint = `https://${encodeURIComponent(region)}-run.googleapis.com/v2/projects/${encodeURIComponent(
    projectId
  )}/locations/${encodeURIComponent(region)}/jobs/${encodeURIComponent(jobName)}:run`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      overrides: {
        containerOverrides: [
          {
            env: [
              { name: "JOB_ID", value: params.jobId },
              { name: "JOB_PHASE", value: params.phase },
            ],
          },
        ],
        taskCount: 1,
      },
    }),
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Falha ao acionar Google Cloud Run Job (${jobName}): ${errMsg}`);
  }

  const executionId = String(data?.metadata?.name || data?.name || "").trim() || null;

  return {
    dispatched: true,
    mode: "cloud_run_job",
    executionId,
    message: "Google Cloud Run Job acionado com sucesso.",
  };
}
