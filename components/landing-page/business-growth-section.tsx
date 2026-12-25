"use client";

import SectionLayout from "@/components/ui/section-layout";
import { CalendarDays, MessageCircle, UsersRound, Wallet } from "lucide-react";
import { motion } from "framer-motion";

const BENEFITS = [
  {
    icon: CalendarDays,
    title: "Agenda por profissional",
    description: "Visualize os horários da equipe, organize intervalos e gerencie bloqueios na agenda.",
  },
  {
    icon: UsersRound,
    title: "Informações dos clientes",
    description: "Consulte cadastros e histórico de atendimentos para acompanhar o relacionamento com cada cliente.",
  },
  {
    icon: Wallet,
    title: "Acompanhamento financeiro",
    description: "Organize registros e acompanhe os resultados do estabelecimento por período e serviço.",
  },
  {
    icon: MessageCircle,
    title: "Comunicação pelo WhatsApp",
    description: "Com a integração configurada, utilize os fluxos disponíveis de confirmação e lembretes de agendamento.",
  },
];

export default function BusinessGrowthSection() {
  return (
    <SectionLayout className="relative">
      <div id="beneficios" className="scroll-mt-24">
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <p className="text-sm font-medium text-primary">Organização no dia a dia</p>
          <motion.h2
            className="mt-2 font-lufga text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl md:text-5xl"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.45 }}
          >
            Tenha mais clareza sobre a rotina da sua barbearia.
          </motion.h2>
          <p className="mx-auto mt-4 max-w-2xl text-muted-foreground">
            A TymerBook reúne ferramentas para organizar agendamentos, clientes, equipe e informações financeiras sem depender de planilhas espalhadas.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {BENEFITS.map((benefit, index) => {
            const Icon = benefit.icon;
            return (
              <motion.article
                key={benefit.title}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.4, delay: index * 0.06 }}
                className="flex gap-4 rounded-2xl border border-border/60 bg-card/70 p-5 sm:p-6"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                  <Icon className="h-6 w-6" aria-hidden />
                </div>
                <div>
                  <h3 className="text-lg font-semibold">{benefit.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{benefit.description}</p>
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </SectionLayout>
  );
}
