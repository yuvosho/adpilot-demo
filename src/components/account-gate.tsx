"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Loader2, Plug, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";

// Páginas que se pueden ver aunque todavía no haya cuentas de Meta conectadas.
const ALLOW_WITHOUT_ACCOUNTS = ["/accounts", "/settings"];

/**
 * Portón de datos: mientras carga muestra un spinner; si el usuario todavía no
 * conectó ninguna cuenta de Meta, lo invita a hacerlo en lugar de mostrar páginas
 * vacías (o que dependen de una cuenta activa).
 */
export function AccountGate({ children }: { children: React.ReactNode }) {
  const loaded = useStore((s) => s.loaded);
  const accounts = useStore((s) => s.accounts);
  const pathname = usePathname();

  if (!loaded) {
    return (
      <div className="flex items-center justify-center py-24 text-muted">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (accounts.length === 0 && !ALLOW_WITHOUT_ACCOUNTS.includes(pathname)) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <div className="brand-gradient mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-soft">
          <Sparkles className="h-7 w-7" />
        </div>
        <h2 className="mt-5 text-xl font-bold tracking-tight">Conectá tu cuenta de Meta</h2>
        <p className="mt-2 text-sm text-muted">
          Para empezar a gestionar tus campañas, conectá tu cuenta de Meta Ads. Vamos a traer tus
          cuentas publicitarias reales automáticamente.
        </p>
        <Link
          href="/accounts"
          className="brand-gradient mt-6 inline-flex h-11 items-center gap-2 rounded-xl px-6 text-sm font-medium text-white shadow-soft transition hover:brightness-105"
        >
          <Plug className="h-4 w-4" /> Ir a conectar Meta
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
