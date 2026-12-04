-- ==========================================
-- 1. LIMPEZA DO BANCO DE DADOS (DROPS)
-- A ordem deve respeitar as dependências (tabelas com FKs primeiro).
-- CASCADE também remove as views que dependem das tabelas.
-- ==========================================
DROP TABLE IF EXISTS Consulta CASCADE;
DROP TABLE IF EXISTS Usuario CASCADE;
DROP TABLE IF EXISTS Medico CASCADE;
DROP TABLE IF EXISTS Paciente CASCADE;

-- Remove todas as procedures sp_* (se a lista de parâmetros mudar,
-- o CREATE OR REPLACE criaria uma segunda versão em vez de substituir)
DO $$
DECLARE
    rotina RECORD;
BEGIN
    FOR rotina IN
        SELECT p.oid::regprocedure AS assinatura
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname LIKE 'sp\_%' AND p.prokind = 'p'
    LOOP
        EXECUTE 'DROP PROCEDURE ' || rotina.assinatura;
    END LOOP;
END;
$$;


-- ==========================================
-- 2. CRIAÇÃO DAS TABELAS (DDL)
-- ==========================================

-- Tabela Paciente (Sem email/senha, focado apenas em dados pessoais)
-- As regras "não pode ser futura / no máximo 120 anos" da data de nascimento
-- dependem do dia de hoje, por isso ficam na procedure sp_validar_data_nascimento.
--
-- O CPF NÃO é guardado em texto (LGPD). O back-end grava:
--   cpf_cripto: CPF cifrado com AES-256-GCM (só o back-end, com a CPF_KEY, consegue ler);
--   cpf_hash:   HMAC-SHA256 do CPF, sempre igual para o mesmo CPF -> garante CPF único.
-- O formato do CPF (11 dígitos e dígitos verificadores) é validado no back-end antes de cifrar.
CREATE TABLE Paciente (
    id_paciente INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    cpf_cripto BYTEA NOT NULL,
    cpf_hash CHAR(64) UNIQUE NOT NULL,
    telefone VARCHAR(11),
    data_nascimento DATE NOT NULL,
    situacao BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT ck_paciente_nome CHECK (length(trim(nome)) >= 3),
    -- IV (12) + tag (16) + 11 bytes do CPF = 39 bytes
    CONSTRAINT ck_paciente_cpf_cripto CHECK (octet_length(cpf_cripto) = 39),
    CONSTRAINT ck_paciente_cpf_hash CHECK (cpf_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT ck_paciente_telefone CHECK (telefone IS NULL OR telefone ~ '^\d{10,11}$')
);

-- Tabela Medico (Sem email/senha, focado apenas em dados profissionais)
-- CRM no formato número/UF, ex.: 123456/SP
CREATE TABLE Medico(
    id_medico INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    crm VARCHAR(9) UNIQUE NOT NULL,
    especialidade VARCHAR(100) NOT NULL,
    valor_consulta DECIMAL(6,2) NOT NULL,
    situacao BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT ck_medico_nome CHECK (length(trim(nome)) >= 3),
    CONSTRAINT ck_medico_crm CHECK (crm ~ '^\d{4,6}/[A-Z]{2}$'),
    CONSTRAINT ck_medico_especialidade CHECK (length(trim(especialidade)) >= 3),
    CONSTRAINT ck_medico_valor CHECK (valor_consulta > 0)
);

-- Tabela Usuario (Centraliza a autenticação e autorização)
-- A senha é guardada como HASH bcrypt (60 caracteres), nunca em texto puro.
CREATE TABLE Usuario (
    id_usuario INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    senha VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('ADMIN', 'MEDICO', 'PACIENTE')),
    id_medico INTEGER UNIQUE,
    id_paciente INTEGER UNIQUE,
    situacao BOOLEAN NOT NULL DEFAULT TRUE,
    FOREIGN KEY (id_medico) REFERENCES Medico (id_medico),
    FOREIGN KEY (id_paciente) REFERENCES Paciente (id_paciente),
    -- Restrição para garantir que um usuário não seja médico e paciente ao mesmo tempo
    CHECK (
        (role = 'ADMIN' AND id_medico IS NULL AND id_paciente IS NULL) OR
        (role = 'MEDICO' AND id_medico IS NOT NULL AND id_paciente IS NULL) OR
        (role = 'PACIENTE' AND id_paciente IS NOT NULL AND id_medico IS NULL)
    )
);

-- Tabela Consulta
-- data_hora usa TIMESTAMPTZ (com fuso horário): o banco guarda o instante exato
-- e converte corretamente para o horário de Brasília, seja qual for o fuso do servidor.
-- Cada consulta dura 30 minutos (regra aplicada nas procedures).
CREATE TABLE Consulta (
    id_consulta INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_paciente INTEGER NOT NULL,
    id_medico INTEGER NOT NULL,
    data_hora TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Pendente' CHECK (status IN ('Pendente', 'Confirmado', 'Cancelado', 'Concluido')),
    modalidade VARCHAR(30) NOT NULL DEFAULT 'Pessoalmente' CHECK (modalidade IN ('Pessoalmente', 'Telemedicina')),
    triagem_sintomas VARCHAR(500) NOT NULL,
    CONSTRAINT ck_consulta_triagem CHECK (length(trim(triagem_sintomas)) >= 3),
    situacao BOOLEAN NOT NULL DEFAULT TRUE,
    FOREIGN KEY (id_paciente) REFERENCES Paciente (id_paciente),
    FOREIGN KEY (id_medico) REFERENCES Medico (id_medico)
);

-- ==========================================
-- 3. ÍNDICES
-- ==========================================

-- Impede duas consultas ativas do mesmo médico começando no mesmo horário,
-- mesmo que duas requisições cheguem ao mesmo tempo (clique duplo).
CREATE UNIQUE INDEX ux_consulta_medico_horario
    ON Consulta (id_medico, data_hora)
    WHERE situacao = TRUE AND status <> 'Cancelado';

-- Agilizam a busca da agenda do médico e das consultas do paciente
CREATE INDEX ix_consulta_medico_data ON Consulta (id_medico, data_hora);
CREATE INDEX ix_consulta_paciente_data ON Consulta (id_paciente, data_hora);
