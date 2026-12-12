#!/usr/bin/env node
/**
 * Cria ou redefine a senha de um administrador no MySQL (tabela auth_users).
 *
 * Uso:
 *   node scripts/seed-admin.mjs admin@portal.cosmoalmatv.com.br "SenhaForte!2026" "Nome Admin"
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

loadEnvFile(".env.local");
loadEnvFile(".env");

const [, , rawEmail, rawPassword, rawName] = process.argv;

if (!rawEmail || !rawPassword) {
  console.error('Uso: node scripts/seed-admin.mjs <email> "<senha_forte>" [nome]');
  process.exit(1);
}

if (rawPassword.length < 10) {
  console.error("[ERRO] A senha deve ter pelo menos 10 caracteres.");
  process.exit(1);
}

const email = rawEmail.trim().toLowerCase();
const nome = (rawName || email.split("@")[0]).trim();
const salt = crypto.randomBytes(16).toString("hex");
const derived = crypto.scryptSync(rawPassword, salt, 64).toString("hex");
const passwordHash = `scrypt$${salt}$${derived}`;

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.MYSQL_HOST || "127.0.0.1",
    port: Number(process.env.MYSQL_PORT || "3306"),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    charset: "utf8mb4",
  });

  try {
    await conn.execute(
      `INSERT INTO auth_users (id, email, nome, password_hash, role, ativo, failed_login_attempts, locked_until)
       VALUES (?, ?, ?, ?, 'admin', 1, 0, NULL)
       ON DUPLICATE KEY UPDATE
         nome = VALUES(nome),
         password_hash = VALUES(password_hash),
         role = 'admin',
         ativo = 1,
         failed_login_attempts = 0,
         locked_until = NULL`,
      [crypto.randomUUID(), email, nome, passwordHash]
    );
    console.log(`[OK] Administrador configurado com sucesso: ${email}`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("[ERRO]", err.message);
  process.exit(1);
});
