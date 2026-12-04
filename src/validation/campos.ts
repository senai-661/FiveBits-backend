import { z } from "zod";
import { cpfValido, somenteDigitos } from "../utils/cpf.js";

/**
 * Campos reaproveitados pelos esquemas de validação.
 * As regras são as mesmas do front-end (Utilitario.ts) e do banco (CHECKs),
 * assim o usuário recebe a mesma mensagem em qualquer camada.
 */

/** Mensagem para campo ausente (undefined/null) e outra para tipo errado. */
const mensagens = (obrigatorio: string, invalido: string) => ({
    error: (issue: { input?: unknown }) =>
        issue.input === undefined || issue.input === null ? obrigatorio : invalido,
});

/** Dia de hoje no fuso de Brasília, no formato AAAA-MM-DD. */
export function hojeEmBrasilia(): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/** Confere se "AAAA-MM-DD" é uma data que existe (rejeita 2025-02-30). */
function dataExiste(valor: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
    const data = new Date(`${valor}T00:00:00Z`);
    return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor;
}

/** Nome de pessoa: 3 a 100 caracteres, só letras, espaços, apóstrofo, ponto e hífen. */
export const nome = z
    .string(mensagens("O nome é obrigatório.", "O nome deve ser um texto."))
    .trim()
    .min(3, "O nome deve ter pelo menos 3 caracteres.")
    .max(100, "O nome deve ter no máximo 100 caracteres.")
    .regex(/^[A-Za-zÀ-ÖØ-öø-ÿ' .-]+$/, "O nome deve conter apenas letras.");

/** CPF: aceita com ou sem pontuação; sai só com os 11 dígitos. */
export const cpf = z
    .string(mensagens("O CPF é obrigatório.", "O CPF deve ser um texto."))
    .transform(somenteDigitos)
    .refine(cpfValido, "CPF inválido. Confira os números digitados.");

/** Telefone opcional; se informado, 10 ou 11 dígitos com DDD. Vazio vira undefined. */
export const telefone = z
    .union([z.string(), z.null()], { error: "O telefone deve ser um texto." })
    .optional()
    .transform((valor) => somenteDigitos(valor ?? "") || undefined)
    .refine(
        (valor) => valor === undefined || /^\d{10,11}$/.test(valor),
        "Informe o telefone com DDD (10 ou 11 dígitos)."
    );

/** Data de nascimento AAAA-MM-DD (aceita ISO com hora): não futura e no máximo 120 anos. */
export const dataNascimento = z
    .string(mensagens("A data de nascimento é obrigatória.", "Informe uma data de nascimento válida."))
    .transform((valor) => valor.split("T")[0] ?? "")
    .superRefine((valor, ctx) => {
        if (!dataExiste(valor)) {
            ctx.addIssue({ code: "custom", message: "Informe uma data de nascimento válida." });
            return;
        }
        const hoje = hojeEmBrasilia();
        if (valor > hoje) {
            ctx.addIssue({ code: "custom", message: "A data de nascimento não pode estar no futuro." });
        } else if (Number(valor.slice(0, 4)) < Number(hoje.slice(0, 4)) - 120) {
            ctx.addIssue({ code: "custom", message: "Informe uma data de nascimento válida (no máximo 120 anos)." });
        }
    });

/** E-mail: sai sem espaços e em minúsculas. */
export const email = z
    .string(mensagens("O e-mail é obrigatório.", "O e-mail deve ser um texto."))
    .trim()
    .toLowerCase()
    .max(255, "O e-mail deve ter no máximo 255 caracteres.")
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Informe um e-mail válido.");

/** Senha: 8 a 72 caracteres (limite do bcrypt), com letras e números. */
export const senha = z
    .string(mensagens("A senha é obrigatória.", "A senha deve ser um texto."))
    .min(8, "A senha deve ter pelo menos 8 caracteres.")
    .max(72, "A senha deve ter no máximo 72 caracteres.")
    .refine((valor) => /[A-Za-z]/.test(valor) && /\d/.test(valor), "A senha deve conter letras e números.");

/** CRM: aceita "123456/sp", "123456 SP" ou "123456SP"; sai sempre como "123456/SP". */
export const crm = z
    .string(mensagens("O CRM é obrigatório.", "O CRM deve ser um texto."))
    .transform((valor) => valor.toUpperCase().replace(/[^\dA-Z]/g, ""))
    .refine((valor) => /^\d{4,6}[A-Z]{2}$/.test(valor), "CRM inválido. Use o formato número/UF, ex.: 123456/SP.")
    .transform((valor) => `${valor.slice(0, -2)}/${valor.slice(-2)}`);

/** Especialidade médica: 3 a 100 caracteres. */
export const especialidade = z
    .string(mensagens("A especialidade é obrigatória.", "A especialidade deve ser um texto."))
    .trim()
    .min(3, "A especialidade deve ter pelo menos 3 caracteres.")
    .max(100, "A especialidade deve ter no máximo 100 caracteres.");

/** Valor da consulta em reais: aceita número ou texto ("450,00"); maior que zero e cabe em DECIMAL(6,2). */
export const valorConsulta = z.preprocess(
    (valor) => (typeof valor === "string" && valor.trim() !== "" ? Number(valor.replace(",", ".")) : valor),
    z
        .number(mensagens("O valor da consulta é obrigatório.", "O valor da consulta deve ser um número."))
        .positive("O valor da consulta deve ser maior que zero.")
        .max(9999.99, "O valor da consulta deve ser no máximo R$ 9.999,99.")
);

/** "" e null viram undefined; "3" vira 3. */
const paraId = (valor: unknown) =>
    valor === "" || valor === null ? undefined : typeof valor === "string" ? Number(valor) : valor;

/** ID numérico positivo obrigatório (aceita "3" ou 3). */
export const id = (obrigatorio: string, invalido: string) =>
    z.preprocess(paraId, z.number(mensagens(obrigatorio, invalido)).int(invalido).positive(invalido));

/**
 * ID opcional: aceita ausente, null ou "" (viram undefined).
 * Precisa ser separado do id(): um .optional() por fora do preprocess
 * só aceita undefined, e o front manda null quando não há vínculo.
 */
export const idOpcional = (invalido: string) =>
    z.preprocess(paraId, z.number({ error: invalido }).int(invalido).positive(invalido).optional());

/** Situação (ativo/inativo), opcional. */
export const situacao = z.boolean({ error: "A situação deve ser verdadeiro ou falso." }).optional();

/** Objeto do corpo da requisição, com mensagem amigável se não vier um objeto JSON. */
export const corpo = <Formato extends z.ZodRawShape>(formato: Formato) =>
    z.object(formato, { error: "Envie os dados no corpo da requisição em formato JSON." });
