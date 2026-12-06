"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  Loader2,
  Link2,
  Unlink,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Info,
} from "lucide-react";

import { Button } from "@/components/ui/button";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

import {
  connectMercadoPagoAction,
  getMercadoPagoConnectionStatusAction,
  disconnectMercadoPagoAction,
} from "@/app/actions";

type ConnectionStatus =
  | "checking"
  | "not_connected"
  | "connected"
  | "reauthorization_required"
  | "unavailable";

export function ConnectMercadoPagoButton() {
  const [status, setStatus] =
    useState<ConnectionStatus>("checking");

  const [loading, setLoading] = useState(false);

  const [disconnecting, setDisconnecting] =
    useState(false);

  const [dialogOpen, setDialogOpen] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [notice, setNotice] =
    useState<string | null>(null);

  const inProgress = useRef(false);
  const checking = useRef(false);

  // ==================================================
  // Verificar estado de vinculacion
  // ==================================================

  const checkConnection = useCallback(async () => {
    if (checking.current || inProgress.current) {
      return;
    }

    checking.current = true;
    setStatus("checking");
    setError(null);
    setNotice(null);

    try {
      const result =
        await getMercadoPagoConnectionStatusAction();

      setStatus(result.status);

    } catch {
      setStatus("unavailable");

    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    void checkConnection();
  }, [checkConnection]);

  // ==================================================
  // Vincular cuenta de Mercado Pago
  // ==================================================

  async function handleConnect() {
    if (
      inProgress.current ||
      checking.current ||
      (
        status !== "not_connected" &&
        status !== "reauthorization_required"
      )
    ) {
      return;
    }

    inProgress.current = true;

    setLoading(true);
    setError(null);
    setNotice(null);

    let redirecting = false;

    try {
      const result = await connectMercadoPagoAction();

      if (!result.success || !result.authorizationUrl) {
        setError(
          result.error ||
            "No se pudo iniciar la vinculación."
        );

        return;
      }

      const destination = new URL(
        result.authorizationUrl
      );

      if (
        destination.origin !==
          "https://auth.mercadopago.com" ||
        destination.pathname !== "/authorization" ||
        destination.username ||
        destination.password ||
        destination.hash
      ) {
        setError("Destino de autorización inválido.");
        return;
      }

      window.location.assign(destination.toString());

      redirecting = true;

    } catch {
      setError(
        "No se pudo conectar con Mercado Pago. Volvé a intentarlo."
      );

    } finally {
      if (!redirecting) {
        inProgress.current = false;
        setLoading(false);
      }
    }
  }

  // ==================================================
  // Desconectar cuenta de Mercado Pago
  // ==================================================

  async function handleDisconnect() {
    if (
      inProgress.current ||
      checking.current ||
      (
        status !== "connected" &&
        status !== "reauthorization_required"
      )
    ) {
      return;
    }

    inProgress.current = true;

    setDisconnecting(true);
    setError(null);
    setNotice(null);

    try {
      const result =
        await disconnectMercadoPagoAction();

      if (!result.success) {
        setError(
          result.error ||
            "No se pudo confirmar la desconexión."
        );
        if (
          result.code !== "PENDING_ORDERS" &&
          result.code !== "PENDING_PREFERENCES"
        ) {
          setDialogOpen(false);
          setStatus("unavailable");
        }

        return;
      }

      setDialogOpen(false);
      setStatus("not_connected");

      setNotice(
        "Mercado Pago fue desconectado correctamente."
      );

    } catch {
      setDialogOpen(false);
      setStatus("unavailable");

      setError(
        "No se pudo confirmar la operación. Verificá el estado de la cuenta."
      );

    } finally {
      inProgress.current = false;
      setDisconnecting(false);
    }
  }

  // ==================================================
  // Estado: verificando
  // ==================================================

  if (status === "checking") {
    return (
      <Button
        type="button"
        variant="outline"
        disabled
        aria-busy="true"
        className="w-full gap-2 sm:w-auto"
      >
        <Loader2 className="size-4 animate-spin" />
        Verificando Mercado Pago...
      </Button>
    );
  }

  // ==================================================
  // Estado: no disponible
  // ==================================================

  if (status === "unavailable") {
    return (
      <div className="space-y-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => void checkConnection()}
          className="w-full gap-2 sm:w-auto"
        >
          <RefreshCw className="size-4" />
          Reintentar consulta
        </Button>

        <p
          role="status"
          className="text-xs text-muted-foreground"
        >
          No se pudo verificar Mercado Pago.
        </p>

        {error && (
          <p
            role="alert"
            className="text-sm text-destructive"
          >
            {error}
          </p>
        )}
      </div>
    );
  }

  const needsReauthorization =
    status === "reauthorization_required";

  const canDisconnect =
    status === "connected" ||
    needsReauthorization;

  // ==================================================
  // Estado de vinculacion y acciones
  // ==================================================

  return (
    <div className="space-y-2">

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">

        {status === "connected" ? (
          <div className="flex items-center gap-2 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-3 py-1">

            <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />

            <span
              role="status"
              className="text-sm font-medium text-emerald-700 dark:text-emerald-400"
            >
              Mercado Pago vinculado
            </span>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={disconnecting || dialogOpen}
              onClick={() => void checkConnection()}
              aria-label="Verificar conexión de Mercado Pago"
              title="Verificar conexión"
              className="size-7 shrink-0"
            >
              <RefreshCw className="size-3.5" />
            </Button>

          </div>
        ) : (
          <Button
            type="button"
            onClick={handleConnect}
            disabled={
              loading ||
              disconnecting ||
              dialogOpen
            }
            aria-busy={loading}
            variant="outline"
            className={
              needsReauthorization
                ? "w-full gap-2 border-amber-500/40 text-amber-700 dark:text-amber-400 sm:w-auto"
                : "w-full gap-2 sm:w-auto"
            }
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : needsReauthorization ? (
              <AlertTriangle className="size-4" />
            ) : (
              <Link2 className="size-4" />
            )}

            {loading
              ? "Conectando..."
              : needsReauthorization
                ? "Renovar conexión"
                : "Vincular Mercado Pago"}
          </Button>
        )}

        {canDisconnect && (
          <AlertDialog
            open={dialogOpen}
            onOpenChange={(open) => {
              if (inProgress.current) {
                return;
              }

              setDialogOpen(open);
              setError(null);
            }}
          >
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                disabled={loading || disconnecting}
                className="w-full gap-2 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive sm:w-auto"
              >
                <Unlink className="size-4" />
                Desconectar
              </Button>
            </AlertDialogTrigger>

            <AlertDialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">

              <AlertDialogHeader>

                <div className="mb-2 flex size-11 items-center justify-center rounded-full bg-destructive/10">
                  <Unlink className="size-5 text-destructive" />
                </div>

                <AlertDialogTitle>
                  ¿Desconectar Mercado Pago?
                </AlertDialogTitle>

                <AlertDialogDescription>
                  Los alumnos no podrán iniciar nuevos
                  pagos mediante Mercado Pago hasta
                  que vuelvas a vincular tu cuenta.
                </AlertDialogDescription>

              </AlertDialogHeader>

              <div className="space-y-3 rounded-lg border bg-muted/30 p-4 text-sm">

                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  <span>
                    Se conservará el historial de pagos.
                  </span>
                </div>

                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  <span>
                    Los pagos en efectivo seguirán disponibles.
                  </span>
                </div>

                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  <span>
                    Tu suscripción a Kivra no se verá afectada.
                  </span>
                </div>

              </div>

              <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">

                <Info className="mt-0.5 size-4 shrink-0" />

                <div className="space-y-1">
                  <p>
                    Los enlaces de pago anteriores podrían
                    seguir vigentes.
                  </p>

                  <p>
                    La desconexión es local en Kivra.
                    Para volver a recibir pagos deberás
                    vincular la misma cuenta de Mercado Pago.
                  </p>
                </div>

              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                >
                  {error}
                </div>
              )}

              <AlertDialogFooter>

                <AlertDialogCancel
                  disabled={disconnecting}
                >
                  Cancelar
                </AlertDialogCancel>

                <Button
                  type="button"
                  variant="destructive"
                  disabled={disconnecting}
                  aria-busy={disconnecting}
                  onClick={() => void handleDisconnect()}
                  className="gap-2"
                >
                  {disconnecting ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Unlink className="size-4" />
                  )}

                  {disconnecting
                    ? "Desconectando..."
                    : "Desconectar cuenta"}
                </Button>

              </AlertDialogFooter>

            </AlertDialogContent>
          </AlertDialog>
        )}

      </div>

      {error && !dialogOpen && (
        <p
          role="alert"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-start gap-2 text-sm text-emerald-700 dark:text-emerald-400"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          {notice}
        </div>
      )}

    </div>
  );
}