import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Gabarito } from "next/font/google";
import { Check, ChevronDown } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { BuyBar } from "@/components/landing/buy-bar";
import { Phone, ScreenRack } from "@/components/landing/screen-rack";
import { SocialProof } from "@/components/landing/social-proof";
import { BookingJourney } from "@/components/landing/booking-journey";
import { CountUp, CurrencyText, LandingMotion } from "@/components/landing/landing-motion";
import { PLANS, whatsappLink } from "@/lib/plans";

const gabarito = Gabarito({ subsets: ["latin"], variable: "--font-gabarito", display: "swap" });

const TITLE = "IDNails: agenda, WhatsApp e financeiro para manicures";
const DESCRIPTION = "A cliente marca pelo seu link, o WhatsApp lembra do horário e o dinheiro do dia aparece somado no celular. A partir de R$ 29,90 por mês no plano anual.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    locale: "pt_BR",
    images: [{ url: "/site/tela-desktop.webp", width: 2560, height: 1520, alt: "Agenda do IDNails" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/site/tela-desktop.webp"] },
};

const DAY = [
  { time: "8:00", text: "Os lembretes de hoje saem pelo WhatsApp, cada um com o link para a cliente confirmar." },
  { time: "10:20", text: "Você está no meio de um alongamento. Uma cliente abre o seu link e marca sexta, às 15h." },
  { time: "12:00", text: "Seu almoço está fechado na agenda. Ninguém marca nele." },
  { time: "16:30", text: "Terminou o atendimento. Você toca em “Concluir e receber” e escolhe Pix." },
  { time: "19:00", text: "O total do dia já está somado, separado por profissional." },
];

const INCLUDED = [
  "Agenda por dia, semana e mês",
  "Link para a cliente marcar sozinha",
  "Lembretes e confirmação pelo WhatsApp",
  "Clientes recorrentes e lista de espera",
  "Financeiro, metas e relatórios",
  "PDV e estoque de produtos",
  "Uma agenda para cada profissional",
];

const FAQ = [
  { q: "Funciona no celular?", a: "Sim. Foi feito para usar no celular durante o expediente, e abre igual no computador ou no tablet. Não precisa baixar nada: é só entrar pelo navegador." },
  { q: "Trabalho sozinha. Serve para mim?", a: "Serve. Você usa a agenda, o link e o financeiro só com o seu nome. Quando entrar mais alguém, é só cadastrar a profissional, e cada uma vê a própria agenda." },
  { q: "A cliente precisa baixar aplicativo?", a: "Não. Ela abre o seu link, entra com o WhatsApp dela e escolhe o horário." },
  { q: "Como funciona o WhatsApp?", a: "Você conecta o seu número lendo um QR code, como no WhatsApp Web. As mensagens saem dele, e o texto você edita." },
  { q: "Já tenho minhas clientes anotadas. Perco tudo?", a: "Não. Dá para importar uma lista de clientes de uma planilha ou cadastrar aos poucos." },
  { q: "Qual a diferença entre os planos?", a: "Só a forma de pagar. O mensal é R$ 39,90 todo mês. O anual sai a R$ 29,90 por mês, pago uma vez: R$ 358,80, no Pix ou no cartão." },
  { q: "O que acontece depois que eu pago?", a: "Sua conta é criada na hora. Você escolhe a senha, entra, cadastra seus serviços e já pode mandar o link para as clientes." },
];

const wrap = "mx-auto max-w-6xl px-5 sm:px-8";
const h2 = "font-display text-3xl font-bold leading-tight sm:text-5xl";

export default function LandingPage() {
  return (
    <div className={`${gabarito.variable} ic-landing overflow-x-clip [--font-display:var(--font-gabarito)]`}>
      <header className={`${wrap} flex h-16 items-center justify-between`}>
        <BrandLogo height={36} />
        <nav aria-label="Principal" className="flex items-center text-sm font-semibold">
          <a href="#como-agendar" className="hidden h-11 items-center px-4 sm:flex">Como funciona</a>
          <a href="#planos" className="hidden h-11 items-center px-4 sm:flex">
            Planos
          </a>
          <Link href="/login" className="flex h-11 items-center px-2 text-[var(--ic-red)]">
            Entrar
          </Link>
        </nav>
      </header>

      <LandingMotion />
      <main>
        <section data-has-buy className={`${wrap} grid items-center gap-10 pb-14 pt-5 md:grid-cols-[1.15fr_1fr] md:gap-8 md:pb-20 md:pt-10`}>
          <div data-reveal>
            <p className="text-sm font-semibold text-[var(--ic-red)] sm:text-base">Sistema para manicures e studios de unhas</p>
            <h1 className="mt-3 font-display text-[2.7rem] font-extrabold leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
              <span className="block">Você faz a unha.</span> A agenda se marca sozinha.
            </h1>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-[var(--ic-muted)]">
              A cliente marca pelo seu link, o WhatsApp lembra do horário e o dinheiro do dia aparece somado no seu celular.
            </p>
            <div className="mt-6 flex flex-col gap-2.5 sm:max-w-md">
              <a
                href={PLANS.anual.checkoutHref}
                className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-[var(--ic-red)] px-5 font-semibold text-white transition-colors hover:bg-[var(--ic-red-dark)]"
              >
                Assinar o anual <span className="font-display text-lg font-bold">R$ <CountUp value={PLANS.anual.monthly} />/mês</span>
              </a>
              <a
                href={PLANS.mensal.checkoutHref}
                className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-[var(--ic-border-strong)] bg-white px-5 font-semibold transition-colors hover:bg-[var(--ic-card-hover)]"
              >
                Assinar o mensal <span className="font-display text-lg font-bold">R$ <CountUp value={PLANS.mensal.monthly} />/mês</span>
              </a>
              <p className="text-sm text-[var(--ic-muted)]"><CurrencyText value={`No anual você paga uma vez: R$ ${(PLANS.anual.chargeCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`} /></p>
            </div>
          </div>

          {/* Mão no celular: a agenda aberta e a confirmação chegando */}
          <div data-reveal className="relative mx-auto h-[430px] w-full max-w-[340px] overflow-hidden md:h-auto md:overflow-visible">
            <Phone polish="#b3164a" className="mx-auto w-[262px] md:w-[290px]">
              <Image src="/site/tela-agenda.webp" alt="Agenda do dia no IDNails aberta no celular" width={780} height={1600} priority sizes="290px" className="h-full w-full" />
            </Phone>
            <p className="absolute left-0 top-[270px] rounded-2xl rounded-bl-sm bg-[#d9fdd3] px-4 py-2.5 text-[15px] font-medium text-[#111b21] shadow-[0_10px_30px_rgba(93,28,68,0.22)] md:-left-6 md:top-[330px]">
              Confirmado! Até amanhã 😍
            </p>
          </div>
        </section>

        <BookingJourney />

        <section id="telas" className="bg-white py-14 sm:py-24">
          <div className={wrap}>
            <h2 data-reveal className={`${h2} mb-6 md:mb-10`}>Escolha uma cor e veja por dentro</h2>
            <div data-reveal><ScreenRack /></div>
          </div>
        </section>

        <section className={`${wrap} grid gap-8 py-14 sm:py-24 md:grid-cols-[1fr_1.1fr] md:gap-16`}>
          <div>
            <h2 data-reveal className={h2}>Uma segunda-feira com o IDNails</h2>
            <Image data-reveal src="/site/tela-desktop.webp" alt="A mesma agenda aberta no computador, com uma coluna para cada profissional" width={2560} height={1520} sizes="(min-width: 768px) 520px, 100vw" className="mt-8 hidden rounded-2xl border border-[var(--ic-border)] md:block" />
            <p className="mt-3 hidden text-sm text-[var(--ic-muted)] md:block">No computador, cada profissional tem a própria coluna.</p>
          </div>
          <ol>
            {DAY.map((step) => (
              <li data-reveal key={step.time} className="grid grid-cols-[4rem_1fr] gap-3 border-t border-[var(--ic-border)] py-4 first:border-t-0 first:pt-0 sm:grid-cols-[5.5rem_1fr] sm:py-6 sm:first:pt-1">
                <span className="font-display text-xl font-bold tabular-nums text-[var(--ic-red)] sm:text-2xl">{step.time}</span>
                <p className="text-base leading-relaxed sm:text-lg">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <SocialProof />

        <section id="planos" data-has-buy className="scroll-mt-4 bg-[#4a1435] py-14 text-white sm:py-24">
          <div className={wrap}>
            <h2 data-reveal className={h2}>Os dois planos têm tudo. Muda só como você paga.</h2>
            <div className="mt-8 grid gap-4 md:mt-12 md:grid-cols-2 md:gap-6">
              <PlanCard plan={PLANS.anual} featured />
              <PlanCard plan={PLANS.mensal} />
            </div>
            <ul className="mt-8 grid gap-x-8 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {INCLUDED.map((item) => (
                <li data-reveal key={item} className="flex gap-2.5 text-[15px]">
                  <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#f3a7c4]" strokeWidth={2.5} aria-hidden /> {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="duvidas" className="mx-auto max-w-3xl px-5 py-14 sm:px-8 sm:py-24">
          <h2 data-reveal className={h2}>Dúvidas antes de assinar</h2>
          <div className="mt-6 border-t border-[var(--ic-border)]">
            {FAQ.map((item) => (
              <details data-reveal key={item.q} className="group border-b border-[var(--ic-border)]">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-base font-semibold sm:text-lg [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <ChevronDown className="h-5 w-5 shrink-0 text-[var(--ic-red)] transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <p className="pb-5 pr-8 leading-relaxed text-[var(--ic-muted)]">{item.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-6 text-[var(--ic-muted)]">
            Ficou outra dúvida?{" "}
            <a href={whatsappLink("Olá! Vi o site do IDNails e tenho uma dúvida antes de assinar.")} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--ic-red)] underline underline-offset-4">
              Pergunte no WhatsApp
            </a>
          </p>
        </section>
      </main>

      <footer className="border-t border-[var(--ic-border)] bg-white pb-28 pt-8 md:pb-10">
        <div className={`${wrap} flex flex-col gap-5 md:flex-row md:items-center md:justify-between`}>
          <BrandLogo height={32} />
          <nav aria-label="Rodapé" className="-mx-2 flex flex-wrap text-sm text-[var(--ic-muted)]">
            {[
              ["Sou cliente, quero marcar horário", "/agendar"],
              ["Entrar no sistema", "/login"],
              ["Sobre", "/sobre"],
              ["Termos de uso", "/termos"],
              ["Privacidade", "/privacidade"],
            ].map(([label, href]) => (
              <Link key={href} href={href} className="flex min-h-11 items-center px-2 hover:text-[var(--ic-white)]">
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>

      <BuyBar />
    </div>
  );
}

function PlanCard({ plan, featured = false }: { plan: (typeof PLANS)[keyof typeof PLANS]; featured?: boolean }) {
  return (
    <div data-reveal className={`flex flex-col rounded-3xl p-6 sm:p-8 ${featured ? "bg-white text-[var(--ic-white)]" : "ring-1 ring-inset ring-white/30"}`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-xl font-bold">{plan.name}</h3>
        {plan.saving && <span className="rounded-full bg-[#fde3ec] px-3 py-1 text-[13px] font-semibold text-[var(--ic-red-dark)]"><CurrencyText value={plan.saving} /></span>}
      </div>
      <p className="mt-4 flex items-baseline gap-1.5 font-display">
        <span className="text-xl font-bold">R$</span>
        <span className="text-6xl font-extrabold tracking-tight sm:text-7xl"><CountUp value={plan.monthly} /></span>
        <span className="text-lg font-semibold">/mês</span>
      </p>
      <p className={`mt-1.5 text-[15px] ${featured ? "text-[var(--ic-muted)]" : "text-white/80"}`}><CurrencyText value={plan.billing} /></p>
      <a
        href={plan.checkoutHref}
        className={`mt-6 flex h-14 items-center justify-center rounded-2xl text-lg font-semibold transition-colors ${
          featured ? "bg-[var(--ic-red)] text-white hover:bg-[var(--ic-red-dark)]" : "bg-white/15 hover:bg-white/25"
        }`}
      >
        Assinar o plano {plan.name.toLowerCase()}
      </a>
    </div>
  );
}
