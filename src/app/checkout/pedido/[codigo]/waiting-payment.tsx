"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const CHECK_EVERY_MS = 6_000;

/** Confere de novo sozinha enquanto a página está aberta. */
export function WaitingPayment({ retryHref }: { retryHref: string }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [router]);

  return (
    <div role="status" className="mt-6 rounded-3xl border border-[var(--ic-border)] bg-white p-5">
      <p className="font-semibold">Conferindo o pagamento…</p>
      <p className="mt-1 text-[15px] text-[var(--ic-muted)]">
        Não terminou de pagar?{" "}
        <Link href={retryHref} className="font-semibold text-[var(--ic-red)] underline underline-offset-4">
          Tentar de novo
        </Link>
      </p>
    </div>
  );
}
