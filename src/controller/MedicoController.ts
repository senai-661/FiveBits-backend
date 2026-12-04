import type { Request, Response } from "express";
import Medico from "../model/Medico.js";
import type { MedicoDTO } from "../interface/MedicoDTO.js";
import MedicoRepository from "../repositories/MedicoRepository.js";
import { AppError } from "../errors/AppError.js";
import { lerId } from "../utils/http.js";

/**
 * Controller responsável por manipular requisições HTTP relacionadas a Médicos.
 * Erros lançados aqui (ou no repositório) são tratados pelo middleware central (ErrorHandler).
 */
class MedicoController {

    /** GET /api/medicos — (200) lista de médicos ativos */
    static async todos(req: Request, res: Response): Promise<Response> {
        const medicos = await MedicoRepository.listarMedicos();
        return res.status(200).json(medicos);
    }

    /** POST /api/medicos — (201) médico cadastrado */
    static async novo(req: Request, res: Response): Promise<Response> {
        const dadosMedico: MedicoDTO = req.body;

        if (!dadosMedico?.nome || !dadosMedico.crm || !dadosMedico.especialidade || dadosMedico.valorConsulta === undefined) {
            throw new AppError(400, "Dados incompletos. Os campos nome, crm, especialidade e valorConsulta são obrigatórios.");
        }

        await MedicoRepository.cadastrarMedico(dadosMedico);
        return res.status(201).json({ mensagem: "Médico cadastrado com sucesso." });
    }

    /** GET /api/medicos/:idMedico — (200) médico | (404) não encontrado */
    static async medico(req: Request, res: Response): Promise<Response> {
        const idMedico = lerId(req.params.idMedico, "do médico");

        const medicoEncontrado = await MedicoRepository.listarMedico(idMedico);
        if (!medicoEncontrado) {
            throw new AppError(404, "Médico não encontrado.");
        }

        return res.status(200).json(medicoEncontrado);
    }

    /** DELETE /api/medicos/:idMedico — (200) removido | (404) não encontrado */
    static async remover(req: Request, res: Response): Promise<Response> {
        const idMedico = lerId(req.params.idMedico, "do médico");

        const removido = await MedicoRepository.deletarMedico(idMedico);
        if (!removido) {
            throw new AppError(404, "Médico não encontrado para exclusão.");
        }

        return res.status(200).json({ mensagem: "Médico removido com sucesso." });
    }

    /** PUT /api/medicos/:idMedico — (200) atualizado | (404) não encontrado */
    static async atualizar(req: Request, res: Response): Promise<Response> {
        const idMedico = lerId(req.params.idMedico, "do médico");
        const { nome, crm, especialidade, valorConsulta, situacao }: MedicoDTO = req.body ?? {};

        if (!nome || !crm || !especialidade || valorConsulta === undefined) {
            throw new AppError(400, "Todos os campos (nome, crm, especialidade, valorConsulta) são obrigatórios.");
        }

        const medico = new Medico(nome, crm, especialidade, valorConsulta, situacao ?? true);
        medico.setIdMedico(idMedico);

        const atualizado = await MedicoRepository.atualizarMedico(medico);
        if (!atualizado) {
            throw new AppError(404, "Médico não encontrado para atualização.");
        }

        return res.status(200).json({ mensagem: "Médico atualizado com sucesso." });
    }
}

export default MedicoController;
