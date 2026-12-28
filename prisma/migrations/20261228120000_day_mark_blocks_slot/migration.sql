-- Compromisso que bloqueia o horário na agenda. Os já existentes continuam só como anotação (false).
ALTER TABLE "calendar_day_marks" ADD COLUMN "blocks_slot" BOOLEAN NOT NULL DEFAULT false;
