import os
import time
from typing import Any, Dict, Optional
import requests


class PortalClient:
    """Cliente HTTPS autenticado (fail-closed) para comunicação Worker <-> Portal Egrégora."""

    def __init__(self) -> None:
        self.base_url = os.environ.get("PORTAL_API_BASE_URL", "").strip().rstrip("/")
        self.secret = os.environ.get("VIDEO_WORKER_SECRET", "").strip()
        if not self.base_url:
            raise RuntimeError("PORTAL_API_BASE_URL não configurada.")
        if not self.secret or len(self.secret) < 24:
            raise RuntimeError("VIDEO_WORKER_SECRET ausente ou muito curto.")
        self.session = requests.Session()
        self.session.headers.update(
            {
                "Authorization": f"Bearer {self.secret}",
                "Content-Type": "application/json",
                "User-Agent": "EgregoraVideoWorker/1.0",
            }
        )

    def _request(self, method: str, path: str, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        url = f"{self.base_url}{path}"
        last_err: Optional[Exception] = None
        for attempt in range(1, 4):
            try:
                res = self.session.request(method, url, json=payload, timeout=45)
                if res.status_code in (409, 404) and path.endswith("/claim"):
                    return {"job": None, "status_code": res.status_code}
                res.raise_for_status()
                return res.json() if res.content else {}
            except Exception as exc:
                last_err = exc
                if attempt < 3:
                    time.sleep(attempt * 2)
        raise RuntimeError(f"Falha na comunicação com o Portal ({method} {path}): {last_err}")

    def claim_job(self, job_id: Optional[str] = None, phase: Optional[str] = None) -> Optional[Dict[str, Any]]:
        body: Dict[str, Any] = {}
        if job_id:
            body["job_id"] = job_id
        if phase:
            body["phase"] = phase
        data = self._request("POST", "/api/worker/video-jobs/claim", body)
        return data.get("job")

    def report_progress(self, job_id: str, status: str, progress_pct: int, progress_label: str) -> None:
        self._request(
            "PATCH",
            f"/api/worker/video-jobs/{job_id}/progress",
            {
                "status": status,
                "progress_pct": int(max(0, min(99, progress_pct))),
                "progress_label": progress_label[:160],
            },
        )

    def submit_plan(
        self,
        job_id: str,
        edit_plan: Dict[str, Any],
        transcript_txt: str,
        transcript_srt: str,
        chapters: list,
        duration_original_sec: float,
        duration_final_sec: float,
        retakes_removed_count: int,
        pause_for_approval: bool,
    ) -> Dict[str, Any]:
        return self._request(
            "POST",
            f"/api/worker/video-jobs/{job_id}/plan",
            {
                "edit_plan": edit_plan,
                "transcript_txt": transcript_txt,
                "transcript_srt": transcript_srt,
                "chapters": chapters,
                "duration_original_sec": round(duration_original_sec, 2),
                "duration_final_sec": round(duration_final_sec, 2),
                "retakes_removed_count": int(retakes_removed_count),
                "pause_for_approval": pause_for_approval,
            },
        )

    def complete_job(self, job_id: str, payload: Dict[str, Any]) -> None:
        self._request("POST", f"/api/worker/video-jobs/{job_id}/complete", payload)

    def get_fresh_drive_token(self) -> Optional[str]:
        try:
            data = self._request("GET", "/api/worker/video-jobs/drive-token")
            tok = data.get("access_token")
            return str(tok).strip() if tok else None
        except Exception as exc:
            print(f"[PortalClient] Aviso ao renovar token Drive antes do upload: {exc}", flush=True)
            return None

    def download_broll_asset(self, job_id: str, filename: str, dest_path) -> Optional[Any]:
        """Baixa uma imagem B-Roll aprovada do storage protegido do Portal."""
        from pathlib import Path
        from urllib.parse import quote

        url = f"{self.base_url}/api/worker/video-jobs/{quote(str(job_id), safe='')}/brolls/{quote(str(filename), safe='')}"
        dest = Path(dest_path)
        dest.parent.mkdir(parents=True, exist_ok=True)
        for attempt in range(1, 4):
            try:
                res = self.session.get(url, timeout=45)
                if res.status_code == 404:
                    print(f"[PortalClient] B-Roll não encontrado no Portal: {filename}", flush=True)
                    return None
                res.raise_for_status()
                dest.write_bytes(res.content)
                return dest
            except Exception as exc:
                if attempt < 3:
                    time.sleep(attempt * 2)
                else:
                    print(f"[PortalClient] Falha ao baixar B-Roll {filename}: {exc}", flush=True)
        return None

    def fail_job(self, job_id: str, error_message: str) -> None:
        try:
            self._request(
                "POST",
                f"/api/worker/video-jobs/{job_id}/fail",
                {"error_message": str(error_message)[:1500]},
            )
        except Exception as exc:
            print(f"[PortalClient] Erro ao reportar falha do job {job_id}: {exc}", flush=True)
