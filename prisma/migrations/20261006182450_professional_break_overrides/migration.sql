-- CreateTable
CREATE TABLE "professional_break_overrides" (
    "id" TEXT NOT NULL,
    "professional_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "break_start" TEXT,
    "break_end" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "professional_break_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "professional_break_overrides_professional_id_date_key" ON "professional_break_overrides"("professional_id", "date");

-- AddForeignKey
ALTER TABLE "professional_break_overrides" ADD CONSTRAINT "professional_break_overrides_professional_id_fkey" FOREIGN KEY ("professional_id") REFERENCES "professionals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
