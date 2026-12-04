import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { pacienteSchema } from "../../src/validation/paciente.js";
import { medicoSchema } from "../../src/validation/medico.js";
import { cadastroSchema } from "../../src/validation/cadastro.js";
import { atualizarConsultaSchema, novaConsultaSchema } from "../../src/validation/consulta.js";
import { atualizarUsuarioSchema, novoUsuarioSchema } from "../../src/validation/usuario.js";

/** Primeira mensagem de erro (a que o middleware validar() devolve). */
function erro(schema: z.ZodType, dados: unknown): string | undefined {
    const resultado = schema.safeParse(dados);
    return resultado.success ? undefined : resultado.error.issues[0]?.message;
}

const amanha = new Date(Date.now() + 86_400_000).toISOString();

describe("validação: paciente", () => {
    const valido = { nome: "  Maria Silva ", cpf: "529.982.247-25", telefone: "(16) 9 9123-4567", dataNascimento: "1990-01-01T00:00:00Z" };

    it("trata os dados: nome sem espaços, CPF e telefone só dígitos, data sem hora", () => {
        expect(pacienteSchema.parse(valido)).toEqual({
            nome: "Maria Silva", cpf: "52998224725", telefone: "16991234567", dataNascimento: "1990-01-01",
        });
    });

    it("telefone vazio ou null vira undefined", () => {
        expect(pacienteSchema.parse({ ...valido, telefone: "" }).telefone).toBeUndefined();
        expect(pacienteSchema.parse({ ...valido, telefone: null }).telefone).toBeUndefined();
    });

    it.each([
        [{ nome: undefined }, "O nome é obrigatório."],
        [{ nome: "Jo" }, "O nome deve ter pelo menos 3 caracteres."],
        [{ nome: "Maria 2" }, "O nome deve conter apenas letras."],
        [{ cpf: "52998224724" }, "CPF inválido. Confira os números digitados."],
        [{ telefone: "1234" }, "Informe o telefone com DDD (10 ou 11 dígitos)."],
        [{ dataNascimento: "2999-01-01" }, "A data de nascimento não pode estar no futuro."],
        [{ dataNascimento: "1800-01-01" }, "Informe uma data de nascimento válida (no máximo 120 anos)."],
        [{ dataNascimento: "2001-02-30" }, "Informe uma data de nascimento válida."],
    ])("recusa %o", (alteracao, mensagem) => {
        expect(erro(pacienteSchema, { ...valido, ...alteracao })).toBe(mensagem);
    });

    it("recusa corpo que não é objeto", () => {
        expect(erro(pacienteSchema, [1, 2])).toBe("Envie os dados no corpo da requisição em formato JSON.");
    });
});

describe("validação: médico", () => {
    const valido = { nome: "Dr. João Lima", crm: "654321 mg", especialidade: "Cardiologia", valorConsulta: "300,50" };

    it("normaliza o CRM para 123456/UF e aceita valor com vírgula", () => {
        const medico = medicoSchema.parse(valido);
        expect(medico.crm).toBe("654321/MG");
        expect(medico.valorConsulta).toBe(300.5);
    });

    it.each([
        [{ crm: "654321" }, "CRM inválido. Use o formato número/UF, ex.: 123456/SP."],
        [{ crm: "12/SP" }, "CRM inválido. Use o formato número/UF, ex.: 123456/SP."],
        [{ valorConsulta: 0 }, "O valor da consulta deve ser maior que zero."],
        [{ valorConsulta: "abc" }, "O valor da consulta deve ser um número."],
        [{ valorConsulta: 100000 }, "O valor da consulta deve ser no máximo R$ 9.999,99."],
        [{ especialidade: " " }, "A especialidade deve ter pelo menos 3 caracteres."],
    ])("recusa %o", (alteracao, mensagem) => {
        expect(erro(medicoSchema, { ...valido, ...alteracao })).toBe(mensagem);
    });
});

