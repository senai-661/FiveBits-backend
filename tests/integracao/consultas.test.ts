import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../../src/model/DatabaseModel.js";
import { api, contas, daqui, entrar } from "./apoio.js";

afterAll(() => pool.end());

let admin: string, tiago: string, rafael: string, ana: string, carlos: string;

beforeAll(async () => {
    admin = await entrar(...contas.admin);
    tiago = await entrar(...contas.tiago);
    rafael = await entrar(...contas.rafael);
    ana = await entrar(...contas.ana);
    carlos = await entrar(...contas.carlos);
});

const status = async (id: number) => (await api().get(`/api/consultas/${id}`).set("x-access-token", admin)).body.status;

describe("agendamento", () => {
    const horario = daqui(20, 9, 0);

    it("paciente agenda para si e a consulta nasce Pendente (mesmo pedindo Confirmado)", async () => {
        const resposta = await api().post("/api/consultas").set("x-access-token", carlos)
            .send({ idPaciente: 9, idMedico: 4, dataHora: horario, triagemSintomas: "Dor nas costas", status: "Confirmado" });
        expect(resposta.status).toBe(201);

        const minhas = (await api().get("/api/consultas").set("x-access-token", carlos)).body as Array<{ dataHora: string; status: string; paciente: { idPaciente: number } }>;
        const nova = minhas.find((c) => new Date(c.dataHora).toISOString() === horario);
        expect(nova).toMatchObject({ status: "Pendente", paciente: { idPaciente: 2 } });
    });

    it("mesmo médico com consultas sobrepostas (30 min) -> 409", async () => {
        const resposta = await api().post("/api/consultas").set("x-access-token", admin)
            .send({ idPaciente: 5, idMedico: 4, dataHora: daqui(20, 9, 15), triagemSintomas: "Febre alta" });
        expect(resposta.status).toBe(409);
    });

    it("mesmo paciente em dois médicos no mesmo horário -> 409", async () => {
        const resposta = await api().post("/api/consultas").set("x-access-token", carlos)
            .send({ idMedico: 6, dataHora: daqui(20, 9, 20), triagemSintomas: "Febre alta" });
        expect(resposta.status).toBe(409);
    });

    it("logo depois do fim (30 min) pode", async () => {
        const resposta = await api().post("/api/consultas").set("x-access-token", admin)
            .send({ idPaciente: 5, idMedico: 4, dataHora: daqui(20, 9, 30), triagemSintomas: "Febre alta" });
        expect(resposta.status).toBe(201);
    });

    it("data no passado -> 400", async () => {
        const resposta = await api().post("/api/consultas").set("x-access-token", admin)
            .send({ idPaciente: 5, idMedico: 4, dataHora: daqui(-1), triagemSintomas: "Febre alta" });
        expect(resposta.status).toBe(400);
    });
});

describe("transições de status", () => {
    it("Pendente -> Concluido não pode (400)", async () => {
        expect((await api().put("/api/consultas/5").set("x-access-token", admin).send({ status: "Concluido" })).status).toBe(400);
    });

    it("médico só altera as próprias consultas", async () => {
        // consulta 6 é do médico 3 (Tiago), não do Rafael
        expect((await api().put("/api/consultas/6").set("x-access-token", rafael).send({ status: "Cancelado" })).status).toBe(403);
    });

    it("Confirmado não volta para Pendente (400)", async () => {
        expect((await api().put("/api/consultas/6").set("x-access-token", tiago).send({ status: "Pendente" })).status).toBe(400);
    });

    it("Concluir antes do horário não pode (400)", async () => {
        expect((await api().put("/api/consultas/6").set("x-access-token", tiago).send({ status: "Concluido" })).status).toBe(400);
    });

    it("médico conclui consulta confirmada que já passou", async () => {
        // consulta 3: médico 3, Confirmado, há 2 dias
        expect((await api().put("/api/consultas/3").set("x-access-token", tiago).send({ status: "Concluido" })).status).toBe(200);
        expect(await status(3)).toBe("Concluido");
    });

    it("Concluido é final (400)", async () => {
        expect((await api().put("/api/consultas/3").set("x-access-token", admin).send({ status: "Cancelado" })).status).toBe(400);
    });

    it("confirmada: médico e data travados (400)", async () => {
        expect((await api().put("/api/consultas/4").set("x-access-token", admin).send({ idMedico: 2 })).status).toBe(400);
    });
});

describe("cancelamento", () => {
    it("paciente não cancela consulta já confirmada (403)", async () => {
        // consulta 4: paciente 1 (Ana), Confirmado
        expect((await api().delete("/api/consultas/4").set("x-access-token", ana)).status).toBe(403);
    });

    it("paciente cancela a própria pendente e ela continua no histórico", async () => {
        // consulta 5: paciente 2 (Carlos), Pendente
        expect((await api().delete("/api/consultas/5").set("x-access-token", carlos)).status).toBe(200);
        expect(await status(5)).toBe("Cancelado");
    });

    it("cancelada é final (400)", async () => {
        expect((await api().put("/api/consultas/5").set("x-access-token", admin).send({ status: "Confirmado" })).status).toBe(400);
    });
});
