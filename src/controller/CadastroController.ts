import type { Request, Response } from "express";
import { pool } from "../model/DatabaseModel.js";
import { gerarHashSenha } from "../services/AuthService.js";
import type { CadastroEntrada } from "../validation/cadastro.js";
import { cifrarCpf, hashCpf } from "../utils/criptografia.js";

/**
 * Cadastro público: o próprio paciente cria a conta (dados pessoais + login).
 * Os dados chegam já validados e tratados pelo middleware validar(cadastroSchema).
 */
export class CadastroController {
    /** POST /api/cadastro — (201) conta criada | (400) dados inválidos | (409) CPF/e-mail já cadastrado */
    static async cadastrar(req: Request, res: Response): Promise<Response> {
        const { nome, cpf, telefone, dataNascimento, email, senha }: CadastroEntrada = req.body;

        // A senha nunca vai pura para o banco: o hash é gerado aqui no back-end
        const senhaHash = await gerarHashSenha(senha);

        await pool.query(`CALL sp_cadastrar_paciente_usuario($1, $2, $3, $4, $5, $6, $7);`, [
            nome,
            cifrarCpf(cpf),
            hashCpf(cpf),
            telefone ?? null,
            dataNascimento,
            email,
            senhaHash
        ]);

        return res.status(201).json({ mensagem: "Conta criada com sucesso! Faça o login para continuar." });
    }
}
