import Paciente from "../model/Paciente.js";
import { type PacienteDTO } from "../interface/PacienteDTO.js";
import { pool as database } from "../model/DatabaseModel.js";
import { cifrarCpf, hashCpf, lerCpfCifrado } from "../utils/criptografia.js";

/**
 * Converte uma linha da view vw_pacientes em um objeto Paciente.
 */
function linhaParaPaciente(linha: any): Paciente {
    const paciente = new Paciente(
        linha.nome,
        lerCpfCifrado(linha.cpf_cripto),
        linha.data_nascimento,
        linha.telefone,
        linha.situacao
    );
    paciente.setIdPaciente(linha.id_paciente);
    return paciente;
}

/**
 * Acesso ao banco de dados para Paciente.
 * Os erros NÃO são tratados aqui: eles sobem até o middleware central de erros,
 * que devolve o status HTTP e a mensagem corretos.
 */
class PacienteRepository {
    // Insere um paciente no banco de dados
    static async cadastrarPaciente(paciente: PacienteDTO): Promise<void> {
        // O CPF vai cifrado + hash; nunca em texto para o banco
        await database.query(`CALL sp_cadastrar_paciente($1, $2, $3, $4, $5);`, [
            paciente.nome,
            cifrarCpf(paciente.cpf),
            hashCpf(paciente.cpf),
            paciente.telefone ?? null,
            paciente.dataNascimento
        ]);
    }

    // Lista todos os pacientes ativos em ordem alfabética (Regra da Sprint 04)
    static async listarPacientes(): Promise<Array<Paciente>> {
        const respostaBD = await database.query(`SELECT * FROM vw_pacientes ORDER BY nome ASC;`);
        return respostaBD.rows.map(linhaParaPaciente);
    }

    // Busca um paciente ativo pelo ID (null se não existir)
    static async listarPaciente(idPaciente: number): Promise<Paciente | null> {
        const respostaBD = await database.query(`SELECT * FROM vw_pacientes WHERE id_paciente = $1;`, [idPaciente]);
        return respostaBD.rows[0] ? linhaParaPaciente(respostaBD.rows[0]) : null;
    }

    // Verifica se existe um paciente ativo com esse ID
    static async existe(idPaciente: number): Promise<boolean> {
        const resposta = await database.query(
            `SELECT 1 FROM paciente WHERE id_paciente = $1 AND situacao = TRUE;`,
            [idPaciente]
        );
        return (resposta.rowCount ?? 0) > 0;
    }

    // Desativa (exclusão lógica) o paciente. Retorna false se ele não existir.
    static async deletarPaciente(idPaciente: number): Promise<boolean> {
        if (!(await PacienteRepository.existe(idPaciente))) return false;
        await database.query(`CALL sp_deletar_paciente($1);`, [idPaciente]);
        return true;
    }

    // Atualiza os dados do paciente. Retorna false se ele não existir.
    static async atualizarPaciente(paciente: Paciente): Promise<boolean> {
        if (!(await PacienteRepository.existe(paciente.getIdPaciente()))) return false;

        await database.query(`CALL sp_atualizar_paciente($1, $2, $3, $4, $5, $6);`, [
            paciente.getIdPaciente(),
            paciente.getNome(),
            cifrarCpf(paciente.getCpf()),
            hashCpf(paciente.getCpf()),
            paciente.getTelefone() || null,
            paciente.getDataNascimento()
        ]);
        return true;
    }
}

export default PacienteRepository;
