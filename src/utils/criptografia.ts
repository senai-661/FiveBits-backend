import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { config } from "../config.js";
import { AppError } from "../errors/AppError.js";

/**
 * Proteção do CPF no banco de dados (LGPD).
 *
 * - cpf_cripto: AES-256-GCM. Só quem tem a chave consegue ler o CPF de volta;
 *   o GCM também detecta se os bytes foram alterados.
 *   Formato gravado: [IV 12 bytes][tag 16 bytes][texto cifrado].
 * - cpf_hash: HMAC-SHA256 do CPF. Sempre igual para o mesmo CPF, então serve
 *   para o banco garantir que não há CPF duplicado (UNIQUE) sem guardar o CPF em claro.
 *
 * As duas chaves são derivadas da CPF_KEY do .env (32 bytes em hexadecimal).
 * O scripts/banco.mjs usa exatamente o mesmo algoritmo para gerar o seed.
 * ATENÇÃO: trocar a CPF_KEY torna ilegíveis os CPFs já gravados.
 */

const TAMANHO_IV = 12;
const TAMANHO_TAG = 16;

const chaveMestra = Buffer.from(config.CPF_KEY, "hex");
const chaveCifra = createHmac("sha256", chaveMestra).update("medflow:cpf:cifra").digest();
const chaveHash = createHmac("sha256", chaveMestra).update("medflow:cpf:hash").digest();

/** Cifra o CPF (só dígitos) para gravar em cpf_cripto. Cada chamada gera bytes diferentes (IV aleatório). */
export function cifrarCpf(cpf: string): Buffer {
    const iv = randomBytes(TAMANHO_IV);
    const cifra = createCipheriv("aes-256-gcm", chaveCifra, iv);
    const cifrado = Buffer.concat([cifra.update(cpf, "utf8"), cifra.final()]);
    return Buffer.concat([iv, cifra.getAuthTag(), cifrado]);
}

/** Decifra o valor de cpf_cripto. Lança erro se a chave estiver errada ou os bytes alterados. */
export function decifrarCpf(dados: Buffer): string {
    const iv = dados.subarray(0, TAMANHO_IV);
    const tag = dados.subarray(TAMANHO_IV, TAMANHO_IV + TAMANHO_TAG);
    const cifrado = dados.subarray(TAMANHO_IV + TAMANHO_TAG);
    const decifra = createDecipheriv("aes-256-gcm", chaveCifra, iv);
    decifra.setAuthTag(tag);
    return Buffer.concat([decifra.update(cifrado), decifra.final()]).toString("utf8");
}

/**
 * Lê o cpf_cripto vindo do banco (o pg devolve BYTEA como Buffer).
 * Se não der para decifrar, quase sempre é CPF_KEY diferente da usada para gravar:
 * devolve um 500 com mensagem clara em vez de um erro genérico.
 */
export function lerCpfCifrado(valor: Buffer | null | undefined): string {
    if (!valor) return "";
    try {
        return decifrarCpf(valor);
    } catch (erro) {
        console.error("[CPF] Falha ao decifrar: confira se a CPF_KEY é a mesma usada para gravar os dados.", erro);
        throw new AppError(500, "Não foi possível ler o CPF. A chave de criptografia do servidor está incorreta.");
    }
}

/** HMAC-SHA256 do CPF (64 caracteres hexadecimais) para gravar em cpf_hash. */
export function hashCpf(cpf: string): string {
    return createHmac("sha256", chaveHash).update(cpf, "utf8").digest("hex");
}
