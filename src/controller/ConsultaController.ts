import type { Request, Response } from "express";
import ConsultaRepository from "../repositories/ConsultaRepository.js";
import Consulta from "../model/Consulta.js";
import { AppError } from "../errors/AppError.js";
import { lerId } from "../utils/http.js";

/**
 * Formato aceito no corpo de POST e PUT.
 * idPaciente/idMedico podem vir "achatados" ou dentro de paciente/medico
 * (formato antigo do front), para não quebrar quem já usa a API.
 */
interface CorpoConsulta {
    idPaciente?: number;
    idMedico?: number;
    paciente?: { idPaciente?: number };
    medico?: { idMedico?: number };
    dataHora?: string;
    status?: string;
    modalidade?: string;
    triagemSintomas?: string;
}

function lerDataHora(valor: string | undefined): Date | undefined {
    if (!valor) return undefined;
    const data = new Date(valor);
    if (Number.isNaN(data.getTime())) {
        throw new AppError(400, "Data/hora inválida.");
    }
    return data;
}

/**
 * Classe responsável por receber a requisição de Consulta,
 * processar essa requisição e devolver a resposta adequada.
 * Erros são tratados pelo middleware central (ErrorHandler).
 */
class ConsultaController {

    /** GET /api/consultas — (200) lista de consultas */
    static async todos(req: Request, res: Response): Promise<Response> {
        const consultas = await ConsultaRepository.listarConsultas();
        return res.status(200).json(consultas);
    }

    /** POST /api/consultas — (201) agendada | (400) dados inválidos | (409) conflito de horário */
    static async novo(req: Request, res: Response): Promise<Response> {
        const corpo: CorpoConsulta = req.body ?? {};
        const idPaciente = Number(corpo.idPaciente ?? corpo.paciente?.idPaciente);
        const idMedico = Number(corpo.idMedico ?? corpo.medico?.idMedico);
        const dataHora = lerDataHora(corpo.dataHora);

        if (!idPaciente || !idMedico || !dataHora || !corpo.triagemSintomas) {
            throw new AppError(400, "Paciente, médico, data/hora e triagem são obrigatórios para agendar a consulta.");
        }

        const consulta = new Consulta(
            dataHora,
            corpo.modalidade ?? 'Pessoalmente',
            corpo.triagemSintomas,
            idPaciente,
            idMedico,
            corpo.status ?? 'Pendente'
        );

        await ConsultaRepository.cadastrarConsulta(consulta);
        return res.status(201).json({ mensagem: "Consulta agendada com sucesso." });
    }

    /** GET /api/consultas/:idConsulta — (200) consulta | (404) não encontrada */
    static async consulta(req: Request, res: Response): Promise<Response> {
        const idConsulta = lerId(req.params.idConsulta, "da consulta");

        const consulta = await ConsultaRepository.listarConsulta(idConsulta);
        if (!consulta) {
            throw new AppError(404, "Consulta não encontrada.");
        }

        return res.status(200).json(consulta);
    }

    /** DELETE /api/consultas/:idConsulta — cancela a consulta */
    static async remover(req: Request, res: Response): Promise<Response> {
        const idConsulta = lerId(req.params.idConsulta, "da consulta");

        const cancelada = await ConsultaRepository.deletarConsulta(idConsulta);
        if (!cancelada) {
            throw new AppError(404, "Consulta não encontrada para cancelamento.");
        }

        return res.status(200).json({ mensagem: "Consulta cancelada com sucesso." });
    }

    /**
     * PUT /api/consultas/:idConsulta
     * O paciente da consulta não pode ser trocado: só médico, data/hora, modalidade,
     * triagem e status (respeitando as regras de status da procedure).
     */
    static async atualizar(req: Request, res: Response): Promise<Response> {
        const idConsulta = lerId(req.params.idConsulta, "da consulta");
        const corpo: CorpoConsulta = req.body ?? {};
        const idMedico = Number(corpo.idMedico ?? corpo.medico?.idMedico) || undefined;

        const consulta = new Consulta(
            lerDataHora(corpo.dataHora),
            corpo.modalidade ?? "",
            corpo.triagemSintomas ?? "",
            undefined,
            idMedico,
            corpo.status
        );
        consulta.setIdConsulta(idConsulta);

        const atualizada = await ConsultaRepository.atualizarConsulta(consulta);
        if (!atualizada) {
            throw new AppError(404, "Consulta não encontrada para atualização.");
        }

        return res.status(200).json({ mensagem: "Consulta atualizada com sucesso." });
    }
}

export default ConsultaController;
