import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../../src/model/DatabaseModel.js";
import { api, contas, entrar } from "./apoio.js";

afterAll(() => pool.end());

describe("login", () => {
    it("credenciais certas -> 200 com token e dados do usuário (sem senha)", async () => {
        const resposta = await api().post("/api/login").send({ email: "admin@medflow.com", senha: "Admin@123" });
        expect(resposta.status).toBe(200);
        expect(resposta.body.token).toEqual(expect.any(String));
        expect(JSON.stringify(resposta.body)).not.toContain("$2b$");
    });

    it.each([
        ["senha errada", { email: "admin@medflow.com", senha: "errada123" }],
        ["e-mail inexistente", { email: "ninguem@medflow.com", senha: "Admin@123" }],
    ])("%s -> 401", async (_caso, corpo) => {
        expect((await api().post("/api/login").send(corpo)).status).toBe(401);
    });
});

describe("permissões por perfil", () => {
    let admin: string, medico: string, paciente: string;

    beforeAll(async () => {
        admin = await entrar(...contas.admin);
        medico = await entrar(...contas.rafael);
        paciente = await entrar(...contas.ana);
    });

    it("só ADMIN lista pacientes e usuários", async () => {
        expect((await api().get("/api/pacientes").set("x-access-token", admin)).status).toBe(200);
        expect((await api().get("/api/pacientes").set("x-access-token", medico)).status).toBe(403);
        expect((await api().get("/api/usuarios").set("x-access-token", paciente)).status).toBe(403);
    });

    it("paciente vê só as próprias consultas", async () => {
        const resposta = await api().get("/api/consultas").set("x-access-token", paciente);
        expect(resposta.status).toBe(200);
        expect(resposta.body.length).toBeGreaterThan(0);
        expect(resposta.body.every((c: { paciente: { idPaciente: number } }) => c.paciente.idPaciente === 1)).toBe(true);
    });

    it("paciente não abre consulta de outro (403)", async () => {
        expect((await api().get("/api/consultas/5").set("x-access-token", paciente)).status).toBe(403);
    });

    it("médico vê só a própria agenda", async () => {
        const resposta = await api().get("/api/consultas").set("x-access-token", medico);
        expect(resposta.status).toBe(200);
        expect(resposta.body.every((c: { medico: { idMedico: number } }) => c.medico.idMedico === 1)).toBe(true);
    });

    it("médico não cadastra médico nem agenda consulta", async () => {
        expect((await api().post("/api/medicos").set("x-access-token", medico).send({})).status).toBe(403);
        expect((await api().post("/api/consultas").set("x-access-token", medico).send({})).status).toBe(403);
    });
});
