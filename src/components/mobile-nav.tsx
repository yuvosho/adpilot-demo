"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/logo";
import { NAV } from "@/components/nav";

/** Navegación de celular: botón hamburguesa + drawer deslizable. Solo en mobile. */
export function MobileNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // (Cada link cierra el drawer en su onClick; no hace falta un efecto por ruta.)

  // Bloquear el scroll del fondo mientras el drawer está abierto.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border bg-surface hover:bg-slate-50 md:hidden"
        aria-label="Abrir menú"
      >
        <Menu className="h-5 w-5" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <aside className="absolute left-0 top-0 flex h-full w-72 max-w-[82%] flex-col border-r bg-surface shadow-xl">
            <div className="flex h-16 items-center justify-between border-b px-4">
              <div className="flex items-center gap-2.5">
                <Logo className="h-9 w-9" />
                <div className="leading-tight">
                  <p className="text-sm font-bold tracking-tight">AdPilot</p>
                  <p className="text-[11px] text-muted">Meta Ads en piloto automático</p>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-slate-100"
                aria-label="Cerrar menú"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {NAV.map((item) => {
                const active = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-all",
                      active
                        ? "brand-gradient text-white shadow-soft"
                        : "text-muted hover:bg-slate-100 hover:text-foreground",
                    )}
                  >
                    <Icon className={cn("h-4 w-4", active && "text-white")} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}
    </>
  );
}
