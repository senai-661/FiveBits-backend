import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";
import { AppError } from "../errors/AppError.js";

/**
 * Middleware de validação do corpo da requisição com zod.
 * Se os dados forem inválidos, responde 400 com a mensagem do primeiro problema.
 * Se forem válidos, troca req.body pelos dados já tratados (sem espaços extras,
 * CPF só com dígitos, CRM no formato 123456/SP, datas convertidas...).
 *
 * Uso: router.post("/api/pacientes", logado, admin, validar(pacienteSchema), PacienteController.novo)
 */
export function validar(schema: z.ZodType) {
    return (req: Request, _res: Response, next: NextFunction) => {
        const resultado = schema.safeParse(req.body ?? {});
        if (!resultado.success) {
            const mensagem = resultado.error.issues[0]?.message ?? "Dados inválidos.";
            throw new AppError(400, mensagem);
        }
        req.body = resultado.data;
        next();
    };
}
