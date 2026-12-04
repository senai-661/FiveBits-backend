-- =====================================================================
-- MedFlow - script completo do banco de dados
-- ARQUIVO GERADO: não edite aqui. Edite os arquivos infra/create_*.sql
-- e rode: node scripts/banco.mjs montar
-- Para executar use: node scripts/banco.mjs executar
-- (ele troca os marcadores :cpf_cripto/:cpf_hash pelo CPF cifrado com a CPF_KEY do .env)
-- =====================================================================
-- >>>>> create_tables.sql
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

-- >>>>> create_view.sql
-- ==========================================
-- CRIAÇÃO DAS VIEWS DO BANCO DE DADOS
-- ==========================================

-- 1. View para Pacientes Ativos
CREATE OR REPLACE VIEW vw_pacientes AS
SELECT
    id_paciente,
    nome,
    cpf_cripto,   -- o back-end decifra; o cpf_hash não sai da tabela
    telefone,
    data_nascimento,
    situacao
FROM Paciente
WHERE situacao = TRUE;

-- 2. View para Médicos Ativos
CREATE OR REPLACE VIEW vw_medicos AS
SELECT
    id_medico,
    nome,
    crm,
    especialidade,
    valor_consulta,
    situacao
FROM Medico
WHERE situacao = TRUE;

-- 3. View para Detalhes de Consultas Ativas
CREATE OR REPLACE VIEW vw_consultas_detalhes AS
SELECT
    c.id_consulta,
    c.data_hora,
    c.modalidade,
    c.triagem_sintomas,
    c.status,
    c.situacao,
    c.id_paciente,
    c.id_medico,
    p.nome AS paciente_nome,
    p.cpf_cripto AS paciente_cpf_cripto,
    p.telefone AS paciente_telefone,
    p.data_nascimento AS paciente_data_nascimento,
    p.situacao AS paciente_situacao,
    m.nome AS medico_nome,
    m.crm AS medico_crm,
    m.especialidade AS medico_especialidade,
    m.valor_consulta AS medico_valor_consulta,
    m.situacao AS medico_situacao
FROM Consulta c
JOIN Paciente p ON p.id_paciente = c.id_paciente AND p.situacao = TRUE
JOIN Medico m ON m.id_medico = c.id_medico AND m.situacao = TRUE
WHERE c.situacao = TRUE;

-- 4. View Geral de Usuários (sem a coluna de senha por motivos de segurança)
CREATE OR REPLACE VIEW vw_usuarios AS
SELECT
    u.id_usuario AS id,
    COALESCE(m.nome, p.nome, 'Administrador') AS nome,
    u.email,
    u.role,
    u.id_medico,
    u.id_paciente,
    u.situacao
FROM Usuario u
LEFT JOIN Medico m ON u.id_medico = m.id_medico
LEFT JOIN Paciente p ON u.id_paciente = p.id_paciente;

-- 5. View Específica para Autenticação (contém a coluna senha necessária para login)
-- A coluna senha guarda o HASH bcrypt, nunca a senha pura.
CREATE OR REPLACE VIEW vw_autenticacao AS
SELECT
    u.id_usuario AS id,
    COALESCE(m.nome, p.nome, 'Administrador') AS nome,
    u.email,
    u.senha,
    u.role,
    u.id_medico,
    u.id_paciente,
    u.situacao
FROM Usuario u
LEFT JOIN Medico m ON u.id_medico = m.id_medico
LEFT JOIN Paciente p ON u.id_paciente = p.id_paciente;

-- >>>>> create_procedure.sql
-- ==========================================
-- CRIAÇÃO DAS PROCEDURES DO BANCO DE DADOS
-- As mensagens dos RAISE EXCEPTION chegam até a tela do usuário,
-- por isso devem ser claras e em português.
-- ==========================================

