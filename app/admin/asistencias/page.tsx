
"use client";

import { useRef, useState, useTransition } from "react";
import { registerAttendanceAction } from "@/app/actions";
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

  const processingRef = useRef(false);

  const processAttendance = (value: string) => {
    const cleanValue = value.trim();

    if (!cleanValue || processingRef.current) return;

    processingRef.current = true;
    setErrorMsg("");
    setResult(null);
    setScannerOpen(false);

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    processAttendance(identifier);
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
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold">
          Control de Asistencias
        </h1>

        <p className="mt-1 text-muted-foreground">
          Registrá el ingreso de un socio mediante su ID,
          email, nombre o credencial QR.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCheck className="w-5 h-5" />
            Registrador de Ingreso
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />

              <Input
                type="text"
                placeholder="ID, email o nombre del socio"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="pl-10 text-base h-12"
                disabled={isPending || scannerOpen}
                autoFocus
              />
            </div>

            <Button
              type="submit"
              size="lg"
              disabled={
                isPending ||
                scannerOpen ||
                !identifier.trim()
              }
              className="h-12 px-6"
            >
              {isPending ? "Validando..." : "Ingresar"}
            </Button>
          </form>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />

            <span className="text-xs text-muted-foreground">
              O escaneá la credencial
            </span>

            <div className="h-px flex-1 bg-border" />
          </div>

          {!scannerOpen && (
            <Button
              type="button"
              variant="outline"
              className="w-full h-12 gap-2"
              disabled={isPending}
              onClick={() => {
                setErrorMsg("");
                setResult(null);
                setScannerOpen(true);
              }}
            >
              <ScanLine className="w-5 h-5" />
              Escanear código QR
            </Button>
          )}

          {scannerOpen && (
            <QrScanner
              onScan={handleQrScan}
              onClose={() => setScannerOpen(false)}
            />
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
            >
              <XCircle className="h-5 w-5 shrink-0" />
              {errorMsg}
            </div>
          )}
        </CardContent>
      </Card>

      {result && (
        <Card
          className={`border-2 transition-all ${
            result.accessGranted
              ? "border-green-500/50 bg-green-500/10"
              : "border-red-500/50 bg-red-500/10"
          }`}
        >
          <CardContent className="pt-6 flex items-start gap-4">
            {result.accessGranted ? (
              <CheckCircle2 className="w-12 h-12 text-green-500 shrink-0" />
            ) : (
              <XCircle className="w-12 h-12 text-red-500 shrink-0" />
            )}

            <div className="space-y-1 flex-1 min-w-0">
              <h2
                className={`text-2xl font-bold ${
                  result.accessGranted
                    ? "text-green-500"
                    : "text-red-500"
                }`}
              >
                {result.message}
              </h2>

              <p className="text-xl font-semibold text-foreground break-words">
                {result.member.name}
              </p>

              {(result.member.plan ||
                result.member.expiration) && (
                <div className="text-sm text-muted-foreground pt-2 flex flex-wrap gap-2 justify-between max-w-sm">
                  {result.member.plan && (
                    <span>
                      <strong>Plan:</strong>{" "}
                      {result.member.plan}
                    </span>
                  )}

                  {result.member.expiration && (
                    <span>
                      <strong>Vencimiento:</strong>{" "}
                      {result.member.expiration}
                    </span>
                  )}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
