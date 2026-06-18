"use client";

import { useStore } from "@/lib/store";
import { PageHeader } from "@/components/shared";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, Badge, Button } from "@/components/ui";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { Target, HardDrive, CheckCircle2, XCircle, Lock, Plug, Sparkles } from "lucide-react";
import { useSearchParams } from "next/navigation";

export default function AccountsPage() {
  const accounts = useStore((s) => s.accounts);
  const setAccountStatus = useStore((s) => s.setAccountStatus);
  const drive = useStore((s) => s.drive);
  const toggleDrive = useStore((s) => s.toggleDrive);

  const params = useSearchParams();
  const metaConnected = params.get("meta_connected");
  const metaError = params.get("meta_error");

  return (
    <div>
      <PageHeader
        title="Cuentas conectadas"
        subtitle="Conectá Meta Ads y Google Drive. En producción el OAuth guarda tokens cifrados que nunca llegan al navegador."
      />

      {/* Conexión REAL con Meta (OAuth) */}
      <Card className="mb-6 border-primary/40">
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="brand-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-soft">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold">Conectá tu cuenta real de Meta</p>
              <p className="text-sm text-muted">
                Autorizás con permisos de <code className="text-xs">ads_management</code> y traemos
                tus cuentas publicitarias reales. El token queda cifrado en la base.
              </p>
              {metaConnected && (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-success">
                  <CheckCircle2 className="h-4 w-4" /> ¡Conectado! Sincronizamos {metaConnected} cuenta(s).
                </p>
              )}
              {metaError && (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-danger">
                  <XCircle className="h-4 w-4" /> Error: {metaError}
                </p>
              )}
            </div>
          </div>
          <a href="/api/auth/meta">
            <Button className="whitespace-nowrap">
              <Plug className="h-4 w-4" /> Conectar Meta
            </Button>
          </a>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Meta Ads */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-info-soft text-info">
                <Target className="h-5 w-5" />
              </div>
              <div>
                <CardTitle>Meta Ads</CardTitle>
                <CardDescription>Marketing API · Graph v19</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {accounts.map((acc) => (
              <div key={acc.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{acc.name}</p>
                  <p className="text-xs text-muted">
                    {acc.metaAccountId} · {acc.currency}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {acc.status === "connected" ? (
                    <>
                      <Badge tone="success">
                        <CheckCircle2 className="h-3 w-3" /> Conectada
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setAccountStatus(acc.id, "disconnected")}
                      >
                        Desconectar
                      </Button>
                    </>
                  ) : (
                    <>
                      <Badge tone="neutral">
                        <XCircle className="h-3 w-3" /> Desconectada
                      </Badge>
                      <Button size="sm" onClick={() => setAccountStatus(acc.id, "connected")}>
                        Reconectar
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
            <p className="flex items-center gap-1.5 pt-1 text-xs text-muted">
              <Lock className="h-3 w-3" /> Token cifrado en reposo · scopes ads_management, ads_read
            </p>
          </CardContent>
        </Card>

        {/* Google Drive */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-success-soft text-success">
                <HardDrive className="h-5 w-5" />
              </div>
              <div>
                <CardTitle>Google Drive</CardTitle>
                <CardDescription>Lectura de videos · scope drive.readonly</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {drive.connected ? (
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">{drive.googleEmail}</p>
                  <p className="text-xs text-muted">
                    Token expira{" "}
                    {drive.expiresAt &&
                      formatDistanceToNow(new Date(drive.expiresAt), { addSuffix: true, locale: es })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="success">
                    <CheckCircle2 className="h-3 w-3" /> Conectada
                  </Badge>
                  <Button size="sm" variant="outline" onClick={toggleDrive}>
                    Desconectar
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed p-6 text-center">
                <p className="text-sm text-muted">No hay ninguna cuenta de Drive conectada.</p>
                <Button className="mt-3" onClick={toggleDrive}>
                  Conectar Google Drive
                </Button>
              </div>
            )}
            <p className="flex items-center gap-1.5 pt-1 text-xs text-muted">
              <Lock className="h-3 w-3" /> Refresh token cifrado · solo lectura de archivos de video
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
