"use client";

import { motion } from "framer-motion";
import { CalendarCheck2, Link2, Store } from "lucide-react";
import { cn } from "@/lib/utils";

interface ThreeStepsSectionProps {
  className?: string;
}

const STEPS = [
  {
    icon: Store,
    badge: "Passo 1",
    title: "Cadastre sua barbearia",
    description: "Informe os dados do estabelecimento, cadastre os serviços e organize os horários da equipe.",
  },
  {
    icon: Link2,
    badge: "Passo 2",
    title: "Compartilhe seu link",
    description: "Divulgue o link de agendamento para que seus clientes consultem os serviços e horários disponíveis.",
  },
  {
    icon: CalendarCheck2,
    badge: "Passo 3",
    title: "Acompanhe os agendamentos",
    description: "Consulte a agenda por profissional e acompanhe as informações dos atendimentos no painel.",
  },
];

export default function ThreeStepsSection({ className }: ThreeStepsSectionProps) {
  return (
    <section id="como-funciona" className={cn("scroll-mt-24 py-16 md:py-20", className)}>
      <div className="container mx-auto px-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.5 }}
          className="mx-auto mb-10 max-w-2xl text-center"
        >
          <p className="text-sm font-medium text-primary">Comece de forma simples</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Como funciona a TymerBook</h2>
          <p className="mt-3 text-muted-foreground">Três etapas para colocar a rotina da sua barbearia em ordem.</p>
        </motion.div>

        <div className="grid gap-5 md:grid-cols-3">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <motion.article
                key={step.badge}
                initial={{ opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: index * 0.08 }}
                className="rounded-2xl border border-border/60 bg-card/70 p-6 shadow-lg shadow-black/10"
              >
                <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Icon className="h-7 w-7" aria-hidden />
                </div>
                <span className="inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                  {step.badge}
                </span>
                <h3 className="mt-3 text-xl font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.description}</p>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
