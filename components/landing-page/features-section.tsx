"use client";

import { motion } from "framer-motion";
import { SectionLayout } from "@/components/ui/section-layout";
import {
  CalendarDays,
  Users2,
  Briefcase,
  BarChart3,
  MessageCircle,
  Clock3,
} from "lucide-react";

const FEATURES = [
  {
    icon: CalendarDays,
    title: "Agenda por profissional",
    description: "Organize os agendamentos da equipe e configure horários, intervalos e bloqueios.",
  },
  {
    icon: Users2,
    title: "Cadastro e histórico de clientes",
    description: "Mantenha dados de contato, preferências e informações dos atendimentos em um só lugar.",
  },
  {
    icon: Briefcase,
    title: "Serviços e duração",
    description: "Cadastre os serviços oferecidos e informe a duração de cada atendimento.",
  },
  {
    icon: BarChart3,
    title: "Informações financeiras",
    description: "Acompanhe registros e visualize informações por período, serviço e profissional.",
  },
  {
    icon: MessageCircle,
    title: "Integração com WhatsApp",
    description: "Quando configurada, a integração pode enviar mensagens de confirmação e lembretes.",
  },
  {
    icon: Clock3,
    title: "Regras de disponibilidade",
    description: "Configure a disponibilidade da equipe e os intervalos considerados na geração de horários.",
  },
];

export default function FeaturesSection() {
  return (
    <SectionLayout>
      <div className="mx-auto mb-10 max-w-3xl text-center">
        <p className="text-sm font-medium text-primary">Recursos da plataforma</p>
        <h2 className="mt-2 text-3xl font-bold md:text-4xl">Ferramentas para administrar sua barbearia</h2>
        <p className="mt-3 text-muted-foreground">
          Conheça os principais recursos disponíveis na TymerBook.
        </p>
      </div>

      <motion.div
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, amount: 0.2 }}
        variants={{
          hidden: { opacity: 0 },
          show: { opacity: 1, transition: { staggerChildren: 0.08 } },
        }}
        className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
      >
        {FEATURES.map((feature) => {
          const Icon = feature.icon;
          return (
            <motion.article
              key={feature.title}
              variants={{
                hidden: { opacity: 0, y: 16 },
                show: { opacity: 1, y: 0 },
              }}
              className="rounded-2xl border border-border/60 bg-card p-6 shadow-sm transition-colors hover:border-primary/50"
            >
              <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Icon className="h-6 w-6" aria-hidden />
              </div>
              <h3 className="text-lg font-semibold">{feature.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{feature.description}</p>
            </motion.article>
          );
        })}
      </motion.div>
    </SectionLayout>
  );
}
