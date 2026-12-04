/**
 * Erro "esperado" da aplicação: já sabe qual status HTTP e qual mensagem
 * devem chegar ao usuário. Ex.: throw new AppError(404, "Médico não encontrado.")
 */
export class AppError extends Error {
    public readonly status: number;

    constructor(status: number, mensagem: string) {
        super(mensagem);
        this.status = status;
        this.name = "AppError";
    }
}
