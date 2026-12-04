/**
 * Interface DTO para transferência de dados do Usuario
 */

export type UsuarioRole = 'ADMIN' | 'MEDICO' | 'PACIENTE';

export interface LoginDTO {
    email: string;
    senha: string;
}

export interface UsuarioLogadoDTO {
    id_usuario: number;
    nome: string;
    email: string;
    role: UsuarioRole;
    situacao: boolean;
    id_medico: number | null;
    id_paciente: number | null;
}

export interface AuthResponseDTO {
    auth: boolean;
    token: string | null;
    usuario?: UsuarioLogadoDTO;
    message?: string;
}

/**
 * Dados do usuário que ficam dentro do token JWT e,
 * depois do middleware Auth.verifyToken, em req.usuario.
 */
export interface UsuarioToken {
    id: number;
    nome: string;
    email: string;
    role: UsuarioRole;
    idMedico: number | null;
    idPaciente: number | null;
}
