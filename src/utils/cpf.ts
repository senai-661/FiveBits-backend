/** Remove tudo que não for dígito (ex.: "123.456.789-09" -> "12345678909"). */
export function somenteDigitos(valor: string): string {
    return valor.replace(/\D/g, "");
}

/**
 * Valida o CPF pelos dígitos verificadores.
 * Mesmo algoritmo de Utilitario.validarCpf no front-end.
 * Rejeita CPFs com todos os dígitos iguais, como 111.111.111-11.
 */
export function cpfValido(cpf: string): boolean {
    const nums = somenteDigitos(cpf);
    if (nums.length !== 11 || /^(\d)\1{10}$/.test(nums)) return false;

    const digito = (quantidade: number): number => {
        let soma = 0;
        for (let i = 0; i < quantidade; i++) {
            soma += Number(nums[i]) * (quantidade + 1 - i);
        }
        const resto = (soma * 10) % 11;
        return resto === 10 ? 0 : resto;
    };

    return digito(9) === Number(nums[9]) && digito(10) === Number(nums[10]);
}
