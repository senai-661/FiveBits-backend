import { type MedicoDTO } from "../interface/MedicoDTO.js";
import { pool as database } from "../model/DatabaseModel.js";
import Medico from "../model/Medico.js";

/**
 * Converte uma linha da view vw_medicos em um objeto Medico.
 */
function linhaParaMedico(linha: any): Medico {
    const medico = new Medico(
        linha.nome,
        linha.crm,
        linha.especialidade,
        Number(linha.valor_consulta),
        linha.situacao
    );
    medico.setIdMedico(linha.id_medico);
    return medico;
}

/**
 * Acesso ao banco de dados para Médico.
 * Os erros sobem até o middleware central de erros.
 */
export class MedicoRepository {
    static async cadastrarMedico(medico: MedicoDTO): Promise<void> {
        await database.query(`CALL sp_cadastrar_medico($1, $2, $3, $4);`, [
            medico.nome,
            medico.crm,
            medico.especialidade,
            medico.valorConsulta
        ]);
    }

    // Lista todos os Médicos ativos em ordem alfabética (Regra da Sprint 04)
    static async listarMedicos(): Promise<Array<Medico>> {
        const respostaBD = await database.query(`SELECT * FROM vw_medicos ORDER BY nome ASC;`);
        return respostaBD.rows.map(linhaParaMedico);
    }

    // Busca um médico ativo pelo ID (null se não existir)
    static async listarMedico(idMedico: number): Promise<Medico | null> {
        const respostaBD = await database.query(`SELECT * FROM vw_medicos WHERE id_medico = $1;`, [idMedico]);
        return respostaBD.rows[0] ? linhaParaMedico(respostaBD.rows[0]) : null;
    }

    static async existe(idMedico: number): Promise<boolean> {
        const resposta = await database.query(
            `SELECT 1 FROM medico WHERE id_medico = $1 AND situacao = TRUE;`,
            [idMedico]
        );
        return (resposta.rowCount ?? 0) > 0;
    }

    // Desativa (exclusão lógica). Retorna false se o médico não existir.
    static async deletarMedico(idMedico: number): Promise<boolean> {
        if (!(await MedicoRepository.existe(idMedico))) return false;
        await database.query(`CALL sp_deletar_medico($1);`, [idMedico]);
        return true;
    }

    // Atualiza os dados. Retorna false se o médico não existir.
    static async atualizarMedico(medico: Medico): Promise<boolean> {
        if (!(await MedicoRepository.existe(medico.getIdMedico()))) return false;

        await database.query(`CALL sp_atualizar_medico($1, $2, $3, $4, $5);`, [
            medico.getIdMedico(),
            medico.getNome(),
            medico.getCrm(),
            medico.getEspecialidade(),
            medico.getValorConsulta()
        ]);
        return true;
    }
}

export default MedicoRepository;
