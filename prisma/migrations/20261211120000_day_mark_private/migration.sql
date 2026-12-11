-- Compromisso privado: só quem criou enxerga (usado pelo administrador para anotações só dele).
ALTER TABLE "calendar_day_marks" ADD COLUMN "is_private" BOOLEAN NOT NULL DEFAULT false;
