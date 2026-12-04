import type { z } from "zod";
import { corpo, cpf, dataNascimento, nome, situacao, telefone } from "./campos.js";

/** POST e PUT /api/pacientes */
export const pacienteSchema = corpo({
    nome,
    cpf,
    telefone,
    dataNascimento,
    situacao,
});

export type PacienteEntrada = z.infer<typeof pacienteSchema>;
