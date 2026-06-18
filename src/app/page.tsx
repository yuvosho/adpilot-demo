import Link from "next/link";
import { Logo } from "@/components/logo";
import { ArrowRight } from "lucide-react";

// DEMO: landing simple de entrada al panel (no hacemos redirect para que el export estático
// de GitHub Pages funcione sin servidor).
export default function Home() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 text-center">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-[-10rem] mx-auto h-[24rem] max-w-2xl rounded-full opacity-60 blur-3xl"
        style={{
          background:
            "radial-gradient(closest-side, rgba(79,147,255,0.4), rgba(37,99,235,0.12), transparent)",
        }}
      />
      <div className="relative flex flex-col items-center">
        <Logo className="h-14 w-14" />
        <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">AdPilot</h1>
        <p className="mt-3 max-w-md text-balance text-muted">
          Automatización de Meta Ads en piloto automático: subí creativos, escribí copies con IA y
          dejá que las reglas optimicen el rendimiento solas.
        </p>
        <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-medium text-primary">
          ✨ Demo con datos de ejemplo — explorá libremente
        </span>
        <Link
          href="/dashboard"
          className="brand-gradient mt-8 inline-flex h-12 items-center gap-2 rounded-xl px-7 text-sm font-semibold text-white shadow-soft transition hover:brightness-105"
        >
          Entrar a la demo <ArrowRight className="h-4 w-4" />
        </Link>
        <p className="mt-6 text-xs text-muted-soft">
          Datos 100% inventados. No se conecta a ninguna cuenta real ni guarda nada.
        </p>
      </div>
    </div>
  );
}
