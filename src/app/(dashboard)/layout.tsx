import { Sidebar } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { DemoRuntime } from "@/components/demo-runtime";
import { AccountGate } from "@/components/account-gate";

// DEMO: sin login real. Usamos un usuario ficticio fijo.
const DEMO_USER = { name: "Lola", email: "lola@tienda-demo.com", image: null };

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <DemoRuntime>
      <div className="flex min-h-full flex-1">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar user={DEMO_USER} />
          <main className="flex-1 p-4 md:p-8">
            <AccountGate>{children}</AccountGate>
          </main>
        </div>
      </div>
    </DemoRuntime>
  );
}
