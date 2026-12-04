import type { z } from "zod";
import { corpo, cpf, dataNascimento, email, nome, senha, telefone } from "./campos.js";

/** POST /api/cadastro — o próprio paciente cria a conta */
export const cadastroSchema = corpo({
    nome,
    cpf,
    telefone,
    dataNascimento,
    email,
    senha,
});

export type CadastroEntrada = z.infer<typeof cadastroSchema>;
