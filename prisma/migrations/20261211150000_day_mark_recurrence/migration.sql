-- Compromisso recorrente (toda semana / todo mês): uma regra por marcação, sem uma linha por ocorrência.
ALTER TABLE "calendar_day_marks"
  ADD COLUMN "recurrence" TEXT,
  ADD COLUMN "recurrence_end" DATE,
  ADD COLUMN "skip_dates" TEXT[] DEFAULT ARRAY[]::TEXT[];
