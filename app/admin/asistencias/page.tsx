"use client";

import { useRef, useState, useTransition } from "react";
import { registerAttendanceAction } from "@/app/actions";
import { searchAttendanceMembers } from "./actions";
import { AttendanceHistoryPanel } from "./AttendanceHistoryPanel";
import type { AttendanceMember } from "@/lib/attendance-management";
import { QrScanner } from "@/components/admin/qr-scanner";
import { parseMemberQr } from "@/lib/member-qr";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  CheckCircle2,
  XCircle,
  Search,
  UserCheck,
  ScanLine,
} from "lucide-react";

type CheckInResult = {
  accessGranted: boolean;
  message: string;
  member: {
    id: number;
    name: string;
    plan: string | null;
    expiration: string | null;
  };
} | null;

export default function AsistenciasPage() {
  const [identifier, setIdentifier] = useState("");
  const [result, setResult] = useState<CheckInResult>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [searching, setSearching] = useState(false);
  const [matches, setMatches] = useState<AttendanceMember[]>([]);
  const [searched, setSearched] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const searchRef = useRef(false);

  const processingRef = useRef(false);

  const processAttendance = (value: string) => {
    const cleanValue = value.trim();

    if (!cleanValue || processingRef.current || searchRef.current) return;

    processingRef.current = true;
    setErrorMsg("");
    setResult(null);
    setScannerOpen(false);
    setMatches([]);
    setSearched(false);
    setTruncated(false);

    startTransition(async () => {
      try {
        const res = await registerAttendanceAction(cleanValue);

        if (res.success && "member" in res && res.member) {
          setResult({
            accessGranted:
              "accessGranted" in res
                ? Boolean(res.accessGranted)
                : false,
            message:
              "message" in res
                ? String(res.message ?? "")
                : "",
            member: res.member,
          });

          setIdentifier("");
          if ("accessGranted" in res && res.accessGranted === true) setHistoryRevision(value => value + 1);
        } else {
          setErrorMsg(
            "error" in res
              ? String(res.error)
              : "No se encontró el usuario"
          );
        }
      } catch {
        setErrorMsg(
          "No se pudo procesar el ingreso. Intentá nuevamente."
        );
      } finally {
        processingRef.current = false;
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (processingRef.current || searchRef.current || scannerOpen || !identifier.trim()) return;
    // Keep support for pasted QR credentials and keyboard-style QR readers.
    if (identifier.trim().startsWith("KIVRA:")) {
      handleQrScan(identifier.trim());
      return;
    }
    searchRef.current = true;
    setSearching(true);
    setErrorMsg("");
    setMatches([]);
    setResult(null);
    setSearched(false);
    setTruncated(false);
    try {
      const response = await searchAttendanceMembers(identifier);
      if (response.success) {
        setMatches(response.members);
        setTruncated(response.truncated);
        setSearched(true);
      } else setErrorMsg(response.error);
    } catch {
      setErrorMsg("No se pudo buscar socios. Intentá nuevamente.");
    } finally {
      setSearching(false);
      searchRef.current = false;
    }
  };

  const handleQrScan = (value: string) => {
    if (processingRef.current) return;

    setScannerOpen(false);

    if (!parseMemberQr(value)) {
      setResult(null);
      setErrorMsg(
        "El código escaneado no es una credencial válida de Kivra."
      );
      return;
    }

    processAttendance(value);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 sm:space-y-6">
      <header className="rounded-2xl border bg-card p-5 sm:p-7">
        <p className="mb-2 text-xs font-semibold tracking-widest text-primary">
          GESTIÓN DEL GIMNASIO
        </p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Control de Asistencias
        </h1>
        <p className="mt-1 text-sm text-muted-foreground sm:text-base">
          Validá y registrá el ingreso de los socios.
        </p>
      </header>

      <Card className="rounded-2xl">
        <CardHeader className="px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-3 text-primary">
              <UserCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <CardTitle>Registro de ingreso</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                Identificá al socio para validar su acceso.
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 px-4 sm:px-6">
          <form onSubmit={handleSubmit} className="space-y-2">
            <label htmlFor="attendance-identifier" className="text-sm font-medium">
              Buscar socio
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="attendance-identifier"
                  type="text"
                  placeholder="Nombre, DNI, email, ID o código QR"
                  value={identifier}
                  maxLength={120}
                  onChange={(e) => { setIdentifier(e.target.value); setMatches([]); setSearched(false); setTruncated(false); setErrorMsg(""); }}
                  className="h-12 pl-10 text-base"
                  disabled={isPending || scannerOpen || searching}
                  autoFocus
                />
              </div>
              <Button type="submit" size="lg" className="h-12 gap-2 px-6" disabled={isPending || scannerOpen || searching || !identifier.trim()}>
                {searching ? <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" /> : <Search className="h-4 w-4" aria-hidden="true" />}
                {searching ? "Buscando..." : "Buscar socio"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Seleccioná el socio para validar su ingreso o escaneá su credencial QR.</p>
          </form>
          {searched && (
            <div className="space-y-2" aria-live="polite">
              {matches.length ? (
                <>
                  <p className="text-sm font-medium">{matches.length} {matches.length === 1 ? "socio encontrado" : "socios encontrados"}</p>
                  {truncated && <p className="text-xs text-muted-foreground">Hay más coincidencias. Refiná por DNI, email o ID para identificar al socio.</p>}
                  <div className="max-h-96 space-y-2 overflow-y-auto">
                    {matches.map(member => (
                      <div key={member.id} className="flex flex-col gap-3 rounded-xl border bg-background/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <p className="break-words font-semibold">{member.name}</p>
                          <p className="break-words text-xs text-muted-foreground">Socio #{member.id}{member.dni ? " · DNI " + member.dni : ""}{member.email ? " · " + member.email : ""}</p>
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${member.status === "active" ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/10 text-amber-600 dark:text-amber-400"}`}>
                            {member.status === "active" ? "Activo" : member.status === "suspended" ? "Suspendido" : member.status === "inactive" ? "Inactivo" : member.status}
                          </span>
                        </div>
                        <Button type="button" className="shrink-0 gap-2" disabled={isPending || scannerOpen || searching} onClick={() => processAttendance(String(member.id))}><UserCheck className="size-4" aria-hidden="true"/> Validar ingreso</Button>
                      </div>
                    ))}
                  </div>
                </>
              ) : <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">No se encontraron socios con esos datos.</p>}
            </div>
          )}
          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-center text-xs text-muted-foreground">O utilizá la credencial digital</span>
            <div className="h-px flex-1 bg-border" />
          </div>
          {!scannerOpen && (
            <Button type="button" variant="outline" className="h-auto min-h-24 w-full flex-col gap-2 rounded-xl py-4" disabled={isPending || searching} onClick={() => {
              setErrorMsg("");
              setSearched(false);
              setMatches([]);
              setResult(null);
              setScannerOpen(true);
            }}>
              <ScanLine className="h-7 w-7 text-primary" aria-hidden="true" />
              <span className="font-semibold">Escanear código QR</span>
              <span className="text-xs font-normal text-muted-foreground">Credencial digital Kivra</span>
            </Button>
          )}
          {scannerOpen && (
            <QrScanner onScan={handleQrScan} onClose={() => setScannerOpen(false)} />
          )}
          {errorMsg && (
            <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
              <XCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{errorMsg}</span>
            </div>
          )}
        </CardContent>
      </Card>

      <div role="status" aria-live="polite" aria-atomic="true">
        {result && (
          <Card className={`rounded-2xl ${result.accessGranted ? "border-emerald-500/40 bg-emerald-500/5" : "border-red-500/40 bg-red-500/5"}`}>
            <CardContent className="space-y-5 p-4 sm:p-6">
              <div className="flex items-start gap-3">
                <div className={`shrink-0 rounded-xl p-3 ${result.accessGranted ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-red-500/10 text-red-700 dark:text-red-400"}`}>
                  {result.accessGranted ? <CheckCircle2 className="h-8 w-8" aria-hidden="true" /> : <XCircle className="h-8 w-8" aria-hidden="true" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Resultado del control de ingreso</p>
                  <h2 className={`mt-1 break-words text-xl font-bold sm:text-2xl ${result.accessGranted ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
                    {result.message}
                  </h2>
                </div>
              </div>
              <div className="flex items-center gap-3 border-t border-border pt-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary" aria-hidden="true">
                  {result.member.name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("") || "S"}
                </div>
                <div className="min-w-0">
                  <p className="break-words text-lg font-semibold">{result.member.name}</p>
                  <p className="text-xs text-muted-foreground">Socio #{result.member.id}</p>
                </div>
              </div>
              {(result.member.plan || result.member.expiration) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {result.member.plan && (
                    <div className="min-w-0 rounded-xl border bg-card/70 p-3">
                      <p className="text-xs text-muted-foreground">Membresía</p>
                      <p className="mt-1 break-words text-sm font-semibold">{result.member.plan}</p>
                    </div>
                  )}
                  {result.member.expiration && (
                    <div className="rounded-xl border bg-card/70 p-3">
                      <p className="text-xs text-muted-foreground">Vencimiento</p>
                      <p className="mt-1 text-sm font-semibold">{result.member.expiration}</p>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
      <AttendanceHistoryPanel revision={historyRevision} />
    </div>
  );
}
