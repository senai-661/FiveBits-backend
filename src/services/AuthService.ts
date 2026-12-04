import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { config } from "../config.js";
import { UsuarioRepository } from "../repositories/UsuarioRepository.js";
import type { AuthResponseDTO, LoginDTO, UsuarioToken } from "../interface/UsuarioDTO.js";

/** Custo do bcrypt: quanto maior, mais lento para um atacante testar senhas. */
export const CUSTO_BCRYPT = 10;

/** Gera o hash de uma senha para guardar no banco (nunca guardar a senha pura). */
export async function gerarHashSenha(senha: string): Promise<string> {
    return bcrypt.hash(senha, CUSTO_BCRYPT);
}

export class AuthService {
    private usuarioRepository: UsuarioRepository;

    constructor() {
        this.usuarioRepository = new UsuarioRepository();
    }

    /**
     * Gera o JWT contendo os dados mínimos necessários para identificar
     * o usuário e o seu perfil.
     */
    public generateToken(usuario: UsuarioToken): string {
        return jwt.sign(usuario, config.JWT_SECRET, { expiresIn: config.JWT_EXPIRA_EM });
    }

    /**
     * Valida credenciais e gera o token de autenticação
     */
    async autenticar(credenciais: LoginDTO): Promise<{ status: number; data: AuthResponseDTO }> {
        if (!credenciais?.email || !credenciais.senha) {
            return {
                status: 400,
                data: { auth: false, token: null, message: "Email e senha são obrigatórios" }
            };
        }

        const usuario = await this.usuarioRepository.findByEmail(credenciais.email.trim().toLowerCase());

        // Mesma mensagem para "usuário não existe" e "senha errada":
        // assim ninguém descobre quais e-mails estão cadastrados.
        const erroCredenciais = {
            status: 401,
            data: { auth: false, token: null, message: "Usuário e/ou senha incorretos" }
        };

        if (!usuario || usuario.situacao === false || !usuario.senha) {
            return erroCredenciais;
        }

        // Compara a senha digitada com o hash guardado no banco
        const senhaCorreta = await bcrypt.compare(credenciais.senha, usuario.senha);
        if (!senhaCorreta) {
            return erroCredenciais;
        }

        const token = this.generateToken({
            id: Number(usuario.id),
            nome: usuario.nome,
            email: usuario.email,
            role: usuario.role,
            idMedico: usuario.id_medico,
            idPaciente: usuario.id_paciente
        });

        return {
            status: 200,
            data: {
                auth: true,
                token,
                usuario: {
                    id_usuario: usuario.id,
                    nome: usuario.nome,
                    email: usuario.email,
                    role: usuario.role,
                    situacao: usuario.situacao,
                    id_medico: usuario.id_medico,
                    id_paciente: usuario.id_paciente
                }
            }
        };
    }
}
