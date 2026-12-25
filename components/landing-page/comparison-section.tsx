"use client";

import { SectionLayout } from "@/components/ui/section-layout";
import { CalendarCheck2, ChartBar, UsersRound } from "lucide-react";

const AREAS = [
  {
    icon: CalendarCheck2,
    title: "Agendamentos",
    description: "Consulte horários e acompanhe a agenda por profissional.",
  },
  {
    icon: UsersRound,
    title: "Clientes",
    description: "Centralize cadastros e informações importantes dos atendimentos.",
  },
  {
    icon: ChartBar,
    title: "Gestão",
    description: "Acompanhe dados da operação e informações financeiras do estabelecimento.",
  },
];

export default function ComparisonSection() {
  return (
    <SectionLayout>
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-sm font-medium text-primary">Tudo conectado à sua operação</p>
        <h2 className="mt-2 text-3xl font-bold md:text-4xl">
          As informações da barbearia em um só lugar.
        </h2>
        <p className="mt-3 text-muted-foreground">
          Tenha uma visão organizada dos principais processos do estabelecimento, da agenda ao acompanhamento da operação.
        </p>
      </div>

      <div className="mt-9 grid gap-5 md:grid-cols-3">
        {AREAS.map((area) => {
          const Icon = area.icon;
          return (
            <article key={area.title} className="rounded-2xl border border-border/60 bg-card p-6">
              <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Icon className="h-6 w-6" aria-hidden />
              </div>
              <h3 className="text-lg font-semibold">{area.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{area.description}</p>
            </article>
          );
        })}
      </div>
    </SectionLayout>
  );
}
