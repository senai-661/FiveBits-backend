// Utilitário do banco de dados do MedFlow (não precisa do psql instalado).
//
//   node scripts/banco.mjs montar      -> gera infra/init.sql juntando os arquivos infra/create_*.sql
//   node scripts/banco.mjs executar    -> roda infra/init.sql no banco do .env
//                                         (ATENÇÃO: apaga e recria todas as tabelas!)
//   node scripts/banco.mjs seed        -> só insere os dados de demonstração (infra/create_inserts.sql)
//                                         num banco que já tem as tabelas e ainda está vazio.
//                                         Não apaga nada; se já houver dados, não faz nada.
//   node scripts/banco.mjs preparar    -> montar + executar SÓ se o banco ainda não tiver as tabelas
//                                         (roda sozinho antes do back pelo nodemon.json; nunca apaga)
//
// Opções:
//   --env <arquivo>   usa outro arquivo de ambiente (ex.: --env .env.nuvem). Padrão: .env
//   --sim             não pede confirmação ao executar num banco remoto (para scripts/testes)
//
// Os arquivos create_*.sql são as "peças"; o init.sql é sempre gerado a partir deles,
// assim os dois nunca ficam diferentes.
//
// O seed usa marcadores com o valor em texto, resolvidos aqui na hora de rodar:
//   :senha('Admin@123')        -> hash bcrypt da senha
//   :cpf_cripto(12345678909)   -> CPF cifrado com a CPF_KEY
//   :cpf_hash(12345678909)     -> HMAC do CPF com a CPF_KEY
// Por isso o init.sql/create_inserts.sql não rodam direto no pgAdmin/psql.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createCipheriv, createHmac, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const infra = join(raiz, "infra");

// Ordem importa: tabelas -> views -> procedures -> dados
const PECAS = ["create_tables.sql", "create_view.sql", "create_procedure.sql", "create_inserts.sql"];
const HOSTS_LOCAIS = ["localhost", "127.0.0.1", "::1"];
const CUSTO_BCRYPT = 10; // mesmo custo usado pelo back-end ao cadastrar usuários

function lerArgumentos(argv) {
    const opcoes = { comando: undefined, env: ".env", sim: false };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === "--sim") opcoes.sim = true;
        else if (arg === "--env") {
            opcoes.env = argv[++i];
            if (!opcoes.env) throw new Error("Informe o arquivo depois de --env (ex.: --env .env.nuvem).");
        } else if (arg.startsWith("--env=")) opcoes.env = arg.slice("--env=".length);
        else if (!opcoes.comando) opcoes.comando = arg;
        else throw new Error(`Argumento desconhecido: ${arg}`);
    }
    return opcoes;
}

function montar() {
    const cabecalho = [
        "-- =====================================================================",
        "-- MedFlow - script completo do banco de dados",
        "-- ARQUIVO GERADO: não edite aqui. Edite os arquivos infra/create_*.sql",
        "-- e rode: node scripts/banco.mjs montar",
        "-- Para executar use: node scripts/banco.mjs executar",
        "-- (ele troca os marcadores :senha/:cpf_cripto/:cpf_hash do seed pelo hash bcrypt",
        "-- e pelo CPF cifrado com a CPF_KEY do .env)",
        "-- =====================================================================",
        "",
    ].join("\n");

    const corpo = PECAS.map((arquivo) => {
        const conteudo = readFileSync(join(infra, arquivo), "utf8").replace(/\r\n/g, "\n").trim();
        return `-- >>>>> ${arquivo}\n${conteudo}\n`;
    }).join("\n");

    writeFileSync(join(infra, "init.sql"), cabecalho + corpo);
    console.log("infra/init.sql gerado a partir de:", PECAS.join(", "));
}

/**
 * Funções que geram o CPF cifrado e o hash. Mesmo algoritmo de src/utils/criptografia.ts
 * (se mudar lá, mude aqui também):
 *   chaves derivadas por HMAC-SHA256 da CPF_KEY;
 *   cpf_cripto = [IV 12][tag 16][AES-256-GCM(cpf)];  cpf_hash = HMAC-SHA256(cpf) em hex.
 */
