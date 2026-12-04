import pg from 'pg';
import { config } from '../config.js';

// Colunas DATE (ex.: data de nascimento) voltam como texto "AAAA-MM-DD".
// Sem isso o driver cria um Date à meia-noite do fuso do servidor e a data
// pode "voltar um dia" ao ser convertida para UTC.
pg.types.setTypeParser(pg.types.builtins.DATE, (valor) => valor);

/**
 * Pool ÚNICO de conexões com o banco de dados.
 * Antes cada arquivo criava o seu próprio pool (5 pools de 10 conexões).
 * Agora todos os repositórios importam este mesmo objeto.
 */
export const pool = new pg.Pool({
    ...config.DB,
    max: 10,
    idleTimeoutMillis: 10000
});

/**
 * Classe que representa o modelo de banco de dados.
 */
export class DatabaseModel {
    /**
     * Testa a conexão com o banco de dados.
     *
     * @returns **true** caso a conexão tenha sido feita, **false** caso negativo
     */
    public async testeConexao(): Promise<boolean> {
        try {
            const cliente = await pool.connect();
            cliente.release();
            console.log('Banco de dados conectado!');
            return true;
        } catch (error) {
            console.error('Erro ao conectar no banco de dados:', error);
            return false;
        }
    }

    /**
     * Getter mantido por compatibilidade: devolve o pool único.
     */
    public get pool() {
        return pool;
    }
}
