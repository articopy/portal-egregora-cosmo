#!/usr/bin/env node
/**
 * Inicializa o banco de dados MySQL da Hostinger aplicando database/mysql_schema.sql
 * de forma idempotente (CREATE TABLE IF NOT EXISTS / INSERT IGNORE).
 *
 * Uso:
 *   npm run db:init
 *   ou: node scripts/init-db.mjs
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import mysql from "mysql2/promise";

const ROOT = process.cwd();

function loadEnvFile(filename) {
  const p = path.join(ROOT, filename);
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const idx = t.indexOf("=");
    if (idx <= 0) continue;
    const k = t.substring(0, idx).trim();
    let v = t.substring(idx + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnvFile(".env");
loadEnvFile(".env.production");
loadEnvFile(".env.local");

const MYSQL_HOST = (process.env.MYSQL_HOST || "127.0.0.1").trim();
const MYSQL_PORT = Number(process.env.MYSQL_PORT || "3306");
const MYSQL_USER = (process.env.MYSQL_USER || "").trim();
const MYSQL_PASSWORD = process.env.MYSQL_PASSWORD || "";
const MYSQL_DATABASE = (process.env.MYSQL_DATABASE || "").trim();
const MYSQL_SSL = process.env.MYSQL_SSL === "true";

if (!MYSQL_USER || !MYSQL_DATABASE) {
  console.error("[DB Init] ERRO: Defina MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD e MYSQL_DATABASE.");
  process.exit(1);
}

const schemaPath = path.join(ROOT, "database", "mysql_schema.sql");
if (!fs.existsSync(schemaPath)) {
  console.error(`[DB Init] ERRO: Arquivo de schema não encontrado em ${schemaPath}`);
  process.exit(1);
}

function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

async function main() {
  console.log(`[DB Init] Conectando ao MySQL (${MYSQL_HOST}:${MYSQL_PORT}/${MYSQL_DATABASE})...`);
  const conn = await mysql.createConnection({
    host: MYSQL_HOST,
    port: MYSQL_PORT,
    user: MYSQL_USER,
    password: MYSQL_PASSWORD,
    database: MYSQL_DATABASE,
    multipleStatements: true,
    charset: "utf8mb4",
    ...(MYSQL_SSL ? { ssl: { rejectUnauthorized: process.env.MYSQL_SSL_REJECT_UNAUTHORIZED !== "false" } } : {}),
  });

  try {
    const sql = fs.readFileSync(schemaPath, "utf8");
    await conn.query(sql);
    console.log("[DB Init] Schema database/mysql_schema.sql aplicado com sucesso (todas as tabelas garantidas).");

    const seedPath = path.join(ROOT, "database", "seed_initial_data.sql");
    if (fs.existsSync(seedPath)) {
      const [flagRows] = await conn.execute(
        "SELECT `value` FROM portal_configs WHERE `key` = 'initial_seed_v1_applied' LIMIT 1"
      );
      if (!Array.isArray(flagRows) || flagRows.length === 0) {
        const seedSql = fs.readFileSync(seedPath, "utf8");
        await conn.query(seedSql);
        await conn.execute(
          "INSERT INTO portal_configs (`key`, `value`) VALUES ('initial_seed_v1_applied', 'true') ON DUPLICATE KEY UPDATE `value` = 'true'"
        );
        console.log("[DB Init] Seed inicial (4 admins + criadores e dados do Supabase) aplicado com sucesso.");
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
    const adminEmails = Array.from(new Set([...defaultAdmins, ...envAdmins]));
    const initialPass = (process.env.ADMIN_INITIAL_PASSWORD || "").trim();

    for (const email of adminEmails) {
      const [rows] = await conn.execute(
        `SELECT id, password_hash FROM auth_users WHERE LOWER(email) = ? LIMIT 1`,
        [email]
      );
      if (Array.isArray(rows) && rows.length > 0) {
        const existing = rows[0];
        if (!existing.password_hash && initialPass.length >= 10) {
          await conn.execute(`UPDATE auth_users SET password_hash = ?, role = 'admin', ativo = 1 WHERE id = ?`, [
            hashPasswordScrypt(initialPass),
            existing.id,
          ]);
          console.log(`[DB Init] Senha inicial aplicada ao administrador: ${email}`);
        }
      } else {
        const passHash = initialPass.length >= 10 ? hashPasswordScrypt(initialPass) : null;
        await conn.execute(
          `INSERT INTO auth_users (id, email, nome, password_hash, role, ativo)
           VALUES (?, ?, ?, ?, 'admin', 1)`,
          [crypto.randomUUID(), email, email.split("@")[0], passHash]
        );
        console.log(`[DB Init] Administrador provisionado em auth_users: ${email}`);
      }
    }

    const [tables] = await conn.query("SHOW TABLES");
    console.log(`[DB Init] Total de tabelas ativas no banco '${MYSQL_DATABASE}': ${Array.isArray(tables) ? tables.length : 0}`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("[DB Init] Falha ao inicializar o banco MySQL:", err.message);
  process.exit(1);
});