function criptografiaCpf(cpfKey) {
    if (!/^[0-9a-fA-F]{64}$/.test(cpfKey ?? "")) {
        throw new Error("CPF_KEY ausente ou inválida no arquivo de ambiente (64 caracteres hexadecimais). Veja o .env.example.");
    }
    const chaveMestra = Buffer.from(cpfKey, "hex");
    const chaveCifra = createHmac("sha256", chaveMestra).update("medflow:cpf:cifra").digest();
    const chaveHash = createHmac("sha256", chaveMestra).update("medflow:cpf:hash").digest();

    return {
        cifrar(cpf) {
            const iv = randomBytes(12);
            const cifra = createCipheriv("aes-256-gcm", chaveCifra, iv);
            const cifrado = Buffer.concat([cifra.update(cpf, "utf8"), cifra.final()]);
            return Buffer.concat([iv, cifra.getAuthTag(), cifrado]).toString("hex");
        },
        hash(cpf) {
            return createHmac("sha256", chaveHash).update(cpf, "utf8").digest("hex");
        },
    };
}

const ehComentario = (linha) => linha.trimStart().startsWith("--");

/** Troca os marcadores :senha(...), :cpf_cripto(...) e :cpf_hash(...). Linhas de comentário ficam como estão. */
async function resolverMarcadores(sql, cpfKey) {
    const { default: bcrypt } = await import("bcryptjs");
    const linhas = sql.split("\n");
    const temCpf = linhas.some((l) => !ehComentario(l) && /:cpf_(cripto|hash)\(/.test(l));
    const cpf = temCpf ? criptografiaCpf(cpfKey) : null;

    const saida = [];
    for (const linha of linhas) {
        if (ehComentario(linha)) {
            saida.push(linha);
            continue;
        }
        // bcrypt é assíncrono: calcula os hashes da linha antes de substituir (cada senha com seu sal)
        const senhas = [...linha.matchAll(/:senha\('((?:[^']|'')*)'\)/g)].map((m) => m[1].replace(/''/g, "'"));
        const hashes = await Promise.all(senhas.map((s) => bcrypt.hash(s, CUSTO_BCRYPT)));
        let i = 0;
        const nova = linha
            .replace(/:senha\('((?:[^']|'')*)'\)/g, () => `'${hashes[i++]}'`)
            .replace(/:cpf_cripto\((\d{11})\)/g, (_, c) => `'\\x${cpf.cifrar(c)}'::bytea`)
            .replace(/:cpf_hash\((\d{11})\)/g, (_, c) => `'${cpf.hash(c)}'`);

        const sobrou = nova.match(/:(senha|cpf_cripto|cpf_hash)\([^)]*\)/);
        if (sobrou) {
            throw new Error(`Marcador inválido no SQL: ${sobrou[0]} (use :senha('texto') e CPF com 11 dígitos sem pontuação).`);
        }
        saida.push(nova);
    }
    return saida.join("\n");
}

async function conectar(arquivoEnv) {
    const { default: dotenv } = await import("dotenv");
    const { default: pg } = await import("pg");
    const caminho = resolve(raiz, arquivoEnv);
    if (!existsSync(caminho)) throw new Error(`Arquivo de ambiente não encontrado: ${caminho}`);
    // Lê só o arquivo escolhido (processEnv: {} não mistura com variáveis já definidas no terminal)
    const { parsed: env = {} } = dotenv.config({ path: caminho, quiet: true, processEnv: {} });

    const config = {
        user: env.DB_USER,
        host: env.DB_HOST,
        database: env.DB_NAME,
        password: env.DB_PASSWORD,
        port: Number(env.DB_PORT ?? 5432),
    };
    if (!config.host || !config.database || !config.user) {
        throw new Error(`DB_HOST, DB_NAME e DB_USER são obrigatórios em ${arquivoEnv}.`);
    }
    return { cliente: new pg.Client(config), config, env };
}

const descreverBanco = (config) => `"${config.database}" em ${config.host}:${config.port}`;

/** Pede para digitar o nome do banco antes de apagar um banco que não é local. */
async function confirmarRemoto(config, sim) {
    if (HOSTS_LOCAIS.includes(config.host) || sim) return;
    if (!process.stdin.isTTY) {
        throw new Error("Banco remoto e sem terminal para confirmar. Rode de novo com --sim se tiver certeza.");
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
        console.log(`ATENÇÃO: isto vai APAGAR e recriar todas as tabelas do banco remoto ${descreverBanco(config)}.`);
        const resposta = await rl.question(`Digite o nome do banco (${config.database}) para confirmar: `);
        if (resposta.trim() !== config.database) throw new Error("Confirmação não bate. Nada foi feito.");
    } finally {
        rl.close();
    }
}

function mostrarErroSql(titulo, erro, sql) {
    console.error(`${titulo}:`, erro.message);
    if (erro.position) {
        const pos = Number(erro.position);
        console.error("Trecho:", sql.slice(Math.max(0, pos - 120), pos + 80));
    }
    process.exitCode = 1;
}

