import { createProfessionalAction } from "@/actions/professionals";
import { Card, CardContent } from "@/components/ui/card";
import { ProfessionalForm } from "../professional-form";
import { Breadcrumb } from "@/components/layout/breadcrumb";

export default function NewProfessionalPage() {
  return (
    <div className="mx-auto max-w-lg space-y-6">
      <Breadcrumb items={[{ label: "Profissionais", href: "/admin/professionals" }, { label: "Novo" }]} />
      <h1 className="text-2xl font-semibold text-foreground">Novo profissional</h1>
      <Card>
        <CardContent>
          <ProfessionalForm action={createProfessionalAction} />
        </CardContent>
      </Card>
    </div>
  );
}
