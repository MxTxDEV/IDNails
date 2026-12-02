import { notFound } from "next/navigation";
import Link from "next/link";
import { getProfessionalDetail } from "@/lib/data/professionals";
import { listServices } from "@/lib/data/services";
import { weekdayName, formatDate } from "@/lib/utils";
import {
  createTimeOffAction,
  removeTimeOffAction,
  removeWorkingHourAction,
  toggleProfessionalActiveAction,
  toggleProfessionalServiceAction,
  upsertWorkingHourAction,
} from "@/actions/professionals";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { ToggleActiveButton } from "../../services/toggle-active-button";
import { ProfessionalBlockForm } from "./professional-block-form";
import { ProfessionalBlockRow } from "./professional-block-row";
import { requireAdminContext } from "@/lib/require-admin";
import { Breadcrumb } from "@/components/layout/breadcrumb";

export default async function ProfessionalDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdminContext();
  const { id } = await params;
  const [professional, services] = await Promise.all([getProfessionalDetail(id, user.companyId), listServices(user.companyId)]);
  if (!professional) notFound();

  const hoursByWeekday = new Map(professional.workingHours.map((h) => [h.weekday, h]));
  const enabledServiceIds = new Set(professional.services.map((s) => s.serviceId));

  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: "Profissionais", href: "/admin/professionals" }, { label: professional.name }]} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-secondary-light to-secondary-dark text-xl font-semibold text-white">
            {professional.name.slice(0, 1)}
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">{professional.name}</h1>
            <p className="text-sm text-foreground-muted">{professional.specialties.join(", ") || "Sem especialidades"}</p>
          </div>
          <Badge variant={professional.active ? "success" : "muted"}>{professional.active ? "Ativo" : "Inativo"}</Badge>
        </div>
        <div className="flex gap-2">
          <Link href={`/admin/professionals/${id}/edit`}>
            <Button variant="secondary">Editar dados</Button>
          </Link>
          <ToggleActiveButton id={id} active={professional.active} action={toggleProfessionalActiveAction} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Horário de trabalho</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {Array.from({ length: 7 }).map((_, weekday) => {
              const hour = hoursByWeekday.get(weekday);
              const action = async (formData: FormData) => {
                "use server";
                await upsertWorkingHourAction(id, formData);
              };

              // Dia sem horário definido: linha compacta, sem os 4 campos de
              // horário (que mostrariam 09:00–19:00 por padrão mesmo pro dia
              // estando de folga — parecia já configurado sem estar).
              if (!hour) {
                return (
                  <form key={weekday} action={action} className="flex items-center justify-between gap-2 rounded-xl border p-3">
                    <input type="hidden" name="weekday" value={weekday} />
                    <input type="hidden" name="startTime" value="09:00" />
                    <input type="hidden" name="endTime" value="19:00" />
                    <span className="text-sm font-medium text-foreground">{weekdayName(weekday)}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-foreground-muted">Dia de folga</span>
                      <SubmitButton size="sm" variant="secondary" pendingText="...">
                        Ativar dia
                      </SubmitButton>
                    </div>
                  </form>
                );
              }

              return (
                <form
                  key={weekday}
                  action={action}
                  className="flex flex-wrap items-end gap-2 rounded-xl border p-3"
                >
                  <input type="hidden" name="weekday" value={weekday} />
                  <span className="w-24 shrink-0 pb-2 text-sm font-medium text-foreground">{weekdayName(weekday)}</span>
                  <div className="space-y-1">
                    <Label className="text-[10px]">Início</Label>
                    <Input name="startTime" type="time" defaultValue={hour.startTime} className="w-28" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px]">Fim</Label>
                    <Input name="endTime" type="time" defaultValue={hour.endTime} className="w-28" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px]">Almoço início</Label>
                    <Input name="breakStart" type="time" defaultValue={hour.breakStart ?? ""} className="w-28" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px]">Almoço fim</Label>
                    <Input name="breakEnd" type="time" defaultValue={hour.breakEnd ?? ""} className="w-28" />
                  </div>
                  <SubmitButton size="sm" variant="secondary" pendingText="...">
                    Salvar
                  </SubmitButton>
                  <Button type="submit" size="sm" variant="ghost" formAction={removeWorkingHourAction.bind(null, id, weekday)}>
                    Folga
                  </Button>
                </form>
              );
            })}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Serviços realizados</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {services.map((s) => {
                const enabled = enabledServiceIds.has(s.id);
                return (
                  <form
                    key={s.id}
                    action={toggleProfessionalServiceAction.bind(null, id, s.id, !enabled)}
                    className="flex items-center justify-between rounded-xl border p-2.5"
                  >
                    <span className="text-sm text-foreground">{s.name}</span>
                    <Button type="submit" size="sm" variant={enabled ? "secondary" : "outline"}>
                      {enabled ? "Habilitado" : "Habilitar"}
                    </Button>
                  </form>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Folgas e férias</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                action={async (formData: FormData) => {
                  "use server";
                  await createTimeOffAction(id, formData);
                }}
                className="grid grid-cols-2 gap-2"
              >
                <Input name="startDate" type="date" required />
                <Input name="endDate" type="date" required />
                <Input name="reason" placeholder="Motivo (opcional)" className="col-span-2" />
                <SubmitButton size="sm" className="col-span-2" pendingText="Salvando...">
                  Adicionar bloqueio
                </SubmitButton>
              </form>
              <div className="space-y-2">
                {professional.timeOffs.length === 0 && <p className="text-sm text-foreground-muted">Nenhuma folga cadastrada.</p>}
                {professional.timeOffs.map((t) => (
                  <div key={t.id} className="flex items-center justify-between rounded-xl border p-2.5 text-sm">
                    <span className="text-foreground-muted">
                      {formatDate(t.startDate)} — {formatDate(t.endDate)} {t.reason ? `(${t.reason})` : ""}
                    </span>
                    <form action={removeTimeOffAction.bind(null, id, t.id)}>
                      <Button type="submit" size="sm" variant="ghost">
                        Remover
                      </Button>
                    </form>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Bloqueio de horário</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-foreground-muted">
                Bloqueia um intervalo específico de um dia (ex: 14h–15h30) sem afetar o resto do horário de trabalho normal —
                diferente de uma folga de dia inteiro.
              </p>
              <ProfessionalBlockForm professionalId={id} />
              <div className="space-y-2">
                {professional.blocks.length === 0 && <p className="text-sm text-foreground-muted">Nenhum bloqueio agendado.</p>}
                {professional.blocks.map((b) => (
                  <ProfessionalBlockRow key={b.id} professionalId={id} block={b} />
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