async function executar(opcoes) {
    const { cliente, config, env } = await conectar(opcoes.env);
    await confirmarRemoto(config, opcoes.sim);
    const sql = await resolverMarcadores(readFileSync(join(infra, "init.sql"), "utf8"), env.CPF_KEY);

    await cliente.connect();
    try {
        await cliente.query(sql);
        console.log(`init.sql executado com sucesso no banco ${descreverBanco(config)}.`);
    } catch (erro) {
        mostrarErroSql("Erro ao executar o init.sql", erro, sql);
    } finally {
        await cliente.end();
    }
}

/**
 * Usado pelo nodemon antes de subir o back: monta o init.sql e, só se o banco ainda
 * não tiver NENHUMA das tabelas (primeira vez), executa o init.sql completo.
 * Nunca apaga nada: com tabelas existentes não mexe; com o banco pela metade só avisa.
 * Falha de conexão só gera aviso (o back sobe e mostra o próprio erro).
 */
async function preparar(opcoes) {
    montar();
    const { cliente, config, env } = await conectar(opcoes.env);
    try {
        await cliente.connect();
    } catch (erro) {
        console.warn(`[banco] Não foi possível conectar em ${descreverBanco(config)} (${erro.message || erro.code || erro}). Pulando a preparação.`);
        return;
    }
    try {
        const tabelas = ["paciente", "medico", "usuario", "consulta"];
        const { rows } = await cliente.query(
            "SELECT t AS tabela, to_regclass(t) IS NOT NULL AS existe FROM unnest($1::text[]) AS t",
            [tabelas],
        );
        const existentes = rows.filter((r) => r.existe).map((r) => r.tabela);

        if (existentes.length === tabelas.length) {
            console.log(`[banco] Banco ${descreverBanco(config)} já pronto.`);
            return;
        }
        if (existentes.length > 0) {
            console.warn(
                `[banco] Banco ${descreverBanco(config)} pela metade (existem só: ${existentes.join(", ")}). ` +
                    "Nada foi feito. Para recriar tudo rode: node scripts/banco.mjs executar",
            );
            return;
        }

        console.log(`[banco] Primeira execução: criando tabelas e dados em ${descreverBanco(config)}...`);
        const sql = await resolverMarcadores(readFileSync(join(infra, "init.sql"), "utf8"), env.CPF_KEY);
        try {
            await cliente.query(sql);
            console.log("[banco] Banco criado com sucesso.");
        } catch (erro) {
            mostrarErroSql("[banco] Erro ao executar o init.sql", erro, sql);
        }
    } finally {
        await cliente.end();
    }
}

async function seed(opcoes) {
    const { cliente, config, env } = await conectar(opcoes.env);
    const sql = await resolverMarcadores(readFileSync(join(infra, "create_inserts.sql"), "utf8"), env.CPF_KEY);

    await cliente.connect();
    try {
        await cliente.query("BEGIN");
        // Os inserts usam IDs fixos (id_medico 1..10 etc.): só faz sentido num banco vazio.
        const { rows } = await cliente.query(
            `SELECT (SELECT COUNT(*) FROM Paciente) + (SELECT COUNT(*) FROM Medico)
                  + (SELECT COUNT(*) FROM Usuario) + (SELECT COUNT(*) FROM Consulta) AS total`,
        );
        if (Number(rows[0].total) > 0) {
            await cliente.query("ROLLBACK");
            console.log(`O banco ${descreverBanco(config)} já tem dados: nada foi inserido.`);
            console.log("Para recriar tudo do zero use: node scripts/banco.mjs executar");
            return;
        }
        await cliente.query(sql);
        await cliente.query("COMMIT");
        console.log(`Dados de demonstração inseridos no banco ${descreverBanco(config)}.`);
    } catch (erro) {
        await cliente.query("ROLLBACK").catch(() => {});
        if (erro.code === "42P01") {
            console.error("As tabelas não existem nesse banco. Rode antes: node scripts/banco.mjs executar");
            process.exitCode = 1;
        } else {
            mostrarErroSql("Erro ao inserir os dados (nada foi gravado)", erro, sql);
        }
    } finally {
        await cliente.end();
    }
}

try {
    const opcoes = lerArgumentos(process.argv.slice(2));
    if (opcoes.comando === "montar") montar();
    else if (opcoes.comando === "executar") await executar(opcoes);
    else if (opcoes.comando === "seed") await seed(opcoes);
    else if (opcoes.comando === "preparar") await preparar(opcoes);
    else {
        console.log("Uso: node scripts/banco.mjs montar | executar | seed | preparar [--env <arquivo>] [--sim]");
        process.exitCode = 1;
    }
} catch (erro) {
    console.error(erro.message);
    process.exitCode = 1;
}
