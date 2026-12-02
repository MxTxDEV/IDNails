-- "✅ Confirme seu horário com um toque:" + {link_agendamento} levava o cliente para a página de AGENDAR.
-- O campo certo é {confirmacao} (frase + link de confirmar; some se não houver link) — no lembrete da manhã, {confirmacoes}.
UPDATE "whatsapp_automations"
SET "template" = regexp_replace("template", E'^[^\\n{}]{0,6}?confirm[^\\n{}]{0,60}:[ \\t]*\\n?[ \\t]*\\{link_agendamento\\}', '{confirmacao}', 'gin')
WHERE "template" IS NOT NULL AND "kind" IN ('REMINDER_BEFORE', 'BOOKED_BY_SHOP');

UPDATE "whatsapp_automations"
SET "template" = regexp_replace("template", E'^[^\\n{}]{0,6}?confirm[^\\n{}]{0,60}:[ \\t]*\\n?[ \\t]*\\{link_agendamento\\}', '{confirmacoes}', 'gin')
WHERE "template" IS NOT NULL AND "kind" = 'REMINDER_MORNING';
