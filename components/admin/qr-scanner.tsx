
"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserQRCodeReader } from "@zxing/browser";
import type { IScannerControls } from "@zxing/browser";
import { Button } from "@/components/ui/button";
import { Camera, X } from "lucide-react";

interface QrScannerProps {
  onScan: (value: string) => void;
  onClose: () => void;
}

export function QrScanner({
  onScan,
  onClose,
}: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    const reader = new BrowserQRCodeReader();
    let controls: IScannerControls | undefined;
    let disposed = false;
    let scanned = false;

    const startCamera = async () => {
      try {
        const video = videoRef.current;
        if (!video) return;

        const scannerControls =
          await reader.decodeFromConstraints(
            {
              audio: false,
              video: {
                facingMode: { ideal: "environment" },
              },
            },
            video,
            (result, _error, scanner) => {
              if (disposed || scanned || !result) return;

              scanned = true;
              scanner.stop();
              onScanRef.current(result.getText());
            }
          );

        if (disposed || scanned) {
          scannerControls.stop();
          return;
        }

        controls = scannerControls;
        setReady(true);
      } catch {
        if (!disposed) {
          setError(
            "No se pudo acceder a la cámara. Verificá los permisos o utilizá el ingreso manual."
          );
        }
      }
    };

    void startCamera();

    return () => {
      disposed = true;
      controls?.stop();
    };
  }, []);

  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <Camera className="h-5 w-5 text-primary" />
          Escanear credencial
        </h3>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Cerrar cámara"
          onClick={onClose}
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

      {!ready && !error && (
        <p className="text-sm text-muted-foreground">
          Iniciando cámara...
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div
        className={`relative mx-auto max-w-sm overflow-hidden rounded-xl bg-black ${
          error ? "hidden" : ""
        }`}
      >
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="aspect-square w-full object-cover"
        />

        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-3/5 w-3/5 rounded-2xl border-2 border-white/80" />
        </div>
      </div>

      {!error && (
        <p className="text-center text-sm text-muted-foreground">
          Ubicá el código QR del socio dentro del recuadro.
        </p>
      )}

      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={onClose}
      >
        Cancelar escaneo
      </Button>
    </div>
  );
}
