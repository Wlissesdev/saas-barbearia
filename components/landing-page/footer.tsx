import Link from "next/link";
import Logo from "@/components/logo";

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-border/60 bg-background/60 backdrop-blur">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-xl">
            <Link href="/" aria-label="TymerBook — página inicial" className="inline-flex items-center">
              <Logo variant="full" className="h-8 w-auto sm:h-9" />
            </Link>
            <p className="mt-4 max-w-prose text-sm leading-6 text-muted-foreground">
              A TymerBook reúne ferramentas de agendamento e gestão para ajudar barbearias a organizar clientes, equipe e rotina financeira.
            </p>
          </div>

          <nav aria-label="Links do rodapé" className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
            <Link className="text-muted-foreground transition-colors hover:text-foreground" href="#como-funciona">
              Como funciona
            </Link>
            <Link className="text-muted-foreground transition-colors hover:text-foreground" href="#beneficios">
              Recursos
            </Link>
            <Link className="text-muted-foreground transition-colors hover:text-foreground" href="#pricing">
              Planos
            </Link>
            <Link className="text-muted-foreground transition-colors hover:text-foreground" href="#faq">
              Perguntas frequentes
            </Link>
            <Link className="text-muted-foreground transition-colors hover:text-foreground" href="/login">
              Entrar
            </Link>
          </nav>
        </div>

        <div className="mt-9 border-t border-border/60 pt-6">
          <p className="text-xs text-muted-foreground">
            © {year} TymerBook. Todos os direitos reservados.
          </p>
        </div>
      </div>
    </footer>
  );
}
