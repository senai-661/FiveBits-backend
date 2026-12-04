import dotenv from "dotenv";

dotenv.config();

/**
 * Lê uma variável de ambiente obrigatória.
 * Se ela não existir, o servidor não sobe: é melhor falhar na hora
 * do que rodar com um valor inseguro ou errado.
 */
function obrigatoria(nome: string): string {
    const valor = process.env[nome];
    if (!valor || valor.trim() === "") {
        throw new Error(`Variável de ambiente obrigatória não definida: ${nome}. Veja o arquivo .env.example.`);
    }
    return valor;
}

/**
 * Configuração central da aplicação.
 * Todo o código deve ler as configurações daqui, e não direto do process.env.
 */
export const config = {
    // Render e outros serviços definem PORT; localmente usamos SERVER_PORT ou 3333
    PORT: Number(process.env.PORT ?? process.env.SERVER_PORT ?? 3333),

    // Endereço do front-end liberado no CORS (pode ter mais de um, separado por vírgula)
    FRONT_URL: (process.env.FRONT_URL ?? "http://localhost:5173")
        .split(",")
        .map((url) => url.trim())
        .filter(Boolean),

    JWT_SECRET: obrigatoria("JWT_SECRET"),
    JWT_EXPIRA_EM: "1h",

    DB: {
        user: obrigatoria("DB_USER"),
        host: obrigatoria("DB_HOST"),
        database: obrigatoria("DB_NAME"),
        password: obrigatoria("DB_PASSWORD"),
        port: Number(process.env.DB_PORT ?? 5432),
    },
} as const;