-- 0. Valida a data de nascimento: não pode ser futura nem ter mais de 120 anos.
-- (Não dá para ser CHECK na tabela porque depende do dia de hoje.)
CREATE OR REPLACE PROCEDURE sp_validar_data_nascimento(
    p_data_nascimento DATE
)
LANGUAGE plpgsql
AS $$
BEGIN
    IF p_data_nascimento IS NULL THEN
        RAISE EXCEPTION 'A data de nascimento é obrigatória.';
    END IF;

    IF p_data_nascimento > (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN
        RAISE EXCEPTION 'A data de nascimento não pode estar no futuro.';
    END IF;

    IF p_data_nascimento < (now() AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '120 years' THEN
        RAISE EXCEPTION 'Informe uma data de nascimento válida (no máximo 120 anos).';
    END IF;
END;
$$;

-- 1. Procedure para Cadastrar Pacientes
CREATE OR REPLACE PROCEDURE sp_cadastrar_paciente(
    p_nome            VARCHAR(100),
    p_cpf_cripto      BYTEA,      -- CPF cifrado pelo back-end (AES-256-GCM)
    p_cpf_hash        CHAR(64),   -- HMAC do CPF, usado para impedir duplicidade
    p_telefone        VARCHAR(11),
    p_data_nascimento DATE
)
LANGUAGE plpgsql
AS $$
BEGIN
    CALL sp_validar_data_nascimento(p_data_nascimento);

    IF EXISTS (SELECT 1 FROM Paciente WHERE cpf_hash = p_cpf_hash) THEN
        RAISE EXCEPTION 'CPF já cadastrado.';
    END IF;

    INSERT INTO Paciente (nome, cpf_cripto, cpf_hash, telefone, data_nascimento)
    VALUES (p_nome, p_cpf_cripto, p_cpf_hash, p_telefone, p_data_nascimento);

EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION 'CPF já cadastrado.';
END;
$$;

-- 2. Procedure para Cadastrar Paciente + Usuário de acesso (cadastro feito pelo próprio paciente)
-- Tudo acontece na mesma transação: ou cria os dois, ou não cria nenhum.
-- p_senha_hash já chega com o hash bcrypt gerado pelo back-end.
CREATE OR REPLACE PROCEDURE sp_cadastrar_paciente_usuario(
    p_nome            VARCHAR(100),
    p_cpf_cripto      BYTEA,      -- CPF cifrado pelo back-end (AES-256-GCM)
    p_cpf_hash        CHAR(64),   -- HMAC do CPF, usado para impedir duplicidade
    p_telefone        VARCHAR(11),
    p_data_nascimento DATE,
    p_email           VARCHAR(255),
    p_senha_hash      VARCHAR(255)
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_id_paciente INTEGER;
BEGIN
    CALL sp_validar_data_nascimento(p_data_nascimento);

    IF EXISTS (SELECT 1 FROM Usuario WHERE email = lower(p_email)) THEN
        RAISE EXCEPTION 'E-mail já cadastrado.';
    END IF;

    IF EXISTS (SELECT 1 FROM Paciente WHERE cpf_hash = p_cpf_hash) THEN
        RAISE EXCEPTION 'CPF já cadastrado.';
    END IF;

    INSERT INTO Paciente (nome, cpf_cripto, cpf_hash, telefone, data_nascimento)
    VALUES (p_nome, p_cpf_cripto, p_cpf_hash, p_telefone, p_data_nascimento)
    RETURNING id_paciente INTO v_id_paciente;

    INSERT INTO Usuario (email, senha, role, id_paciente)
    VALUES (lower(p_email), p_senha_hash, 'PACIENTE', v_id_paciente);

EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION 'CPF ou e-mail já cadastrado.';
END;
$$;

-- 3. Procedure para Deletar (desativar) Pacientes
-- Também desativa o login do paciente e cancela as consultas futuras dele.
CREATE OR REPLACE PROCEDURE sp_deletar_paciente(
    p_id INTEGER
)
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE Paciente SET situacao = FALSE WHERE id_paciente = p_id;
    UPDATE Usuario SET situacao = FALSE WHERE id_paciente = p_id;
    UPDATE Consulta
    SET status = 'Cancelado'
    WHERE id_paciente = p_id
      AND status IN ('Pendente', 'Confirmado')
      AND data_hora > now();
END;
$$;

-- 4. Procedure para Atualizar Pacientes
CREATE OR REPLACE PROCEDURE sp_atualizar_paciente(
    p_id_paciente     INTEGER,
    p_nome            VARCHAR(100),
    p_cpf_cripto      BYTEA,      -- CPF cifrado pelo back-end (AES-256-GCM)
    p_cpf_hash        CHAR(64),   -- HMAC do CPF, usado para impedir duplicidade
    p_telefone        VARCHAR(11),
    p_data_nascimento DATE
)
LANGUAGE plpgsql
AS $$
BEGIN
    CALL sp_validar_data_nascimento(p_data_nascimento);

    IF EXISTS (SELECT 1 FROM Paciente WHERE cpf_hash = p_cpf_hash AND id_paciente <> p_id_paciente) THEN
        RAISE EXCEPTION 'CPF já cadastrado para outro paciente.';
    END IF;

    UPDATE Paciente
    SET
        nome = p_nome,
        cpf_cripto = p_cpf_cripto,
        cpf_hash = p_cpf_hash,
        telefone = p_telefone,
        data_nascimento = p_data_nascimento
    WHERE id_paciente = p_id_paciente;
END;
$$;

-- 5. Procedure para Cadastrar Medico
CREATE OR REPLACE PROCEDURE sp_cadastrar_medico(
    p_nome           VARCHAR(100),
    p_crm            VARCHAR(9),
    p_especialidade  VARCHAR(100),
    p_valor_consulta DECIMAL(6,2)
)
LANGUAGE plpgsql
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM Medico WHERE crm = p_crm) THEN
        RAISE EXCEPTION 'CRM já cadastrado.';
    END IF;

    INSERT INTO Medico (nome, crm, especialidade, valor_consulta)
    VALUES (p_nome, p_crm, p_especialidade, p_valor_consulta);
END;
$$;

-- 6. Procedure para Deletar (desativar) Medico
-- Também desativa o login do médico e cancela as consultas futuras dele.
CREATE OR REPLACE PROCEDURE sp_deletar_medico(
    p_id_medico INTEGER
)
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE Medico SET situacao = FALSE WHERE id_medico = p_id_medico;
    UPDATE Usuario SET situacao = FALSE WHERE id_medico = p_id_medico;
    UPDATE Consulta
    SET status = 'Cancelado'
    WHERE id_medico = p_id_medico
      AND status IN ('Pendente', 'Confirmado')
      AND data_hora > now();
END;
$$;

-- 7. Procedure para Atualizar Medico
CREATE OR REPLACE PROCEDURE sp_atualizar_medico(
    p_id_medico      INTEGER,
    p_nome           VARCHAR(100),
    p_crm            VARCHAR(9),
    p_especialidade  VARCHAR(100),
    p_valor_consulta DECIMAL(6,2)
)
LANGUAGE plpgsql
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM Medico WHERE crm = p_crm AND id_medico <> p_id_medico) THEN
        RAISE EXCEPTION 'CRM já cadastrado para outro médico.';
    END IF;

    UPDATE Medico
    SET
        nome           = p_nome,
        crm            = p_crm,
        especialidade  = p_especialidade,
        valor_consulta = p_valor_consulta
    WHERE id_medico = p_id_medico;
END;
$$;


-- ==========================================
-- REGRAS DE AGENDAMENTO
-- - Cada consulta dura 30 minutos.
-- - Não pode agendar no passado.
-- - Médico e paciente não podem ter duas consultas no mesmo intervalo.
-- - Médico e paciente precisam estar ativos.
-- ==========================================

-- 8. Verifica se o horário está livre para o médico e para o paciente.
-- p_ignorar_consulta: ID da própria consulta (na remarcação), para não conflitar com ela mesma.
CREATE OR REPLACE PROCEDURE sp_verificar_horario(
    p_id_paciente      INTEGER,
    p_id_medico        INTEGER,
    p_data_hora        TIMESTAMPTZ,
    p_ignorar_consulta INTEGER DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    c_duracao CONSTANT INTERVAL := INTERVAL '30 minutes';
BEGIN
    IF p_data_hora IS NULL THEN
        RAISE EXCEPTION 'Data e hora da consulta são obrigatórias.';
    END IF;

    IF p_data_hora < now() THEN
        RAISE EXCEPTION 'Não é possível agendar uma consulta em data/hora que já passou.';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM Medico WHERE id_medico = p_id_medico AND situacao = TRUE) THEN
        RAISE EXCEPTION 'Médico não encontrado ou inativo.';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM Paciente WHERE id_paciente = p_id_paciente AND situacao = TRUE) THEN
        RAISE EXCEPTION 'Paciente não encontrado ou inativo.';
    END IF;

    -- Duas consultas se sobrepõem quando uma começa antes da outra terminar
    IF EXISTS (
        SELECT 1 FROM Consulta
        WHERE id_medico = p_id_medico
          AND situacao = TRUE
          AND status <> 'Cancelado'
          AND id_consulta IS DISTINCT FROM p_ignorar_consulta
          AND data_hora < p_data_hora + c_duracao
          AND data_hora + c_duracao > p_data_hora
    ) THEN
        RAISE EXCEPTION 'Médico já possui consulta agendada neste horário (cada consulta dura 30 minutos).';
    END IF;

    IF EXISTS (
        SELECT 1 FROM Consulta
        WHERE id_paciente = p_id_paciente
          AND situacao = TRUE
          AND status <> 'Cancelado'
          AND id_consulta IS DISTINCT FROM p_ignorar_consulta
          AND data_hora < p_data_hora + c_duracao
          AND data_hora + c_duracao > p_data_hora
    ) THEN
        RAISE EXCEPTION 'Paciente já possui consulta agendada neste horário (cada consulta dura 30 minutos).';
    END IF;
