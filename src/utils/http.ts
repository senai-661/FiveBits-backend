import { AppError } from "../errors/AppError.js";

/**
 * Converte o parâmetro de rota em um ID numérico válido.
 * Lança 400 se não for um inteiro positivo (ex.: /api/pacientes/abc).
 */
export function lerId(valor: string | string[] | undefined, nomeEntidade: string): number {
    const id = Number(Array.isArray(valor) ? valor[0] : valor);
    if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, `ID ${nomeEntidade} inválido. Informe um número inteiro positivo.`);
    }
    return id;
}
