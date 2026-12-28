"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUpRight, Check, CalendarCheck2, Bell, Scissors, UserRound, Link2, Clock3, ListChecks } from "lucide-react";
import { CountUp } from "./landing-motion";

const STEPS = [
  {
    title: "O link na bio abre a agenda",
    short: "Seu link",
    copy: "A cliente toca no link da sua bio ou no link que você enviou. A página do seu studio já abre pronta para receber o agendamento.",
    hint: "Sem baixar aplicativo",
    image: "01-link.webp",
    alt: "Página pública de demonstração do Studio Lua Unhas com botão Agendar horário",
    icon: Link2,
  },
  {
    title: "Ela escolhe a profissional",
    short: "Profissional",
    copy: "Na tela aparecem as profissionais e os serviços que cada uma realiza. A cliente escolhe com quem quer ser atendida.",
    hint: "Uma agenda por profissional",
    image: "02-profissional.webp",
    alt: "Tela real de demonstração para selecionar a profissional Camila ou Juliana",
    icon: UserRound,
  },
  {
    title: "O serviço e o valor ficam claros",
    short: "Serviço e valor",
    copy: "Ela escolhe o atendimento e vê o preço e a duração antes de continuar. Nada de trocar várias mensagens para descobrir quanto custa.",
    hint: "Preço de demonstração · não é um plano do sistema",
    image: "03-servicos.webp",
    alt: "Lista de serviços de demonstração com Esmaltação em Gel selecionada por R$ 80,00",
    icon: Scissors,
  },
  {
    title: "Só os horários disponíveis",
    short: "Dia e horário",
    copy: "A cliente seleciona o dia e uma vaga que esteja disponível para a profissional e a duração dos serviços escolhidos.",
    hint: "O sistema verifica a disponibilidade",
    image: "04-horario.webp",
    alt: "Calendário real de demonstração com horários disponíveis no dia 5 de janeiro",
    icon: Clock3,
  },
  {
    title: "Ela revisa antes de solicitar",
    short: "Conferência",
    copy: "Profissional, serviço, dia, hora e total ficam reunidos no resumo. Ela confere os detalhes e solicita o agendamento.",
    hint: "Tudo reunido no resumo",
    image: "05-resumo.webp",
    alt: "Resumo real de demonstração do agendamento, com telefone ocultado, valor e botão Solicitar agendamento",
    icon: ListChecks,
  },
  {
    title: "O novo horário está no portal",
    short: "Solicitação",
    copy: "A cliente acompanha a solicitação em Meus agendamentos. Ela pode confirmar presença pelo link de lembrete quando o WhatsApp estiver configurado.",
    hint: "Solicitação registrada · confirmação de presença",
    image: "06-solicitado.webp",
    alt: "Agendamento solicitado no portal de demonstração, status pendente e botão Confirmar presença",
    icon: CalendarCheck2,
  },
  {
    title: "Você acompanha no seu celular",
    short: "Sua agenda",
    copy: "O atendimento aparece na agenda da profissional. Ela confere a nova marcação e continua atendendo. O financeiro recebe o pagamento quando ele for registrado.",
    hint: "Agenda e recebimentos em um só lugar",
    image: "07-agenda.webp",
    alt: "Agenda real de demonstração da manicure com o novo atendimento das 14h15",
    icon: Bell,
  },
] as const;

