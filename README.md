# MedFlow — Back-end (FiveBits)

API REST do MedFlow, sistema de agendamento de consultas médicas (TCC).
Feita com **Express 5 + TypeScript** e **PostgreSQL**. O front-end fica no repositório `FiveBits-frontend`.

## Requisitos

- Node.js 20 ou mais novo (testado no 24)
- Um banco PostgreSQL (local ou remoto). Não é preciso ter o `psql` instalado.

## Configuração

1. Instale as dependências:

   ```bash
   npm install
   ```

2. Copie o `.env.example` para `.env` e preencha os valores:

   | Variável | Para que serve |
   |---|---|
   | `DB_USER`, `DB_HOST`, `DB_NAME`, `DB_PASSWORD`, `DB_PORT` | Conexão com o PostgreSQL |
   | `SERVER_PORT` | Porta da API (padrão `3333`) |
   | `FRONT_URL` | Endereço(s) do front liberados no CORS, separados por vírgula |
   | `JWT_SECRET` | Segredo do token de login. **Obrigatório** |
   | `CPF_KEY` | Chave da criptografia do CPF: 64 caracteres hexadecimais. **Obrigatória** |

   Os dois segredos podem ser gerados com:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # JWT_SECRET
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # CPF_KEY
   ```

   > O `.env` nunca vai para o Git. Se a `CPF_KEY` mudar, os CPFs já gravados no banco ficam ilegíveis:
   > o back-end e o script do banco precisam usar **a mesma chave**.

## Banco de dados

O banco é montado a partir dos arquivos em `infra/`:

| Arquivo | Conteúdo |
|---|---|
| `create_tables.sql` | Tabelas e restrições (`CHECK`, `UNIQUE`, chaves estrangeiras) |
| `create_view.sql` | Views usadas nas listagens |
| `create_procedure.sql` | Procedures com as regras de negócio (agendar, atualizar, cancelar…) |
| `create_inserts.sql` | Dados de demonstração |
| `init.sql` | **Gerado** juntando os quatro acima. Não edite à mão |

```bash
node scripts/banco.mjs montar     # gera o infra/init.sql a partir dos create_*.sql
node scripts/banco.mjs executar   # roda o init.sql no banco do .env
node scripts/banco.mjs seed       # só insere os dados de demonstração (banco com tabelas e vazio)
```

> ⚠️ `executar` **apaga e recria todas as tabelas** e coloca os dados de demonstração.
> Se o banco não for local, ele pede para digitar o nome do banco antes (`--sim` pula a confirmação).

**Primeira vez:** não precisa rodar nada. O `npm run dev` / `npx nodemon` chama
`node scripts/banco.mjs preparar` antes de subir o back: ele roda o `montar` e, se o banco do `.env`
ainda não tiver as tabelas, executa o `init.sql`. Se as tabelas já existem, não mexe em nada
(nunca apaga); se só parte delas existe, apenas avisa para rodar o `executar`.

**Zerar o banco e rodar:** `npm run dev:reset` roda `montar` + `executar` (apaga e recria tudo com os
dados de demonstração) e depois sobe o back com o nodemon. Em banco remoto ele pede para digitar o nome
do banco antes de apagar; se a confirmação falhar, o back não sobe.

`seed` não apaga nada: roda só o `create_inserts.sql` numa transação e, se o banco já tiver dados,
não insere nada. Os dois comandos aceitam `--env <arquivo>` para usar outro banco, por exemplo
`node scripts/banco.mjs seed --env .env.nuvem` (arquivos `.env.*` ficam fora do git).

### Senhas e CPFs do seed

No `create_inserts.sql` as senhas e os CPFs ficam **em texto**, dentro de marcadores que o
`banco.mjs` resolve na hora de rodar:

```sql
:senha('Admin@123')        -- vira o hash bcrypt
:cpf_cripto(12345678909)   -- vira o CPF cifrado com a CPF_KEY
:cpf_hash(12345678909)     -- vira o HMAC do CPF com a CPF_KEY
```

Para mudar uma senha ou um CPF de demonstração, edite o texto, rode `montar` e depois `executar` (ou `seed`).
Os hashes saem sempre certos para a `CPF_KEY` do arquivo de ambiente usado. Por causa dos marcadores,
o `init.sql` não roda direto no pgAdmin/psql.

## Rodando

```bash
npm run dev      # desenvolvimento (nodemon), em http://localhost:3333
npm run build    # compila para dist/
npm start        # roda a versão compilada
```

`GET /api` responde uma mensagem de boas-vindas (serve para testar se a API está no ar).

## Testes

```bash
npm test                  # testes unitários: não usam banco
npm run test:integracao   # testes da API com banco de verdade
npm run typecheck         # checagem de tipos (código e testes)
```

- **Unitários** (`tests/unit`): CPF, criptografia, validações (zod), tratamento de erros e rotas que respondem antes do banco (token, validação).
- **Integração** (`tests/integracao`): login, permissões de cada perfil, conflito de horário, data no passado, transições de status, cancelamento, usuários e CPF cifrado no banco.

> ⚠️ `npm run test:integracao` **recria o banco do `.env`** antes e depois dos testes (os dados de demonstração voltam ao estado inicial).
> Nunca rode contra um banco com dados reais.

## Usuários de demonstração

| Perfil | E-mail | Senha |
|---|---|---|
| Administrador | `admin@medflow.com` | `Admin@123` |
| Médico | `rafael.moura@medflow.com` (e os outros `@medflow.com`) | `Medico@123` |
| Paciente | `ana.beatriz@email.com` (e os outros `@email.com`) | `Paciente@123` |

## Perfis

| Perfil | Pode |
|---|---|
| **ADMIN** | Tudo: pacientes, médicos, consultas e usuários (logins) |
| **MEDICO** | Ver a própria agenda e os pacientes que atende; alterar só o **status** das próprias consultas |
| **PACIENTE** | Ver as próprias consultas; agendar para si (a consulta nasce `Pendente`); cancelar as próprias consultas `Pendente` |

## Regras das consultas

- Status: `Pendente → Confirmado | Cancelado` e `Confirmado → Concluido | Cancelado`. `Concluido` e `Cancelado` são finais.
  Só dá para concluir depois do horário da consulta.
- Consulta confirmada: médico, data e modalidade ficam travados. O paciente nunca muda depois de criada.
- Cada consulta dura 30 minutos; não pode haver sobreposição para o mesmo médico nem para o mesmo paciente. Não aceita data no passado.
- Cancelar não apaga: a consulta fica com status `Cancelado` e continua no histórico.

As regras existem nos três lugares: validação da API (zod), procedures/`CHECK` do banco e telas do front.

## Rotas

Todas as rotas, menos login e cadastro, precisam do token no header `x-access-token`.

| Método | Rota | Quem pode |
|---|---|---|
| POST | `/api/login` | Público |
| POST | `/api/cadastro` | Público (cria conta de paciente) |
| GET / POST / PUT / DELETE | `/api/pacientes` | ADMIN (GET por id: também o próprio paciente e o médico que o atende) |
| GET | `/api/medicos` | Qualquer usuário logado |
| POST / PUT / DELETE | `/api/medicos` | ADMIN |
| GET | `/api/consultas` | Logado (cada perfil vê só as suas) |
| POST | `/api/consultas` | ADMIN ou PACIENTE |
| PUT | `/api/consultas/:id` | ADMIN ou MEDICO (só status) |
| DELETE | `/api/consultas/:id` | ADMIN ou PACIENTE (só pendentes) |
| GET / POST / PUT / PATCH | `/api/usuarios` | ADMIN |

Erros sempre voltam como `{ "mensagem": "..." }` com o status HTTP certo (400, 401, 403, 404, 409 ou 500).

## Segurança

- Senhas guardadas com **bcrypt**.
- CPF guardado **cifrado** (AES-256-GCM) e com um hash (HMAC-SHA256) para checar duplicidade. A API e o front trabalham com o CPF em texto.
- A cada requisição o usuário é recarregado do banco: desativar alguém ou trocar o perfil vale na hora.

## Estrutura

```
src/
  app.ts            sobe o servidor (listen)
  server.ts         app Express (CORS, JSON, rotas, erros)
  routes.ts         rotas e permissões
  config.ts         variáveis de ambiente validadas
  controller/       recebem a requisição e checam dono/perfil
  repositories/     acesso ao banco (SQL)
  validation/       esquemas zod
  middlewares/      Auth, Validar, ErrorHandler
  utils/            cpf, criptografia, http
infra/              scripts SQL
scripts/            banco.mjs (montar / executar / seed)
tests/              unit e integracao
docs/               diagramas e documentos do TCC
```

## Deploy (Render)

Configure no serviço as variáveis do `.env`, principalmente `JWT_SECRET`, `FRONT_URL` e `CPF_KEY`.
A `CPF_KEY` tem que ser a mesma usada para popular o banco.
