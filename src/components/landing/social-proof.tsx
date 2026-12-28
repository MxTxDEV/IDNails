import Image from "next/image";

/**
 * PROVAS SOCIAIS — trocar pelos prints reais.
 * As três imagens abaixo são conversas criadas por nós, só para montar a página. Enquanto `real` for false, o
 * site mostra "Conversa ilustrativa" embaixo de cada uma. Para trocar: substitua o arquivo em
 * public/site/provas/ (com autorização da cliente), ajuste o `alt` e mude `real` para true.
 */
const PROOFS = [
  { image: "/site/provas/prova-1.webp", alt: "Conversa: a cliente conta que mandou o link no grupo e ninguém faltou", real: false },
  { image: "/site/provas/prova-2.webp", alt: "Conversa: a dona do studio conta que fechou o mês vendo quanto cada profissional fez", real: false },
  { image: "/site/provas/prova-3.webp", alt: "Conversa: a cliente conta que cadastrou tudo pelo celular e bloqueou a segunda de manhã", real: false },
];

export function SocialProof() {
  return (
    <section id="depoimentos" className="py-14 sm:py-24">
      <h2 data-reveal className="mx-auto max-w-6xl px-5 font-display text-3xl font-bold leading-tight sm:px-8 sm:text-5xl">O que muda no seu dia a dia</h2>
      <ul className="scroll-row mt-7 flex snap-x snap-mandatory gap-4 max-md:!mx-0 max-md:!px-5 md:mx-auto md:mt-10 md:grid md:max-w-6xl md:grid-cols-3 md:gap-6 md:px-8">
        {PROOFS.map((p) => (
          <li data-reveal key={p.image} className="w-[78%] max-w-[320px] snap-center md:w-auto md:max-w-none">
            <figure>
              <Image src={p.image} alt={p.alt} width={780} height={940} sizes="(min-width: 768px) 360px, 78vw" className="w-full rounded-2xl border border-[var(--ic-border)]" />
              {!p.real && <figcaption className="mt-2 text-xs text-[var(--ic-muted)]">Conversa ilustrativa</figcaption>}
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}
