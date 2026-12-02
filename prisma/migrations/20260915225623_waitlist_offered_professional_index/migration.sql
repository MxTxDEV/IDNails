-- CreateIndex
CREATE INDEX "waitlist_entries_offered_professional_id_status_idx" ON "waitlist_entries"("offered_professional_id", "status");
