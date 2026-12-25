"use client";

import { SectionLayout } from "@/components/ui/section-layout";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const FAQ_ITEMS = [
  {
    question: "O cliente precisa instalar um aplicativo para agendar?",
    answer:
      "Não. O cliente pode acessar o link de agendamento compartilhado pela barbearia diretamente pelo navegador, escolher o serviço e consultar os horários disponíveis.",
  },
  {
    question: "Posso organizar a agenda de mais de um profissional?",
    answer:
      "Sim. A quantidade de profissionais depende do plano: o Básico permite 1 profissional, o Premium até 3 e o Ultra não estabelece limite de profissionais.",
  },
  {
    question: "A TymerBook funciona no celular?",
    answer:
      "A plataforma é acessada pelo navegador. Antes de contratar, confira a navegação no dispositivo que você pretende usar no dia a dia.",
  },
  {
    question: "Como funciona a integração com WhatsApp?",
    answer:
      "A integração depende da configuração da conexão com a Evolution API. Depois de conectada, a plataforma pode utilizar os fluxos habilitados de confirmação e lembretes de agendamento.",
  },
  {
    question: "Quais informações consigo acompanhar?",
    answer:
      "A plataforma reúne dados de agenda, serviços, profissionais, clientes e registros financeiros. Os detalhes disponíveis podem variar conforme o plano e a configuração da conta.",
  },
  {
    question: "Como escolho o plano?",
    answer:
      "Compare os limites e recursos apresentados na seção de planos. Considere principalmente quantos profissionais precisam acessar a agenda da sua barbearia.",
  },
];

export default function FaqSection() {
  return (
    <SectionLayout>
      <div id="faq" className="scroll-mt-24">
        <div className="grid gap-6 md:grid-cols-2 md:items-start">
          <h2 className="text-3xl font-bold md:text-4xl">Perguntas frequentes</h2>
          <p className="text-muted-foreground">
            Veja como a plataforma funciona e confira os recursos antes de escolher um plano.
          </p>
        </div>

        <div className="mt-8 rounded-2xl border border-border/60 bg-card p-2 sm:p-4">
          <Accordion type="single" collapsible className="w-full">
            {FAQ_ITEMS.map((item, index) => (
              <AccordionItem key={item.question} value={`item-${index}`}>
                <AccordionTrigger className="px-2 text-left">
                  <div className="flex items-center gap-3">
                    <span className="inline-grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="text-base font-medium">{item.question}</span>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-2">
                  <p className="text-sm leading-6 text-muted-foreground">{item.answer}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </SectionLayout>
  );
}
