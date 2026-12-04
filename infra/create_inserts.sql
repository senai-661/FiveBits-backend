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
