import type { UsuarioToken } from "../interface/UsuarioDTO.js";

// Acrescenta o campo "usuario" ao Request do Express.
// Ele é preenchido pelo middleware Auth.verifyToken.
declare global {
    namespace Express {
        interface Request {
            usuario?: UsuarioToken;
        }
    }
}

export {};
