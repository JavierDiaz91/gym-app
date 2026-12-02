
"use client";

import { useRef, useState } from "react";
import { Loader2, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { connectMercadoPagoAction } from "@/app/actions";

export function ConnectMercadoPagoButton() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inProgress = useRef(false);

  async function handleConnect() {
    if (inProgress.current) return;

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
      // Mantener el botón bloqueado durante la redirección.
      if (!redirecting) {
        inProgress.current = false;
        setLoading(false);
      }
    }
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        onClick={handleConnect}
        disabled={loading}
        aria-busy={loading}
        variant="outline"
        className="w-full gap-2 sm:w-auto"
      >
        {loading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Link2 className="size-4" />
        )}

        {loading
          ? "Conectando..."
          : "Vincular Mercado Pago"}
      </Button>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