export function BookingJourney() {
  const [active, setActive] = useState(0);
  const cards = useRef<(HTMLElement | null)[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    let pending = 0;
    const mobile = window.matchMedia("(max-width: 767px)");
    function measure() {
      pending = 0;
      const body = section.current;
      if (!body) return;
      const bounds = body.getBoundingClientRect();
      if (bounds.top > window.innerHeight || bounds.bottom < 0) return;
      const line = mobile.matches
        ? Math.min(window.innerHeight - 76, Math.max(window.innerHeight * 0.56, (stage.current?.getBoundingClientRect().bottom || 0) + 54))
        : window.innerHeight * 0.53;
      let next = 0;
      for (let i = 0; i < cards.current.length; i++) {
        const rect = cards.current[i]?.getBoundingClientRect();
        if (rect && rect.top <= line) next = i;
      }
      setActive((prev) => prev === next ? prev : next);
    }
    function queue() {
      if (!pending) pending = requestAnimationFrame(measure);
    }
    queue();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue, { passive: true });
    window.addEventListener("pageshow", queue);
    return () => {
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      window.removeEventListener("pageshow", queue);
      if (pending) cancelAnimationFrame(pending);
    };
  }, []);

  function jump(i: number, event: React.MouseEvent<HTMLAnchorElement>) {
    const card = cards.current[i];
    if (!card || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const offset = isMobile ? (stage.current?.offsetHeight || 300) + 22 : window.innerHeight * 0.26;
    window.scrollTo({ top: Math.max(0, window.scrollY + card.getBoundingClientRect().top - offset), behavior: reduced ? "auto" : "smooth" });
  }

  const step = STEPS[active];
  return (
    <section id="como-agendar" ref={section} className="booking-journey scroll-mt-4">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <header data-reveal className="booking-intro">
          <span className="booking-eyebrow"><span className="booking-eyebrow-dot" /> DO LINK AO ATENDIMENTO</span>
          <h2 className="font-display">Sua cliente agenda.<br /><span>Você continua atendendo.</span></h2>
          <p>Role para acompanhar um agendamento do começo ao fim. Veja as telas reais do ID Nails, na mesma ordem em que a cliente usa.</p>
          <div className="booking-scroll-cue"><ArrowDown size={15} aria-hidden="true" /> Role para ver cada etapa</div>
        </header>

        <div className="booking-story">
          <div ref={stage} className="booking-visual" aria-label="Demonstração visual do agendamento">
            <div className="booking-visual-meta">
              <div>
                <span className="booking-demo-label"><span className="booking-eyebrow-dot" /> DEMONSTRAÇÃO</span>
                <p className="font-display booking-visual-title">{step.short}</p>
              </div>
              <span className="booking-step-counter"><strong>{String(active + 1).padStart(2, "0")}</strong> / {String(STEPS.length).padStart(2, "0")}</span>
            </div>
            <div className="booking-phone">
              <div className="booking-phone-screen">
                {STEPS.map((s, i) => (
                  <Image
                    key={s.image}
                    src={`/site/agendamento/${s.image}`}
                    width={780}
                    height={1600}
                    sizes="(min-width: 768px) 295px, 190px"
                    alt={i === active ? s.alt : ""}
                    aria-hidden={i !== active}
                    loading={i === 0 ? "eager" : "lazy"}
                    className={`booking-shot ${i === active ? "is-active" : ""}`}
                  />
                ))}
              </div>
            </div>
            <div className="booking-progress" aria-hidden="true"><span style={{ width: `${((active + 1) / STEPS.length) * 100}%` }} /></div>
            <nav aria-label="Etapas da demonstração" className="booking-dots">
              {STEPS.map((s, i) => (
                <a
                  key={s.image}
                  href={`#agendamento-passo-${i + 1}`}
                  onClick={(e) => jump(i, e)}
                  aria-label={`Etapa ${i + 1}: ${s.short}`}
                  aria-current={i === active ? "step" : undefined}
                  className={i === active ? "is-active" : i < active ? "is-done" : ""}
                >{i < active ? <Check size={13} aria-hidden="true" /> : i + 1}</a>
              ))}
            </nav>
            <p className="booking-disclaimer">Telas reais • dados fictícios</p>
          </div>

          <ol className="booking-steps">
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              return (
                <li key={s.image} className={`booking-step ${i === active ? "is-active" : ""}`} id={`agendamento-passo-${i + 1}`} ref={(el) => { cards.current[i] = el; }}>
                  <article className="booking-step-card">
                    <div className="booking-step-heading">
                      <span className="booking-step-icon"><Icon size={23} strokeWidth={1.7} aria-hidden="true" /></span>
                      <span className="booking-step-label">ETAPA {String(i + 1).padStart(2, "0")}</span>
                    </div>
                    <h3 className="font-display">{s.title}</h3>
                    <p>{s.copy}</p>
                    {i === 2 && (
                      <div className="booking-example-price">
                        <div><small>Exemplo de serviço</small><strong>Esmaltação em Gel</strong></div>
                        <span className="font-display">R$ <CountUp value="80,00" /></span>
                      </div>
                    )}
                    <span className="booking-hint"><Check size={15} aria-hidden="true" />{s.hint}</span>
                  </article>
                </li>
              );
            })}
          </ol>
        </div>

        <div data-reveal className="booking-end">
          <div><p>UMA ROTINA MAIS SIMPLES</p><h3 className="font-display">Menos mensagens. Mais tempo para atender.</h3></div>
          <a href="#planos">Conhecer os planos <ArrowUpRight size={18} aria-hidden="true" /></a>
        </div>
      </div>
    </section>
  );
}
