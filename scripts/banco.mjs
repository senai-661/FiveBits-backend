// Utilitário do banco de dados do MedFlow (não precisa do psql instalado).
//
//   node scripts/banco.mjs montar      -> gera infra/init.sql juntando os arquivos infra/create_*.sql
//   node scripts/banco.mjs executar    -> roda infra/init.sql no banco configurado no .env
//                                         (ATENÇÃO: apaga e recria todas as tabelas!)
//
// Os arquivos create_*.sql são as "peças"; o init.sql é sempre gerado a partir deles,
// assim os dois nunca ficam diferentes.
import { readFileSync, writeFileSync } from "node:fs";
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

    const sql = readFileSync(join(infra, "init.sql"), "utf8");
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
