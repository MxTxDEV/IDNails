-- O campo {esmalteria} das mensagens automáticas passou a se chamar {manicure}
-- (o sistema deixou de falar "esmalteria"). Textos que a empresa já editou e
-- ficaram salvos no banco continuam funcionando: troca o campo antigo pelo novo.
-- Texto padrão (template NULL) vem do código e não precisa de ajuste.
UPDATE "whatsapp_automations"
SET "template" = replace("template", '{esmalteria}', '{manicure}')
WHERE "template" LIKE '%{esmalteria}%';

-- Empresa de teste criada pelo seed: acompanha o novo nome, sem colidir com
-- outra empresa que já use o slug novo.
UPDATE "companies"
SET "name" = 'Manicure Teste', "trade_name" = 'Manicure Teste', "slug" = 'manicure-teste'
WHERE "slug" = 'esmalteria-teste'
  AND NOT EXISTS (SELECT 1 FROM "companies" WHERE "slug" = 'manicure-teste');
