import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../../src/model/DatabaseModel.js";
import { api, contas, entrar } from "./apoio.js";

afterAll(() => pool.end());

let admin: string;
beforeAll(async () => {
    admin = await entrar(...contas.admin);
});

describe("usuários (ADMIN)", () => {
    it("lista sem expor a senha", async () => {
        const resposta = await api().get("/api/usuarios").set("x-access-token", admin);
        expect(resposta.status).toBe(200);
        expect(resposta.body.some((u: object) => "senha" in u)).toBe(false);
    });

    it("admin não pode desativar a própria conta (400)", async () => {
        const resposta = await api().patch("/api/usuarios/1/situacao").set("x-access-token", admin).send({ situacao: false });
        expect(resposta.status).toBe(400);
    });

    it("médico já vinculado a outro usuário -> 409", async () => {
        const resposta = await api().post("/api/usuarios").set("x-access-token", admin)
            .send({ email: "outro.rafael@medflow.com", senha: "abc12345", role: "MEDICO", idMedico: 1 });
        expect(resposta.status).toBe(409);
    });

    it("usuário desativado perde o acesso na hora (token antigo deixa de valer)", async () => {
        const token = await entrar(...contas.ana);
        const usuarios = (await api().get("/api/usuarios").set("x-access-token", admin)).body as Array<{ idUsuario: number; email: string }>;
        const ana = usuarios.find((u) => u.email === contas.ana[0])!;

        expect((await api().patch(`/api/usuarios/${ana.idUsuario}/situacao`).set("x-access-token", admin).send({ situacao: false })).status).toBe(200);
        expect((await api().get("/api/consultas").set("x-access-token", token)).status).toBe(401);
        expect((await api().post("/api/login").send({ email: contas.ana[0], senha: contas.ana[1] })).status).toBe(401);

        await api().patch(`/api/usuarios/${ana.idUsuario}/situacao`).set("x-access-token", admin).send({ situacao: true });
    });
});

describe("CPF cifrado", () => {
    const novo = { nome: "Cripto Teste Silva", cpf: "529.982.247-25", dataNascimento: "1985-03-10" };

    it("cadastra pelo CPF em texto e lê de volta igual, mas o banco não guarda o texto", async () => {
        expect((await api().post("/api/pacientes").set("x-access-token", admin).send(novo)).status).toBe(201);

        const pacientes = (await api().get("/api/pacientes").set("x-access-token", admin)).body as Array<{ idPaciente: number; nome: string; cpf: string }>;
        const criado = pacientes.find((p) => p.nome === novo.nome)!;
        expect(criado.cpf).toBe("52998224725");

        const { rows } = await pool.query("SELECT * FROM paciente WHERE id_paciente = $1", [criado.idPaciente]);
        const linha = rows[0] as Record<string, unknown>;
        expect(linha).not.toHaveProperty("cpf");
        expect(Buffer.isBuffer(linha.cpf_cripto)).toBe(true);
        expect((linha.cpf_cripto as Buffer).toString("latin1")).not.toContain("52998224725");
        expect(linha.cpf_hash).toMatch(/^[0-9a-f]{64}$/);
    });

    it("mesmo CPF de novo (com outra pontuação) -> 409", async () => {
        const resposta = await api().post("/api/pacientes").set("x-access-token", admin)
            .send({ ...novo, nome: "Outra Pessoa", cpf: "52998224725" });
        expect(resposta.status).toBe(409);
    });
});
