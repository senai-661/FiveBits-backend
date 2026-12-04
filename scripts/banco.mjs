// Utilitário do banco de dados do MedFlow (não precisa do psql instalado).
//
//   node scripts/banco.mjs montar      -> gera infra/init.sql juntando os arquivos infra/create_*.sql
//   node scripts/banco.mjs executar    -> roda infra/init.sql no banco configurado no .env
//                                         (ATENÇÃO: apaga e recria todas as tabelas!)
//
// Os arquivos create_*.sql são as "peças"; o init.sql é sempre gerado a partir deles,
// assim os dois nunca ficam diferentes.
import { readFileSync, writeFileSync } from "node:fs";
import { createCipheriv, createHmac, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const infra = join(raiz, "infra");

// Ordem importa: tabelas -> views -> procedures -> dados
const PECAS = ["create_tables.sql", "create_view.sql", "create_procedure.sql", "create_inserts.sql"];

function montar() {
    const cabecalho = [
        "-- =====================================================================",
        "-- MedFlow - script completo do banco de dados",
        "-- ARQUIVO GERADO: não edite aqui. Edite os arquivos infra/create_*.sql",
        "-- e rode: node scripts/banco.mjs montar",
        "-- Para executar use: node scripts/banco.mjs executar",
        "-- (ele troca os marcadores :cpf_cripto/:cpf_hash pelo CPF cifrado com a CPF_KEY do .env)",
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
 * O seed não guarda CPF em texto: usa os marcadores :cpf_cripto(12345678909) e
 * :cpf_hash(12345678909), trocados aqui pelos valores gerados com a CPF_KEY do .env.
 * Mesmo algoritmo de src/utils/criptografia.ts (se mudar lá, mude aqui também):
 *   chaves derivadas por HMAC-SHA256 da CPF_KEY;
 *   cpf_cripto = [IV 12][tag 16][AES-256-GCM(cpf)];  cpf_hash = HMAC-SHA256(cpf) em hex.
 */
function trocarMarcadoresCpf(sql, cpfKey) {
    if (!/:cpf_(cripto|hash)\(/.test(sql)) return sql;
    if (!/^[0-9a-fA-F]{64}$/.test(cpfKey ?? "")) {
        throw new Error("CPF_KEY ausente ou inválida no .env (64 caracteres hexadecimais). Veja o .env.example.");
    }

    const chaveMestra = Buffer.from(cpfKey, "hex");
    const chaveCifra = createHmac("sha256", chaveMestra).update("medflow:cpf:cifra").digest();
    const chaveHash = createHmac("sha256", chaveMestra).update("medflow:cpf:hash").digest();

    const cifrar = (cpf) => {
        const iv = randomBytes(12);
        const cifra = createCipheriv("aes-256-gcm", chaveCifra, iv);
        const cifrado = Buffer.concat([cifra.update(cpf, "utf8"), cifra.final()]);
        return Buffer.concat([iv, cifra.getAuthTag(), cifrado]).toString("hex");
    };

    return sql
        .replace(/:cpf_cripto\((\d{11})\)/g, (_, cpf) => `'\\x${cifrar(cpf)}'::bytea`)
        .replace(/:cpf_hash\((\d{11})\)/g, (_, cpf) => `'${createHmac("sha256", chaveHash).update(cpf, "utf8").digest("hex")}'`);
}

async function executar() {
    const { default: dotenv } = await import("dotenv");
    const { default: pg } = await import("pg");
    dotenv.config({ path: join(raiz, ".env"), quiet: true });

    const cliente = new pg.Client({
        user: process.env.DB_USER,
        host: process.env.DB_HOST,
        database: process.env.DB_NAME,
        password: process.env.DB_PASSWORD,
        port: Number(process.env.DB_PORT ?? 5432),
    });

    const sql = trocarMarcadoresCpf(readFileSync(join(infra, "init.sql"), "utf8"), process.env.CPF_KEY);
    await cliente.connect();
    try {
        await cliente.query(sql);
        console.log(`init.sql executado com sucesso no banco "${process.env.DB_NAME}".`);
    } catch (erro) {
        console.error("Erro ao executar o init.sql:", erro.message);
        if (erro.position) {
            const pos = Number(erro.position);
            console.error("Trecho:", sql.slice(Math.max(0, pos - 120), pos + 80));
        }
        process.exitCode = 1;
    } finally {
        await cliente.end();
    }
}

const comando = process.argv[2];
if (comando === "montar") montar();
else if (comando === "executar") await executar();
else {
    console.log("Uso: node scripts/banco.mjs montar | executar");
    process.exitCode = 1;
}
