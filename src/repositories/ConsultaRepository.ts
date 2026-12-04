import Consulta from "../model/Consulta.js";
import { pool as database } from "../model/DatabaseModel.js";
import type { ConsultaDTO } from "../interface/ConsultaDTO.js";
import { lerCpfCifrado } from "../utils/criptografia.js";

/**
 * Converte uma linha da view vw_consultas_detalhes no formato de resposta da API.
 * Antes esse mapeamento estava copiado em dois métodos.
 */
function linhaParaConsultaDTO(linha: any): ConsultaDTO {
    return {
        idConsulta: linha.id_consulta,
        dataHora: new Date(linha.data_hora),
        status: linha.status,
        modalidade: linha.modalidade,
        triagemSintomas: linha.triagem_sintomas,
        situacao: linha.situacao,
        paciente: {
            idPaciente: linha.id_paciente,
            nomePaciente: linha.paciente_nome,
            cpf: lerCpfCifrado(linha.paciente_cpf_cripto),
            telefone: linha.paciente_telefone || "",
            dataNascimento: linha.paciente_data_nascimento,
            situacao: linha.paciente_situacao
        },
        medico: {
            idMedico: linha.id_medico,
            nomeMedico: linha.medico_nome,
            crm: linha.medico_crm,
            especialidade: linha.medico_especialidade,
            valorConsulta: Number(linha.medico_valor_consulta),
            situacao: linha.medico_situacao
        }
    };
}

/**
 * Acesso ao banco de dados para Consulta.
 * As regras (conflito de horário, status etc.) ficam nas procedures;
 * os erros delas sobem até o middleware central, que devolve a mensagem ao usuário.
 */
export default class ConsultaRepository {
    // Agenda uma consulta
    static async cadastrarConsulta(consulta: Consulta): Promise<void> {
        await database.query(`CALL sp_agendar_consulta($1, $2, $3, $4, $5, $6);`, [
            consulta.getIdPaciente(),
            consulta.getIdMedico(),
            consulta.getDataHora(),
            consulta.getModalidade(),
            consulta.getTriagemSintomas(),
            consulta.getStatus() || 'Pendente'
        ]);
    }

    /**
     * Lista as consultas com dados de paciente e médico.
     * O filtro limita à agenda de um médico ou às consultas de um paciente.
     */
    static async listarConsultas(filtro: { idMedico?: number; idPaciente?: number } = {}): Promise<Array<ConsultaDTO>> {
        const respostaBD = await database.query(`
            SELECT *
            FROM vw_consultas_detalhes
            WHERE ($1::int IS NULL OR id_medico = $1)
              AND ($2::int IS NULL OR id_paciente = $2)
            ORDER BY data_hora ASC, paciente_nome ASC;
        `, [filtro.idMedico ?? null, filtro.idPaciente ?? null]);
        return respostaBD.rows.map(linhaParaConsultaDTO);
    }

    // Busca uma consulta pelo ID (null se não existir)
    static async listarConsulta(idConsulta: number): Promise<ConsultaDTO | null> {
        const respostaBD = await database.query(
            `SELECT * FROM vw_consultas_detalhes WHERE id_consulta = $1;`,
            [idConsulta]
        );
        return respostaBD.rows[0] ? linhaParaConsultaDTO(respostaBD.rows[0]) : null;
    }

    // Verifica se o médico tem (ou teve) alguma consulta com o paciente
    static async medicoAtendePaciente(idMedico: number, idPaciente: number): Promise<boolean> {
        const resposta = await database.query(
            `SELECT 1 FROM consulta WHERE id_medico = $1 AND id_paciente = $2 LIMIT 1;`,
            [idMedico, idPaciente]
        );
        return (resposta.rowCount ?? 0) > 0;
    }

    static async existe(idConsulta: number): Promise<boolean> {
        const resposta = await database.query(
            `SELECT 1 FROM consulta WHERE id_consulta = $1 AND situacao = TRUE;`,
            [idConsulta]
        );
        return (resposta.rowCount ?? 0) > 0;
    }

    // Cancela a consulta. Retorna false se ela não existir.
    static async deletarConsulta(idConsulta: number): Promise<boolean> {
        if (!(await ConsultaRepository.existe(idConsulta))) return false;
        await database.query(`CALL sp_cancelar_consulta($1);`, [idConsulta]);
        return true;
    }

    // Atualiza a consulta. Retorna false se ela não existir.
    static async atualizarConsulta(consulta: Consulta): Promise<boolean> {
        if (!(await ConsultaRepository.existe(consulta.getIdConsulta()))) return false;

        await database.query(`CALL sp_atualizar_consulta($1, $2, $3, $4, $5, $6);`, [
            consulta.getIdConsulta(),
            consulta.getIdMedico() || null,
            consulta.getStatus() || null,
            consulta.getDataHora() ?? null,
            consulta.getModalidade() || null,
            consulta.getTriagemSintomas() || null
        ]);
        return true;
    }
}
