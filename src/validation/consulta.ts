import { z } from "zod";
import { corpo, id } from "./campos.js";

const STATUS = ["Pendente", "Confirmado", "Concluido", "Cancelado"] as const;
const MODALIDADES = ["Pessoalmente", "Telemedicina"] as const;

/**
 * idPaciente/idMedico podem vir "achatados" ou dentro de paciente/medico
 * (formato antigo do front). Aqui tudo vira idPaciente/idMedico.
 */
function achatarIds(valor: unknown): unknown {
    if (!valor || typeof valor !== "object" || Array.isArray(valor)) return valor;
    const dados = valor as Record<string, unknown> & {
        paciente?: { idPaciente?: unknown };
        medico?: { idMedico?: unknown };
    };
    const { paciente, medico, ...resto } = dados;
    return {
        ...resto,
        idPaciente: dados.idPaciente ?? paciente?.idPaciente,
        idMedico: dados.idMedico ?? medico?.idMedico,
    };
}

const idPaciente = id("Selecione o paciente.", "Paciente inválido.");
const idMedico = id("Selecione o médico.", "Médico inválido.");

/** Data/hora em qualquer formato ISO; vira Date. */
const dataHora = z
    .string({ error: "Informe a data e a hora da consulta." })
    .transform((valor, ctx) => {
        const data = new Date(valor);
        if (Number.isNaN(data.getTime())) {
            ctx.addIssue({ code: "custom", message: "Data/hora inválida." });
            return z.NEVER;
        }
        return data;
    });

const status = z.enum(STATUS, { error: "Status inválido. Use Pendente, Confirmado, Concluido ou Cancelado." });
const modalidade = z.enum(MODALIDADES, { error: "Modalidade inválida. Use Pessoalmente ou Telemedicina." });

const triagemSintomas = z
    .string({ error: "Descreva os sintomas (triagem)." })
    .trim()
    .min(3, "Descreva os sintomas com pelo menos 3 caracteres.")
    .max(500, "A triagem deve ter no máximo 500 caracteres.");

/**
 * POST /api/consultas. O idPaciente é opcional aqui porque o PACIENTE agenda
 * sempre para si (o controller usa o id do token); para o ADMIN ele é exigido no controller.
 */
export const novaConsultaSchema = z.preprocess(
    achatarIds,
    corpo({
        idPaciente: idPaciente.optional(),
        idMedico,
        dataHora: dataHora.refine(
            (data) => data.getTime() > Date.now(),
            "Não é possível agendar uma consulta em data/hora que já passou."
        ),
        modalidade: modalidade.default("Pessoalmente"),
        triagemSintomas,
        status: status.optional(),
    })
);

/**
 * PUT /api/consultas/:id — tudo opcional: só o que vier é alterado.
 * As regras de transição de status ficam na procedure sp_atualizar_consulta.
 */
export const atualizarConsultaSchema = z.preprocess(
    achatarIds,
    corpo({
        idPaciente: idPaciente.optional(),
        idMedico: idMedico.optional(),
        dataHora: dataHora.optional(),
        modalidade: modalidade.optional(),
        triagemSintomas: triagemSintomas.optional(),
        status: status.optional(),
    })
);

export type NovaConsultaEntrada = z.infer<typeof novaConsultaSchema>;
export type AtualizarConsultaEntrada = z.infer<typeof atualizarConsultaSchema>;
