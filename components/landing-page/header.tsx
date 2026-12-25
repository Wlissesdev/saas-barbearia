"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import Logo from "@/components/logo";
import { cn } from "@/lib/utils";

interface HeaderProps {
  className?: string;
}

const NAV_ITEMS = [
  { label: "Como funciona", href: "#como-funciona" },
  { label: "Recursos", href: "#beneficios" },
  { label: "Planos", href: "#pricing" },
  { label: "Dúvidas", href: "#faq" },
];

export default function Header({ className }: HeaderProps) {
  const [open, setOpen] = useState(false);

  return (
    <header
      className={cn(
        "fixed left-0 right-0 top-0 z-50 border-b border-border/40",
        "bg-background/90 backdrop-blur-md",
        className
      )}
    >
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        <Link href="/" aria-label="TymerBook — página inicial" className="flex items-center">
          <Logo variant="full" className="w-36 sm:w-40" />
        </Link>

        <nav aria-label="Navegação principal" className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
          {NAV_ITEMS.map((item) => (
            <a key={item.href} href={item.href} className="transition-colors hover:text-foreground">
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 sm:flex">
          <a href="#pricing">
            <Button variant="secondary" className="rounded-full">Ver planos</Button>
          </a>
          <Link href="/login">
            <Button className="rounded-full">Entrar</Button>
          </Link>
        </div>

        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border/50 md:hidden"
          onClick={() => setOpen((value) => !value)}
          aria-label={open ? "Fechar menu" : "Abrir menu"}
          aria-expanded={open}
          aria-controls="mobile-nav"
        >
          <span aria-hidden="true" className="text-xl leading-none">{open ? "×" : "☰"}</span>
        </button>
      </div>

      {open && (
        <nav
          id="mobile-nav"
          aria-label="Navegação móvel"
          className="border-t border-border/40 bg-background/95 px-4 py-4 backdrop-blur-md md:hidden"
        >
          <div className="container mx-auto flex flex-col gap-4 text-sm">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="text-muted-foreground transition-colors hover:text-foreground"
              >
                {item.label}
              </a>
            ))}
            <Link href="/login" onClick={() => setOpen(false)}>
              <Button className="w-full rounded-full">Entrar</Button>
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
