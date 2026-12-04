import type { Request, Response } from "express";
import Paciente from "../model/Paciente.js";
import PacienteRepository from "../repositories/PacienteRepository.js";
import type { PacienteEntrada } from "../validation/paciente.js";
import { AppError } from "../errors/AppError.js";
import { lerId } from "../utils/http.js";
import ConsultaRepository from "../repositories/ConsultaRepository.js";

/**
 * Classe responsável por receber a requisição do paciente,
 * processar essa requisição e devolver a resposta adequada.
 * Erros são tratados pelo middleware central (ErrorHandler).
 */
class PacienteController {

    /** GET /api/pacientes — (200) lista de pacientes ativos em ordem alfabética */
    static async todos(req: Request, res: Response): Promise<Response> {
        const pacientes = await PacienteRepository.listarPacientes();
        return res.status(200).json(pacientes);
    }

    /** POST /api/pacientes — (201) paciente cadastrado (dados já validados pelo zod) */
    static async novo(req: Request, res: Response): Promise<Response> {
        const dados: PacienteEntrada = req.body;
        await PacienteRepository.cadastrarPaciente(dados);
        return res.status(201).json({ mensagem: "Paciente cadastrado com sucesso." });
    }

    /**
     * GET /api/pacientes/:idPaciente — (200) paciente | (403) sem permissão | (404) não encontrado.
     * ADMIN vê qualquer paciente; PACIENTE só a si mesmo;
     * MÉDICO só pacientes que têm (ou tiveram) consulta com ele.
     */
    static async paciente(req: Request, res: Response): Promise<Response> {
        const idPaciente = lerId(req.params.idPaciente, "do paciente");
        const usuario = req.usuario!;

        const podeVer =
            usuario.role === 'ADMIN' ||
            (usuario.role === 'PACIENTE' && usuario.idPaciente === idPaciente) ||
            (usuario.role === 'MEDICO' && usuario.idMedico !== null &&
                await ConsultaRepository.medicoAtendePaciente(usuario.idMedico, idPaciente));

        if (!podeVer) {
            throw new AppError(403, "Você não tem permissão para ver os dados deste paciente.");
        }

        const paciente = await PacienteRepository.listarPaciente(idPaciente);
        if (!paciente) {
            throw new AppError(404, "Paciente não encontrado.");
        }

        return res.status(200).json(paciente);
    }

    /** DELETE /api/pacientes/:idPaciente — (200) removido | (404) não encontrado */
    static async remover(req: Request, res: Response): Promise<Response> {
        const idPaciente = lerId(req.params.idPaciente, "do paciente");

        const removido = await PacienteRepository.deletarPaciente(idPaciente);
        if (!removido) {
            throw new AppError(404, "Paciente não encontrado para exclusão.");
        }

        return res.status(200).json({ mensagem: "Paciente removido com sucesso." });
    }

    /** PUT /api/pacientes/:idPaciente — (200) atualizado | (404) não encontrado */
    static async atualizar(req: Request, res: Response): Promise<Response> {
        const idPaciente = lerId(req.params.idPaciente, "do paciente");
        const { nome, cpf, telefone, dataNascimento, situacao }: PacienteEntrada = req.body;

        const paciente = new Paciente(nome, cpf, dataNascimento, telefone, situacao ?? true);
        paciente.setIdPaciente(idPaciente);

        const atualizado = await PacienteRepository.atualizarPaciente(paciente);
        if (!atualizado) {
            throw new AppError(404, "Paciente não encontrado para atualização.");
        }

        return res.status(200).json({ mensagem: "Paciente atualizado com sucesso." });
    }
}

export default PacienteController;