describe("validação: cadastro público", () => {
    const valido = { nome: "Conta Teste", cpf: "15350946056", dataNascimento: "2000-05-05", email: "  Conta@Email.COM ", senha: "abc12345" };

    it("e-mail sai sem espaços e em minúsculas", () => {
        expect(cadastroSchema.parse(valido).email).toBe("conta@email.com");
    });

    it.each([
        [{ email: "x@y" }, "Informe um e-mail válido."],
        [{ senha: "abcdefgh" }, "A senha deve conter letras e números."],
        [{ senha: "a1" }, "A senha deve ter pelo menos 8 caracteres."],
    ])("recusa %o", (alteracao, mensagem) => {
        expect(erro(cadastroSchema, { ...valido, ...alteracao })).toBe(mensagem);
    });
});

describe("validação: consulta", () => {
    const valida = { idPaciente: 2, idMedico: "3", dataHora: amanha, triagemSintomas: " Dor de cabeça " };

    it("aceita o formato antigo (paciente/medico aninhados) e aplica padrões", () => {
        const consulta = novaConsultaSchema.parse({
            paciente: { idPaciente: 2 }, medico: { idMedico: 3 }, dataHora: amanha, triagemSintomas: "Febre alta",
        });
        expect(consulta).toMatchObject({ idPaciente: 2, idMedico: 3, modalidade: "Pessoalmente" });
        expect(consulta.dataHora).toBeInstanceOf(Date);
    });

    it.each([
        [{ idMedico: undefined }, "Selecione o médico."],
        [{ idMedico: "abc" }, "Médico inválido."],
        [{ dataHora: "ontem" }, "Data/hora inválida."],
        [{ dataHora: "2020-01-01T10:00:00Z" }, "Não é possível agendar uma consulta em data/hora que já passou."],
        [{ modalidade: "Drive-thru" }, "Modalidade inválida. Use Pessoalmente ou Telemedicina."],
        [{ triagemSintomas: "a" }, "Descreva os sintomas com pelo menos 3 caracteres."],
        [{ triagemSintomas: "x".repeat(501) }, "A triagem deve ter no máximo 500 caracteres."],
        [{ status: "Feito" }, "Status inválido. Use Pendente, Confirmado, Concluido ou Cancelado."],
    ])("recusa %o", (alteracao, mensagem) => {
        expect(erro(novaConsultaSchema, { ...valida, ...alteracao })).toBe(mensagem);
    });

    it("na atualização tudo é opcional e ids null são aceitos", () => {
        expect(atualizarConsultaSchema.parse({ idMedico: null, idPaciente: null, status: "Cancelado" }))
            .toMatchObject({ status: "Cancelado", idMedico: undefined, idPaciente: undefined });
    });
});

describe("validação: usuário", () => {
    it("MEDICO exige médico vinculado", () => {
        expect(erro(novoUsuarioSchema, { email: "a@b.com", senha: "abc12345", role: "MEDICO" })).toBe("Selecione o médico vinculado.");
    });

    it("descarta o vínculo que não combina com o perfil", () => {
        expect(novoUsuarioSchema.parse({ email: "a@b.com", senha: "abc12345", role: "ADMIN", idMedico: 1 }))
            .toMatchObject({ role: "ADMIN", idMedico: null, idPaciente: null });
    });

    it("aceita idMedico null (o front manda assim) para PACIENTE", () => {
        expect(atualizarUsuarioSchema.parse({ email: "a@b.com", role: "PACIENTE", idPaciente: "4", idMedico: null }))
            .toMatchObject({ idPaciente: 4, idMedico: null });
    });

    it("recusa perfil desconhecido", () => {
        expect(erro(atualizarUsuarioSchema, { email: "a@b.com", role: "ROOT" })).toBe("Perfil inválido. Use ADMIN, MEDICO ou PACIENTE.");
    });
});
