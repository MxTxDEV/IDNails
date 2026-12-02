import type { Metadata } from "next";
import { SimpleInfoPage } from "@/components/simple-info-page";

export const metadata: Metadata = { title: "Sobre | IDNails" };

export default function SobrePage() {
  return (
    <SimpleInfoPage title="Sobre o IDNails">
      <p>O IDNails é um sistema de gestão feito para esmalterias que querem sair do improviso: agendamentos, clientes, profissionais, financeiro, PDV e relatórios em um só lugar.</p>
      <p>Estamos construindo a página institucional completa — enquanto isso, fale com a gente pra conhecer a história e o time por trás do sistema.</p>
    </SimpleInfoPage>
  );
}
