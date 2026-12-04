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
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";

import { Button } from "@/components/ui/button";

import {
  connectMercadoPagoAction,
  getMercadoPagoConnectionStatusAction,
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

  const [error, setError] =
    useState<string | null>(null);

  const inProgress = useRef(false);
  const checking = useRef(false);

  const checkConnection = useCallback(async () => {
    if (checking.current || inProgress.current) {
      return;
    }

    checking.current = true;
    setStatus("checking");
    setError(null);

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

  if (status === "connected") {
    return (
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
          onClick={() => void checkConnection()}
          aria-label="Verificar conexión de Mercado Pago"
          title="Verificar conexión"
          className="size-7 shrink-0"
        >
          <RefreshCw className="size-3.5" />
        </Button>
      </div>
    );
  }

  if (status === "unavailable") {
    return (
      <div className="space-y-1">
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
      </div>
    );
  }

  const needsReauthorization =
    status === "reauthorization_required";

  return (
    <div className="space-y-2">
      <Button
        type="button"
        onClick={handleConnect}
        disabled={loading}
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