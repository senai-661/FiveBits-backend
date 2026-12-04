import type { Request, Response } from "express";
import { pool } from "../model/DatabaseModel.js";
import { AppError } from "../errors/AppError.js";
import { gerarHashSenha } from "../services/AuthService.js";

/**
 * Cadastro público: o próprio paciente cria a conta (dados pessoais + login).
 */
export class CadastroController {
    /** POST /api/cadastro — (201) conta criada | (400) dados inválidos | (409) CPF/e-mail já cadastrado */
    static async cadastrar(req: Request, res: Response): Promise<Response> {
        const { nome, cpf, telefone, dataNascimento, email, senha } = req.body ?? {};

        if (!nome || !cpf || !dataNascimento || !email || !senha) {
            throw new AppError(400, "Nome, CPF, data de nascimento, e-mail e senha são obrigatórios.");
        }

        // A senha nunca vai pura para o banco: o hash é gerado aqui no back-end
        const senhaHash = await gerarHashSenha(String(senha));

        await pool.query(`CALL sp_cadastrar_paciente_usuario($1, $2, $3, $4, $5, $6);`, [
            String(nome).trim(),
            String(cpf).replace(/\D/g, ""),
            telefone ? String(telefone).replace(/\D/g, "") : null,
            String(dataNascimento).split("T")[0],
            String(email).trim().toLowerCase(),
            senhaHash
        ]);

        return res.status(201).json({ mensagem: "Conta criada com sucesso! Faça o login para continuar." });
    }
}
