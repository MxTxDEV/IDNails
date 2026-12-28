import { CheckCheck, MessageCircle, Bell, CalendarCheck2 } from "lucide-react";

/**
 * Prévia de automações existentes. Não são depoimentos ou mensagens enviadas a clientes.
 * Para incluir prova social futuramente, use somente conversas reais autorizadas e verificadas.
 */
const MESSAGES = [
  {
    title: "Pedido recebido",
    subtitle: "Assim que a cliente solicita um horário",
    icon: MessageCircle,
    time: "10:20",
    first: "Olá, Ana! 💅 Recebemos seu pedido na Studio Lua Unhas.",
    details: ["Esmaltação em Gel", "Terça, 05/01 · 14h15", "Profissional: Camila"],
    last: "Assim que a manicure confirmar, avisamos você por aqui.",
  },
  {
    title: "Horário confirmado",
    subtitle: "Quando a manicure confirma o agendamento",
    icon: CalendarCheck2,
    time: "10:25",
    first: "Olá, Ana! Seu horário foi confirmado. 💅",
    details: ["Esmaltação em Gel", "Terça, 05/01 · 14h15", "Profissional: Camila"],
    last: "Aguardamos você no salão!",
  },
  {
    title: "Lembrete antes do atendimento",
    subtitle: "No momento que você configurar",
    icon: Bell,
    time: "12:15",
    first: "Oi, Ana! Passando para lembrar do seu horário de hoje.",
    details: ["Esmaltação em Gel", "Hoje às 14h15", "Profissional: Camila"],
    last: "Confirme sua presença pelo link de confirmação. Nos vemos em breve!",
  },
] as const;

export function SocialProof() {
  return (
    <section id="mensagens" className="landing-whatsapp py-14 sm:py-24">
      <header data-reveal className="mx-auto max-w-6xl px-5 sm:px-8">
        <span className="booking-eyebrow"><span className="booking-eyebrow-dot" /> WHATSAPP CONECTADO</span>
        <h2 className="font-display text-3xl font-bold leading-tight sm:text-5xl mt-4">A cliente não fica sem resposta.</h2>
        <p className="mt-3 max-w-2xl leading-relaxed text-[var(--ic-muted)]">Veja modelos de mensagens do ID Nails para cada momento do agendamento. Você pode editar o texto e programar o envio no WhatsApp conectado.</p>
      </header>
      <ul className="mx-auto max-w-6xl px-5 sm:px-8 mt-8 grid gap-5 md:grid-cols-3 md:gap-6">
        {MESSAGES.map((m) => {
          const Icon = m.icon;
          return (
            <li key={m.title} data-reveal className="landing-message-card">
              <header>
                <span className="landing-message-icon"><Icon size={21} strokeWidth={1.7} aria-hidden="true" /></span>
                <div><h3 className="font-display">{m.title}</h3><small>{m.subtitle}</small></div>
              </header>
              <div className="landing-message-preview">
                <div className="landing-message-top"><MessageCircle size={18} aria-hidden="true" /><span>Studio Lua Unhas</span><small>Prévia</small></div>
                <div className="landing-message-bubble">
                  <p>{m.first}</p>
                  <div className="landing-message-details">{m.details.map(d => <p key={d}>{d}</p>)}</div>
                  <p>{m.last}</p>
                  <span className="landing-message-status">{m.time} <CheckCheck size={16} strokeWidth={2} aria-hidden="true" /></span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
