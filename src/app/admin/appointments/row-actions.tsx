"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BadgeDollarSign, Pencil, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  cancelAppointmentAdminAction,
  completeAppointmentAction,
  confirmAppointmentAction,
  markNoShowAction,
  reopenAppointmentAction,
} from "@/actions/appointments";
import type { AppointmentStatus } from "@prisma/client";
import type { ActionResult } from "@/lib/action-helpers";
import { EditAppointmentButton } from "./edit-appointment-button";
import { paidLabel } from "@/lib/payment-labels";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a ação. Tente novamente.";
}

export function AppointmentRowActions({
  id,
  status,
  hasPayment,
  paymentMethods,
  recurring,
}: {
  id: string;
  status: AppointmentStatus;
  hasPayment?: boolean;
  /** Formas de pagamento já registradas (PIX, CASH…): o selo "Pago" diz qual foi. */
  paymentMethods?: string[];
  /** Agendamento de uma recorrência: cancelar vale só pra este dia. */
  recurring?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function run(action: (id: string) => Promise<ActionResult>, successMessage: string) {
    startTransition(async () => {
      try {
        const result = await action(id);
        if (result.ok) toast.success(successMessage);
        else toast.error(result.error);
        router.refresh();
      } catch (error) {
        toast.error(errorMessage(error));
      }
    });
  }

  /** Conclui e já abre o registro do pagamento deste atendimento. */
  function completeAndCharge() {
    startTransition(async () => {
      try {
        const result = await completeAppointmentAction(id);
        if (!result.ok) {
          toast.error(result.error);
          router.refresh();
          return;
        }
        toast.success("Atendimento concluído — registre o pagamento.");
        router.push(`/admin/appointments/${id}/payment`);
      } catch (error) {
        toast.error(errorMessage(error));
      }
    });
  }

  const open = status === "PENDING" || status === "CONFIRMED";

  return (
    <div className="flex flex-wrap justify-end gap-1.5">
      {open && (
        <Button type="button" size="sm" variant="accent" disabled={pending} onClick={completeAndCharge} title="Conclui o atendimento e já abre o pagamento">
          <BadgeDollarSign className="h-4 w-4" /> Concluir e receber
        </Button>
      )}
      {status === "PENDING" && (
        <Button type="button" size="sm" disabled={pending} onClick={() => run(confirmAppointmentAction, "Agendamento confirmado.")}>
          Confirmar
        </Button>
      )}
      {open && <EditAppointmentButton id={id} />}
      {(status === "PENDING" || status === "CONFIRMED") && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => {
            const message = recurring
              ? "Cancelar só este dia? A recorrência continua ativa — os outros dias seguem marcados."
              : "Cancelar esse agendamento? Essa ação não pode ser desfeita.";
            if (!confirm(message)) return;
            run(cancelAppointmentAdminAction, recurring ? "Dia cancelado — a recorrência continua ativa." : "Agendamento cancelado.");
          }}
        >
          {recurring ? "Cancelar só este dia" : "Cancelar"}
        </Button>
      )}
      {open && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => run(markNoShowAction, "Marcado como não compareceu.")}
        >
          Não compareceu
        </Button>
      )}
      {status === "NO_SHOW" && (
        <>
          <Button type="button" size="sm" variant="accent" disabled={pending} onClick={completeAndCharge} title="O cliente apareceu: conclui o atendimento e abre o pagamento">
            <BadgeDollarSign className="h-4 w-4" /> Compareceu — concluir e receber
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => run(reopenAppointmentAction, "Falta desfeita — o agendamento voltou a ficar ativo.")}
            title="Desfaz a falta e volta o agendamento para pendente/confirmado"
          >
            <Undo2 className="h-4 w-4" /> Desfazer falta
          </Button>
        </>
      )}
      {status === "COMPLETED" && !hasPayment && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => run(reopenAppointmentAction, "Atendimento reaberto.")}
          title="Volta o atendimento para pendente/confirmado (ainda sem pagamento)"
        >
          <Undo2 className="h-4 w-4" /> Reabrir
        </Button>
      )}
      {status === "COMPLETED" && !hasPayment && (
        <Link href={`/admin/appointments/${id}/payment`}>
          <Button size="sm" variant="accent">
            Registrar pagamento
          </Button>
        </Link>
      )}
      {status === "COMPLETED" && hasPayment && <Badge variant="success">{paidLabel(paymentMethods ?? [])}</Badge>}
      {status === "COMPLETED" && hasPayment && (
        <Link href={`/admin/appointments/${id}/payment/edit`}>
          <Button size="sm" variant="outline">
            <Pencil className="h-4 w-4" /> Editar pagamento
          </Button>
        </Link>
      )}
    </div>
  );
}
