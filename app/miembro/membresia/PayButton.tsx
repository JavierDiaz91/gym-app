
"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { createMercadoPagoPreferenceAction } from "@/app/actions";
import {
  AlertTriangle,
  CreditCard,
  Loader2,
  Lock,
} from "lucide-react";

interface PayButtonProps {
  memberId?: number;
  planId?: number;
  price?: number;
  label?: string;
  available: boolean;
}

const unavailableCodes = new Set([
  "MP_ACCOUNT_DISCONNECTED",
  "MP_ACCOUNT_NOT_CONNECTED",
  "MP_RECONNECT_REQUIRED",
  "MP_AUTHORIZATION_CHANGED",
  "ACCOUNT_NOT_CONNECTED",
  "RECONNECT_REQUIRED",
  "TOKEN_MODE_MISMATCH",
]);

export function PayButton({
  memberId,
  planId,
  price = 0,
  label = "Pagar ahora",
  available,
}: PayButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  const inProgress = useRef(false);

  const paymentAvailable = available && !blocked;

  const invalidPayment =
    !memberId ||
    !planId ||
    !Number.isFinite(price) ||
    price <= 0;

  const handlePayment = async () => {
    if (
      inProgress.current ||
      !paymentAvailable ||
      invalidPayment ||
      !memberId ||
      !planId
    ) {
      return;
    }

    inProgress.current = true;
    setLoading(true);
    setError(null);

    let redirecting = false;

    try {
      const result =
        await createMercadoPagoPreferenceAction(
          memberId,
          planId
        );

      if (!result.success) {
        if (
          result.code &&
          unavailableCodes.has(result.code)
        ) {
          setBlocked(true);
          return;
        }

        setError(
          result.error ||
            "No se pudo generar el pago. Intentá nuevamente."
        );

        return;
      }

      const checkoutUrl =
        result.checkout_url ||
        result.sandbox_init_point ||
        result.init_point;

      if (!checkoutUrl) {
        setError(
          "No se pudo obtener el enlace de pago. Intentá nuevamente."
        );
        return;
      }

      window.location.href = checkoutUrl;
      redirecting = true;

    } catch {
      setError(
        "No se pudo iniciar el pago. Intentá nuevamente en unos instantes."
      );
    } finally {
      if (!redirecting) {
        inProgress.current = false;
        setLoading(false);
      }
    }
  };

  return (
    <div className="w-full min-w-0 space-y-3 md:w-auto">

      {!paymentAvailable && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />

            <div className="space-y-1">
              <p className="font-semibold text-amber-700 dark:text-amber-400">
                Pagos online temporalmente no disponibles
              </p>

              <p className="text-xs leading-relaxed text-muted-foreground">
                Contactá con la administración de tu
                gimnasio para abonar o renovar tu
                membresía.
              </p>
            </div>
          </div>
        </div>
      )}

      {error && paymentAvailable && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-400"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Button
        type="button"
        onClick={handlePayment}
        disabled={
          loading ||
          !paymentAvailable ||
          invalidPayment
        }
        aria-busy={loading}
        size="default"
        className="w-full gap-2 rounded-lg bg-emerald-600 font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Generando pago...
          </>
        ) : !paymentAvailable ? (
          <>
            <Lock className="h-4 w-4" />
            {label}
          </>
        ) : (
          <>
            <CreditCard className="h-4 w-4" />
            {label}
          </>
        )}
      </Button>
    </div>
  );
}
