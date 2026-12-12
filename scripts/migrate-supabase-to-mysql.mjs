#!/usr/bin/env node
/**
 * Script de Migração Única: Supabase (PostgreSQL) -> MySQL Hostinger
 *
 * Uso:
 *   node scripts/migrate-supabase-to-mysql.mjs [--apply-schema] [--migrate-files]
 *
 * Requisitos (.env.local ou variáveis de ambiente):
 *   Origem (Supabase): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (ou SUPABASE_ANON_KEY)
 *   Destino (MySQL):   MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE
 *   Opcional:          STORAGE_DIR (padrão ./storage/treinamentos), ADMIN_EMAILS, ADMIN_INITIAL_PASSWORD
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import mysql from "mysql2/promise";

const ROOT = process.cwd();

function loadEnvFile(filename) {
  const p = path.join(ROOT, filename);
  if (!fs.existsSync(p)) return;
  const content = fs.readFileSync(p, "utf8");
  for (const line of content.split(/\r?\n/)) {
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

const APPLY_SCHEMA = process.argv.includes("--apply-schema");
const MIGRATE_FILES = process.argv.includes("--migrate-files");

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

const MYSQL_HOST = process.env.MYSQL_HOST || "127.0.0.1";
const MYSQL_PORT = Number(process.env.MYSQL_PORT || "3306");
const MYSQL_USER = process.env.MYSQL_USER || "";
const MYSQL_PASSWORD = process.env.MYSQL_PASSWORD || "";
const MYSQL_DATABASE = process.env.MYSQL_DATABASE || "";
const STORAGE_DIR = process.env.STORAGE_DIR || path.join(ROOT, "storage", "treinamentos");

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("[ERRO] Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (ou SUPABASE_ANON_KEY).");
  process.exit(1);
}
if (!MYSQL_USER || !MYSQL_DATABASE) {
  console.error("[ERRO] Defina MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD e MYSQL_DATABASE.");
  process.exit(1);
}

function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function toMysqlDatetime(val) {
  if (!val) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 23).replace("T", " ");
}

function toMysqlDate(val) {
  if (!val) return null;
  const s = String(val);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

async function fetchSupabaseTable(table) {
  const rows = [];
  const pageSize = 1000;
  let offset = 0;
  while (true) {
    const url = `${SUPABASE_URL}/rest/v1/${table}?select=*`;
    const res = await fetch(url, {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        Range: `${offset}-${offset + pageSize - 1}`,
      },
    });
    if (res.status === 404 || res.status === 400) {
      const txt = await res.text();
      if (txt.includes("does not exist") || txt.includes("Could not find the table")) {
        console.warn(`[AVISO] Tabela '${table}' não encontrada no Supabase — ignorando.`);
        return [];
      }
      throw new Error(`Erro Supabase (${table} ${res.status}): ${txt}`);
    }
    if (!res.ok) {
      throw new Error(`Erro Supabase (${table} ${res.status}): ${await res.text()}`);
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    rows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}

const TABLE_SPECS = [
  {
    name: "condominos",
    cols: [
      "id", "nome_completo", "nome_comercial", "razao_social", "cnpj_cpf", "email", "telefone",
      "status", "asaas_id", "zapsign_doc_id", "zapsign_sign_url", "youtube_id", "chave_pix",
      "contrato_path", "genero", "estado_civil", "cep", "endereco", "cidade", "uf", "pais",
      "boas_vindas_enviada", "boas_vindas_enviada_em", "drive_folder_url", "perfil_editorial", "data_onboarding",
    ],
    boolCols: ["boas_vindas_enviada"],
    datetimeCols: ["boas_vindas_enviada_em", "data_onboarding"],
    jsonCols: ["perfil_editorial"],
  },
  {
    name: "entregas_video",
    cols: ["id", "condomino_id", "semana_codigo", "qtd_entregue", "status_valido"],
    boolCols: ["status_valido"],
  },
  {
    name: "fechamentos_financeiros",
    cols: [
      "id", "mes_referencia", "receita_bruta_adsense", "retencao_adm_30",
      "fundo_partilha_70", "valor_por_condomino", "qtd_condominos_ativos", "data_fechamento",
    ],
    datetimeCols: ["data_fechamento"],
  },
  {
    name: "portal_configs",
    cols: ["key", "value", "updated_at"],
    datetimeCols: ["updated_at"],
  },
  {
    name: "categorias_financeiras",
    cols: ["id", "nome", "tipo", "created_at"],
    datetimeCols: ["created_at"],
  },
  {
    name: "transacoes_financeiras",
    cols: [
      "id", "data_transacao", "tipo", "descricao", "valor", "categoria",
      "status", "origem", "asaas_id", "mes_referencia", "created_at",
    ],
    dateCols: ["data_transacao"],
    datetimeCols: ["created_at"],
  },
  {
    name: "treinamento_modulos",
    cols: ["id", "titulo", "descricao", "icone", "ordem", "obrigatorio", "ativo", "created_at"],
    boolCols: ["obrigatorio", "ativo"],
    datetimeCols: ["created_at"],
  },
  {
    name: "treinamento_aulas",
    cols: [
      "id", "modulo_id", "titulo", "descricao", "video_provider", "video_url",
      "thumbnail_url", "duracao_minutos", "ordem", "materiais_anexos", "created_at",
    ],
    jsonCols: ["materiais_anexos"],
    datetimeCols: ["created_at"],
  },
  {
    name: "treinamento_progresso",
    cols: ["id", "condomino_id", "aula_id", "concluido", "concluido_em", "updated_at"],
    boolCols: ["concluido"],
    datetimeCols: ["concluido_em", "updated_at"],
  },
  {
    name: "treinamento_comentarios",
    cols: ["id", "aula_id", "autor_id", "autor_nome", "autor_role", "comentario", "resposta_de_id", "created_at"],
    datetimeCols: ["created_at"],
  },
  {
    name: "editores",
    cols: ["id", "nome", "email", "telefone", "chave_pix", "valor_padrao", "status", "observacoes", "created_at"],
    datetimeCols: ["created_at"],
  },
  {
    name: "demandas_edicao",
    cols: [
      "id", "condomino_id", "editor_id", "titulo", "drive_folder_url", "prazo_estimado", "valor",
      "instrucoes", "status", "check_transcricao", "check_aprovado_criador", "concluido_em",
      "mes_competencia", "notificacao_email_enviada", "notificacao_email_enviada_em", "created_at",
    ],
    boolCols: ["check_transcricao", "check_aprovado_criador", "notificacao_email_enviada"],
    dateCols: ["prazo_estimado"],
    datetimeCols: ["concluido_em", "notificacao_email_enviada_em", "created_at"],
  },
  {
    name: "fechamentos_editores",
    cols: [
      "id", "editor_id", "mes_competencia", "qtd_videos", "valor_total", "status_pagamento",
      "pago_em", "comprovante_url", "observacoes", "extrato_enviado_em", "transacao_id", "created_at",
    ],
    datetimeCols: ["pago_em", "extrato_enviado_em", "created_at"],
  },
  {
    name: "socios",
    cols: ["id", "nome", "email", "telefone", "ativo", "notificar_email", "created_at"],
    boolCols: ["ativo", "notificar_email"],
    datetimeCols: ["created_at"],
  },
  {
    name: "convites_onboarding",
    cols: ["id", "token", "email", "nome_destinatario", "criado_por", "usado", "usado_em", "condomino_id", "expira_em", "criado_em"],
    boolCols: ["usado"],
    datetimeCols: ["usado_em", "expira_em", "criado_em"],
  },
  {
    name: "pautas_sugeridas",
    cols: [
      "id", "condomino_id", "nicho_programa", "titulo_principal", "titulos_alternativos",
      "sinopse", "justificativa_viral", "gancho_30s", "status", "data_geracao", "expira_em", "created_at",
    ],
    jsonCols: ["titulos_alternativos"],
    dateCols: ["data_geracao", "expira_em"],
    datetimeCols: ["created_at"],
  },
  {
    name: "roteiros_criador",
    cols: [
      "id", "condomino_id", "pauta_origem_id", "titulo", "conteudo_blocos_markdown",
      "texto_teleprompter", "shorts_spin_off", "status", "created_at", "updated_at",
    ],
    datetimeCols: ["created_at", "updated_at"],
  },
  {
    name: "system_logs",
    cols: ["id", "tipo", "mensagem", "timestamp"],
    datetimeCols: ["timestamp"],
  },
];

async function maybeDownloadAttachment(att) {
  if (!att || typeof att.url !== "string" || !att.url.includes("/storage/v1/object/")) return att;
  try {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
    const res = await fetch(att.url);
    if (!res.ok) return att;
    const buf = Buffer.from(await res.arrayBuffer());
    const rawName = decodeURIComponent(att.url.split("/").pop()?.split("?")[0] || `anexo_${Date.now()}.bin`);
    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const dest = path.join(STORAGE_DIR, safeName);
    fs.writeFileSync(dest, buf);
    console.log(`  [Storage] Migrado arquivo: ${safeName} (${buf.length} bytes)`);
    return { ...att, url: `/api/treinamentos/arquivos/${encodeURIComponent(safeName)}` };
  } catch (e) {
    console.warn(`  [Storage] Falha ao baixar ${att.url}:`, e.message);
    return att;
  }
}

async function main() {
  const conn = await mysql.createConnection({
    host: MYSQL_HOST,
    port: MYSQL_PORT,
    user: MYSQL_USER,
    password: MYSQL_PASSWORD,
    database: MYSQL_DATABASE,
    multipleStatements: true,
    charset: "utf8mb4",
  });

  try {
    if (APPLY_SCHEMA) {
      console.log("[Schema] Aplicando database/mysql_schema.sql...");
      const sql = fs.readFileSync(path.join(ROOT, "database", "mysql_schema.sql"), "utf8");
      await conn.query(sql);
      console.log("[Schema] Aplicado com sucesso.");
    }

    await conn.query("SET FOREIGN_KEY_CHECKS = 0");
    const summary = [];

    for (const spec of TABLE_SPECS) {
      console.log(`\n[Tabela] Lendo '${spec.name}' do Supabase...`);
      const rows = await fetchSupabaseTable(spec.name);
      console.log(`  -> ${rows.length} registro(s) encontrado(s).`);

      const colList = spec.cols.map((c) => `\`${c}\``).join(", ");
      const placeholders = spec.cols.map(() => "?").join(", ");
      const updateClause = spec.cols
        .filter((c) => c !== "id" && c !== "key")
        .map((c) => `\`${c}\` = VALUES(\`${c}\`)`)
        .join(", ");

      const insertSql = `INSERT INTO \`${spec.name}\` (${colList}) VALUES (${placeholders}) ON DUPLICATE KEY UPDATE ${updateClause}`;

      let inserted = 0;
      for (const row of rows) {
        if (spec.name === "treinamento_aulas" && MIGRATE_FILES && Array.isArray(row.materiais_anexos)) {
          const updated = [];
          for (const att of row.materiais_anexos) {
            updated.push(await maybeDownloadAttachment(att));
          }
          row.materiais_anexos = updated;
        }

        const values = spec.cols.map((col) => {
          let v = row[col];
          if (v === undefined) v = null;
          if (col === "id" && !v && spec.name !== "entregas_video" && spec.name !== "fechamentos_financeiros") {
            v = crypto.randomUUID();
          }
          if (spec.name === "transacoes_financeiras" && col === "origem" && !v) {
            return "MANUAL";
          }
          if (spec.boolCols?.includes(col)) {
            return v ? 1 : 0;
          }
          if (spec.datetimeCols?.includes(col)) {
            return toMysqlDatetime(v);
          }
          if (spec.dateCols?.includes(col)) {
            return toMysqlDate(v);
          }
          if (spec.jsonCols?.includes(col)) {
            return v === null ? null : JSON.stringify(v);
          }
          return v;
        });

        await conn.execute(insertSql, values);
        inserted++;
      }

      const [countRows] = await conn.query(`SELECT COUNT(*) AS total FROM \`${spec.name}\``);
      const mysqlCount = Number(countRows[0].total);
      summary.push({ table: spec.name, supabase: rows.length, mysql: mysqlCount, ok: mysqlCount >= rows.length });
      console.log(`  -> Importados: ${inserted} | Total no MySQL: ${mysqlCount}`);
    }

    // Popular auth_users a partir de ADMIN_EMAILS e condominos
    console.log("\n[Auth] Provisionando auth_users...");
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
    const initialPass = process.env.ADMIN_INITIAL_PASSWORD || "";
    const passwordHash = initialPass ? hashPasswordScrypt(initialPass) : null;

    for (const email of allAdmins) {
      await conn.execute(
        `INSERT INTO auth_users (id, email, nome, password_hash, role, ativo)
         VALUES (?, ?, ?, ?, 'admin', 1)
         ON DUPLICATE KEY UPDATE role = 'admin', ativo = 1`,
        [crypto.randomUUID(), email, email.split("@")[0], passwordHash]
      );
    }

    const [conds] = await conn.query("SELECT id, email, nome_comercial, nome_completo FROM condominos");
    for (const c of conds) {
      if (!c.email) continue;
      const email = String(c.email).trim().toLowerCase();
      await conn.execute(
        `INSERT INTO auth_users (id, email, nome, role, condomino_id, ativo)
         VALUES (?, ?, ?, 'creator', ?, 1)
         ON DUPLICATE KEY UPDATE condomino_id = COALESCE(condomino_id, VALUES(condomino_id))`,
        [crypto.randomUUID(), email, c.nome_comercial || c.nome_completo, c.id]
      );
    }

    await conn.query("SET FOREIGN_KEY_CHECKS = 1");

    console.log("\n=== RESUMO DA MIGRAÇÃO (Supabase -> MySQL) ===");
    console.table(summary);
    if (!initialPass) {
      console.log(
        "\n[IMPORTANTE] Defina a senha dos administradores executando:\n" +
        "  node scripts/seed-admin.mjs seu-email@dominio.com SuaSenhaForte123!"
      );
    }
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("[ERRO FATAL NA MIGRAÇÃO]:", err);
  process.exit(1);
});
