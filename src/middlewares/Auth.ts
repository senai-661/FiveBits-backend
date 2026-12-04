import jwt from 'jsonwebtoken';
import { type Request, type Response, type NextFunction } from 'express';
import { config } from '../config.js';
import type { UsuarioRole, UsuarioToken } from '../interface/UsuarioDTO.js';
import { UsuarioRepository } from '../repositories/UsuarioRepository.js';

export class Auth {
    /**
     * Middleware de validação do token JWT nas rotas protegidas.
     * Se o token for válido, os dados do usuário ficam em req.usuario.
     *
     * Perfil e vínculo são lidos do banco a cada requisição (e não só do token):
     * assim, se o ADMIN desativar o usuário ou trocar o perfil dele,
     * a mudança vale na hora, sem esperar o token expirar.
     */
    static async verifyToken(req: Request, res: Response, next: NextFunction) {
        const token = req.headers['x-access-token'];

        if (!token || typeof token !== 'string') {
            return res.status(401).json({ message: "Token não informado", auth: false });
        }

        let dados: UsuarioToken;
        try {
            // jwt.verify já confere a assinatura e a expiração (exp)
            dados = jwt.verify(token, config.JWT_SECRET) as UsuarioToken;
        } catch (erro) {
            if ((erro as Error).name === 'TokenExpiredError') {
                return res.status(401).json({ message: "Token expirado, faça o login novamente", auth: false });
            }
            return res.status(401).json({ message: "Token inválido, faça o login", auth: false });
        }

        if (!dados?.id || !dados.role) {
            return res.status(401).json({ message: "Token inválido, faça o login", auth: false });
        }

        // Erro de banco aqui sobe para o ErrorHandler (Express 5 captura promessas rejeitadas)
        const usuario = await UsuarioRepository.listarUsuario(Number(dados.id));
        if (!usuario || !usuario.situacao) {
            return res.status(401).json({ message: "Acesso desativado. Fale com a clínica.", auth: false });
        }

        req.usuario = {
            id: usuario.idUsuario,
            nome: usuario.nome,
            email: usuario.email,
            role: usuario.role,
            idMedico: usuario.idMedico,
            idPaciente: usuario.idPaciente
        };
        return next();
    }
}

/**
 * Middleware de AUTORIZAÇÃO: só deixa passar usuários com um dos perfis informados.
 * Deve ser usado depois de Auth.verifyToken.
 *
 * Exemplo: router.delete("/api/medicos/:id", Auth.verifyToken, permitir('ADMIN'), ...)
 */
export function permitir(...perfis: UsuarioRole[]) {
    return (req: Request, res: Response, next: NextFunction) => {
        if (!req.usuario) {
            return res.status(401).json({ message: "Token não informado", auth: false });
        }
        if (!perfis.includes(req.usuario.role)) {
            return res.status(403).json({ mensagem: "Você não tem permissão para acessar este recurso." });
        }
        return next();
    };
}
