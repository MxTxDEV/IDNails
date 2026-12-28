"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowUpRight, Check, CalendarCheck2, Bell, Scissors, UserRound, Link2, Clock3, ListChecks, Wallet, Package, MessageCircle } from "lucide-react";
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
  {
    title: "A confirmação chega no WhatsApp",
    short: "Lembretes automáticos",
    copy: "Ao confirmar o horário, a manicure pode avisar a cliente pelo WhatsApp conectado. Configure lembretes antes do atendimento para que ela também consiga confirmar presença.",
    hint: "Configure o horário e o texto da mensagem",
    image: "tela-whatsapp.webp",
    alt: "Prévia do recurso de lembretes pelo WhatsApp",
    icon: MessageCircle,
  },
  {
    title: "O financeiro acompanha a rotina",
    short: "Entradas e saídas",
    copy: "Depois que o atendimento é concluído e o pagamento é registrado, o financeiro reúne entradas, despesas e saldo do período.",
    hint: "Agendamento não é receita até registrar o pagamento",
    image: "tela-dinheiro.webp",
    alt: "Tela demonstrativa do financeiro do ID Nails, com entradas e saídas",
    icon: Wallet,
  },
  {
    title: "Até os materiais ficam sob controle",
    short: "Estoque",
    copy: "Cadastre os produtos, acompanhe o estoque e veja os alertas de saldo baixo para planejar as compras. As vendas dão baixa quando o controle está habilitado.",
    hint: "Estoque integrado ao PDV",
    image: "tela-estoque.webp",
    alt: "Tela demonstrativa do controle de estoque do ID Nails",
    icon: Package,
  },
] as const;

type Step = (typeof STEPS)[number];

const THEMES = [
  { bg: "#fff4f8", glow: "#f3c7d9", accent: "#be185d" },
  { bg: "#f9e8ee", glow: "#efbcd1", accent: "#a01655" },
  { bg: "#fff0e8", glow: "#f5c5b6", accent: "#a21e55" },
  { bg: "#fce1ec", glow: "#f2a9c8", accent: "#a81552" },
  { bg: "#fff6f9", glow: "#eec1d5", accent: "#9d174d" },
  { bg: "#eaf7f3", glow: "#bcdfd3", accent: "#176e64" },
  { bg: "#f8e6ef", glow: "#e9b9d2", accent: "#a91655" },
  { bg: "#e5f3ee", glow: "#c0e3d6", accent: "#0d766a" },
  { bg: "#fff3e9", glow: "#f2cdb8", accent: "#a34340" },
  { bg: "#4a1435", glow: "#8b3a60", accent: "#f3a7c4" },
] as const;

function imagePath(step: Step) {
  return step.image.startsWith("tela-") ? `/site/${step.image}` : `/site/agendamento/${step.image}`;
}

function SceneText({ step, index }: { step: Step; index: number }) {
  const Icon = step.icon;
  return (
    <div className="booking-scene-copy">
      <p className="booking-scene-kicker"><Icon size={20} strokeWidth={1.65} aria-hidden="true" />{index < 7 ? "AGENDAMENTO ONLINE" : "DEPOIS DO AGENDAMENTO"} <span>·</span> {step.short}</p>
      <h3 className="font-display">{step.title}</h3>
      <p className="booking-scene-description">{step.copy}</p>
      {index === 2 && <div className="booking-scene-price">
        <div><small>Exemplo de serviço</small><strong>Esmaltação em Gel</strong></div>
        <span className="font-display">R$ <CountUp value="80,00" /></span>
      </div>}
      <p className="booking-scene-hint"><Check size={16} aria-hidden="true" /> {step.hint}</p>
    </div>
  );
}

