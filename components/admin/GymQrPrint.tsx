"use client";

import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

interface GymQrPrintProps {
  gymName: string;
  registerUrl: string;
}

export default function GymQrPrint({
  gymName,
  registerUrl,
}: GymQrPrintProps) {
  const qrRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");

  const handlePrint = () => {
    setError("");

    if (!registerUrl || !qrRef.current) {
      setError("El código QR todavía no está disponible.");
      return;
    }

    const svg = qrRef.current.querySelector("svg");

    if (!svg) {
      setError("No se pudo generar el código QR.");
      return;
    }

    const printWindow = window.open(
      "",
      "_blank",
      "width=900,height=1000"
    );

    if (!printWindow) {
      setError(
        "Permití las ventanas emergentes para imprimir el cartel."
      );
      return;
    }

    try {
      printWindow.opener = null;

      const doc = printWindow.document;

      doc.open();

      doc.write(`
        <!DOCTYPE html>
        <html lang="es">
          <head>
            <meta charset="UTF-8" />
            <meta
              name="viewport"
              content="width=device-width, initial-scale=1.0"
            />
            <title>Kivra - Cartel de autorregistro</title>

            <style>
              @page {
                size: A4 portrait;
                margin: 12mm;
              }

              * {
                box-sizing: border-box;
              }

              html, body {
                margin: 0;
                padding: 0;
                background: #ffffff;
                color: #0f172a;
                font-family: Arial, Helvetica, sans-serif;
              }

              body {
                padding: 24px;
              }

              .poster {
                width: 100%;
                max-width: 180mm;
                margin: 0 auto;
                border: 1px solid #cbd5e1;
                border-radius: 16px;
                overflow: hidden;
                text-align: center;
                break-inside: avoid;
              }

              .header {
                background: #071827;
                padding: 30px 20px;
                color: #ffffff;
              }

              .brand {
                font-size: 42px;
                font-weight: 900;
                letter-spacing: 7px;
                color: #00d5d0;
              }

              .subtitle {
                font-size: 11px;
                letter-spacing: 3px;
                margin-top: 10px;
              }

              .content {
                padding: 30px 24px;
              }

              .gym-name {
                font-size: 30px;
                font-weight: 800;
                margin: 0 0 12px;
                overflow-wrap: anywhere;
              }

              .title {
                font-size: 24px;
                margin: 12px 0;
              }

              .description {
                color: #475569;
                font-size: 15px;
                line-height: 1.6;
              }

              .qr-container {
                width: 100%;
                max-width: 100mm;
                margin: 24px auto;
                padding: 12px;
                border: 2px solid #e2e8f0;
                border-radius: 14px;
                background: #ffffff;
              }

              .qr-container svg {
                display: block;
                width: 100%;
                height: auto;
              }

              .instruction {
                font-size: 19px;
                font-weight: 700;
                margin-bottom: 12px;
              }

              .steps {
                font-size: 14px;
                color: #475569;
                line-height: 1.9;
              }

              .register-url {
                margin-top: 24px;
                font-size: 11px;
                color: #475569;
                overflow-wrap: anywhere;
              }

              .footer {
                border-top: 1px solid #e2e8f0;
                padding: 20px;
                font-size: 12px;
                color: #087f83;
                font-weight: 700;
              }

              .print-controls {
                text-align: center;
                margin: 24px auto;
              }

              .print-button {
                border: 0;
                border-radius: 8px;
                padding: 12px 24px;
                background: #087f83;
                color: white;
                font-size: 15px;
                cursor: pointer;
              }

              @media print {
                body {
                  padding: 0;
                }

                .print-controls {
                  display: none !important;
                }

                * {
                  print-color-adjust: exact;
                  -webkit-print-color-adjust: exact;
                }
              }
            </style>
          </head>

          <body>
            <article class="poster">

              <header class="header">
                <div class="brand">KIVRA</div>
                <div class="subtitle">
                  GESTIÓN DE GIMNASIOS
                </div>
              </header>

              <main class="content">
                <h1 id="gym-name" class="gym-name"></h1>

                <h2 class="title">
                  Registrá tu cuenta
                </h2>

                <p class="description">
                  Escaneá el código QR para registrarte
                  en tu gimnasio y acceder a Kivra.
                </p>

                <div
                  id="qr-container"
                  class="qr-container"
                ></div>

                <div class="instruction">
                  Escaneá con tu celular
                </div>

                <div class="steps">
                  1. Abrí la cámara de tu celular.<br />
                  2. Escaneá el código QR.<br />
                  3. Completá tu registro.
                </div>

                <p
                  id="register-url"
                  class="register-url"
                ></p>
              </main>

              <footer class="footer">
                Powered by Kivra
              </footer>

            </article>

            <div class="print-controls">
              <button
                id="print-button"
                class="print-button"
                type="button"
              >
                Imprimir / Guardar PDF
              </button>
            </div>
          </body>
        </html>
      `);

      doc.close();

      // Insertar datos dinámicos como texto seguro.
      const nameElement = doc.getElementById("gym-name");

      if (nameElement) {
        nameElement.textContent =
          gymName.trim() || "Tu gimnasio";
      }

      const urlElement = doc.getElementById("register-url");

      if (urlElement) {
        urlElement.textContent = registerUrl;
      }

      // Importar el QR vectorial al documento de impresión.
      const qrContainer = doc.getElementById("qr-container");

      if (!qrContainer) {
        throw new Error("Contenedor QR no disponible.");
      }

      qrContainer.appendChild(
        doc.importNode(svg, true)
      );

      doc
        .getElementById("print-button")
        ?.addEventListener("click", () => {
          printWindow.focus();
          printWindow.print();
        });

      printWindow.focus();

      printWindow.setTimeout(() => {
        if (!printWindow.closed) {
          printWindow.print();
        }
      }, 350);

    } catch (err) {
      console.error("[GymQrPrint]", err);

      printWindow.close();

      setError(
        "No se pudo preparar el cartel para imprimir."
      );
    }
  };

  return (
    <div className="space-y-2">
      {registerUrl && (
        <div
          ref={qrRef}
          className="hidden"
          aria-hidden="true"
        >
          <QRCodeSVG
            value={registerUrl}
            size={400}
            level="H"
            includeMargin={true}
            bgColor="#ffffff"
            fgColor="#000000"
          />
        </div>
      )}

      <Button
        type="button"
        onClick={handlePrint}
        disabled={!registerUrl}
        className="bg-primary hover:bg-primary/90 text-black font-bold gap-2 rounded-xl h-11"
      >
        <Printer className="w-4 h-4" />
        Imprimir Cartel QR
      </Button>

      {error && (
        <p
          role="alert"
          className="text-sm text-red-400"
        >
          {error}
        </p>
      )}
    </div>
  );
}