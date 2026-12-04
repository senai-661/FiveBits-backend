import { describe, expect, it } from "vitest";
import { cpfValido, somenteDigitos } from "../../src/utils/cpf.js";

describe("utils/cpf", () => {
    it("remove a pontuação", () => {
        expect(somenteDigitos("529.982.247-25")).toBe("52998224725");
    });

    it.each(["52998224725", "529.982.247-25", "12345678909", "01234567890"])("aceita CPF válido %s", (cpf) => {
        expect(cpfValido(cpf)).toBe(true);
    });

    it.each([
        ["dígito verificador errado", "52998224724"],
        ["todos iguais", "11111111111"],
        ["curto", "5299822472"],
        ["longo", "529982247250"],
        ["vazio", ""],
    ])("rejeita CPF %s", (_motivo, cpf) => {
        expect(cpfValido(cpf)).toBe(false);
    });
});
