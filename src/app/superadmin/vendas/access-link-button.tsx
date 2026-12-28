"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { renewOrderLinkAction } from "@/actions/superadmin";
import { Button } from "@/components/ui/button";

/** Para quem pagou e perdeu a página: link novo já na mensagem do WhatsApp da compradora. */
export function AccessLinkButton({ orderId, whatsapp }: { orderId: string; whatsapp: string }) {
  const [pending, startTransition] = useTransition();
  const [href, setHref] = useState<string | null>(null);

  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center text-sm font-semibold text-secondary-light underline">
        Abrir no WhatsApp
      </a>
    );
  }
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await renewOrderLinkAction(orderId);
          if (!result.ok) return void toast.error(result.error);
          const text = `Oi! Seu pagamento do IDNails foi confirmado. Crie a sua senha por aqui: ${result.data?.url}`;
          setHref(`https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`);
        })
      }
    >
      Enviar acesso
    </Button>
  );
}
