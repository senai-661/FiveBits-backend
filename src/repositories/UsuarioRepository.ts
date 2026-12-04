import { pool } from "../model/DatabaseModel.js";
import type { UsuarioRole } from "../interface/UsuarioDTO.js";

// Interface para tipar o retorno do usuário no banco
export interface UsuarioAutenticacao {
    id: number;
    nome: string;
    email: string;
    senha?: string; // hash bcrypt
    role: UsuarioRole;
    situacao: boolean;
    id_medico: number | null;
    id_paciente: number | null;
}

/** Usuário como a API devolve (nunca com a senha). */
export interface UsuarioListagem {
    idUsuario: number;
    nome: string;
    email: string;
    role: UsuarioRole;
    idMedico: number | null;
    idPaciente: number | null;
    situacao: boolean;
}

/** Dados para gravar um usuário (a senha já vem como hash). */
export interface UsuarioGravacao {
    email: string;
    role: UsuarioRole;
    idMedico: number | null;
    idPaciente: number | null;
}

function linhaParaUsuario(linha: any): UsuarioListagem {
    return {
        idUsuario: Number(linha.id),
        nome: linha.nome,
        email: linha.email,
        role: linha.role,
        idMedico: linha.id_medico,
        idPaciente: linha.id_paciente,
        situacao: linha.situacao,
    };
}

export class UsuarioRepository {
    /** Lista todos os usuários (ativos e inativos), ADMIN primeiro e depois por nome. */
    static async listarUsuarios(): Promise<UsuarioListagem[]> {
        const resposta = await pool.query(`
            SELECT * FROM vw_usuarios
            ORDER BY CASE role WHEN 'ADMIN' THEN 0 WHEN 'MEDICO' THEN 1 ELSE 2 END, nome ASC;
        `);
        return resposta.rows.map(linhaParaUsuario);
    }

    static async listarUsuario(idUsuario: number): Promise<UsuarioListagem | null> {
        const resposta = await pool.query(`SELECT * FROM vw_usuarios WHERE id = $1;`, [idUsuario]);
        return resposta.rows[0] ? linhaParaUsuario(resposta.rows[0]) : null;
    }

    static async cadastrarUsuario(usuario: UsuarioGravacao, senhaHash: string): Promise<void> {
        await pool.query(`CALL sp_cadastrar_usuario($1, $2, $3, $4, $5);`, [
            usuario.email, senhaHash, usuario.role, usuario.idMedico, usuario.idPaciente,
        ]);
    }

    static async atualizarUsuario(idUsuario: number, usuario: UsuarioGravacao): Promise<void> {
        await pool.query(`CALL sp_atualizar_usuario($1, $2, $3, $4, $5);`, [
            idUsuario, usuario.email, usuario.role, usuario.idMedico, usuario.idPaciente,
        ]);
    }

    static async alterarSituacao(idUsuario: number, situacao: boolean): Promise<void> {
        await pool.query(`CALL sp_alterar_situacao_usuario($1, $2);`, [idUsuario, situacao]);
    }

    static async redefinirSenha(idUsuario: number, senhaHash: string): Promise<void> {
        await pool.query(`CALL sp_redefinir_senha_usuario($1, $2);`, [idUsuario, senhaHash]);
    }

    private pool = pool;

    /**
     * Busca o registro de autenticação pelo e-mail na view vw_autenticacao
     * @param email Email do usuário
     * @returns Dados do usuário se encontrado, ou null
     */
    async findByEmail(email: string): Promise<UsuarioAutenticacao | null> {
        const query = `
            SELECT id, nome, email, senha, role, situacao, id_medico, id_paciente
            FROM vw_autenticacao
            WHERE email = $1;
        `;

        const result = await this.pool.query(query, [email]);
        return (result.rows[0] as UsuarioAutenticacao) ?? null;
    }
}
