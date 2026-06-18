import { cn } from "@/lib/utils";

/**
 * Logo de AdPilot: un avión de papel / cursor de piloto (origami) sobre un
 * cuadrado redondeado con degradé azul. El "piloto automático" que dirige los ads.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={cn("h-9 w-9", className)}
      role="img"
      aria-label="AdPilot"
    >
      <defs>
        <linearGradient id="adpilot-grad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4f93ff" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
      </defs>

      {/* Badge */}
      <rect x="1" y="1" width="38" height="38" rx="11.5" fill="url(#adpilot-grad)" />

      {/* Avión de papel — cara derecha (blanco pleno) */}
      <path d="M20 8.5 L29 31 L20 26.2 Z" fill="#ffffff" />
      {/* Avión de papel — cara izquierda (blanco translúcido, da volumen) */}
      <path d="M20 8.5 L20 26.2 L11 31 Z" fill="#ffffff" fillOpacity="0.72" />
    </svg>
  );
}
