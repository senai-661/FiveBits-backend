import type { Request, Response } from "express";
import { UsuarioRepository } from "../repositories/UsuarioRepository.js";
import { gerarHashSenha } from "../services/AuthService.js";
import { AppError } from "../errors/AppError.js";
import { lerId } from "../utils/http.js";
import type {
    AtualizarUsuarioEntrada,
    NovoUsuarioEntrada,
    SenhaUsuarioEntrada,
    SituacaoUsuarioEntrada,
} from "../validation/usuario.js";

/**
 * Gerenciamento de usuários (logins). Todas as rotas são só do ADMIN.
 * As regras de vínculo (médico/paciente) e de "sempre ter um ADMIN ativo"
 * ficam nas procedures; aqui só bloqueamos o ADMIN de se trancar para fora.
 */
class UsuarioController {

    /** GET /api/usuarios — (200) lista de usuários, sem senha */
    static async todos(req: Request, res: Response): Promise<Response> {
        return res.status(200).json(await UsuarioRepository.listarUsuarios());
    }

    /** GET /api/usuarios/:idUsuario — (200) usuário | (404) não encontrado */
    static async usuario(req: Request, res: Response): Promise<Response> {
        const idUsuario = lerId(req.params.idUsuario, "do usuário");
        const usuario = await UsuarioRepository.listarUsuario(idUsuario);
        if (!usuario) {
            throw new AppError(404, "Usuário não encontrado.");
        }
        return res.status(200).json(usuario);
    }

    /** POST /api/usuarios — (201) criado | (400) dados inválidos | (409) e-mail ou vínculo em uso */
    static async novo(req: Request, res: Response): Promise<Response> {
        const { senha, ...dados }: NovoUsuarioEntrada = req.body;
        await UsuarioRepository.cadastrarUsuario(dados, await gerarHashSenha(senha));
        return res.status(201).json({ mensagem: "Usuário cadastrado com sucesso." });
    }

    /** PUT /api/usuarios/:idUsuario — (200) atualizado | (404) não encontrado | (409) e-mail ou vínculo em uso */
    static async atualizar(req: Request, res: Response): Promise<Response> {
        const idUsuario = lerId(req.params.idUsuario, "do usuário");
        const dados: AtualizarUsuarioEntrada = req.body;

        if (idUsuario === req.usuario!.id && dados.role !== "ADMIN") {
            throw new AppError(400, "Você não pode remover o seu próprio perfil de administrador.");
        }

        await UsuarioRepository.atualizarUsuario(idUsuario, dados);
        return res.status(200).json({ mensagem: "Usuário atualizado com sucesso." });
    }

    /** PATCH /api/usuarios/:idUsuario/situacao — ativa ou desativa o login */
    static async alterarSituacao(req: Request, res: Response): Promise<Response> {
        const idUsuario = lerId(req.params.idUsuario, "do usuário");
        const { situacao }: SituacaoUsuarioEntrada = req.body;

        if (idUsuario === req.usuario!.id && !situacao) {
            throw new AppError(400, "Você não pode desativar o seu próprio usuário.");
        }

        await UsuarioRepository.alterarSituacao(idUsuario, situacao);
        return res.status(200).json({ mensagem: situacao ? "Usuário ativado com sucesso." : "Usuário desativado com sucesso." });
    }

    /** PATCH /api/usuarios/:idUsuario/senha — o ADMIN define uma nova senha para o usuário */
    static async redefinirSenha(req: Request, res: Response): Promise<Response> {
        const idUsuario = lerId(req.params.idUsuario, "do usuário");
        const { senha }: SenhaUsuarioEntrada = req.body;

        await UsuarioRepository.redefinirSenha(idUsuario, await gerarHashSenha(senha));
        return res.status(200).json({ mensagem: "Senha redefinida com sucesso." });
    }
}

export default UsuarioController;