END;
$$;

-- 9. Agendar consulta
CREATE OR REPLACE PROCEDURE sp_agendar_consulta(
    p_id_paciente      INTEGER,
    p_id_medico        INTEGER,
    p_data_hora        TIMESTAMPTZ,
    p_modalidade       VARCHAR(30),
    p_triagem_sintomas VARCHAR(500),
    p_status           VARCHAR(20) DEFAULT 'Pendente'   -- parâmetro com DEFAULT fica por último
)
LANGUAGE plpgsql
AS $$
BEGIN
    IF COALESCE(p_status, 'Pendente') NOT IN ('Pendente', 'Confirmado') THEN
        RAISE EXCEPTION 'Status inválido para uma nova consulta. Use Pendente ou Confirmado.';
    END IF;

    CALL sp_verificar_horario(p_id_paciente, p_id_medico, p_data_hora);

    INSERT INTO Consulta (
        id_paciente, id_medico, data_hora, status,
        modalidade, triagem_sintomas, situacao
    )
    VALUES (
        p_id_paciente, p_id_medico, p_data_hora, COALESCE(p_status, 'Pendente'),
        COALESCE(p_modalidade, 'Pessoalmente'), p_triagem_sintomas, TRUE
    );

EXCEPTION
    -- Duas requisições ao mesmo tempo para o mesmo horário: o índice único barra a segunda
    WHEN unique_violation THEN
        RAISE EXCEPTION 'Médico já possui consulta agendada neste horário (cada consulta dura 30 minutos).';
    WHEN check_violation THEN
        RAISE EXCEPTION 'Modalidade inválida. Use Pessoalmente ou Telemedicina.';
