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

export class UsuarioRepository {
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
