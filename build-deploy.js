const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT_DIR = __dirname;
const DEPLOY_DIR = path.join(ROOT_DIR, "deploy");
const ZIP_FILE = path.join(ROOT_DIR, "egregora-deploy.zip");

function log(msg) {
  console.log(`[Deploy Script] ${msg}`);
}

function deleteFolderRecursive(directoryPath) {
  if (fs.existsSync(directoryPath)) {
    try {
      fs.rmSync(directoryPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    } catch (e) {
      log(`Aviso ao remover pasta ${directoryPath}: ${e.message}`);
    }
  }
}

function copyFolderSync(from, to, exclude = []) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  fs.readdirSync(from).forEach((element) => {
    if (exclude.includes(element)) return;
    const fromPath = path.join(from, element);
    const toPath = path.join(to, element);
    if (fs.lstatSync(fromPath).isDirectory()) {
      copyFolderSync(fromPath, toPath, exclude);
    } else {
      fs.copyFileSync(fromPath, toPath);
    }
  });
}

try {
  log("Iniciando processo de build customizado para o Hostinger (Custom Server)...");

  // 1. Limpar pastas de deploys anteriores
  if (fs.existsSync(DEPLOY_DIR)) {
    log("Limpando pasta 'deploy' antiga...");
    deleteFolderRecursive(DEPLOY_DIR);
  }
  if (fs.existsSync(ZIP_FILE)) {
    log("Removendo 'egregora-deploy.zip' antigo...");
    fs.unlinkSync(ZIP_FILE);
  }

  // Limpar a pasta .next antes de rodar o build para evitar problemas de cache/permissão
  const nextDirRoot = path.join(ROOT_DIR, ".next");
  if (fs.existsSync(nextDirRoot)) {
    try {
      log("Limpando pasta '.next' de compilações anteriores para evitar erros de cache/EACCES...");
      deleteFolderRecursive(nextDirRoot);
    } catch (e) {
      log("Atenção: Não foi possível remover completamente a pasta '.next' antiga.");
      log("Isso geralmente acontece quando o servidor de desenvolvimento (npm run dev) está ativo.");
      log("Se a compilação a seguir falhar, por favor, desligue o servidor dev temporariamente.");
    }
  }

  // 2. Rodar build do Next.js
  log("Executando 'npm run build'...");
  execSync("npm run build", { stdio: "inherit", cwd: ROOT_DIR });

  // 3. Criar a nova estrutura de deploy
  log("Criando a estrutura da pasta 'deploy'...");
  fs.mkdirSync(DEPLOY_DIR, { recursive: true });

  // Copiar pasta .next (excluindo cache para diminuir o tamanho do ZIP)
  log("Copiando pasta '.next' (excluindo cache)...");
  const nextDir = path.join(ROOT_DIR, ".next");
  const destNextDir = path.join(DEPLOY_DIR, ".next");
  copyFolderSync(nextDir, destNextDir, ["cache"]);

  // Copiar public
  log("Copiando arquivos públicos (public)...");
  const publicDir = path.join(ROOT_DIR, "public");
  const destPublicDir = path.join(DEPLOY_DIR, "public");
  copyFolderSync(publicDir, destPublicDir);

  // Copiar Contrato
  log("Copiando pasta Contrato...");
  const contratoDir = path.join(ROOT_DIR, "Contrato");
  const destContratoDir = path.join(DEPLOY_DIR, "Contrato");
  copyFolderSync(contratoDir, destContratoDir);

  // Copiar editorial-vault (excluindo configurações locais do aplicativo .obsidian)
  const vaultDir = path.join(ROOT_DIR, "editorial-vault");
  if (fs.existsSync(vaultDir)) {
    log("Copiando pasta editorial-vault (excluindo .obsidian)...");
    copyFolderSync(vaultDir, path.join(DEPLOY_DIR, "editorial-vault"), [".obsidian"]);
  }

  // Copiar database e scripts (criação do BD MySQL + seed + migração)
  if (fs.existsSync(path.join(ROOT_DIR, "database"))) {
    log("Copiando pasta 'database' (scripts SQL de criação do BD MySQL)...");
    copyFolderSync(path.join(ROOT_DIR, "database"), path.join(DEPLOY_DIR, "database"));
  }
  if (fs.existsSync(path.join(ROOT_DIR, "scripts"))) {
    log("Copiando pasta 'scripts' (init-db, seed-admin e migrador MySQL)...");
    copyFolderSync(path.join(ROOT_DIR, "scripts"), path.join(DEPLOY_DIR, "scripts"));
  }
  if (fs.existsSync(path.join(ROOT_DIR, ".env.example"))) {
    fs.copyFileSync(path.join(ROOT_DIR, ".env.example"), path.join(DEPLOY_DIR, ".env.example"));
  }

  // Copiar next.config.mjs e configs
  if (fs.existsSync(path.join(ROOT_DIR, "next.config.mjs"))) {
    log("Copiando next.config.mjs...");
    fs.copyFileSync(path.join(ROOT_DIR, "next.config.mjs"), path.join(DEPLOY_DIR, "next.config.mjs"));
  }
  if (fs.existsSync(path.join(ROOT_DIR, "tsconfig.json"))) {
    log("Copiando tsconfig.json...");
    fs.copyFileSync(path.join(ROOT_DIR, "tsconfig.json"), path.join(DEPLOY_DIR, "tsconfig.json"));
  }

  // Criar .npmrc para garantir que o npm install no Hostinger nunca trave em dependências
  log("Criando .npmrc com legacy-peer-deps...");
  fs.writeFileSync(path.join(DEPLOY_DIR, ".npmrc"), "legacy-peer-deps=true\n", "utf8");

  // Copiar package.json e package-lock.json, modificando o script de build para evitar execução no Hostinger
  log("Copiando e otimizando package.json para o deploy no Hostinger...");
  const pkgPath = path.join(ROOT_DIR, "package.json");
  const pkgContent = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  if (pkgContent.scripts) {
    pkgContent.scripts.build = "echo 'Build already completed locally. Skipping.'";
    pkgContent.scripts["build:deploy"] = "echo 'Not applicable on server'";
    pkgContent.scripts.start = "node server.js";
  }
  fs.writeFileSync(
    path.join(DEPLOY_DIR, "package.json"),
    JSON.stringify(pkgContent, null, 2),
    "utf8"
  );
  if (fs.existsSync(path.join(ROOT_DIR, "package-lock.json"))) {
    fs.copyFileSync(path.join(ROOT_DIR, "package-lock.json"), path.join(DEPLOY_DIR, "package-lock.json"));
  }

  // Copiar .env.production apenas como .env se existir (evita duplicação sem ponto)
  const envProductionPath = path.join(ROOT_DIR, ".env.production");
  if (fs.existsSync(envProductionPath)) {
    log("Copiando .env.production para deploy/.env (recomendado configurar variáveis no hPanel)...");
    fs.copyFileSync(envProductionPath, path.join(DEPLOY_DIR, ".env"));
  }

  // 4. Criar o arquivo server.js personalizado na raiz do deploy
  log("Criando server.js personalizado para o Phusion Passenger da Hostinger com suporte a logs...");
  const serverJsContent = `// Otimizacoes para evitar o limite de processos (nproc) no Hostinger / cPanel
process.env.UV_THREADPOOL_SIZE = '1';

const fs = require('fs');
const path = require('path');

// Configura redirecionamento de logs para o arquivo passenger.log na raiz do app
const logFilePath = path.join(__dirname, 'passenger.log');
const logStream = fs.createWriteStream(logFilePath, { flags: 'a' });

function writeToLogFile(prefix, data) {
  const time = new Date().toISOString();
  let logData = data ? data.toString() : '';
  if (!logData.endsWith('\\n')) {
    logData += '\\n';
  }
  try {
    logStream.write(\`[\${time}] [\${prefix}] \${logData}\`);
  } catch (e) {}
}

// Redireciona standard output e standard error
const originalWriteOut = process.stdout.write;
const originalWriteErr = process.stderr.write;

process.stdout.write = function(chunk, encoding, callback) {
  writeToLogFile('STDOUT', chunk);
  return originalWriteOut.apply(process.stdout, arguments);
};

process.stderr.write = function(chunk, encoding, callback) {
  writeToLogFile('STDERR', chunk);
  return originalWriteErr.apply(process.stderr, arguments);
};

// Captura erros não tratados
process.on('uncaughtException', (err) => {
  writeToLogFile('CRITICAL', \`Uncaught Exception: \${err ? err.stack || err : 'Unknown error'}\\n\`);
  try {
    logStream.end(() => {
      process.exit(1);
    });
  } catch (e) {
    process.exit(1);
  }
});

process.on('unhandledRejection', (reason, promise) => {
  writeToLogFile('CRITICAL', \`Unhandled Rejection at: \${promise}, reason: \${reason}\\n\`);
});

console.log('=== INICIANDO SERVIDOR EM PRODUCAO ===');
console.log('Node Version:', process.version);
console.log('Platform:', process.platform);
console.log('Working Directory:', __dirname);
console.log('PORT env:', process.env.PORT);

// Carregar variáveis de ambiente explicitamente do .env para o runtime do Passenger
try {
  const { loadEnvConfig } = require('@next/env');
  loadEnvConfig(__dirname);
} catch (e) {}

const envCandidates = ['.env', '.env.production', 'env.production', '.env.local'];
for (const envName of envCandidates) {
  const envFilePath = path.join(__dirname, envName);
  if (fs.existsSync(envFilePath)) {
    try {
      const fileData = fs.readFileSync(envFilePath, 'utf8');
      fileData.split(/\\r?\\n/).forEach(line => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) return;
        const eq = trimmed.indexOf('=');
        if (eq > 0) {
          const k = trimmed.substring(0, eq).trim();
          let v = trimmed.substring(eq + 1).trim();
          if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
            v = v.slice(1, -1);
          }
          if (v.startsWith('\\\\$')) {
            v = v.substring(1);
          }
          if (!process.env[k]) {
            process.env[k] = v;
          }
        }
      });
      console.log('[Server] Variaveis carregadas de ' + envName);
    } catch (e) {}
  }
}
console.log('Env check: MYSQL_DATABASE=', Boolean(process.env.MYSQL_DATABASE), 'AUTH_SECRET=', Boolean(process.env.AUTH_SECRET));

// Garante pasta protegida de storage fora de public/
try {
  const storageDir = process.env.STORAGE_DIR
    ? path.resolve(process.env.STORAGE_DIR)
    : path.resolve(__dirname, 'storage', 'treinamentos');
  fs.mkdirSync(storageDir, { recursive: true, mode: 0o700 });
} catch (storageErr) {
  console.warn('[Storage] Aviso ao criar pasta de storage:', storageErr && storageErr.message);
}

// Inicialização automática e idempotente do schema MySQL na subida do servidor (Hostinger)
async function autoInitMysqlSchema() {
  if (process.env.AUTO_INIT_DB === 'false') {
    console.log('[DB Auto-Init] Desabilitado via AUTO_INIT_DB=false.');
    return;
  }
  if (!process.env.MYSQL_USER || !process.env.MYSQL_DATABASE) {
    console.warn('[DB Auto-Init] MYSQL_USER/MYSQL_DATABASE ausentes — pulei criação automática. Configure no hPanel e reinicie.');
    return;
  }
  const schemaPath = path.join(__dirname, 'database', 'mysql_schema.sql');
  if (!fs.existsSync(schemaPath)) {
    console.warn('[DB Auto-Init] database/mysql_schema.sql não encontrado.');
    return;
  }
  try {
    const mysql = require('mysql2/promise');
    const crypto = require('crypto');
    const conn = await mysql.createConnection({
      host: (process.env.MYSQL_HOST || '127.0.0.1').trim(),
      port: Number(process.env.MYSQL_PORT || '3306'),
      user: process.env.MYSQL_USER.trim(),
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE.trim(),
      multipleStatements: true,
      charset: 'utf8mb4',
      ...(process.env.MYSQL_SSL === 'true'
        ? { ssl: { rejectUnauthorized: process.env.MYSQL_SSL_REJECT_UNAUTHORIZED !== 'false' } }
        : {}),
    });
    try {
      const sql = fs.readFileSync(schemaPath, 'utf8');
      await conn.query(sql);
      console.log('[DB Auto-Init] Schema MySQL verificado/criado com sucesso.');

      const seedPath = path.join(__dirname, 'database', 'seed_initial_data.sql');
      if (fs.existsSync(seedPath)) {
        const [flagRows] = await conn.execute(
          "SELECT \`value\` FROM portal_configs WHERE \`key\` = 'initial_seed_v1_applied' LIMIT 1"
        );
        if (!Array.isArray(flagRows) || flagRows.length === 0) {
          const seedSql = fs.readFileSync(seedPath, 'utf8');
          await conn.query(seedSql);
          await conn.execute(
            "INSERT INTO portal_configs (\`key\`, \`value\`) VALUES ('initial_seed_v1_applied', 'true') ON DUPLICATE KEY UPDATE \`value\` = 'true'"
          );
          console.log('[DB Auto-Init] Seed inicial (4 admins + criadores e dados do Supabase) importado com sucesso.');
        }
      }

      const initialPass = (process.env.ADMIN_INITIAL_PASSWORD || '').trim();
      const defaultAdmins = [
        'admin@portal.cosmoalmatv.com.br',
        'alexandre.p@portal.cosmoalmatv.com.br',
        'marcos.caram@portal.cosmoalmatv.com.br',
        'carlos.falcon@portal.cosmoalmatv.com.br',
        'articopyagencia@gmail.com',
        'marcos.caram@gmail.com',
        'alexandre.tjk@gmail.com'
      ];
      const envAdmins = (process.env.ADMIN_EMAILS || '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
      const adminEmails = Array.from(new Set([...defaultAdmins, ...envAdmins]));

      for (const email of adminEmails) {
        const [rows] = await conn.execute(
          'SELECT id, password_hash FROM auth_users WHERE LOWER(email) = ? LIMIT 1',
          [email]
        );
        const existing = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
        const hashIfPass = () => {
          const salt = crypto.randomBytes(16).toString('hex');
          const derived = crypto.scryptSync(initialPass, salt, 64).toString('hex');
          return 'scrypt$' + salt + '$' + derived;
        };
        if (existing) {
          if (!existing.password_hash && initialPass.length >= 10) {
            await conn.execute("UPDATE auth_users SET password_hash = ?, role = 'admin', ativo = 1 WHERE id = ?", [
              hashIfPass(),
              existing.id,
            ]);
          }
        } else {
          await conn.execute(
            "INSERT INTO auth_users (id, email, nome, password_hash, role, ativo) VALUES (?, ?, ?, ?, 'admin', 1)",
            [crypto.randomUUID(), email, email.split('@')[0], initialPass.length >= 10 ? hashIfPass() : null]
          );
        }
      }
    } finally {
      await conn.end();
    }
  } catch (dbErr) {
    console.error('[DB Auto-Init] Erro ao inicializar MySQL (app continuará iniciando):', dbErr && dbErr.message);
  }
}

// Verificação de segurança de dependências
if (!fs.existsSync(path.join(__dirname, 'node_modules', 'next'))) {
  console.error('[ERRO FATAL] Pasta node_modules ou pacote next ausente! Por favor, execute "npm install" no painel da Hostinger.');
  writeToLogFile('CRITICAL', 'Pacote "next" nao encontrado em node_modules. Execute "npm install" no painel.');
}

const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');

const dev = false;
const port = process.env.PORT || 3000;
const isNumeric = !isNaN(port) && !isNaN(parseFloat(port));
const hostname = isNumeric ? '0.0.0.0' : 'localhost';

const app = next({
  dev: false,
  dir: __dirname,
  hostname,
  port: isNumeric ? Number(port) : 3000
});

const handle = app.getRequestHandler();

autoInitMysqlSchema().then(() => app.prepare()).then(() => {
  console.log('Next.js app preparado com sucesso.');
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handle(req, res, parsedUrl);
  });

  if (isNumeric) {
    server.listen(Number(port), hostname, (err) => {
      if (err) throw err;
      console.log(\`> Ready on port \${port} on \${hostname}\`);
    });
  } else {
    // Se for Unix socket do Passenger (caminho em arquivo ou pipe)
    server.listen(port, (err) => {
      if (err) throw err;
      console.log(\`> Ready on socket \${port}\`);
    });
  }
}).catch((err) => {
  console.error('Erro durante a preparação do app Next.js:', err);
  writeToLogFile('CRITICAL', \`Erro app.prepare(): \${err ? err.stack || err : err}\\n\`);
  process.exit(1);
});
`;
  fs.writeFileSync(path.join(DEPLOY_DIR, "server.js"), serverJsContent, "utf8");

  // Criar app.js e index.js como fallbacks para compatibilidade com o Hostinger
  log("Criando arquivos de inicialização alternativos (app.js e index.js)...");
  const fallbackJsContent = `// Arquivo de inicializacao alternativo para garantir compatibilidade com o Hostinger Passenger
require('./server.js');
`;
  fs.writeFileSync(path.join(DEPLOY_DIR, "app.js"), fallbackJsContent, "utf8");
  fs.writeFileSync(path.join(DEPLOY_DIR, "index.js"), fallbackJsContent, "utf8");

  // Criar gatilho de reinício tmp/restart.txt para o Passenger do Hostinger
  log("Criando gatilho de reinício tmp/restart.txt...");
  const tmpDir = path.join(DEPLOY_DIR, "tmp");
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.writeFileSync(path.join(tmpDir, "restart.txt"), Date.now().toString(), "utf8");

  // 5. Zipar a pasta de deploy
  log("Compactando pasta 'deploy' em 'egregora-deploy.zip'...");
  const filesAndFolders = fs.readdirSync(DEPLOY_DIR);
  const tarCommand = `tar -a -c -f "${ZIP_FILE}" -C "${DEPLOY_DIR}" ${filesAndFolders.map(f => `"${f}"`).join(" ")}`;
  execSync(tarCommand, { stdio: "inherit" });

  // 6. Limpar pasta temporária deploy
  log("Limpando pasta temporária 'deploy'...");
  deleteFolderRecursive(DEPLOY_DIR);

  log("Sucesso! O arquivo 'egregora-deploy.zip' foi gerado e está pronto para upload no Hostinger Web App Node.js.");
} catch (error) {
  console.error("\n[Erro no Deploy Script]:", error.message);
  process.exit(1);
}