export function BookingJourney() {
  const [active, setActive] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let pending = 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce), (max-height: 480px) and (orientation: landscape)");
    function measure() {
      pending = 0;
      if (!el || reduce.matches) return;
      const box = el.getBoundingClientRect();
      const viewport = stage.current?.offsetHeight || window.innerHeight;
      const range = Math.max(1, box.height - viewport);
      const progress = Math.min(1, Math.max(0, -box.top / range));
      // Cada faixa do scroll controla a cena inteira, em ambas as direções.
      const next = Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length));
      setActive((prev) => prev === next ? prev : next);
    }
    function queue() {
      if (!pending) pending = requestAnimationFrame(measure);
    }
    function preference() {
      if (!el) return;
      if (reduce.matches) delete el.dataset.scrollReady;
      else el.dataset.scrollReady = "true";
      queue();
    }
    preference();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue, { passive: true });
    window.addEventListener("pageshow", queue);
    reduce.addEventListener("change", preference);
    return () => {
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      window.removeEventListener("pageshow", queue);
      reduce.removeEventListener("change", preference);
      delete el.dataset.scrollReady;
      if (pending) cancelAnimationFrame(pending);
    };
  }, []);

  const step = STEPS[active];
  const theme = THEMES[active];
  return (
    <section id="como-agendar" className="booking-journey scroll-mt-0">
      <header data-reveal className="booking-intro mx-auto max-w-6xl px-5 sm:px-8">
        <span className="booking-eyebrow"><span className="booking-eyebrow-dot" /> DO LINK AO ATENDIMENTO</span>
        <h2 className="font-display">Sua cliente agenda.<br /><span>Você continua atendendo.</span></h2>
        <p>Veja o sistema acontecendo, do primeiro toque até o atendimento e a gestão do salão.</p>
        <div className="booking-scroll-cue"><ArrowDown size={15} aria-hidden="true" /> Continue rolando a página</div>
      </header>

      <div ref={track} className="booking-scroll-track" style={{ "--scene-count": STEPS.length } as CSSProperties}>
        <div
          ref={stage}
          data-hide-buy
          className={`booking-fullscreen ${active === STEPS.length - 1 ? "is-dark" : ""}`}
          style={{ "--scene-bg": theme.bg, "--scene-glow": theme.glow, "--scene-ink": theme.accent } as CSSProperties}
          aria-label="Agendamento passo a passo, controlado pela rolagem"
        >
          <div className="booking-fullscreen-top">
            <span className="booking-demo-label"><span className="booking-eyebrow-dot" /> ID NAILS · EM AÇÃO</span>
            <span className="booking-step-counter"><strong>{String(active + 1).padStart(2, "0")}</strong> / {String(STEPS.length).padStart(2, "0")}</span>
          </div>
          <div className="booking-scene-number" aria-hidden="true" key={`number-${active}`}>{String(active + 1).padStart(2, "0")}</div>
          <div className="booking-fullscreen-body">
            <div className="booking-scene-transition" key={`copy-${active}`}><SceneText step={step} index={active} /></div>
            <div className="booking-fullscreen-media">
              <div className="booking-fullscreen-device">
                <div className="booking-fullscreen-screen">
                  {STEPS.map((s, i) => (
                    <Image key={s.image} src={imagePath(s)} width={780} height={1600}
                      alt={i === active ? s.alt : ""} aria-hidden={i !== active}
                      sizes="(min-width: 768px) 350px, 230px" loading="lazy"
                      className={`booking-shot ${i === active ? "is-active" : ""}`} />
                  ))}
                </div>
              </div>
              <span className="booking-disclaimer">{active < 7 ? "Telas reais · dados fictícios" : "Demonstração dos recursos"}</span>
            </div>
          </div>
          <div className="booking-fullscreen-bottom">
            <div className="booking-progress-label"><span>{step.short}</span><span><ArrowDown size={14} aria-hidden="true" /> {active === STEPS.length - 1 ? "Continue rolando" : "Role para continuar"}</span></div>
            <div className="booking-fullscreen-progress" aria-hidden="true">
              {STEPS.map((s, i) => <span key={s.image} className={i <= active ? "is-filled" : ""} />)}
            </div>
          </div>
        </div>

        {/* Sem JavaScript ou com movimento reduzido, todas as cenas permanecem acessíveis em rolagem normal. */}
        <ol className="booking-static-scenes">
          {STEPS.map((s, i) => <li key={s.image} style={{ "--scene-bg": THEMES[i].bg, "--scene-ink": THEMES[i].accent } as CSSProperties} className={i === STEPS.length - 1 ? "is-dark" : ""}>
            <div><span className="booking-demo-label">ETAPA {String(i + 1).padStart(2, "0")}</span><SceneText step={s} index={i} /></div>
            <div className="booking-static-screen"><Image src={imagePath(s)} width={780} height={1600} alt={s.alt} sizes="(min-width: 768px) 270px, 200px" loading="lazy" /><span className="booking-disclaimer">Demonstração do sistema</span></div>
          </li>)}
        </ol>
      </div>

      <div data-reveal className="booking-end mx-auto max-w-6xl">
        <div><p>UMA ROTINA MAIS SIMPLES</p><h3 className="font-display">Menos mensagens. Mais tempo para atender.</h3></div>
        <a href="#planos">Conhecer os planos <ArrowUpRight size={18} aria-hidden="true" /></a>
      </div>
    </section>
  );
}
