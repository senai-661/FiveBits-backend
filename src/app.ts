import { config } from "./config.js";
import { DatabaseModel } from "./model/DatabaseModel.js";
import { server } from "./server.js";

// Só liga o servidor HTTP depois de confirmar que o banco está acessível
new DatabaseModel().testeConexao().then((conectado) => {
    if (!conectado) {
        console.error('Não foi possível conectar ao banco de dados. Servidor não iniciado.');
        process.exit(1);
    }

    server.listen(config.PORT, (erro?: Error) => {
        if (erro) {
            console.error(`Não foi possível iniciar o servidor na porta ${config.PORT}:`, erro.message);
            process.exit(1);
        }
        console.log(`Servidor rodando em http://localhost:${config.PORT}`);
    });
});
