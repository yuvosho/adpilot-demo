import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata = {
  title: "Política de Privacidad — AdPilot",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-12">
      <Link href="/" className="flex items-center gap-2.5">
        <Logo className="h-9 w-9" />
        <span className="text-lg font-bold tracking-tight">AdPilot</span>
      </Link>

      <h1 className="mt-8 text-3xl font-bold tracking-tight">Política de Privacidad</h1>
      <p className="mt-2 text-sm text-muted">Última actualización: junio de 2026</p>

      <div className="prose mt-8 space-y-6 text-sm leading-relaxed text-foreground">
        <section>
          <h2 className="text-lg font-semibold">1. Qué es AdPilot</h2>
          <p className="mt-2 text-muted">
            AdPilot es una herramienta para automatizar campañas de Meta Ads (Facebook e
            Instagram): permite subir videos desde Google Drive, crear anuncios con textos
            dinámicos y aplicar reglas que pausan o escalan anuncios según su rendimiento.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold">2. Qué datos recopilamos</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
            <li>
              <strong>Cuenta de Google:</strong> tu nombre, email y foto de perfil, para
              identificarte al iniciar sesión.
            </li>
            <li>
              <strong>Google Drive (solo lectura):</strong> la lista de tus videos, para que puedas
              elegirlos y crear anuncios. No modificamos ni borramos archivos.
            </li>
            <li>
              <strong>Meta Ads:</strong> tus cuentas publicitarias, campañas, anuncios y métricas
              (gasto, ROAS, CPA, CTR), para mostrarte el rendimiento y aplicar tus reglas.
            </li>
            <li>
              <strong>Tokens de acceso:</strong> los tokens de Google y Meta se guardan{" "}
              <strong>cifrados</strong> y nunca se exponen al navegador ni a terceros.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-semibold">3. Cómo usamos los datos</h2>
          <p className="mt-2 text-muted">
            Usamos tus datos exclusivamente para prestarte el servicio: crear y gestionar tus
            anuncios, mostrarte analíticas y ejecutar las automatizaciones que vos configurás. No
            vendemos ni compartimos tus datos con terceros para fines publicitarios propios.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold">4. Terceros</h2>
          <p className="mt-2 text-muted">
            Para funcionar, AdPilot se integra con <strong>Meta (Graph/Marketing API)</strong> y{" "}
            <strong>Google (Drive API)</strong>. El uso de esos datos se rige también por las
            políticas de privacidad de Meta y Google. La información se almacena en nuestra base de
            datos alojada en la nube.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold">5. Conservación y eliminación</h2>
          <p className="mt-2 text-muted">
            Conservamos tus datos mientras tengas una cuenta activa. Podés desconectar tus cuentas
            de Google o Meta en cualquier momento, o pedir la eliminación total de tus datos
            escribiéndonos. Al desconectar una cuenta, eliminamos los tokens asociados.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold">6. Seguridad</h2>
          <p className="mt-2 text-muted">
            Los tokens de acceso se cifran en reposo (AES-256-GCM) y cada usuario solo puede acceder
            a sus propios datos. Las conexiones se realizan sobre HTTPS.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold">7. Contacto</h2>
          <p className="mt-2 text-muted">
            Por cualquier consulta sobre tus datos o esta política, escribinos a{" "}
            <a href="mailto:hola@tienda-demo.com" className="text-primary hover:underline">
              hola@tienda-demo.com
            </a>
            .
          </p>
        </section>
      </div>

      <div className="mt-10 border-t pt-6 text-sm">
        <Link href="/" className="text-muted hover:text-foreground">
          ← Volver a AdPilot
        </Link>
      </div>
    </div>
  );
}
