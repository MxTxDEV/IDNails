import { prisma } from "@/lib/prisma";
import { getGoalsWithProgress } from "@/lib/data/goals";
import { formatCurrency, formatDate } from "@/lib/utils";
import { GOAL_STATUS_LABEL, GOAL_STATUS_VARIANT, GOAL_TYPE_LABEL } from "@/lib/labels";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { GoalForm } from "./goal-form";
import { DeleteGoalButton } from "./delete-goal-button";
import { requireAdminContext } from "@/lib/require-admin";

export default async function GoalsPage() {
  const user = await requireAdminContext();
  const isAdmin = user.role === "ADMIN";
  const professionalId = isAdmin ? undefined : (user.professionalId ?? undefined);
  const [goals, professionals] = await Promise.all([
    getGoalsWithProgress(user.companyId, professionalId),
    isAdmin ? prisma.professional.findMany({ where: { companyId: user.companyId }, orderBy: { name: "asc" } }) : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Metas</h1>
        <p className="text-sm text-foreground-muted">Metas de faturamento, atendimentos e por profissional.</p>
      </div>

      <div className={isAdmin ? "grid gap-6 lg:grid-cols-3" : "grid gap-6"}>
        <div className={isAdmin ? "min-w-0 space-y-4 lg:col-span-2" : "min-w-0 space-y-4"}>
          {goals.length === 0 && (
            <Card>
              <CardContent className="text-center text-sm text-foreground-muted">Nenhuma meta cadastrada.</CardContent>
            </Card>
          )}
          {goals.map((g) => {
            const isAppointments = g.goal.type === "APPOINTMENTS";
            return (
              <Card key={g.goal.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base text-foreground">{g.goal.title}</CardTitle>
                    <Badge variant={GOAL_STATUS_VARIANT[g.status]}>{GOAL_STATUS_LABEL[g.status]}</Badge>
                  </div>
                  <p className="text-xs text-foreground-muted">
                    {GOAL_TYPE_LABEL[g.goal.type]}
                    {g.goal.professional ? ` · ${g.goal.professional.name}` : ""} · {formatDate(g.goal.startDate)} até{" "}
                    {formatDate(g.goal.endDate)}
                  </p>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-end justify-between gap-2">
                    <p className="text-2xl font-semibold tracking-tight text-foreground">
                      {isAppointments ? g.currentValue : formatCurrency(g.currentValue)}
                    </p>
                    <p className={`text-lg font-semibold ${g.percent >= 100 ? "text-success" : "text-foreground-muted"}`}>
                      {Math.round(g.percent)}%
                    </p>
                  </div>
                  <Progress value={g.percent} />
                  <div className="grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <p className="text-foreground-muted">Meta</p>
                      <p className="font-medium text-foreground">
                        {isAppointments ? g.goal.targetValue.toString() : formatCurrency(g.goal.targetValue.toString())}
                      </p>
                    </div>
                    <div>
                      <p className="text-foreground-muted">Restante</p>
                      <p className="font-medium text-foreground">
                        {isAppointments ? Math.round(g.remaining) : formatCurrency(g.remaining)}
                      </p>
                    </div>
                    <div>
                      <p className="text-foreground-muted">Dias restantes</p>
                      <p className="font-medium text-foreground">{g.daysRemaining}</p>
                    </div>
                  </div>
                  <p className="text-xs text-foreground-muted">
                    Projeção pelo ritmo atual: {isAppointments ? Math.round(g.projection) : formatCurrency(g.projection)}
                  </p>
                  {isAdmin && <DeleteGoalButton goalId={g.goal.id} goalTitle={g.goal.title} />}
                </CardContent>
              </Card>
            );
          })}
        </div>

        {isAdmin && (
          <Card>
            <CardHeader>
              <CardTitle>Nova meta</CardTitle>
            </CardHeader>
            <CardContent>
              <GoalForm professionals={professionals} />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
