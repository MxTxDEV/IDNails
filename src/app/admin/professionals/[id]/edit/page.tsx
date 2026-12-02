import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { updateProfessionalAction } from "@/actions/professionals";
import { Card, CardContent } from "@/components/ui/card";
import { ProfessionalForm } from "../../professional-form";
import { requireAdminContext } from "@/lib/require-admin";
import { Breadcrumb } from "@/components/layout/breadcrumb";

export default async function EditProfessionalPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdminContext();
  const { id } = await params;
  const professional = await prisma.professional.findFirst({ where: { id, companyId: user.companyId } });
  if (!professional) notFound();

  const action = updateProfessionalAction.bind(null, id);

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <Breadcrumb
        items={[
          { label: "Profissionais", href: "/admin/professionals" },
          { label: professional.name, href: `/admin/professionals/${id}` },
          { label: "Editar" },
        ]}
      />
      <h1 className="text-2xl font-semibold text-foreground">Editar profissional</h1>
      <Card>
        <CardContent>
          <ProfessionalForm
            action={action}
            defaults={{
              name: professional.name,
              phone: professional.phone ?? undefined,
              photoUrl: professional.photoUrl ?? undefined,
              specialties: professional.specialties.join(", "),
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
