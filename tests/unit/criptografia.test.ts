import { describe, expect, it, vi } from "vitest";
import { cifrarCpf, decifrarCpf, hashCpf, lerCpfCifrado } from "../../src/utils/criptografia.js";
import { AppError } from "../../src/errors/AppError.js";

describe("utils/criptografia (CPF)", () => {
    it("cifra e decifra de volta o mesmo CPF", () => {
        expect(decifrarCpf(cifrarCpf("52998224725"))).toBe("52998224725");
    });

    it("gera 39 bytes (IV 12 + tag 16 + 11 dígitos), como exige o CHECK do banco", () => {
        expect(cifrarCpf("52998224725")).toHaveLength(39);
    });

    it("não grava o CPF em texto e muda a cada vez (IV aleatório)", () => {
        const a = cifrarCpf("52998224725");
        const b = cifrarCpf("52998224725");
        expect(a.equals(b)).toBe(false);
        expect(a.toString("latin1")).not.toContain("52998224725");
    });

    it("hash é sempre igual para o mesmo CPF e diferente para outro", () => {
        expect(hashCpf("52998224725")).toBe(hashCpf("52998224725"));
        expect(hashCpf("52998224725")).not.toBe(hashCpf("12345678909"));
        expect(hashCpf("52998224725")).toMatch(/^[0-9a-f]{64}$/);
    });

    it("detecta bytes alterados (GCM)", () => {
        const dados = cifrarCpf("52998224725");
        dados[dados.length - 1] = (dados[dados.length - 1] ?? 0) ^ 0xff;
        expect(() => decifrarCpf(dados)).toThrow();
    });

    it("lerCpfCifrado devolve erro 500 claro quando não consegue decifrar", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const lixo = Buffer.alloc(39, 7);
        expect(() => lerCpfCifrado(lixo)).toThrow(AppError);
        try {
            lerCpfCifrado(lixo);
        } catch (erro) {
            expect((erro as AppError).status).toBe(500);
        }
    });

    it("lerCpfCifrado de valor vazio devolve texto vazio", () => {
        expect(lerCpfCifrado(null)).toBe("");
    });
});
