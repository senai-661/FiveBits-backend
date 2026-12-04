import express from "express"; // Importa o pacote express
import cors from "cors"; // Importa o pacote CORS
import { router } from "./routes.js"; // Importa a configuração das rotas
import { config } from "./config.js";
import { errorHandler } from "./middlewares/ErrorHandler.js";

const server = express(); // Cria um servidor HTTP

// Só o endereço do front-end configurado no .env pode chamar a API pelo navegador
server.use(cors({ origin: config.FRONT_URL }));
server.use(express.json()); // Configura o servidor para usar o JSON
server.use(router); // Adiciona as rotas ao servidor HTTP

// Rota inexistente
server.use((req, res) => {
    res.status(404).json({ mensagem: `Rota não encontrada: ${req.method} ${req.originalUrl}` });
});

// Tratamento central de erros (precisa ser o último middleware)
server.use(errorHandler);

export { server }; // Exporta o servidor
