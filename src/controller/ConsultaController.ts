import type { Request, Response } from "express";
import ConsultaRepository from "../repositories/ConsultaRepository.js";
import Consulta from "../model/Consulta.js";
import { AppError } from "../errors/AppError.js";
import { lerId } from "../utils/http.js";
import type { ConsultaDTO } from "../interface/ConsultaDTO.js";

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
 * Busca a consulta e confere se o usuário logado pode acessá-la:
 * ADMIN acessa qualquer uma; MÉDICO e PACIENTE só as próprias.
 */
async function buscarConsultaPermitida(req: Request, idConsulta: number): Promise<ConsultaDTO> {
    const consulta = await ConsultaRepository.listarConsulta(idConsulta);
    if (!consulta) {
        throw new AppError(404, "Consulta não encontrada.");
    }

    const usuario = req.usuario!;
    const podeAcessar =
        usuario.role === 'ADMIN' ||
        (usuario.role === 'MEDICO' && consulta.medico.idMedico === usuario.idMedico) ||
        (usuario.role === 'PACIENTE' && consulta.paciente.idPaciente === usuario.idPaciente);

    if (!podeAcessar) {
        throw new AppError(403, "Você não tem permissão para acessar esta consulta.");
    }
    return consulta;
}

/**
 * Classe responsável por receber a requisição de Consulta,
 * processar essa requisição e devolver a resposta adequada.
 * Erros são tratados pelo middleware central (ErrorHandler).
 */
class ConsultaController {

    /**
     * GET /api/consultas — (200) lista de consultas.
     * ADMIN vê todas; MÉDICO só a própria agenda; PACIENTE só as próprias consultas.
     */
    static async todos(req: Request, res: Response): Promise<Response> {
        const usuario = req.usuario!;
        const filtro =
            usuario.role === 'MEDICO' ? { idMedico: usuario.idMedico ?? -1 } :
            usuario.role === 'PACIENTE' ? { idPaciente: usuario.idPaciente ?? -1 } :
            {};

        const consultas = await ConsultaRepository.listarConsultas(filtro);
        return res.status(200).json(consultas);
    }

    /**
     * POST /api/consultas — (201) agendada | (400) dados inválidos | (409) conflito de horário.
     * PACIENTE só agenda para si mesmo, e a consulta sempre nasce Pendente.
     */
    static async novo(req: Request, res: Response): Promise<Response> {
        const corpo: CorpoConsulta = req.body ?? {};
        const ehPaciente = req.usuario!.role === 'PACIENTE';

        const idPaciente = ehPaciente
            ? Number(req.usuario!.idPaciente)
            : Number(corpo.idPaciente ?? corpo.paciente?.idPaciente);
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
            ehPaciente ? 'Pendente' : (corpo.status ?? 'Pendente')
        );

        await ConsultaRepository.cadastrarConsulta(consulta);
        return res.status(201).json({ mensagem: "Consulta agendada com sucesso." });
    }

    /** GET /api/consultas/:idConsulta — (200) consulta | (403) sem permissão | (404) não encontrada */
    static async consulta(req: Request, res: Response): Promise<Response> {
        const idConsulta = lerId(req.params.idConsulta, "da consulta");
        const consulta = await buscarConsultaPermitida(req, idConsulta);
        return res.status(200).json(consulta);
    }

    /**
     * DELETE /api/consultas/:idConsulta — cancela a consulta.
     * ADMIN cancela qualquer uma; PACIENTE só as próprias que ainda estão Pendentes.
     */
    static async remover(req: Request, res: Response): Promise<Response> {
        const idConsulta = lerId(req.params.idConsulta, "da consulta");
        const consulta = await buscarConsultaPermitida(req, idConsulta);

        if (req.usuario!.role === 'PACIENTE' && consulta.status !== 'Pendente') {
            throw new AppError(403, "Somente consultas pendentes podem ser canceladas pelo paciente. Entre em contato com a clínica.");
        }

        const cancelada = await ConsultaRepository.deletarConsulta(idConsulta);
        if (!cancelada) {
            throw new AppError(404, "Consulta não encontrada para cancelamento.");
        }

        return res.status(200).json({ mensagem: "Consulta cancelada com sucesso." });
    }

    /**
     * PUT /api/consultas/:idConsulta
     * O paciente da consulta não pode ser trocado. ADMIN altera médico, data/hora,
     * modalidade, triagem e status (respeitando as regras de status da procedure).
     * MÉDICO só altera o status das próprias consultas (confirmar, concluir, cancelar).
     */
    static async atualizar(req: Request, res: Response): Promise<Response> {
        const idConsulta = lerId(req.params.idConsulta, "da consulta");
        await buscarConsultaPermitida(req, idConsulta);
        const corpo: CorpoConsulta = req.body ?? {};

        const somenteStatus = req.usuario!.role === 'MEDICO';
        if (somenteStatus && !corpo.status) {
            throw new AppError(400, "Informe o novo status da consulta.");
        }

        const consulta = new Consulta(
            somenteStatus ? undefined : lerDataHora(corpo.dataHora),
            somenteStatus ? "" : (corpo.modalidade ?? ""),
            somenteStatus ? "" : (corpo.triagemSintomas ?? ""),
            undefined,
            somenteStatus ? undefined : (Number(corpo.idMedico ?? corpo.medico?.idMedico) || undefined),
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
