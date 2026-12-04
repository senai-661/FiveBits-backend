import { defineConfig } from "vitest/config";

/**
 * Dois grupos de testes:
 *  - unit:       não usam banco (npm test). Rodam com variáveis de ambiente falsas.
 *  - integracao: usam o banco do .env de verdade e o RECRIAM antes e depois
 *                (npm run test:integracao). Não rode contra um banco com dados reais!
 */
export default defineConfig({
    test: {
        projects: [
            {
                test: {
                    name: "unit",
                    include: ["tests/unit/**/*.test.ts"],
                    env: {
                        JWT_SECRET: "segredo-so-para-testes",
                        CPF_KEY: "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff",
                        DB_USER: "teste",
                        DB_HOST: "localhost",
                        DB_NAME: "teste",
                        DB_PASSWORD: "teste",
                        DB_PORT: "5432",
                    },
                },
            },
            {
                test: {
                    name: "integracao",
                    include: ["tests/integracao/**/*.test.ts"],
                    globalSetup: ["tests/integracao/prepararBanco.ts"],
                    fileParallelism: false, // todos os arquivos usam o mesmo banco
                    testTimeout: 30_000,
                    hookTimeout: 180_000,
                },
            },
        ],
    },
});
