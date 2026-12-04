import type { z } from "zod";
import { corpo, crm, especialidade, nome, situacao, valorConsulta } from "./campos.js";

/** POST e PUT /api/medicos */
export const medicoSchema = corpo({
    nome,
    crm,
    especialidade,
    valorConsulta,
    situacao,
});

export type MedicoEntrada = z.infer<typeof medicoSchema>;
