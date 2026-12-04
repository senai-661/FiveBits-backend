import { execFileSync } from "node:child_process";

/**
 * Recria o banco do .env (DROP + CREATE + seed) antes dos testes de integração
 * e de novo no fim, para deixar os dados de demonstração limpos.
 * ATENÇÃO: apaga tudo o que estiver nesse banco.
 */
function recriarBanco(): void {
    execFileSync(process.execPath, ["scripts/banco.mjs", "executar", "--sim"], { stdio: "inherit" });
}

export function setup(): void {
    recriarBanco();
}

export function teardown(): void {
    recriarBanco();
}
