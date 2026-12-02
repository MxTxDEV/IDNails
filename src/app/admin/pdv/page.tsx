import { requireAdminContext } from "@/lib/require-admin";
import { getPdvBootstrapData, getTodaySalesSummary, listTodaySales } from "@/lib/data/pdv";
import { listCustomers } from "@/lib/data/customers";
import { PdvClient } from "./pdv-client";

export default async function PdvPage() {
  const user = await requireAdminContext();
  const isAdmin = user.role === "ADMIN";
  const scopedProfessionalId = isAdmin ? undefined : (user.professionalId ?? undefined);

  const [bootstrap, summary, todaySales, customers] = await Promise.all([
    getPdvBootstrapData(user.companyId, scopedProfessionalId),
    getTodaySalesSummary(user.companyId),
    listTodaySales(user.companyId, scopedProfessionalId),
    listCustomers(user.companyId),
  ]);

  return (
    <PdvClient
      professionals={bootstrap.professionals}
      services={bootstrap.services}
      products={bootstrap.products}
      todayAppointments={bootstrap.todayAppointments}
      customers={customers.map((c) => ({ id: c.id, fullName: c.fullName, whatsapp: c.whatsapp }))}
      summary={summary}
      todaySales={todaySales}
      lockedProfessionalId={isAdmin ? undefined : scopedProfessionalId}
    />
  );
}