END;
$$;

-- 10. Atualizar consulta
-- Regras por status:
--   Pendente   -> pode mudar médico, data/hora, modalidade e triagem;
--                 status pode ir para Confirmado ou Cancelado.
--   Confirmado -> NÃO pode mudar médico, data/hora nem modalidade (só a triagem);
--                 status pode ir para Concluido ou Cancelado (não volta para Pendente).
--   Concluido / Cancelado -> nada pode ser alterado.
-- O paciente da consulta nunca muda (não existe parâmetro para isso).
-- Parâmetros NULL significam "manter o valor atual".
CREATE OR REPLACE PROCEDURE sp_atualizar_consulta(
    p_id_consulta      INTEGER,
    p_id_medico        INTEGER      DEFAULT NULL,
    p_status           VARCHAR(20)  DEFAULT NULL,
    p_data_hora        TIMESTAMPTZ  DEFAULT NULL,
    p_modalidade       VARCHAR(30)  DEFAULT NULL,
    p_triagem_sintomas VARCHAR(500) DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_atual           Consulta%ROWTYPE;
    v_novo_medico     INTEGER;
    v_nova_data       TIMESTAMPTZ;
    v_nova_modalidade VARCHAR(30);
    v_novo_status     VARCHAR(20);
BEGIN
    -- FOR UPDATE trava a linha até o fim da transação (evita duas edições ao mesmo tempo)
    SELECT * INTO v_atual
    FROM Consulta
    WHERE id_consulta = p_id_consulta AND situacao = TRUE
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Consulta não encontrada ou inativa. ID: %', p_id_consulta;
    END IF;

    IF v_atual.status IN ('Concluido', 'Cancelado') THEN
        RAISE EXCEPTION 'Não é possível alterar uma consulta %.',
            CASE v_atual.status WHEN 'Concluido' THEN 'concluída' ELSE 'cancelada' END;
    END IF;

    v_novo_medico     := COALESCE(p_id_medico, v_atual.id_medico);
    v_nova_data       := COALESCE(p_data_hora, v_atual.data_hora);
    v_nova_modalidade := COALESCE(p_modalidade, v_atual.modalidade);
    v_novo_status     := COALESCE(p_status, v_atual.status);

    -- Transições de status permitidas
    IF v_novo_status NOT IN ('Pendente', 'Confirmado', 'Concluido', 'Cancelado') THEN
        RAISE EXCEPTION 'Status inválido: %. Use Pendente, Confirmado, Concluido ou Cancelado.', v_novo_status;
    END IF;

    IF v_atual.status = 'Pendente' AND v_novo_status = 'Concluido' THEN
        RAISE EXCEPTION 'Confirme a consulta antes de concluí-la.';
    END IF;

    IF v_atual.status = 'Confirmado' AND v_novo_status = 'Pendente' THEN
        RAISE EXCEPTION 'Uma consulta confirmada não pode voltar para pendente. Cancele e agende novamente, se necessário.';
    END IF;

    IF v_novo_status = 'Concluido' AND v_atual.data_hora > now() THEN
        RAISE EXCEPTION 'Só é possível concluir a consulta depois do horário marcado.';
    END IF;

    -- Consulta confirmada não pode ser remarcada
    IF v_atual.status = 'Confirmado' AND (
        v_novo_medico <> v_atual.id_medico OR
        v_nova_data <> v_atual.data_hora OR
        v_nova_modalidade <> v_atual.modalidade
    ) THEN
        RAISE EXCEPTION 'Consulta confirmada não pode ter médico, data/hora ou modalidade alterados. Cancele e agende novamente, se necessário.';
    END IF;

    -- Se mudou médico ou horário, confere de novo a agenda
    IF v_novo_medico <> v_atual.id_medico OR v_nova_data <> v_atual.data_hora THEN
        CALL sp_verificar_horario(v_atual.id_paciente, v_novo_medico, v_nova_data, p_id_consulta);
    END IF;

    UPDATE Consulta
    SET
        id_medico        = v_novo_medico,
        status           = v_novo_status,
        data_hora        = v_nova_data,
        modalidade       = v_nova_modalidade,
        triagem_sintomas = COALESCE(p_triagem_sintomas, triagem_sintomas)
    WHERE id_consulta = p_id_consulta;

EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION 'Médico já possui consulta agendada neste horário (cada consulta dura 30 minutos).';
    WHEN check_violation THEN
        RAISE EXCEPTION 'Modalidade inválida. Use Pessoalmente ou Telemedicina.';
END;
$$;

-- 11. Cancelar consulta
-- A consulta continua no histórico (situacao = TRUE), só o status muda para Cancelado.
CREATE OR REPLACE PROCEDURE sp_cancelar_consulta(
    p_id_consulta INTEGER
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_status VARCHAR(20);
BEGIN
    SELECT status INTO v_status
    FROM Consulta
    WHERE id_consulta = p_id_consulta AND situacao = TRUE
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Consulta não encontrada ou inativa. ID: %', p_id_consulta;
    END IF;

    IF v_status = 'Concluido' THEN
        RAISE EXCEPTION 'Não é possível cancelar uma consulta já concluída.';
    END IF;

    IF v_status = 'Cancelado' THEN
        RAISE EXCEPTION 'Esta consulta já está cancelada.';
    END IF;

    UPDATE Consulta
    SET status = 'Cancelado'
    WHERE id_consulta = p_id_consulta;
END;
$$;


-- ==========================================
-- USUÁRIOS (gerenciados pelo ADMIN)
-- - O e-mail é único (sempre em minúsculas).
-- - ADMIN não tem vínculo; MEDICO aponta para um médico ativo; PACIENTE para um paciente ativo.
-- - Cada médico/paciente tem no máximo um usuário.
-- - Sempre deve sobrar pelo menos um ADMIN ativo.
-- - A senha chega com o hash bcrypt gerado pelo back-end.
-- ==========================================

-- Confere o vínculo do usuário com o perfil (p_id_usuario NULL = usuário novo)
CREATE OR REPLACE PROCEDURE sp_validar_vinculo_usuario(
    p_id_usuario  INTEGER,
    p_email       VARCHAR(255),
    p_role        VARCHAR(20),
    p_id_medico   INTEGER,
    p_id_paciente INTEGER
)
LANGUAGE plpgsql
AS $$
BEGIN
    IF p_role NOT IN ('ADMIN', 'MEDICO', 'PACIENTE') THEN
        RAISE EXCEPTION 'Perfil inválido. Use ADMIN, MEDICO ou PACIENTE.';
    END IF;

    IF EXISTS (SELECT 1 FROM Usuario
               WHERE email = lower(p_email)
                 AND id_usuario IS DISTINCT FROM p_id_usuario) THEN
        RAISE EXCEPTION 'E-mail já cadastrado.';
    END IF;

    IF p_role = 'MEDICO' THEN
        IF NOT EXISTS (SELECT 1 FROM Medico WHERE id_medico = p_id_medico AND situacao = TRUE) THEN
            RAISE EXCEPTION 'Médico não encontrado ou inativo.';
        END IF;
        IF EXISTS (SELECT 1 FROM Usuario
                   WHERE id_medico = p_id_medico
                     AND id_usuario IS DISTINCT FROM p_id_usuario) THEN
            RAISE EXCEPTION 'Este médico já está vinculado a outro usuário.';
        END IF;
    END IF;

    IF p_role = 'PACIENTE' THEN
        IF NOT EXISTS (SELECT 1 FROM Paciente WHERE id_paciente = p_id_paciente AND situacao = TRUE) THEN
            RAISE EXCEPTION 'Paciente não encontrado ou inativo.';
        END IF;
        IF EXISTS (SELECT 1 FROM Usuario
                   WHERE id_paciente = p_id_paciente
                     AND id_usuario IS DISTINCT FROM p_id_usuario) THEN
            RAISE EXCEPTION 'Este paciente já está vinculado a outro usuário.';
        END IF;
    END IF;
END;
$$;

-- Impede que o sistema fique sem nenhum ADMIN ativo
-- (chamada antes de desativar um usuário ou de tirar o perfil ADMIN dele)
CREATE OR REPLACE PROCEDURE sp_garantir_admin_ativo(
    p_id_usuario INTEGER
)
LANGUAGE plpgsql
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM Usuario WHERE id_usuario = p_id_usuario AND role = 'ADMIN' AND situacao = TRUE)
       AND NOT EXISTS (SELECT 1 FROM Usuario
                       WHERE role = 'ADMIN' AND situacao = TRUE AND id_usuario <> p_id_usuario) THEN
        RAISE EXCEPTION 'O sistema precisa de pelo menos um administrador ativo.';
    END IF;
END;
$$;

-- Cadastra um usuário
CREATE OR REPLACE PROCEDURE sp_cadastrar_usuario(
    p_email       VARCHAR(255),
    p_senha_hash  VARCHAR(255),
    p_role        VARCHAR(20),
    p_id_medico   INTEGER,
    p_id_paciente INTEGER
)
LANGUAGE plpgsql
AS $$
BEGIN
    CALL sp_validar_vinculo_usuario(NULL, p_email, p_role, p_id_medico, p_id_paciente);

    INSERT INTO Usuario (email, senha, role, id_medico, id_paciente)
    VALUES (
        lower(p_email),
        p_senha_hash,
        p_role,
        CASE WHEN p_role = 'MEDICO' THEN p_id_medico END,
        CASE WHEN p_role = 'PACIENTE' THEN p_id_paciente END
    );

EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION 'E-mail já cadastrado ou vínculo já usado por outro usuário.';
END;
$$;

-- Atualiza e-mail, perfil e vínculo (a senha tem procedure própria)
CREATE OR REPLACE PROCEDURE sp_atualizar_usuario(
    p_id_usuario  INTEGER,
    p_email       VARCHAR(255),
    p_role        VARCHAR(20),
    p_id_medico   INTEGER,
    p_id_paciente INTEGER
)
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM Usuario WHERE id_usuario = p_id_usuario) THEN
        RAISE EXCEPTION 'Usuário não encontrado. ID: %', p_id_usuario;
    END IF;

    IF p_role <> 'ADMIN' THEN
        CALL sp_garantir_admin_ativo(p_id_usuario);
    END IF;

    CALL sp_validar_vinculo_usuario(p_id_usuario, p_email, p_role, p_id_medico, p_id_paciente);

    UPDATE Usuario
    SET
        email       = lower(p_email),
        role        = p_role,
        id_medico   = CASE WHEN p_role = 'MEDICO' THEN p_id_medico END,
        id_paciente = CASE WHEN p_role = 'PACIENTE' THEN p_id_paciente END
    WHERE id_usuario = p_id_usuario;

EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION 'E-mail já cadastrado ou vínculo já usado por outro usuário.';
END;
$$;

-- Ativa ou desativa o acesso do usuário (não apaga o registro)
CREATE OR REPLACE PROCEDURE sp_alterar_situacao_usuario(
    p_id_usuario INTEGER,
    p_situacao   BOOLEAN
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_role        VARCHAR(20);
    v_id_medico   INTEGER;
    v_id_paciente INTEGER;
BEGIN
    SELECT role, id_medico, id_paciente INTO v_role, v_id_medico, v_id_paciente
    FROM Usuario
    WHERE id_usuario = p_id_usuario;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Usuário não encontrado. ID: %', p_id_usuario;
    END IF;

    IF p_situacao = FALSE THEN
        CALL sp_garantir_admin_ativo(p_id_usuario);
    END IF;

    -- Não reativa o login de um médico/paciente que foi removido do sistema
    IF p_situacao = TRUE AND v_role = 'MEDICO'
       AND NOT EXISTS (SELECT 1 FROM Medico WHERE id_medico = v_id_medico AND situacao = TRUE) THEN
        RAISE EXCEPTION 'Não é possível ativar: o médico vinculado está inativo.';
    END IF;

    IF p_situacao = TRUE AND v_role = 'PACIENTE'
       AND NOT EXISTS (SELECT 1 FROM Paciente WHERE id_paciente = v_id_paciente AND situacao = TRUE) THEN
        RAISE EXCEPTION 'Não é possível ativar: o paciente vinculado está inativo.';
    END IF;

    UPDATE Usuario SET situacao = p_situacao WHERE id_usuario = p_id_usuario;
END;
$$;

-- Redefine a senha (feito pelo ADMIN quando o usuário esquece)
CREATE OR REPLACE PROCEDURE sp_redefinir_senha_usuario(
    p_id_usuario INTEGER,
    p_senha_hash VARCHAR(255)
)
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE Usuario SET senha = p_senha_hash WHERE id_usuario = p_id_usuario;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Usuário não encontrado. ID: %', p_id_usuario;
    END IF;
END;
$$;

-- >>>>> create_inserts.sql
-- ==========================================
-- 4. INSERÇÃO DOS DADOS DE DEMONSTRAÇÃO (DML)
-- Nomes, CPFs e e-mails são FICTÍCIOS.
-- Senhas guardadas como hash bcrypt. Senhas de demonstração:
--   ADMIN    -> admin@medflow.com     / Admin@123
--   MÉDICOS  -> <email>@medflow.com   / Medico@123
--   PACIENTES-> <email>@email.com     / Paciente@123
-- Para gerar novos hashes: node scripts/gerarHashes.mjs "MinhaSenha"
-- ==========================================

-- Pacientes
-- O CPF é gravado cifrado (cpf_cripto) e com hash (cpf_hash), nunca em texto.
-- :cpf_cripto(...) e :cpf_hash(...) NÃO são SQL: o "node scripts/banco.mjs executar"
-- troca esses marcadores pelos bytes gerados com a CPF_KEY do .env (a mesma do back-end).
-- Por isso o init.sql deve ser executado pelo banco.mjs, e não direto no pgAdmin/psql.
INSERT INTO Paciente (nome, cpf_cripto, cpf_hash, telefone, data_nascimento) VALUES
('Ana Beatriz Silva', :cpf_cripto(12345678909), :cpf_hash(12345678909), '11984521736', '1990-05-15'),
('Carlos Eduardo Souza', :cpf_cripto(23456789092), :cpf_hash(23456789092), '21972635481', '1985-10-20'),
('Mariana Luz Ferreira', :cpf_cripto(34567890175), :cpf_hash(34567890175), '31991827364', '1992-03-12'),
('Ricardo Alves Pereira', :cpf_cripto(45678901249), :cpf_hash(45678901249), '41988223344', '1978-07-25'),
('Juliana Costa Moraes', :cpf_cripto(56789012303), :cpf_hash(56789012303), '51981112233', '2000-12-05'),
('Fernando Gomes Lima', :cpf_cripto(67890123469), :cpf_hash(67890123469), '61995556677', '1988-01-30'),
('Patrícia Rocha Santos', :cpf_cripto(78901234505), :cpf_hash(78901234505), '71987778899', '1995-09-18'),
('Lucas Mendes Vieira', :cpf_cripto(89012345642), :cpf_hash(89012345642), '81992223311', '1982-06-14'),
('Beatriz Antunes Melo', :cpf_cripto(90123456770), :cpf_hash(90123456770), '91983334422', '1991-11-22'),
('Gustavo Henrique Paz', :cpf_cripto(01234567890), :cpf_hash(01234567890), '48994445566', '1975-04-10');

-- Médicos
INSERT INTO Medico (nome, crm, especialidade, valor_consulta) VALUES
('Dr. Rafael Moura', '123456/SP', 'Cardiologia', 450.00),
('Dra. Helena Duarte', '234567/SP', 'Cardiologia', 500.00),
('Dr. Tiago Ramos', '345678/SP', 'Clínica Geral', 350.00),
('Dra. Camila Nogueira', '456789/SP', 'Dermatologia', 380.00),
('Dr. Bruno Teixeira', '567890/SP', 'Urologia', 550.00),
('Dra. Larissa Prado', '678901/RJ', 'Pneumologia', 400.00),
('Dr. Eduardo Barros', '789012/RJ', 'Neurologia', 650.00),
('Dra. Sofia Martins', '890123/SP', 'Pediatria', 320.00),
('Dr. André Carvalho', '901234/SP', 'Ortopedia', 480.00),
('Dra. Renata Lopes', '012345/SP', 'Ginecologia', 420.00);

-- Usuário administrador
INSERT INTO Usuario (email, senha, role) VALUES
('admin@medflow.com', '$2b$10$JIi77i5JAHJSUPDV3qTGguhL/b.nYPYfQaVWwXGOO6kSlZFlR3qF.', 'ADMIN');

-- Usuários dos médicos (IDs 1 a 10)
INSERT INTO Usuario (email, senha, role, id_medico) VALUES
('rafael.moura@medflow.com', '$2b$10$n9HP2Noa5tDkCdsm.mj/KeLHo21xdXdFUeLN0d.nbwC.26ED9YYbK', 'MEDICO', 1),
('helena.duarte@medflow.com', '$2b$10$0n8.4wbyBdXi.kGsCE9v8emD5Z.27QpsR5TwgWmFfT5xT1VVGO7vK', 'MEDICO', 2),
('tiago.ramos@medflow.com', '$2b$10$bER0tS5ZpAVO3cSO4gS4uu64j9LU6v59iTxN/CnNMgRGOiiMboocK', 'MEDICO', 3),
('camila.nogueira@medflow.com', '$2b$10$gh3EHUzQJ9fEL4GGUhIpieple7vY5UXuJt4bRlXZ.pnSrnIAGxZ7K', 'MEDICO', 4),
('bruno.teixeira@medflow.com', '$2b$10$AopWCO3W2SvYhH0RbwCn9uAUGoRHDD9pcWeGOxMciWJbHqLNiftU2', 'MEDICO', 5),
('larissa.prado@medflow.com', '$2b$10$sRk2FL8ocELaAXlQGzRng.tcqzJHGYCONIoQZiiZI87X88VRh9T8W', 'MEDICO', 6),
('eduardo.barros@medflow.com', '$2b$10$sWriMy7TBgKhxOpScE.y9OpHwUXvUmVsrhCn5MT7JgxGQGbldrw/a', 'MEDICO', 7),
('sofia.martins@medflow.com', '$2b$10$sLunXARIDzvo1DNersX4H.pfkk6HsrJ7ugWN1ztusBmBj6ja29KvC', 'MEDICO', 8),
('andre.carvalho@medflow.com', '$2b$10$c8JJ78uWlMwUvvW.YliNluu4bpypzzON8KIfUtX3GhXahzPRJ5CCC', 'MEDICO', 9),
('renata.lopes@medflow.com', '$2b$10$Og9TVlibpnT.3.Pw.fgZSeAzu/gfx/8SdtRczuejIZc.ODwTt.6WW', 'MEDICO', 10);

-- Usuários dos pacientes (IDs 1 a 10)
INSERT INTO Usuario (email, senha, role, id_paciente) VALUES
('ana.beatriz@email.com', '$2b$10$muDxClJXbtG01sGm7./vUOFBlDow6YVEA1FGSFKFvAS7Mdw.ATN1m', 'PACIENTE', 1),
('carlos.souza@email.com', '$2b$10$y8a/2q355R0QH60TMa/60O55uP0AGD7Evv9aIeXssUJzWx7R0Gfj2', 'PACIENTE', 2),
('mariana.ferreira@email.com', '$2b$10$hP0CcUEWuMxz7xYb7.G5vu24eestdiMxPhZ.oXz.enxBt9IgH9C2G', 'PACIENTE', 3),
('ricardo.pereira@email.com', '$2b$10$Cg1UVq4Eq.0tL366h2ANL.LayXeJlp8dBIoZatn11VkbHO3uvI3Zy', 'PACIENTE', 4),
('juliana.moraes@email.com', '$2b$10$iNsZgZfWTxkc4UAF.Lm9seUSaT9WGm1Qf1TInKE2x8kUOMsqkbSfK', 'PACIENTE', 5),
('fernando.lima@email.com', '$2b$10$J7vmkJkSC6Pa.grdrcgdJ.YPvmtRtia1O/NslfsBJ1KUFbyiSEJsS', 'PACIENTE', 6),
('patricia.santos@email.com', '$2b$10$AU7jTeY.fl/AfTuFW1njlOgCejCRTr54ww7RrYeNKUNLXEfxgAiIS', 'PACIENTE', 7),
('lucas.vieira@email.com', '$2b$10$aHbF.IRmfd.8oDU2n1GBk.bdDF7g0xI0Z44cZFqIGrcEze.fYFyKu', 'PACIENTE', 8),
('beatriz.melo@email.com', '$2b$10$ZGdUGXJWU/A2SLtKg0KciedSh4W4kFrTlxsI8ptbENz8HTJfObupa', 'PACIENTE', 9),
('gustavo.paz@email.com', '$2b$10$gPXj5vlnS.5u4CaOU9sn0emofZY6x5LhvVo1OjafUCcTIXhhKG2ve', 'PACIENTE', 10);

-- Consultas
-- As datas são calculadas a partir do dia em que o script é executado,
-- assim sempre existem consultas futuras (para agendar/editar) e passadas (para concluir).
-- dia(n, 'HH:MM') = n dias a partir de hoje, no horário de Brasília.
CREATE OR REPLACE FUNCTION pg_temp.dia(n INTEGER, hora TIME)
RETURNS TIMESTAMPTZ
LANGUAGE SQL
AS $$ SELECT ((CURRENT_DATE + n) + hora) AT TIME ZONE 'America/Sao_Paulo' $$;

INSERT INTO Consulta (id_paciente, id_medico, data_hora, status, modalidade, triagem_sintomas) VALUES
-- Passadas
(8, 8, pg_temp.dia(-10, '10:00'), 'Concluido',  'Pessoalmente', 'Acompanhamento de rotina'),
(4, 4, pg_temp.dia(-5,  '08:30'), 'Cancelado',  'Pessoalmente', 'Manchas na pele'),
(1, 3, pg_temp.dia(-2,  '14:00'), 'Confirmado', 'Pessoalmente', 'Febre e dor de garganta'),
-- Futuras
(1, 1, pg_temp.dia(1,  '14:30'), 'Confirmado', 'Pessoalmente', 'Dor no peito e cansaço excessivo'),
(2, 2, pg_temp.dia(2,  '09:00'), 'Pendente',   'Pessoalmente', 'Palpitação e tontura'),
(3, 3, pg_temp.dia(2,  '10:30'), 'Confirmado', 'Telemedicina', 'Febre persistente e dor de garganta'),
(5, 5, pg_temp.dia(3,  '15:00'), 'Pendente',   'Pessoalmente', 'Dificuldade urinária'),
(6, 6, pg_temp.dia(4,  '16:30'), 'Pendente',   'Telemedicina', 'Falta de ar e tosse seca'),
(7, 7, pg_temp.dia(5,  '11:00'), 'Confirmado', 'Pessoalmente', 'Dores de cabeça intensas'),
(9, 9, pg_temp.dia(6,  '13:30'), 'Pendente',   'Pessoalmente', 'Dor no joelho após corrida'),
(10, 10, pg_temp.dia(7, '09:30'), 'Pendente',  'Pessoalmente', 'Consulta de rotina');
