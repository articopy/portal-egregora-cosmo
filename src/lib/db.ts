import mysql, { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import crypto from "crypto";
import dns from "dns";
import fs from "fs";
import path from "path";

try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
  // ignora em runtimes sem suporte
}

declare global {
  var __egregoraMysqlPool: Pool | undefined;
  var __egregoraSchemaInitPromise: Promise<void> | undefined;
  var __egregoraSchemaReady: boolean | undefined;
}

function getMysqlConfig() {
  const host = (process.env.MYSQL_HOST || "127.0.0.1").trim();
  const port = Number(process.env.MYSQL_PORT || "3306");
  const user = (process.env.MYSQL_USER || "").trim();
  const password = process.env.MYSQL_PASSWORD || "";
  const database = (process.env.MYSQL_DATABASE || "").trim();
  const connectionLimit = Math.max(2, Math.min(20, Number(process.env.MYSQL_CONNECTION_LIMIT || "8")));
  const useSsl = process.env.MYSQL_SSL === "true";
  return { host, port, user, password, database, connectionLimit, useSsl };
}

function createMysqlPool(): Pool {
  const cfg = getMysqlConfig();

  if (!cfg.user || !cfg.database) {
    console.warn(
      "[MySQL] Variáveis MYSQL_USER e/ou MYSQL_DATABASE não configuradas. Configure o banco MySQL da Hostinger."
    );
  }

  return mysql.createPool({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    waitForConnections: true,
    connectionLimit: cfg.connectionLimit,
    queueLimit: 50,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    charset: "utf8mb4",
    timezone: "Z",
    dateStrings: false,
    multipleStatements: false,
    ...(cfg.useSsl ? { ssl: { rejectUnauthorized: process.env.MYSQL_SSL_REJECT_UNAUTHORIZED !== "false" } } : {}),
  });
}

function assertMysqlEnv() {
  const cfg = getMysqlConfig();
  if (!cfg.user || !cfg.database) {
    const err: any = new Error(
      "Variáveis MYSQL_USER e/ou MYSQL_DATABASE não configuradas no servidor."
    );
    err.code = "MYSQL_ENV_MISSING";
    throw err;
  }
}

/**
 * Garante de forma idempotente (uma única vez por processo) que todas as tabelas
 * de database/mysql_schema.sql existam no MySQL, funcionando tanto com `node server.js`
 * quanto com `next start` ou `next dev`.
 */
