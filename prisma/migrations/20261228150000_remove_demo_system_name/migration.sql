-- Sobrou um "IDNails Demo" no nome do sistema (Configurações): a migration de remoção do "demo" só tinha
-- tratado a empresa e o e-mail. Só mexe em quem ainda está com o valor antigo.
UPDATE "system_settings" SET "value" = 'IDNails' WHERE "value" = 'IDNails Demo';
