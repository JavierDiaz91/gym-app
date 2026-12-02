import { ConnectMercadoPagoButton } from "./ConnectMercadoPagoButton";
import { getPaymentsHistory, getSession } from "@/app/actions";
import { sql } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { RegistrarPagoDialog } from "./RegistrarPagoDialog";
import { RegistrarPaseFlexibleDialog } from "./RegistrarPaseFlexibleDialog";
import { PrintReceiptButton } from "./PrintReceiptButton";

interface PagosPageProps {
  searchParams: Promise<{ status?: string }>;
}

export default async function PagosPage({ searchParams }: PagosPageProps) {
  const { status } = await searchParams;
  const session = await getSession();
  const gymId = session?.gymId;

  if (!gymId) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Sesión inválida o gimnasio no asociado.
      </div>
    );
  }

  const payments = await getPaymentsHistory();

  // Los selectores de cobro deben mostrar únicamente datos del tenant autenticado.
  const membersData = await sql`
    SELECT id, first_name, last_name, dni
    FROM members
    WHERE gym_id = ${gymId}
    ORDER BY last_name
  `;

  const plansData = await sql`
    SELECT id, name, price, access_mode, duration_days, max_entries
    FROM membership_plans
    WHERE gym_id = ${gymId}
      AND is_active = true
    ORDER BY price
  `;

  const members = (membersData as unknown as any[]).map(m => {
    const cleanDni = m.dni && m.dni !== "null" && String(m.dni).trim() !== "" ? String(m.dni) : "";
    return {
      id: Number(m.id),
      first_name: String(m.first_name),
      last_name: String(m.last_name),
      dni: cleanDni
    };
  });

  const plans = (plansData as unknown as any[]).map(p => ({
    id: Number(p.id),
    name: String(p.name),
    price: Number(p.price),
    access_mode: String(p.access_mode ?? "monthly"),
    duration_days: p.duration_days == null ? null : Number(p.duration_days),
    max_entries: p.max_entries == null ? null : Number(p.max_entries)
  }));

  const renderMember = (payment: any) => {
    const parts = [payment.first_name, payment.last_name].map(v => String(v ?? "").trim()).filter(v => v && !["null", "undefined"].includes(v.toLowerCase()));
    const name = parts.join(" ") || "Socio";
    const initials = parts.slice(0, 2).map(v => Array.from(v)[0]).join("").toUpperCase() || "S";
    const dni = String(payment.dni ?? "").trim();
    const hasDni = Boolean(dni) && !["sin dni", "null", "undefined", "-"].includes(dni.toLowerCase());
    return (
      <div className="flex min-w-0 items-center gap-3">
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials}</span>
        <div className="min-w-0">
          <span className="block break-words font-medium">{name}</span>
          {hasDni && <span className="block text-xs text-muted-foreground">DNI: {dni}</span>}
        </div>
      </div>
    );
  };

  const getMethodBadge = (method: string) => {
    switch (method?.toLowerCase()) {
      case "cash":
      case "efectivo":
        return <Badge className="bg-emerald-500/10 text-emerald-500 border-emerald-500/20">Efectivo</Badge>;
      case "transfer":
      case "transferencia":
        return <Badge className="bg-blue-500/10 text-blue-500 border-blue-500/20">Transferencia</Badge>;
      case "card":
      case "tarjeta":
        return <Badge className="bg-amber-500/10 text-amber-500 border-amber-500/20">Tarjeta presencial</Badge>;
      case "mercadopago":
        return <Badge className="bg-purple-500/10 text-purple-500 border-purple-500/20">Mercado Pago</Badge>;
      default:
        return <Badge variant="outline">{method}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner de Estado de Mercado Pago */}
      {status === "success" && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-600 dark:text-emerald-400">
          <p className="font-semibold">¡Cuenta de Mercado Pago vinculada exitosamente!</p>
          <p className="text-sm opacity-90">
            A partir de ahora, los cobros digitales realizados por tus socios se acreditarán en tu cuenta.
          </p>
        </div>
      )}

      {status === "error" && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-destructive">
          <p className="font-semibold">Error al vincular Mercado Pago</p>
          <p className="text-sm opacity-90">
            No se pudo completar la autorización con Mercado Pago. Por favor, volvé a intentarlo.
          </p>
        </div>
      )}

      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Historial de Pagos</h1>
          <p className="text-muted-foreground">Gestión de cobros y emisión de recibos</p>
        </div>
        <div className="flex gap-2 flex-wrap">
                             {session?.role === "admin" && (
            <ConnectMercadoPagoButton />
          )}
          {process.env.ENABLE_FLEXIBLE_PASS_SALES === "true" && (
            <RegistrarPaseFlexibleDialog members={members} plans={plans.filter(p => ["fixed_days", "entry_pack"].includes(p.access_mode))} />
          )}
          <RegistrarPagoDialog members={members} plans={plans.filter(p => !["fixed_days", "entry_pack"].includes(p.access_mode))} />
        </div>
      </div>

      <Card>
        <CardHeader className="px-3 sm:px-6">
          <CardTitle>Últimos Cobros Registrados</CardTitle>
        </CardHeader>
        <CardContent className="px-3 sm:px-6">
          <div className="hidden lg:block"><Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Socio</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Método</TableHead>
                <TableHead className="text-right">Monto</TableHead>
                <TableHead className="text-center">Comprobante</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.length > 0 ? (
                payments.map((payment: any) => (
                  <TableRow key={payment.id}>
                    <TableCell className="text-xs">
                      {new Date(payment.payment_date).toLocaleDateString("es-AR", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </TableCell>
                    <TableCell className="font-medium">
                      {renderMember(payment)}
                    </TableCell>
                    <TableCell>{payment.plan_name || "N/A"}</TableCell>
                    <TableCell>{getMethodBadge(payment.payment_method)}</TableCell>
                    <TableCell className="text-right font-bold">
                      ${Number(payment.amount).toLocaleString("es-AR")}
                    </TableCell>
                    <TableCell className="text-center">
                      <PrintReceiptButton payment={payment} />
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    No hay pagos registrados aún.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table></div><div className="grid gap-2 lg:hidden">{payments.length ? payments.map((payment: any) => <article key={payment.id} className="min-w-0 space-y-1.5 rounded-xl border p-3"><div className="flex flex-wrap justify-between gap-2">{renderMember(payment)}<strong>${Number(payment.amount).toLocaleString("es-AR")}</strong></div><p className="text-xs text-muted-foreground">{new Date(payment.payment_date).toLocaleString("es-AR", {day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"})}</p><p className="text-sm">{payment.plan_name || "N/A"}</p><div className="flex flex-wrap items-center justify-between gap-2">{getMethodBadge(payment.payment_method)}<PrintReceiptButton payment={payment} showLabel /></div></article>) : <p>No hay pagos registrados aún.</p>}</div>
        </CardContent>
      </Card>
    </div>
  );
}