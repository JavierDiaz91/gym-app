
"use client";

import { QRCodeSVG } from "qrcode.react";
import { QrCode, ShieldCheck } from "lucide-react";
import { createMemberQr } from "@/lib/member-qr";

interface MemberCredentialProps {
  gymId: number;
  memberId: number;
  memberName: string;
}

export function MemberCredential({
  gymId,
  memberId,
  memberName,
}: MemberCredentialProps) {
  return (
    <section className="rounded-xl border border-border bg-card text-card-foreground p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-2">
        <QrCode className="h-5 w-5 text-primary" />
        <h2 className="font-semibold">
          Mi credencial de ingreso
        </h2>
      </div>

      <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-8">
        <div className="shrink-0 rounded-xl bg-white p-2">
          <QRCodeSVG
            value={createMemberQr(gymId, memberId)}
            size={168}
            level="M"
            marginSize={4}
            bgColor="#FFFFFF"
            fgColor="#000000"
            title="Credencial de ingreso Kivra"
          />
        </div>

        <div className="min-w-0 space-y-2 text-center sm:text-left">
          <p className="text-lg font-bold break-words">
            {memberName}
          </p>

          <p className="text-sm text-muted-foreground">
            ID de socio: {memberId}
          </p>

          <p className="text-sm text-muted-foreground">
            Presentá este código QR en recepción para
            registrar tu ingreso al gimnasio.
          </p>

          <div className="flex items-center justify-center gap-2 pt-2 text-xs text-muted-foreground sm:justify-start">
            <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
            El acceso se valida al momento del ingreso.
          </div>
        </div>
      </div>
    </section>
  );
}
