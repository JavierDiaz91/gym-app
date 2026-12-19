
"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Search,
  Mail,
  Phone,
  Users,
  UserCheck,
  Wallet,
  CreditCard,
  CalendarX,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Member } from "@/app/types/member";
import { getMemberMembershipOverview, hasPendingMembershipPayment, membershipPaymentLabel } from "@/lib/member-membership-overview";

const PAGE_SIZES = [10, 25, 50, 100, 0];

function MemberStatusBadge({ status }: { status: Member["status"] }) {
  const active = status === "active";
  const suspended = status === "suspended";

  return (
    <Badge
      variant="outline"
      title="Estado administrativo del miembro; no indica si su membresía está pagada."
      className={
        active
          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
          : suspended
          ? "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400"
          : "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400"
      }
    >
      <span className="mr-1.5 size-1.5 rounded-full bg-current" />
      {active ? "Activo" : suspended ? "Suspendido" : "Inactivo"}
    </Badge>
  );
}

function formatDate(value: Member["subscription_end"]) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("es-AR", { timeZone: "UTC" });
}

function MembershipSummary({ member }: { member: Member }) {
  const { kind, period, upcoming } = getMemberMembershipOverview(member);
  if (!period) return <p className="text-muted-foreground">Sin membresía</p>;

  const state = kind === "expired"
    ? { label: "Vencida", tone: "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400" }
    : kind === "scheduled"
      ? { label: "Programada", tone: "border-primary/25 bg-primary/10 text-primary" }
      : period.payment_status === "paid"
        ? { label: "Vigente", tone: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" }
        : { label: period.payment_status === "pending" ? "Pago pendiente" : "Pago sin confirmar", tone: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400" };

  return (
    <div className="space-y-1">
      <p className="break-words">{period.plan_name}</p>
      <Badge variant="outline" className={state.tone}>{state.label}</Badge>
      {kind !== "current" && (
        <p className="text-xs text-muted-foreground">{membershipPaymentLabel(period.payment_status)}</p>
      )}
      {upcoming && kind !== "scheduled" && (
        <p className="text-xs text-muted-foreground">
          Próxima: {formatDate(upcoming.start_date)} · {membershipPaymentLabel(upcoming.payment_status)}
        </p>
      )}
      {kind === "scheduled" && <p className="text-xs text-muted-foreground">Inicio: {formatDate(period.start_date)}</p>}
    </div>
  );
}

function MembershipEnd({ member }: { member: Member }) {
  const { kind, period } = getMemberMembershipOverview(member);
  return (
    <span className={kind === "expired" ? "text-red-700 dark:text-red-400" : undefined}>
      {formatDate(period?.end_date)}
    </span>
  );
}

export function MembersTable({ members }: { members: Member[] }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [filter, setFilter] = useState("all");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  const filteredMembers = members.filter((member) => {
    const fullText = `${member.first_name} ${
      member.last_name ?? ""
    } ${member.email ?? ""} ${
      member.phone ?? ""
    } ${member.id}`.toLowerCase();

    const matchesSearch = fullText.includes(
      searchTerm.trim().toLowerCase()
    );

    const overview = getMemberMembershipOverview(member);
    const matchesFilter =
      filter === "all" ||
      (filter === "pending"
        ? hasPendingMembershipPayment(member)
        : filter === "no-plan"
        ? overview.kind === "none"
        : filter === "expired"
        ? overview.kind === "expired"
        : filter === "scheduled"
        ? Boolean(overview.upcoming)
        : member.status === filter);

    return matchesSearch && matchesFilter;
  });

  const totalFiltered = filteredMembers.length;

  const totalPages =
    pageSize === 0
      ? 1
      : Math.max(1, Math.ceil(totalFiltered / pageSize));

  const currentPage = Math.min(page, totalPages);

  const startIndex =
    pageSize === 0 ? 0 : (currentPage - 1) * pageSize;

  const endIndex =
    pageSize === 0
      ? totalFiltered
      : Math.min(startIndex + pageSize, totalFiltered);

  const paginatedMembers = filteredMembers.slice(
    startIndex,
    endIndex
  );

  const firstVisiblePage = Math.max(
    1,
    Math.min(currentPage - 2, totalPages - 4)
  );

  const visiblePages = Array.from(
    { length: Math.min(5, totalPages) },
    (_, index) => firstVisiblePage + index
  );

  const indicators = [
    {
      label: "Total de miembros",
      count: members.length,
      Icon: Users,
      tone: "text-info bg-info/10",
    },
    {
      label: "Miembros activos",
      count: members.filter((m) => m.status === "active").length,
      Icon: UserCheck,
      tone: "text-success bg-success/10",
    },
    {
      label: "Pago pendiente",
      count: members.filter(hasPendingMembershipPayment).length,
      Icon: Wallet,
      tone: "text-warning bg-warning/10",
    },
    {
      label: "Membresías vencidas",
      count: members.filter((m) => getMemberMembershipOverview(m).kind === "expired").length,
      Icon: CalendarX,
      tone: "text-destructive bg-destructive/10",
    },
    {
      label: "Sin membresía",
      count: members.filter((m) => getMemberMembershipOverview(m).kind === "none").length,
      Icon: CreditCard,
      tone: "text-purple bg-purple/10",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Indicadores generales */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {indicators.map(({ label, count, Icon, tone }) => (
          <div
            key={label}
            className="min-w-0 rounded-2xl border bg-gradient-to-br from-card to-muted/30 p-3 sm:p-5"
          >
            <div
              className={`mb-3 flex size-10 items-center justify-center rounded-xl ${tone}`}
            >
              <Icon className="size-5" />
            </div>

            <p className="text-xs font-medium text-muted-foreground">
              {label}
            </p>

            <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
              {count}
            </p>
          </div>
        ))}
      </div>

      {/* Directorio */}
      <section className="min-w-0 space-y-4 rounded-2xl border bg-card p-3 sm:p-5">
        {/* Cabecera, filtros y búsqueda */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold">
              Directorio de miembros
            </h2>

            <p className="text-xs text-muted-foreground">
              {totalFiltered} de {members.length} miembros
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
            <select
              aria-label="Filtrar miembros"
              className="h-10 w-full rounded-lg border bg-background px-3 text-sm sm:w-auto"
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">Todos los estados</option>
              <option value="active">Activos</option>
              <option value="suspended">Suspendidos</option>
              <option value="pending">Pago pendiente</option>
              <option value="expired">Membresías vencidas</option>
              <option value="scheduled">Con renovación programada</option>
              <option value="no-plan">Sin membresía</option>
            </select>

            <div className="relative min-w-0 flex-1 lg:w-72">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

              <Input
                aria-label="Buscar miembros"
                placeholder="Nombre, correo, teléfono o ID"
                className="h-10 pl-10"
                value={searchTerm}
                onChange={(event) => {
                  setSearchTerm(event.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>
        </div>

        {/* Tabla de escritorio */}
        <div className="hidden overflow-x-auto xl:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Miembro</TableHead>
                <TableHead>Contacto</TableHead>
                <TableHead>Membresía</TableHead>
                <TableHead>Estado administrativo</TableHead>
                <TableHead>Vencimiento</TableHead>
                <TableHead className="text-right">
                  Acciones
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {paginatedMembers.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="py-12 text-center text-muted-foreground"
                  >
                    No se encontraron miembros.
                  </TableCell>
                </TableRow>
              )}

              {paginatedMembers.map((member) => (
                <TableRow
                  key={member.id}
                  className="hover:bg-muted/40"
                >
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                        <span className="text-sm font-semibold text-primary">
                          {member.first_name?.[0]}
                          {member.last_name?.[0] ?? ""}
                        </span>
                      </div>

                      <div>
                        <p className="font-medium">
                          {member.first_name} {member.last_name}
                        </p>

                        <p className="text-xs text-muted-foreground">
                          ID: {member.id}
                        </p>
                      </div>
                    </div>
                  </TableCell>

                  <TableCell>
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-sm">
                        <Mail className="size-3 shrink-0" />
                        {member.email || "—"}
                      </div>

                      {member.phone && (
                        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                          <Phone className="size-3 shrink-0" />
                          {member.phone}
                        </div>
                      )}
                    </div>
                  </TableCell>

                  <TableCell>
                    <MembershipSummary member={member} />
                  </TableCell>

                  <TableCell>
                    <MemberStatusBadge status={member.status} />
                  </TableCell>

                  <TableCell>
                    <MembershipEnd member={member} />
                  </TableCell>

                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/admin/miembros/${member.id}`}>
                        Ver detalle
                        <ArrowRight className="size-4" />
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Tarjetas para celular y tablet */}
        <div className="grid gap-3 xl:hidden">
          {paginatedMembers.map((member) => (
            <article
              key={member.id}
              className="min-w-0 space-y-3 rounded-2xl border bg-background/40 p-4"
            >
              <div className="flex flex-wrap items-start gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-sm font-semibold text-primary">
                  {member.first_name?.[0]}
                  {member.last_name?.[0] ?? ""}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold">
                    {member.first_name} {member.last_name}
                  </p>

                  <p className="text-xs text-muted-foreground">
                    ID: {member.id}
                  </p>

                  <div className="mt-1 text-xs"><MembershipSummary member={member} /></div>
                </div>

                <MemberStatusBadge status={member.status} />
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Mail className="size-3 shrink-0" />
                  <span className="break-all">
                    {member.email || "—"}
                  </span>
                </span>

                {member.phone && (
                  <span className="flex items-center gap-1.5">
                    <Phone className="size-3 shrink-0" />
                    {member.phone}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted-foreground">
                  Vence:
                </span>

                <span className="font-medium">
                  <MembershipEnd member={member} />
                </span>
              </div>

              <div className="flex justify-end border-t pt-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-primary"
                  asChild
                >
                  <Link href={`/admin/miembros/${member.id}`}>
                    Ver detalle
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            </article>
          ))}

          {paginatedMembers.length === 0 && (
            <div className="rounded-xl border border-dashed py-10 text-center">
              <Users className="mx-auto mb-3 size-8 text-muted-foreground" />

              <p className="text-sm text-muted-foreground">
                No se encontraron miembros.
              </p>
            </div>
          )}
        </div>

        {/* Paginación */}
        <div className="space-y-4 border-t pt-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p
              className="text-xs text-muted-foreground sm:text-sm"
              aria-live="polite"
            >
              Mostrando{" "}
              <span className="font-medium text-foreground">
                {totalFiltered === 0 ? 0 : startIndex + 1}
                {" – "}
                {endIndex}
              </span>{" "}
              de{" "}
              <span className="font-medium text-foreground">
                {totalFiltered}
              </span>{" "}
              miembros
            </p>

            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <label
                htmlFor="members-page-size"
                className="text-xs text-muted-foreground sm:text-sm"
              >
                Registros por página
              </label>

              <select
                id="members-page-size"
                className="h-9 rounded-lg border bg-background px-3 text-sm"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size === 0 ? "Todos" : size}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {pageSize !== 0 && totalFiltered > 0 && (
            <nav
              aria-label="Paginación de miembros"
              className="flex flex-col items-center justify-between gap-3 sm:flex-row"
            >
              <p className="text-xs text-muted-foreground">
                Página {currentPage} de {totalPages}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <Button
                  variant="outline"
                  size="icon"
                  className="hidden size-9 sm:inline-flex"
                  disabled={currentPage === 1}
                  onClick={() => setPage(1)}
                  aria-label="Primera página"
                  title="Primera página"
                >
                  <ChevronsLeft className="size-4" />
                </Button>

                <Button
                  variant="outline"
                  size="icon"
                  className="size-9"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                  aria-label="Página anterior"
                  title="Página anterior"
                >
                  <ChevronLeft className="size-4" />
                </Button>

                {visiblePages.map((pageNumber) => (
                  <Button
                    key={pageNumber}
                    variant={
                      currentPage === pageNumber
                        ? "default"
                        : "outline"
                    }
                    size="icon"
                    className="size-9 tabular-nums"
                    onClick={() => setPage(pageNumber)}
                    aria-label={`Página ${pageNumber}`}
                    aria-current={
                      currentPage === pageNumber
                        ? "page"
                        : undefined
                    }
                  >
                    {pageNumber}
                  </Button>
                ))}

                <Button
                  variant="outline"
                  size="icon"
                  className="size-9"
                  disabled={currentPage === totalPages}
                  onClick={() => setPage(currentPage + 1)}
                  aria-label="Página siguiente"
                  title="Página siguiente"
                >
                  <ChevronRight className="size-4" />
                </Button>

                <Button
                  variant="outline"
                  size="icon"
                  className="hidden size-9 sm:inline-flex"
                  disabled={currentPage === totalPages}
                  onClick={() => setPage(totalPages)}
                  aria-label="Última página"
                  title="Última página"
                >
                  <ChevronsRight className="size-4" />
                </Button>
              </div>
            </nav>
          )}
        </div>
      </section>
    </div>
  );
}
