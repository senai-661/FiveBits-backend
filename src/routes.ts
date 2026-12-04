import type { Request, Response } from "express";
import { Router } from "express";
// Importa o controller de cada classe
import PacienteController from "./controller/PacienteController.js";
import MedicoController from "./controller/MedicoController.js";
import ConsultaController from "./controller/ConsultaController.js";
import { Auth, permitir } from "./middlewares/Auth.js";
import { AuthController } from "./controller/AuthController.js";
import { CadastroController } from "./controller/CadastroController.js";
import { validar } from "./middlewares/Validar.js";
import { pacienteSchema } from "./validation/paciente.js";
import { medicoSchema } from "./validation/medico.js";
import { cadastroSchema } from "./validation/cadastro.js";
import { novaConsultaSchema, atualizarConsultaSchema } from "./validation/consulta.js";
import UsuarioController from "./controller/UsuarioController.js";
import {
    novoUsuarioSchema, atualizarUsuarioSchema, situacaoUsuarioSchema, senhaUsuarioSchema
} from "./validation/usuario.js";

const router = Router();

/**
 * Perfis de acesso:
 *  - ADMIN: acesso total
 *  - MEDICO: própria agenda; confirma/conclui/cancela as próprias consultas;
 *            vê os pacientes que atende
 *  - PACIENTE: próprias consultas; agenda e cancela (pendentes) para si
 *
 * Auth.verifyToken = AUTENTICAÇÃO (quem é você?)
 * permitir(...)    = AUTORIZAÇÃO  (o que você pode fazer?)
 */
const logado = Auth.verifyToken;
const admin = permitir('ADMIN');

/**
 * Rota raiz da API para teste de conexão
 */
router.get("/api", (req: Request, res: Response) => {
    res.status(200).json({ mensagem: "Olá, seja bem-vindo ao sistema MedFlow!" });
});

// Login e cadastro de conta de paciente (públicos)
router.post('/api/login', AuthController.login);
router.post('/api/cadastro', validar(cadastroSchema), CadastroController.cadastrar);

/**
 * Endpoints (rotas) para Paciente
 * Seguindo as regras da Sprint: substantivos no plural e letras minúsculas.
 */
// Lista todos os pacientes (Ordem Alfabética) — só ADMIN
router.get("/api/pacientes", logado, admin, PacienteController.todos);
// Cadastra um paciente — só ADMIN
router.post("/api/pacientes", logado, admin, validar(pacienteSchema), PacienteController.novo);
// Retorna o paciente pelo ID — ADMIN, o próprio paciente ou um médico que o atende
router.get("/api/pacientes/:idPaciente", logado, PacienteController.paciente);
// Remove (logicamente) o paciente — só ADMIN
router.delete("/api/pacientes/:idPaciente", logado, admin, PacienteController.remover);
// Atualiza o paciente — só ADMIN
router.put("/api/pacientes/:idPaciente", logado, admin, validar(pacienteSchema), PacienteController.atualizar);

// Lista os médicos — qualquer usuário logado (o paciente precisa escolher o médico)
router.get("/api/medicos", logado, MedicoController.todos);
router.get("/api/medicos/:idMedico", logado, MedicoController.medico);
// Cadastro, remoção e atualização de médicos — só ADMIN
router.post("/api/medicos", logado, admin, validar(medicoSchema), MedicoController.novo);
router.delete("/api/medicos/:idMedico", logado, admin, MedicoController.remover);
router.put("/api/medicos/:idMedico", logado, admin, validar(medicoSchema), MedicoController.atualizar);

// Consultas — o controller filtra pelo perfil (cada um só vê as suas)
router.get("/api/consultas", logado, ConsultaController.todos);
router.get("/api/consultas/:idConsulta", logado, ConsultaController.consulta);
// Agendar — ADMIN ou PACIENTE (para si mesmo)
router.post("/api/consultas", logado, permitir('ADMIN', 'PACIENTE'), validar(novaConsultaSchema), ConsultaController.novo);
// Atualizar — ADMIN (dados e status) ou MÉDICO (só status das próprias)
router.put("/api/consultas/:idConsulta", logado, permitir('ADMIN', 'MEDICO'), validar(atualizarConsultaSchema), ConsultaController.atualizar);
// Cancelar — ADMIN ou PACIENTE (só as próprias pendentes)
router.delete("/api/consultas/:idConsulta", logado, permitir('ADMIN', 'PACIENTE'), ConsultaController.remover);

// Usuários (logins) — só ADMIN
router.get("/api/usuarios", logado, admin, UsuarioController.todos);
router.get("/api/usuarios/:idUsuario", logado, admin, UsuarioController.usuario);
router.post("/api/usuarios", logado, admin, validar(novoUsuarioSchema), UsuarioController.novo);
router.put("/api/usuarios/:idUsuario", logado, admin, validar(atualizarUsuarioSchema), UsuarioController.atualizar);
router.patch("/api/usuarios/:idUsuario/situacao", logado, admin, validar(situacaoUsuarioSchema), UsuarioController.alterarSituacao);
router.patch("/api/usuarios/:idUsuario/senha", logado, admin, validar(senhaUsuarioSchema), UsuarioController.redefinirSenha);

export { router };
