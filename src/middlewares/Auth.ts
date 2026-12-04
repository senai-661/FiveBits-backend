import jwt from 'jsonwebtoken';
import { type Request, type Response, type NextFunction } from 'express';
import { config } from '../config.js';
import type { UsuarioRole, UsuarioToken } from '../interface/UsuarioDTO.js';

export class Auth {
    /**
     * Middleware de validação do token JWT nas rotas protegidas.
     * Se o token for válido, os dados do usuário ficam em req.usuario.
     */
    static verifyToken(req: Request, res: Response, next: NextFunction) {
        const token = req.headers['x-access-token'];

        if (!token || typeof token !== 'string') {
            return res.status(401).json({ message: "Token não informado", auth: false });
        }

        try {
            // jwt.verify já confere a assinatura e a expiração (exp)
            const dados = jwt.verify(token, config.JWT_SECRET) as UsuarioToken;

            if (!dados?.id || !dados.role) {
                return res.status(401).json({ message: "Token inválido, faça o login", auth: false });
            }

            req.usuario = {
                id: dados.id,
                nome: dados.nome,
                email: dados.email,
                role: dados.role,
                idMedico: dados.idMedico ?? null,
                idPaciente: dados.idPaciente ?? null
            };
            return next();
        } catch (erro) {
            if ((erro as Error).name === 'TokenExpiredError') {
                return res.status(401).json({ message: "Token expirado, faça o login novamente", auth: false });
            }
            return res.status(401).json({ message: "Token inválido, faça o login", auth: false });
        }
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
