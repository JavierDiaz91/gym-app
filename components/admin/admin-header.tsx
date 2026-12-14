"use client";

import { usePathname } from "next/navigation";
import { Building2 } from "lucide-react";
import { NotificationCenter } from "@/components/admin/notification-center";

export function AdminHeader({ gymName }: { gymName: string }) {
  const dashboard = usePathname() === "/admin";
  return (
    <header className="flex min-w-0 items-center justify-between gap-3 border-b border-border pb-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Building2 className="size-4 shrink-0 text-primary" />
          <span className="truncate">{gymName}</span>
        </div>
        {dashboard && <p className="mt-1 text-xs text-muted-foreground">Espacio de administración</p>}
      </div>
      <NotificationCenter />
    </header>
  );
}
