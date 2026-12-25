"use client";

import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CalendarDays, CheckCircle2, Clock3, UsersRound } from "lucide-react";

interface HeroSectionProps {
  className?: string;
}

const PREVIEW_ROWS = [
  { time: "09:00", service: "Corte tradicional", status: "Confirmado" },
  { time: "10:30", service: "Barba", status: "Agendado" },
  { time: "11:00", service: "Corte + barba", status: "Agendado" },
];

export default function HeroSection({ className }: HeroSectionProps) {
  return (
    <section
      id="sobre"
      className={cn("relative overflow-hidden scroll-mt-24 pb-16 pt-32 md:pb-24 md:pt-40", className)}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 flex items-start justify-center">
        <div className="mt-20 h-[520px] w-[520px] rounded-full bg-primary/20 blur-[130px] md:h-[760px] md:w-[760px]" />
      </div>

      <div className="container mx-auto grid items-center gap-12 px-4 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="mx-auto max-w-2xl text-center lg:mx-0 lg:text-left">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-4 py-2 text-xs font-medium text-primary"
          >
            <CalendarDays className="h-4 w-4" aria-hidden />
            Gestão e agendamento para barbearias
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
            className="font-lufga text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl md:text-6xl"
          >
            Sua barbearia mais organizada, do agendamento à gestão.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            className="mx-auto mt-5 max-w-xl text-base text-muted-foreground sm:text-lg lg:mx-0"
          >
            Reúna agenda, equipe, clientes e informações financeiras em uma plataforma feita para simplificar a rotina do seu negócio.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.16 }}
            className="mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start"
          >
            <a href="#pricing">
              <Button size="lg" className="w-full rounded-full sm:w-auto">Conhecer planos</Button>
            </a>
            <a href="#beneficios">
              <Button size="lg" variant="outline" className="w-full rounded-full sm:w-auto">Ver funcionalidades</Button>
            </a>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.12 }}
          className="mx-auto w-full max-w-xl"
        >
          <div className="rounded-3xl border border-border/70 bg-card/80 p-4 shadow-2xl shadow-black/30 backdrop-blur sm:p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary">Prévia ilustrativa</p>
                <h2 className="mt-1 text-xl font-semibold">Agenda da equipe</h2>
              </div>
              <div className="rounded-xl bg-primary/10 p-3 text-primary">
                <CalendarDays className="h-6 w-6" aria-hidden />
              </div>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-border/60 bg-background/70 p-4">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Clock3 className="h-4 w-4" aria-hidden />
                  <span className="text-xs">Horários</span>
                </div>
                <p className="mt-2 text-lg font-semibold">Organizados</p>
              </div>
              <div className="rounded-2xl border border-border/60 bg-background/70 p-4">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <UsersRound className="h-4 w-4" aria-hidden />
                  <span className="text-xs">Equipe</span>
                </div>
                <p className="mt-2 text-lg font-semibold">Por profissional</p>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border/60">
              <div className="flex items-center justify-between bg-background/80 px-4 py-3">
                <span className="text-sm font-semibold">Exemplo de agenda</span>
                <span className="text-xs text-muted-foreground">Dados fictícios</span>
              </div>
              <div className="divide-y divide-border/60">
                {PREVIEW_ROWS.map((row) => (
                  <div key={row.time} className="flex items-center gap-3 px-4 py-3">
                    <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{row.time}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{row.service}</p>
                      <p className="text-xs text-muted-foreground">Cliente exemplo</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-[11px] text-primary">
                      <CheckCircle2 className="h-3 w-3" aria-hidden />
                      {row.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
