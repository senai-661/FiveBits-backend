import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError.js";

/**
 * Códigos de erro do PostgreSQL que viram respostas amigáveis.
 * Lista completa: https://www.postgresql.org/docs/current/errcodes-appendix.html
 */
const ERROS_POSTGRES: Record<string, { status: number; mensagem?: string }> = {
    P0001: { status: 400 },                                    // RAISE EXCEPTION das procedures: a mensagem já é amigável
    "23505": { status: 409, mensagem: "Registro duplicado: já existe um cadastro com esses dados." },
    "23503": { status: 400, mensagem: "Registro relacionado não encontrado." },
    "23514": { status: 400, mensagem: "Dados inválidos: um ou mais campos não respeitam as regras do sistema." },
    "22P02": { status: 400, mensagem: "Formato de dado inválido." },
    "22007": { status: 400, mensagem: "Data ou hora em formato inválido." },
    "22008": { status: 400, mensagem: "Data ou hora fora do intervalo permitido." },
    "22001": { status: 400, mensagem: "Um dos campos ultrapassa o tamanho máximo permitido." },
};

/**
 * Middleware central de erros. Qualquer erro lançado (ou repassado com next(erro))
 * nas rotas chega aqui e vira uma resposta JSON com o status correto.
 * Assim os controllers não precisam repetir try/catch.
 */
export function errorHandler(erro: unknown, req: Request, res: Response, _next: NextFunction) {
    // Erros conhecidos da aplicação
    if (erro instanceof AppError) {
        return res.status(erro.status).json({ mensagem: erro.message });
    }

    // Erros vindos do PostgreSQL (têm a propriedade "code")
    const codigo = (erro as { code?: string })?.code;
    if (codigo && ERROS_POSTGRES[codigo]) {
        const { status, mensagem } = ERROS_POSTGRES[codigo];
        // Conflito de agenda ou duplicidade vindos das procedures viram 409
        const texto = mensagem ?? (erro as Error).message;
        const statusFinal = codigo === "P0001" && /já possui consulta|conflito|já cadastrad/i.test(texto) ? 409 : status;
        return res.status(statusFinal).json({ mensagem: texto });
    }

    // JSON mal formado no corpo da requisição
    if ((erro as { type?: string })?.type === "entity.parse.failed") {
        return res.status(400).json({ mensagem: "O corpo da requisição não é um JSON válido." });
    }

    // Erro inesperado: registra no log e não expõe detalhes ao usuário
    console.error(`[ERRO ${req.method} ${req.originalUrl}]`, erro);
    return res.status(500).json({ mensagem: "Erro interno do servidor. Tente novamente mais tarde." });
}
