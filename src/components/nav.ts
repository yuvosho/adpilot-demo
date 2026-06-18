import {
  LayoutDashboard,
  Plug,
  Package,
  UploadCloud,
  Megaphone,
  GalleryVerticalEnd,
  Workflow,
  BarChart3,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Navegación compartida entre el sidebar (desktop) y el drawer (mobile). */
export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Resumen", icon: LayoutDashboard },
  { href: "/accounts", label: "Cuentas", icon: Plug },
  { href: "/products", label: "Productos", icon: Package },
  { href: "/upload", label: "Subir y crear", icon: UploadCloud },
  { href: "/campaigns", label: "Campañas", icon: Megaphone },
  { href: "/ads", label: "Anuncios", icon: GalleryVerticalEnd },
  { href: "/rules", label: "Automatización", icon: Workflow },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/settings", label: "Plan y ajustes", icon: Settings },
];
