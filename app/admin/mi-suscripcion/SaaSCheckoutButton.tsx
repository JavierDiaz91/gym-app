"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  CreditCard,
  Loader2,
  ShieldCheck,
} from "lucide-react";

interface SaaSCheckoutButtonProps {
  invoiceId: number;
  resume?: boolean;
}

const ALLOWED_CHECKOUT_HOSTS = new Set([
  "mercadopago.com.ar",
  "www.mercadopago.com.ar",
  "mercadopago.com",
  "www.mercadopago.com",
  "sandbox.mercadopago.com.ar",
  "sandbox.mercadopago.com",
]);

export function SaaSCheckoutButton({
  invoiceId,
  resume = false,
}: SaaSCheckoutButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const inFlight = useRef(false);

  async function pay() {
    if (inFlight.current) {
      return;
    }

    inFlight.current = true;

    setBusy(true);
    setError("");

    try {
      const response = await fetch(
        "/api/saas/mercadopago/checkout",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "same-origin",
          cache: "no-store",
          body: JSON.stringify({
            invoiceId,
          }),
        }
      );

      const data = await response
        .json()
        .catch(() => null);

      if (
        !response.ok ||
        typeof data?.checkoutUrl !== "string"
      ) {
        throw new Error(
          typeof data?.error === "string"
            ? data.error
            : "No se pudo iniciar el pago."
        );
      }

      const destination = new URL(
        data.checkoutUrl
      );

      if (
        destination.protocol !== "https:" ||
        destination.username ||
        destination.password ||
        destination.port ||
        destination.hash ||
        !ALLOWED_CHECKOUT_HOSTS.has(
          destination.hostname
        )
      ) {
        throw new Error(
          "La dirección de pago no es válida."
        );
      }

      window.location.assign(
        destination.toString()
      );

    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Error al iniciar el pago."
      );

      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <Button
        type="button"
        size="sm"
        onClick={pay}
        disabled={busy}
        aria-busy={busy}
        className="min-w-[156px] gap-2 rounded-xl px-4 font-semibold shadow-sm"
      >
        {busy ? (
          <Loader2
            className="h-4 w-4 animate-spin"
            aria-hidden="true"
          />
        ) : (
          <CreditCard
            className="h-4 w-4"
            aria-hidden="true"
          />
        )}

        {busy
          ? "Preparando..."
          : resume
            ? "Continuar pago"
            : "Pagar ahora"}
      </Button>

      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
        <ShieldCheck
          className="h-3 w-3"
          aria-hidden="true"
        />

        Mercado Pago · Prueba
      </span>

      {error && (
        <p
          role="alert"
          className="max-w-[240px] text-right text-xs text-destructive"
        >
          {error}
        </p>
      )}
    </div>
  );
}