export async function ensureMysqlSchema(): Promise<void> {
  if (globalThis.__egregoraSchemaReady || process.env.AUTO_INIT_DB === "false") {
    return;
  }

  assertMysqlEnv();

  if (!globalThis.__egregoraSchemaInitPromise) {
    globalThis.__egregoraSchemaInitPromise = (async () => {
      const cfg = getMysqlConfig();
      const schemaPath = path.join(process.cwd(), "database", "mysql_schema.sql");
      if (!fs.existsSync(schemaPath)) {
        globalThis.__egregoraSchemaReady = true;
        return;
      }

      const conn = await mysql.createConnection({
        host: cfg.host,
        port: cfg.port,
        user: cfg.user,
        password: cfg.password,
        database: cfg.database,
        multipleStatements: true,
        charset: "utf8mb4",
        ...(cfg.useSsl
          ? { ssl: { rejectUnauthorized: process.env.MYSQL_SSL_REJECT_UNAUTHORIZED !== "false" } }
          : {}),
      });

      try {
        const sql = fs.readFileSync(schemaPath, "utf8");
        await conn.query(sql);

        // Migrações incrementais idempotentes para bancos já existentes em produção
        const incrementalColumns: Array<{ table: string; column: string; ddl: string }> = [
          {
            table: "demandas_edicao",
            column: "rota_edicao",
            ddl: "ALTER TABLE `demandas_edicao` ADD COLUMN `rota_edicao` VARCHAR(32) NOT NULL DEFAULT 'EXTERNA' AFTER `notificacao_email_enviada_em`",
          },
          {
            table: "demandas_edicao",
            column: "active_edit_job_id",
            ddl: "ALTER TABLE `demandas_edicao` ADD COLUMN `active_edit_job_id` CHAR(36) DEFAULT NULL AFTER `rota_edicao`",
          },
          {
            table: "demandas_edicao",
            column: "video_editado_drive_file_id",
            ddl: "ALTER TABLE `demandas_edicao` ADD COLUMN `video_editado_drive_file_id` VARCHAR(128) DEFAULT NULL AFTER `active_edit_job_id`",
          },
          {
            table: "demandas_edicao",
            column: "video_editado_drive_url",
            ddl: "ALTER TABLE `demandas_edicao` ADD COLUMN `video_editado_drive_url` TEXT DEFAULT NULL AFTER `video_editado_drive_file_id`",
          },
          {
            table: "video_edit_jobs",
            column: "source_drive_files_json",
            ddl: "ALTER TABLE `video_edit_jobs` ADD COLUMN `source_drive_files_json` JSON DEFAULT NULL AFTER `source_drive_file_name`",
          },
          {
            table: "fechamentos_financeiros",
            column: "receita_liquida_loja",
            ddl: "ALTER TABLE `fechamentos_financeiros` ADD COLUMN `receita_liquida_loja` DOUBLE NOT NULL DEFAULT 0 AFTER `receita_bruta_adsense`",
          },
          {
            table: "fechamentos_financeiros",
            column: "observacoes",
            ddl: "ALTER TABLE `fechamentos_financeiros` ADD COLUMN `observacoes` TEXT DEFAULT NULL AFTER `qtd_condominos_ativos`",
          },
        ];

        for (const col of incrementalColumns) {
          try {
            const [existingCol] = await conn.execute<RowDataPacket[]>(
              `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
               WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
              [col.table, col.column]
            );
            if (existingCol.length === 0) {
              await conn.execute(col.ddl);
            }
          } catch (migErr) {
            console.warn(`[MySQL] Aviso na migração incremental ${col.table}.${col.column}:`, migErr);
          }
        }

        // Executa seed inicial único (4 admins + criadores e dados importados do Supabase) se presente
        const seedPath = path.join(process.cwd(), "database", "seed_initial_data.sql");
        if (fs.existsSync(seedPath)) {
          const [flagRows] = await conn.execute<RowDataPacket[]>(
            "SELECT `value` FROM portal_configs WHERE `key` = 'initial_seed_v1_applied' LIMIT 1"
          );
          if (flagRows.length === 0) {
            const seedSql = fs.readFileSync(seedPath, "utf8");
            await conn.query(seedSql);
            await conn.execute(
              "INSERT INTO portal_configs (`key`, `value`) VALUES ('initial_seed_v1_applied', 'true') ON DUPLICATE KEY UPDATE `value` = 'true'"
            );
            console.log("[MySQL] Seed inicial (4 admins + criadores e dados do Supabase) aplicado com sucesso.");
          }
        }

        const defaultAdmins = [
          "admin@portal.cosmoalmatv.com.br",
          "alexandre.p@portal.cosmoalmatv.com.br",
          "marcos.caram@portal.cosmoalmatv.com.br",
          "carlos.falcon@portal.cosmoalmatv.com.br",
          "articopyagencia@gmail.com",
          "marcos.caram@gmail.com",
          "alexandre.tjk@gmail.com",
        ];
        const envAdmins = (process.env.ADMIN_EMAILS || "")
          .split(",")
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean);
        const allAdmins = Array.from(new Set([...defaultAdmins, ...envAdmins]));
        const initialPass = (process.env.ADMIN_INITIAL_PASSWORD || "").trim();

        const hashPass = () => {
          const salt = crypto.randomBytes(16).toString("hex");
          const derived = crypto.scryptSync(initialPass, salt, 64).toString("hex");
          return `scrypt$${salt}$${derived}`;
        };

        for (const email of allAdmins) {
          const [rows] = await conn.execute<RowDataPacket[]>(
            `SELECT id, password_hash FROM auth_users WHERE LOWER(email) = ? LIMIT 1`,
            [email]
          );
          if (rows.length > 0) {
            if (!rows[0].password_hash && initialPass.length >= 10) {
              await conn.execute(
                `UPDATE auth_users SET password_hash = ?, role = 'admin', ativo = 1 WHERE id = ?`,
                [hashPass(), rows[0].id]
              );
            }
          } else {
            await conn.execute(
              `INSERT INTO auth_users (id, email, nome, password_hash, role, ativo)
               VALUES (?, ?, ?, ?, 'admin', 1)`,
              [
                crypto.randomUUID(),
                email,
                email.split("@")[0],
                initialPass.length >= 10 ? hashPass() : null,
              ]
            );
          }
        }

        globalThis.__egregoraSchemaReady = true;
        console.log("[MySQL] Schema inicializado/validado automaticamente.");
      } catch (err) {
        globalThis.__egregoraSchemaInitPromise = undefined;
        throw err;
      } finally {
        await conn.end();
      }
    })();
  }

  await globalThis.__egregoraSchemaInitPromise;
}

export function getPool(): Pool {
  assertMysqlEnv();
  if (!globalThis.__egregoraMysqlPool) {
    globalThis.__egregoraMysqlPool = createMysqlPool();
  }
  return globalThis.__egregoraMysqlPool;
}

/**
 * Executa uma consulta SELECT parametrizada e retorna as linhas tipadas.
 * Use sempre placeholders `?` para proteção contra SQL Injection.
 */
export async function query<T = Record<string, any>>(
  sql: string,
  params: any[] = []
): Promise<T[]> {
  await ensureMysqlSchema();
  const pool = getPool();
  const [rows] = await pool.execute<RowDataPacket[]>(sql, params);
  return rows as unknown as T[];
}

/**
 * Executa uma consulta SELECT parametrizada e retorna a primeira linha ou null.
 */
export async function queryOne<T = Record<string, any>>(
  sql: string,
  params: any[] = []
): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Executa INSERT, UPDATE ou DELETE parametrizado.
 */
export async function execute(
  sql: string,
  params: any[] = []
): Promise<ResultSetHeader> {
  await ensureMysqlSchema();
  const pool = getPool();
  const [result] = await pool.execute<ResultSetHeader>(sql, params);
  return result;
}

/**
 * Executa um bloco dentro de uma transação MySQL (COMMIT automático ou ROLLBACK em erro).
 */
export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>
): Promise<T> {
  await ensureMysqlSchema();
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export function newId(): string {
  return crypto.randomUUID();
}

export function parseJson<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "object") return val as T;
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function toBool(val: unknown): boolean {
  return val === true || val === 1 || val === "1" || val === "true";
}

export function toMysqlDatetime(input?: Date | string | null): string | null {
  if (!input) return null;
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 23).replace("T", " ");
}

export function toMysqlDate(input?: Date | string | null): string | null {
  if (!input) return null;
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}/.test(input)) {
    return input.slice(0, 10);
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export function toIsoString(input?: Date | string | null): string | null {
  if (!input) return null;
  if (input instanceof Date) return input.toISOString();
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? String(input) : d.toISOString();
}
