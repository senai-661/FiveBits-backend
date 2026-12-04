import request from "supertest";
import { server } from "../../src/server.js";

export const api = () => request(server);

/** Faz login e devolve o token (header x-access-token). */
export async function entrar(email: string, senha: string): Promise<string> {
    const resposta = await api().post("/api/login").send({ email, senha });
    if (resposta.status !== 200) throw new Error(`Login de ${email} falhou: ${resposta.status}`);
    return resposta.body.token as string;
}

export const contas = {
    admin: ["admin@medflow.com", "Admin@123"],
    rafael: ["rafael.moura@medflow.com", "Medico@123"], // médico 1
    tiago: ["tiago.ramos@medflow.com", "Medico@123"], // médico 3
    ana: ["ana.beatriz@email.com", "Paciente@123"], // paciente 1
    carlos: ["carlos.souza@email.com", "Paciente@123"], // paciente 2
} as const;

/** Data/hora futura (dias a partir de hoje), em hora cheia, no formato ISO. */
export function daqui(dias: number, hora = 10, minuto = 0): string {
    const data = new Date();
    data.setDate(data.getDate() + dias);
    data.setHours(hora, minuto, 0, 0);
    return data.toISOString();
}
