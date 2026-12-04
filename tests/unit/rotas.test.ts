import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { server } from "../../src/server.js";
import { pool } from "../../src/model/DatabaseModel.js";

/**
 * Rotas que respondem ANTES de chegar ao banco (token e validação),
 * por isso rodam sem banco de dados.
 */
describe("rotas sem banco", () => {
    afterAll(() => pool.end());

    it("rota inexistente -> 404", async () => {
        const resposta = await request(server).get("/api/nao-existe");
        expect(resposta.status).toBe(404);
    });

    it.each([
        ["GET", "/api/pacientes"],
        ["GET", "/api/consultas"],
        ["GET", "/api/usuarios"],
        ["POST", "/api/medicos"],
    ])("%s %s sem token -> 401", async (metodo, rota) => {
        const resposta = await request(server)[metodo === "GET" ? "get" : "post"](rota);
        expect(resposta.status).toBe(401);
    });

    it("token inválido -> 401", async () => {
        const resposta = await request(server).get("/api/consultas").set("x-access-token", "abc.def.ghi");
        expect(resposta.status).toBe(401);
    });

    it("cadastro público com dados inválidos -> 400 com a mensagem do zod", async () => {
        const resposta = await request(server).post("/api/cadastro").send({ nome: "Jo", cpf: "111" });
        expect(resposta.status).toBe(400);
        expect(resposta.body.mensagem).toBe("O nome deve ter pelo menos 3 caracteres.");
    });

    it("JSON mal formado -> 400", async () => {
        const resposta = await request(server).post("/api/cadastro").set("Content-Type", "application/json").send("{ruim");
        expect(resposta.status).toBe(400);
        expect(resposta.body.mensagem).toBe("O corpo da requisição não é um JSON válido.");
    });
});
