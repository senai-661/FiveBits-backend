import { z } from "zod";
import { corpo, email, idOpcional, senha } from "./campos.js";

const PERFIS = ["ADMIN", "MEDICO", "PACIENTE"] as const;

const role = z.enum(PERFIS, { error: "Perfil inválido. Use ADMIN, MEDICO ou PACIENTE." });
// Opcionais aqui: a obrigatoriedade depende do perfil (conferirVinculo)
const idMedico = idOpcional("Médico inválido.");
const idPaciente = idOpcional("Paciente inválido.");

/**
 * Perfil + vínculo: MEDICO exige idMedico, PACIENTE exige idPaciente, ADMIN não tem vínculo.
 * O que não combina com o perfil é descartado (vira null).
 */
const camposPerfil = {
    email,
    role,
    idMedico,
    idPaciente,
};

type DadosPerfil = { role: (typeof PERFIS)[number]; idMedico?: number | undefined; idPaciente?: number | undefined };

function conferirVinculo<T extends DadosPerfil>(dados: T, ctx: z.RefinementCtx): void {
    if (dados.role === "MEDICO" && !dados.idMedico) {
        ctx.addIssue({ code: "custom", message: "Selecione o médico vinculado.", path: ["idMedico"] });
    }
    if (dados.role === "PACIENTE" && !dados.idPaciente) {
        ctx.addIssue({ code: "custom", message: "Selecione o paciente vinculado.", path: ["idPaciente"] });
    }
}

function ajustarVinculo<T extends DadosPerfil>(dados: T) {
    return {
        ...dados,
        idMedico: dados.role === "MEDICO" ? (dados.idMedico ?? null) : null,
        idPaciente: dados.role === "PACIENTE" ? (dados.idPaciente ?? null) : null,
    };
}

/** POST /api/usuarios */
export const novoUsuarioSchema = corpo({ ...camposPerfil, senha })
    .superRefine(conferirVinculo)
    .transform(ajustarVinculo);

/** PUT /api/usuarios/:id (a senha é trocada em PATCH /senha) */
export const atualizarUsuarioSchema = corpo(camposPerfil)
    .superRefine(conferirVinculo)
    .transform(ajustarVinculo);

/** PATCH /api/usuarios/:id/situacao */
export const situacaoUsuarioSchema = corpo({
    situacao: z.boolean({ error: "Informe a situação (true para ativo, false para inativo)." }),
});

/** PATCH /api/usuarios/:id/senha */
export const senhaUsuarioSchema = corpo({ senha });

export type NovoUsuarioEntrada = z.infer<typeof novoUsuarioSchema>;
export type AtualizarUsuarioEntrada = z.infer<typeof atualizarUsuarioSchema>;
export type SituacaoUsuarioEntrada = z.infer<typeof situacaoUsuarioSchema>;
export type SenhaUsuarioEntrada = z.infer<typeof senhaUsuarioSchema>;
