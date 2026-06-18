"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/logo";
import { NAV } from "@/components/nav";

export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r bg-surface md:flex">
      <div className="flex h-16 items-center gap-2.5 border-b px-5">
        <Logo className="h-9 w-9" />
        <div className="leading-tight">
          <p className="text-sm font-bold tracking-tight">AdPilot</p>
          <p className="text-[11px] text-muted">Meta Ads en piloto automático</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 p-3">
        {NAV.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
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
      <div className="border-t p-3">
        <div className="rounded-xl border border-primary-soft bg-primary-soft/50 p-3 text-xs text-muted">
          <p className="font-semibold text-primary">Conectado a Meta</p>
          <p className="mt-1">Tus campañas reales, en piloto automático.</p>
        </div>
      </div>
    </aside>
  );
}
