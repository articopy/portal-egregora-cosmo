import { execute, query, queryOne } from "../db";
import { fetchWeeklyUploadsCount } from "./youtube";

interface AuditResult {
  condomino: string;
  semana: string;
  qtd_entregue: number;
  old_status: string;
  new_status: string;
  status_valido: boolean;
}

export async function runWeeklyYoutubeAudit(
  mockOverrideUploads: Record<string, number> | null = null
): Promise<any> {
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
  const year = today.getFullYear();
  const semanaCodigo = `${year}-W${String(weekNum).padStart(2, "0")}`;

  const sevenDaysAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
  const publishedAfterStr = sevenDaysAgo.toISOString();

  const condominos = await query<any>(`SELECT * FROM condominos`);
  const results: AuditResult[] = [];

  for (const c of condominos) {
    if (c.status !== "ATIVO_ADIMPLENTE" && c.status !== "BLOQUEADO_ASSIDUIDADE") {
      continue;
    }

    let uploadsCount = 2;
    if (mockOverrideUploads && mockOverrideUploads[c.id] !== undefined) {
      uploadsCount = mockOverrideUploads[c.id];
    } else {
      const youtubeId = c.youtube_id || `mock_chan_${c.nome_comercial.toLowerCase()}`;
      uploadsCount = await fetchWeeklyUploadsCount(youtubeId, publishedAfterStr);
    }

    const isValid = uploadsCount >= 1;
    const oldStatus = c.status;
    let newStatus = oldStatus;

    if (!isValid) {
      newStatus = "BLOQUEADO_ASSIDUIDADE";
    } else if (oldStatus === "BLOQUEADO_ASSIDUIDADE") {
      newStatus = "ATIVO_ADIMPLENTE";
    }

    const existingEntry = await queryOne<any>(
      `SELECT id FROM entregas_video WHERE condomino_id = ? AND semana_codigo = ? LIMIT 1`,
      [c.id, semanaCodigo]
    );

    if (existingEntry) {
      await execute(
        `UPDATE entregas_video SET qtd_entregue = ?, status_valido = ? WHERE id = ?`,
        [uploadsCount, isValid ? 1 : 0, existingEntry.id]
      );
    } else {
      await execute(
        `INSERT INTO entregas_video (condomino_id, semana_codigo, qtd_entregue, status_valido)
         VALUES (?, ?, ?, ?)`,
        [c.id, semanaCodigo, uploadsCount, isValid ? 1 : 0]
      );
    }

    if (newStatus !== oldStatus) {
      await execute(`UPDATE condominos SET status = ? WHERE id = ?`, [newStatus, c.id]);
    }

    results.push({
      condomino: c.nome_comercial,
      semana: semanaCodigo,
      qtd_entregue: uploadsCount,
      old_status: oldStatus,
      new_status: newStatus,
      status_valido: isValid,
    });
  }

  return {
    status: "success",
    semana: semanaCodigo,
    audited_count: results.length,
    details: results,
  };
}
