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
