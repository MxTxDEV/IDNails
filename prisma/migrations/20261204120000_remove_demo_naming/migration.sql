-- Remove a palavra "Demo" da empresa padrão e do e-mail do administrador.
-- A empresa deixou de ser demonstração e passa a se chamar apenas "IDNails".
--
-- ATENÇÃO: o slug também muda, então o link público de agendamento passa
-- de /agendar/idnails-demo para /agendar/idnails.
--
-- Tudo é condicional e idempotente: só mexe no que ainda tem o nome antigo
-- e nunca sobrescreve um valor já alterado manualmente nem colide com
-- outra linha (slug e e-mail são únicos).
UPDATE "companies"
SET "name" = 'IDNails'
WHERE "name" = 'IDNails Demo';

UPDATE "companies"
SET "trade_name" = 'IDNails'
WHERE "trade_name" = 'IDNails Demo';

UPDATE "companies"
SET "slug" = 'idnails'
WHERE "slug" = 'idnails-demo'
  AND NOT EXISTS (SELECT 1 FROM "companies" WHERE "slug" = 'idnails');

UPDATE "users"
SET "email" = 'idnails@nailpro.com'
WHERE "email" = 'demo@nailpro.com'
  AND NOT EXISTS (SELECT 1 FROM "users" WHERE "email" = 'idnails@nailpro.com');
