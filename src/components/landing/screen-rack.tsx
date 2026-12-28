"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

const SCREENS = [
  {
    id: "agenda",
    label: "Agenda",
    polish: "#b3164a",
    title: "Seu dia inteiro numa tela",
    text: "Toque no horário para receber, remarcar ou cancelar. Folga, almoço e compromisso seu ficam fechados, e ninguém marca neles.",
    image: "/site/tela-agenda.webp",
    alt: "Agenda do dia no IDNails, com os horários, as clientes e o botão Concluir e receber",
  },
  {
    id: "link",
    label: "Link",
    polish: "#ea6a5e",
    title: "A cliente marca sem te chamar",
    text: "Você manda um link. Ela escolhe o serviço, a profissional e um horário livre. Horário ocupado nem aparece para ela.",
    image: "/site/tela-link.webp",
    alt: "Página de agendamento que a cliente abre pelo link",
  },
  {
    id: "whatsapp",
    label: "WhatsApp",
    polish: "#0f766e",
    title: "O lembrete sai do seu número",
    text: "A mensagem chega com data, hora e um link para confirmar. Você escolhe quando ela sai e escreve do seu jeito.",
    image: "/site/tela-whatsapp.webp",
    alt: "Conversa de WhatsApp com o lembrete automático e a cliente confirmando",
  },
  {
    id: "dinheiro",
    label: "Dinheiro",
    polish: "#d9a08b",
    title: "O mês fechado, sem caderno",
    text: "Quanto entrou no Pix, no cartão e em dinheiro, quanto saiu e quanto cada profissional fez.",
    image: "/site/tela-dinheiro.webp",
    alt: "Financeiro do IDNails com saldo do mês e entradas por forma de pagamento",
  },
  {
    id: "estoque",
    label: "Estoque",
    polish: "#5d1c44",
    title: "Avisa antes do produto acabar",
    text: "Cada venda dá baixa sozinha. Você vê o que está no fim e quanto tem parado na prateleira.",
    image: "/site/tela-estoque.webp",
    alt: "Estoque do IDNails com os produtos que estão acabando",
  },
] as const;

/** As telas do sistema, escolhidas por cinco unhas esmaltadas: toque numa cor e o celular troca. */
export function ScreenRack() {
  const [index, setIndex] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const touchX = useRef<number | null>(null);
  const screen = SCREENS[index];

  function go(next: number, focus = false) {
    const i = (next + SCREENS.length) % SCREENS.length;
    setIndex(i);
    if (focus) tabs.current[i]?.focus();
  }

  return (
    <div className="grid items-center gap-6 md:grid-cols-[1fr_auto] md:gap-16">
      <div>
        <div role="tablist" aria-label="Telas do sistema" className="flex items-end justify-between gap-1 sm:max-w-md">
          {SCREENS.map((s, i) => {
            const active = i === index;
            return (
              <button
                key={s.id}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${s.id}`}
                aria-selected={active}
                aria-controls="tela"
                tabIndex={active ? 0 : -1}
                onClick={() => go(i)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") go(i + 1, true);
                  if (e.key === "ArrowLeft") go(i - 1, true);
                }}
                className="group flex min-w-0 flex-1 flex-col items-center gap-2 rounded-xl pt-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ic-red)]"
              >
                <span
                  aria-hidden
                  className={cn(
                    "relative block h-20 w-11 rounded-[50%_50%_32%_32%/62%_62%_20%_20%] shadow-[inset_-5px_-6px_10px_rgba(0,0,0,0.18)] transition-transform duration-300 ease-out motion-reduce:transition-none sm:h-24 sm:w-[3.25rem]",
                    active ? "-translate-y-2.5" : "group-hover:-translate-y-1"
                  )}
                  style={{ background: s.polish }}
                >
                  <span className="absolute left-[24%] top-[16%] h-[46%] w-[14%] rounded-full bg-white/55 blur-[1px]" />
                </span>
                <span className={cn("text-[13px] sm:text-sm", active ? "font-bold text-[var(--ic-white)]" : "font-medium text-[var(--ic-muted)]")}>{s.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-6 min-h-[8.5rem] md:mt-10" aria-live="polite">
          <h3 className="font-display text-2xl font-bold leading-tight sm:text-3xl">{screen.title}</h3>
          <p className="mt-2 max-w-md text-base leading-relaxed text-[var(--ic-muted)] sm:text-lg">{screen.text}</p>
        </div>
      </div>

      <div
        id="tela"
        role="tabpanel"
        aria-labelledby={`tab-${screen.id}`}
        className="mx-auto w-[260px] touch-pan-y sm:w-[290px]"
        onTouchStart={(e) => {
          touchX.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const delta = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(delta) > 40) go(index + (delta < 0 ? 1 : -1));
        }}
      >
        <Phone polish={screen.polish}>
          {SCREENS.map((s, i) => (
            <Image
              key={s.id}
              src={s.image}
              alt={i === index ? s.alt : ""}
              aria-hidden={i !== index}
              width={780}
              height={1600}
              sizes="290px"
              className={cn("absolute inset-0 h-full w-full transition-opacity duration-300 motion-reduce:transition-none", i === index ? "opacity-100" : "opacity-0")}
            />
          ))}
        </Phone>
      </div>
    </div>
  );
}

export function Phone({ polish, children, className }: { polish: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-[2.4rem] p-2 transition-colors duration-300", className)} style={{ background: polish }}>
      <div className="relative aspect-[780/1600] overflow-hidden rounded-[1.95rem] bg-white">{children}</div>
    </div>
  );
}
