import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { errorHandler } from "../../src/middlewares/ErrorHandler.js";
import { AppError } from "../../src/errors/AppError.js";

/** Chama o middleware e devolve o status e o corpo que ele respondeu. */
function responder(erro: unknown): { status: number; corpo: { mensagem: string } } {
    const saida = { status: 0, corpo: { mensagem: "" } };
    const res = {
        status(codigo: number) { saida.status = codigo; return this; },
        json(corpo: { mensagem: string }) { saida.corpo = corpo; return this; },
    } as unknown as Response;
    errorHandler(erro, { method: "GET", originalUrl: "/teste" } as Request, res, () => {});
    return saida;
}

/** Simula um erro do PostgreSQL. */
const erroPg = (code: string, message = "", constraint?: string) => Object.assign(new Error(message), { code, constraint });

describe("middlewares/ErrorHandler", () => {
    it("AppError usa o status e a mensagem informados", () => {
        expect(responder(new AppError(404, "Médico não encontrado."))).toEqual({ status: 404, corpo: { mensagem: "Médico não encontrado." } });
    });

    it.each([
        ["conflito de agenda", "Médico já possui consulta agendada neste horário (cada consulta dura 30 minutos).", 409],
        ["duplicidade", "CPF já cadastrado.", 409],
        ["vínculo em uso", "Este médico já está vinculado a outro usuário.", 409],
        ["usuário inexistente", "Usuário não encontrado. ID: 9", 404],
        ["regra de negócio", "Só é possível concluir a consulta depois do horário marcado.", 400],
    ])("RAISE EXCEPTION (%s) -> %i", (_caso, mensagem, status) => {
        expect(responder(erroPg("P0001", mensagem))).toEqual({ status, corpo: { mensagem } });
    });

    it("UNIQUE do banco -> 409 com mensagem genérica", () => {
        expect(responder(erroPg("23505", "duplicate key")).status).toBe(409);
    });

    it("CHECK conhecido -> 400 com a mensagem da restrição", () => {
        expect(responder(erroPg("23514", "violates check", "ck_medico_crm")))
            .toEqual({ status: 400, corpo: { mensagem: "CRM inválido. Use o formato número/UF, ex.: 123456/SP." } });
    });

    it("JSON mal formado -> 400", () => {
        expect(responder(Object.assign(new Error("x"), { type: "entity.parse.failed" })).status).toBe(400);
    });

    it("erro inesperado -> 500 sem expor detalhes", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { status, corpo } = responder(new Error("senha do banco: 123"));
        expect(status).toBe(500);
        expect(corpo.mensagem).not.toContain("123");
    });
});
