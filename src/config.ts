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

/** Lê uma chave obrigatória em hexadecimal e confere o tamanho (em bytes). */
function chaveHex(nome: string, bytes: number): string {
    const valor = obrigatoria(nome).trim();
    if (!new RegExp(`^[0-9a-fA-F]{${bytes * 2}}$`).test(valor)) {
        throw new Error(`${nome} deve ter ${bytes * 2} caracteres hexadecimais (${bytes} bytes). Veja o arquivo .env.example.`);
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

    // Chave da criptografia do CPF: 32 bytes em hexadecimal (64 caracteres)
    CPF_KEY: chaveHex("CPF_KEY", 32),

    DB: {
        user: obrigatoria("DB_USER"),
        host: obrigatoria("DB_HOST"),
        database: obrigatoria("DB_NAME"),
        password: obrigatoria("DB_PASSWORD"),
        port: Number(process.env.DB_PORT ?? 5432),
    },
} as const;
