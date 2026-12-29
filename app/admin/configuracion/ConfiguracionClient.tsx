"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import BillingPolicyDraft from "./BillingPolicyDraft";
import GymQrPrint from "@/components/admin/GymQrPrint";
import { QRCodeSVG } from "qrcode.react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QrCode, Copy, Check, Loader2, Plus, Trash2, Building2, Clock, Bell, Settings, Save, Wallet } from "lucide-react";
import { toast } from "sonner";

const SETTINGS_URL = "/api/admin/gym-settings";

const DAY_GROUPS = [
  { key: "lun_vie", label: "Lunes a viernes" },
  { key: "sabado", label: "Sábado" },
  { key: "domingo", label: "Domingo" },
] as const;
type DayGroup = typeof DAY_GROUPS[number]["key"];
type RangeUI = { id: string; openTime: string; closeTime: string };
type DayUI = { isClosed: boolean; ranges: RangeUI[] };
type ScheduleItem = { day_group: string; is_closed: boolean; ranges: unknown };
const newRange = (): RangeUI => ({ id: crypto.randomUUID(), openTime: "", closeTime: "" });
const validTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

interface HolidayItem {
  id?: number | string;
  fecha?: string;
  motivo?: string;
}

interface FeriadoUI {
  id: string;
  fecha: string;
  motivo: string;
}

export default function ConfiguracionClient({ gymId, billingPolicyDraftsEnabled = false }: { gymId: number; billingPolicyDraftsEnabled?: boolean }) {
  const router = useRouter();
  const [baseUrl, setBaseUrl] = useState<string>("");
  const [mounted, setMounted] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const [generalReady, setGeneralReady] = useState(false);
  const [horariosReady, setHorariosReady] = useState(false);
  const [generalError, setGeneralError] = useState("");
  const [horariosError, setHorariosError] = useState("");
  const [copyError, setCopyError] = useState("");
  const [savedGymName, setSavedGymName] = useState("");

  // Estados de carga
  const [loadingGeneral, setLoadingGeneral] = useState<boolean>(false);
  const [loadingHorarios, setLoadingHorarios] = useState<boolean>(false);
  const [loadingNotif, setLoadingNotif] = useState<boolean>(false);


  // Formulario General
  const [generalForm, setGeneralForm] = useState({
    name: "",
    phone: "",
    address: "",
    email: "",
  });

  // Estado de horarios
  const [horariosForm, setHorariosForm] = useState<Record<DayGroup, DayUI>>({
    lun_vie: { isClosed: false, ranges: [] },
    sabado: { isClosed: false, ranges: [] },
    domingo: { isClosed: true, ranges: [] },
  });

  const updateDay = (key: DayGroup, update: (day: DayUI) => DayUI) => {
    setHorariosForm(prev => ({ ...prev, [key]: update(prev[key]) }));
  };

  // Estado de feriados
  const [feriados, setFeriados] = useState<FeriadoUI[]>([]);

  // Formulario Notificaciones
  const [notifForm, setNotifForm] = useState({
    nuevosRegistros: true,
    membresiasVencer: true,
    pagosRecibidos: true,
    vencidas: true,
    dias: 3,
    reservasClases: true,
  });

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined") {
      setBaseUrl(window.location.origin);
    }
  }, []);

  // Cargar ambos formularios de forma independiente.
  useEffect(() => {
    let active = true;
    setGeneralReady(false);
    setHorariosReady(false);
    setGeneralError("");
    setHorariosError("");
    setSavedGymName("");

    async function loadGeneral() {
      try {
        const res = await fetch(SETTINGS_URL, { cache: "no-store" });
        const result = await res.json();
        if (!res.ok || !result.success || !result.data) {
          throw new Error(result.error || "No se pudo cargar la información general.");
        }
        if (!active) return;
        const gym = result.data;
        setGeneralForm({ name: gym.name ?? "", phone: gym.phone ?? "", address: gym.address ?? "", email: gym.email ?? "" });
        setSavedGymName(gym.name ?? "");
        setGeneralReady(true);
      } catch (error) {
        if (active) setGeneralError(error instanceof Error ? error.message : "No se pudo cargar la información general.");
      }
    }

    async function loadSchedules() {
      try {
        const res = await fetch(`${SETTINGS_URL}/schedules`, { cache: "no-store" });
        const result = await res.json();
        if (!res.ok || !result.success || !Array.isArray(result.data?.schedules) || !Array.isArray(result.data?.holidays)) {
          throw new Error(result.error || "No se pudieron cargar los horarios.");
        }
        if (!active) return;
        const schedules: ScheduleItem[] = result.data.schedules;
        const holidays: HolidayItem[] = result.data.holidays;
        const next = {} as Record<DayGroup, DayUI>;
        for (const { key, label } of DAY_GROUPS) {
          const item = schedules.find(s => s.day_group === key);
          if (!item) {
            next[key] = { isClosed: key === "domingo", ranges: key === "domingo" ? [] : [newRange()] };
            continue;
          }
          if (!Array.isArray(item.ranges) || typeof item.is_closed !== "boolean") {
            throw new Error(`Formato de horarios incompatible: ${label}.`);
          }
          const ranges = item.ranges.map(r => {
            const openTime = r?.open_time ?? r?.openTime;
            const closeTime = r?.close_time ?? r?.closeTime;
            if (!validTime(openTime) || !validTime(closeTime) || openTime >= closeTime) {
              throw new Error(`Rango inválido en ${label}.`);
            }
            return { id: crypto.randomUUID(), openTime, closeTime };
          });
          if ((item.is_closed && ranges.length) || (!item.is_closed && !ranges.length) || ranges.length > 10) {
            throw new Error(`Horarios inconsistentes en ${label}.`);
          }
          next[key] = { isClosed: item.is_closed, ranges: ranges.sort((a,b) => a.openTime.localeCompare(b.openTime)) };
        }
        setHorariosForm(next);
        setFeriados(holidays.map(h => ({ id: String(h.id ?? crypto.randomUUID()), fecha: h.fecha ?? "", motivo: h.motivo ?? "" })));
        setHorariosReady(true);
      } catch (error) {
        if (active) setHorariosError(error instanceof Error ? error.message : "No se pudieron cargar los horarios.");
      }
    }

    void loadGeneral();
    void loadSchedules();
    return () => { active = false; };
  }, [gymId]);

  const handleAddFeriado = () => {
    setFeriados([...feriados, { id: crypto.randomUUID(), fecha: "", motivo: "" }]);
  };

  const handleRemoveFeriado = (id: string) => {
    setFeriados(feriados.filter((f) => f.id !== id));
  };

  const handleUpdateFeriado = (id: string, field: "fecha" | "motivo", value: string) => {
    setFeriados(feriados.map((f) => (f.id === id ? { ...f, [field]: value } : f)));
  };

  const triggerSuccess = (msg: string) => {
    toast.success(msg, { duration: 4000 });
  };

  const registerUrl = mounted ? `${baseUrl}/registro?gym=${gymId}` : "";

  const handleCopy = async () => {
    if (!registerUrl) return;
    setCopyError("");
    try {
      await navigator.clipboard.writeText(registerUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError("No se pudo copiar el enlace. Podés seleccionarlo y copiarlo manualmente.");
    }
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!generalReady || loadingGeneral) return;
    setLoadingGeneral(true);
    setGeneralError("");
    try {
      const res = await fetch(SETTINGS_URL, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(generalForm),
      });
      const result = await res.json();
      if (!res.ok || !result.success || !result.data) {
        throw new Error(result.error || "No se pudo guardar la información general.");
      }
      const gym = result.data;
      setGeneralForm({ name: gym.name ?? "", phone: gym.phone ?? "", address: gym.address ?? "", email: gym.email ?? "" });
      setSavedGymName(gym.name ?? "");
      triggerSuccess("Información general guardada correctamente.");
      router.refresh();
    } catch (error) {
      setGeneralError(error instanceof Error ? error.message : "No se pudo guardar la información general.");
    } finally {
      setLoadingGeneral(false);
    }
  };

  // 3. GUARDAR HORARIOS Y FERIADOS
  const handleSaveHorarios = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!horariosReady || loadingHorarios) return;
    setLoadingHorarios(true);
    setHorariosError("");

    try {
      const schedules = DAY_GROUPS.map(({ key, label }) => {
        const day = horariosForm[key];
        const ranges = day.isClosed ? [] : day.ranges.map(({ openTime, closeTime }) => ({ openTime, closeTime })).sort((a,b) => a.openTime.localeCompare(b.openTime));
        if (!day.isClosed && (ranges.length < 1 || ranges.length > 10)) throw new Error(`${label}: ingresá entre 1 y 10 rangos.`);
        for (let i = 0; i < ranges.length; i++) {
          const r = ranges[i];
          if (!validTime(r.openTime) || !validTime(r.closeTime) || r.openTime >= r.closeTime) throw new Error(`${label}: completá un rango válido; el cierre debe ser posterior a la apertura.`);
          if (i > 0 && ranges[i-1].closeTime > r.openTime) throw new Error(`${label}: los rangos no pueden superponerse.`);
        }
        return { dayGroup: key, isClosed: day.isClosed, ranges };
      });
      const payload = { schedules, holidays: feriados.map(({ fecha, motivo }) => ({ fecha, motivo })) };

      const res = await fetch(`${SETTINGS_URL}/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Error al guardar la configuración");
      }

      triggerSuccess("Horarios y feriados actualizados correctamente.");

      router.refresh();
    } catch (err: unknown) {
      console.error("Error al guardar horarios:", err);
      const errorMessage = err instanceof Error ? err.message : "Error desconocido";
      setHorariosError(errorMessage);
    } finally {
      setLoadingHorarios(false);
    }
  };

  const [notifReady, setNotifReady] = useState(false);
  const [notifError, setNotifError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/admin/notification-preferences", {cache:"no-store"}).then(async r => {
      if (!r.ok) throw new Error();
      const p = await r.json();
      if (active) { setNotifForm({nuevosRegistros:p.new_members,membresiasVencer:p.membership_expiring,vencidas:p.membership_expired,pagosRecibidos:p.payments_received,reservasClases:p.classes_full,dias:p.expiration_days}); setNotifReady(true); }
    }).catch(() => {if(active) setNotifError("No se pudieron cargar las preferencias.");});
    return () => {active=false;};
  }, [gymId]);
  const handleSaveNotificaciones = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoadingNotif(true);
    setNotifError("");
    try {
      const r = await fetch("/api/admin/notification-preferences", {method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({new_members:notifForm.nuevosRegistros,membership_expiring:notifForm.membresiasVencer,membership_expired:notifForm.vencidas,payments_received:notifForm.pagosRecibidos,classes_full:notifForm.reservasClases,expiration_days:notifForm.dias})});
      if (!r.ok) throw new Error();
      triggerSuccess("Preferencias de notificaciones guardadas.");
    } catch {setNotifError("No se pudieron guardar las preferencias.");}
    finally {setLoadingNotif(false);}
  };

  return (
    <div className="space-y-5 min-w-0">
      <section className="rounded-2xl border bg-gradient-to-br from-primary/5 via-card to-card p-5 sm:p-6 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Administración · Preferencias</p>
          <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight" style={{ fontFamily: "var(--font-heading)" }}>Configuración del gimnasio</h1>
          <p className="mt-1 text-sm text-muted-foreground">Personalizá tu sede y administrá sus preferencias.</p>
        </div>
        <Settings className="hidden sm:block size-9 shrink-0 text-primary" aria-hidden="true" />
      </section>

      <Tabs defaultValue="general" className="space-y-6">
        <TabsList className={`bg-card border p-1.5 rounded-2xl !grid !h-auto w-full grid-cols-2 gap-1.5 ${billingPolicyDraftsEnabled ? "sm:grid-cols-3 xl:grid-cols-5" : "sm:grid-cols-4"}`}>
          <TabsTrigger value="general" className="min-w-0 h-11 gap-2 rounded-xl text-xs sm:text-sm data-[state=active]:bg-primary/10 data-[state=active]:text-primary"><Building2 className="size-4 shrink-0" />General</TabsTrigger>
          <TabsTrigger value="qr" className="min-w-0 h-11 gap-2 rounded-xl text-xs sm:text-sm data-[state=active]:bg-primary/10 data-[state=active]:text-primary"><QrCode className="size-4 shrink-0" />Acceso / QR</TabsTrigger>
          <TabsTrigger value="horarios" className="min-w-0 h-11 gap-2 rounded-xl text-xs sm:text-sm data-[state=active]:bg-primary/10 data-[state=active]:text-primary"><Clock className="size-4 shrink-0" />Horarios</TabsTrigger>
          <TabsTrigger value="notificaciones" className="min-w-0 h-11 gap-2 rounded-xl text-xs sm:text-sm data-[state=active]:bg-primary/10 data-[state=active]:text-primary"><Bell className="size-4 shrink-0" />Notificaciones</TabsTrigger>
          {billingPolicyDraftsEnabled && <TabsTrigger value="billing-policy" className="min-w-0 h-11 gap-2 rounded-xl text-xs sm:text-sm data-[state=active]:bg-primary/10 data-[state=active]:text-primary"><Wallet className="size-4 shrink-0" />Cobranza</TabsTrigger>}
        </TabsList>

        {/* Pestaña: GENERAL */}
        {billingPolicyDraftsEnabled && <TabsContent value="billing-policy"><BillingPolicyDraft /></TabsContent>}
        <TabsContent value="general">
          <Card className="rounded-2xl bg-card border-border text-foreground shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-3 text-lg"><span className="rounded-xl bg-primary/10 p-2.5 text-primary"><Building2 className="size-5" /></span>Información del Gimnasio</CardTitle>
              <CardDescription className="text-muted-foreground">Datos básicos de tu negocio</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveGeneral} className="space-y-4">
                {generalError && <p role="alert" className="text-sm text-destructive">{generalError}{!generalReady && " Recargá la página para reintentar."}</p>}
                {!generalReady && !generalError && <p role="status" className="text-sm text-muted-foreground">Cargando configuración...</p>}
                <fieldset disabled={!generalReady || loadingGeneral} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="gymName" className="text-foreground">Nombre del Gimnasio</Label>
                    <Input
                      id="gymName" required maxLength={150}
                      value={generalForm.name}
                      onChange={(e) => setGeneralForm({ ...generalForm, name: e.target.value })}
                      className="bg-muted/30 border-border text-foreground"
                      placeholder="Ej: Kivra Gym"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone" className="text-foreground">Teléfono</Label>
                    <Input
                      id="phone" maxLength={50}
                      value={generalForm.phone}
                      onChange={(e) => setGeneralForm({ ...generalForm, phone: e.target.value })}
                      className="bg-muted/30 border-border text-foreground"
                      placeholder="Ej: (3492) 12-3456"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="address" className="text-foreground">Dirección</Label>
                  <Input
                    id="address" maxLength={500}
                    value={generalForm.address}
                    onChange={(e) => setGeneralForm({ ...generalForm, address: e.target.value })}
                    className="bg-muted/30 border-border text-foreground"
                    placeholder="Ej: Av. Principal 123, Centro"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-foreground">Email de Contacto</Label>
                  <Input
                    id="email" maxLength={255}
                    type="email"
                    value={generalForm.email}
                    onChange={(e) => setGeneralForm({ ...generalForm, email: e.target.value })}
                    className="bg-muted/30 border-border text-foreground"
                    placeholder="Ej: info@tugimnasio.com"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={!generalReady || loadingGeneral}
                  className="w-full sm:w-auto rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold gap-2"
                >
                  {loadingGeneral ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Guardar Cambios
                </Button>
              </fieldset>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Pestaña: ACCESO / QR */}
        <TabsContent value="qr">
          <Card className="rounded-2xl bg-card border-border text-foreground shadow-sm">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-primary/10 border border-primary/30 rounded-xl flex items-center justify-center text-primary">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <CardTitle className="text-xl font-bold text-foreground">Código QR de Auto-Registro</CardTitle>
                  <CardDescription className="text-muted-foreground">
                    Código QR único para que los alumnos escaneen en recepción y se registren en tu gimnasio.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              <div className="flex flex-col md:flex-row items-center gap-4 sm:gap-8 bg-muted/30 p-3 sm:p-6 rounded-2xl border border-border">
                <div className="bg-white p-4 rounded-2xl shadow-sm flex flex-col items-center justify-center flex-shrink-0" id="qr-printable">
                  {registerUrl ? (
                    <QRCodeSVG
                      value={registerUrl}
                      size={200}
                      level="H"
                      includeMargin={true}
                    />
                  ) : (
                    <div className="w-[200px] h-[200px] flex items-center justify-center text-muted-foreground text-xs">
                      Cargando QR...
                    </div>
                  )}
                  <p className="text-[11px] font-black text-black mt-2 uppercase tracking-widest text-center">
                    Escanear para Registrarse
                  </p>
                </div>

                <div className="space-y-4 w-full min-w-0">
                  <div>
                    <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-2">
                      Enlace directo de alta de la sede
                    </Label>
                    <div className="flex items-center gap-2">
                      <Input
                        type="text"
                        readOnly
                        value={registerUrl}
                        className="min-w-0 bg-card border-border text-foreground font-mono text-sm"
                      />
                      <Button
                        variant="outline"
                        onClick={handleCopy}
                        aria-label="Copiar enlace de registro" disabled={!registerUrl}
                        className="border-border hover:bg-muted text-foreground"
                      >
                        {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>

                  {copyError && <p role="alert" className="text-sm text-destructive">{copyError}</p>}
                  <div className="flex flex-wrap gap-3 pt-2">
                    <GymQrPrint gymName={savedGymName} registerUrl={generalReady ? registerUrl : ""} />
                    {!generalReady && <p className="text-sm text-muted-foreground">Cargá la información general para imprimir el cartel.</p>}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Pestaña: HORARIOS */}
        <TabsContent value="horarios">
          <Card className="rounded-2xl bg-card border-border text-foreground shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-3 text-lg"><span className="rounded-xl bg-primary/10 p-2.5 text-primary"><Clock className="size-5" /></span>Horarios de Operación y Feriados</CardTitle>
              <CardDescription className="text-muted-foreground">
                Configurá los horarios de apertura y los cierres especiales que podrán consultar los socios.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-8">
              <form onSubmit={handleSaveHorarios} className="space-y-6">
                {horariosError && <p role="alert" className="text-sm text-destructive">{horariosError}{!horariosReady && " Recargá la página para reintentar."}</p>}
                {!horariosReady && !horariosError && <p role="status" className="text-sm text-muted-foreground">Cargando configuración...</p>}
                <fieldset disabled={!horariosReady || loadingHorarios} className="space-y-6">
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Horarios Semanales</h3>

                  {DAY_GROUPS.map(({ key, label }) => {
                    const day = horariosForm[key];
                    return (
                      <div key={key} className="space-y-3 bg-muted/30 p-4 rounded-xl border border-border">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <Label className="text-foreground font-medium">{label}</Label>
                          <div className="flex items-center gap-2">
                            <Switch aria-label={`Cerrar ${label}`} checked={day.isClosed} onCheckedChange={checked => updateDay(key, d => ({ isClosed: checked, ranges: !checked && !d.ranges.length ? [newRange()] : d.ranges }))} />
                            <span className="text-xs text-muted-foreground">{day.isClosed ? "Cerrado" : "Abierto"}</span>
                          </div>
                        </div>
                        {day.isClosed ? <p className="text-sm text-muted-foreground">El gimnasio permanece cerrado.</p> : <>
                          {day.ranges.map((range, index) => (
                            <div key={range.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 items-end">
                              {([ ["openTime", "Apertura"], ["closeTime", "Cierre"] ] as const).map(([field, title]) => (
                                <div key={field} className="min-w-0 space-y-1">
                                  <Label htmlFor={`${range.id}-${field}`} className="text-xs text-muted-foreground">{title}</Label>
                                  <Input id={`${range.id}-${field}`} type="time" required value={range[field]} className="min-w-0 bg-card border-border text-foreground" onChange={e => { const value = e.target.value; updateDay(key, d => ({ ...d, ranges: d.ranges.map(r => r.id === range.id ? { ...r, [field]: value } : r) })); }} />
                                </div>
                              ))}
                              <Button type="button" variant="ghost" disabled={day.ranges.length <= 1} aria-label={`Eliminar rango ${index + 1} de ${label}`} onClick={() => updateDay(key, d => ({ ...d, ranges: d.ranges.filter(r => r.id !== range.id) }))} className="text-destructive hover:bg-red-500/10"><Trash2 className="w-4 h-4" /></Button>
                            </div>
                          ))}
                          <Button type="button" variant="outline" disabled={day.ranges.length >= 10} onClick={() => updateDay(key, d => ({ ...d, ranges: [...d.ranges, newRange()] }))} className="border-border text-primary gap-2"><Plus className="w-4 h-4" /> Agregar rango horario</Button>
                        </>}
                      </div>
                    );
                  })}
                </div>

                {/* Cierres Especiales / Feriados */}
                <div className="space-y-4 pt-4 border-t border-border">
                  <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3 sm:p-4">
                    <div>
                      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Feriados y Cierres Especiales</h3>
                      <p className="text-xs text-muted-foreground">Los alumnos podrán consultar estas fechas en Horarios.</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleAddFeriado}
                      className="border-border hover:bg-muted text-foreground text-xs gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Agregar Fecha
                    </Button>
                  </div>

                  {feriados.length === 0 ? (
                    <p className="text-xs text-muted-foreground italic bg-muted/30 p-4 rounded-xl border border-border text-center">
                      No hay feriados ni cierres programados.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {feriados.map((f) => (
                        <div key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[160px_minmax(0,1fr)_auto] items-center gap-3 bg-muted/30 p-3 rounded-xl border border-border">
                          <Input
                            type="date" required
                            value={f.fecha}
                            onChange={(e) => handleUpdateFeriado(f.id, "fecha", e.target.value)}
                            aria-label="Fecha del cierre" className="col-span-2 sm:col-span-1 min-w-0 w-full bg-card border-border text-foreground"
                          />
                          <Input
                            type="text"
                            required maxLength={255}
                            placeholder="Ej: Año Nuevo / Mantenimiento"
                            value={f.motivo}
                            onChange={(e) => handleUpdateFeriado(f.id, "motivo", e.target.value)}
                            aria-label="Motivo del cierre" className="min-w-0 bg-card border-border text-foreground"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label="Eliminar cierre especial" onClick={() => handleRemoveFeriado(f.id)}
                            className="text-destructive hover:text-destructive hover:bg-red-500/10 p-2 h-auto"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={!horariosReady || loadingHorarios}
                  className="w-full sm:w-auto rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold gap-2"
                >
                  {loadingHorarios ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Guardar Horarios y Feriados
                </Button>
              </fieldset>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Pestaña: NOTIFICACIONES */}
        <TabsContent value="notificaciones">
          <Card className="rounded-2xl bg-card border-border text-foreground shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-3 text-lg"><span className="rounded-xl bg-primary/10 p-2.5 text-primary"><Bell className="size-5" /></span>Preferencias de Notificaciones</CardTitle>
              <CardDescription className="text-muted-foreground">Configurá las alertas del sistema</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveNotificaciones} className="space-y-6">
{!notifReady && !notifError && <p role="status" className="text-sm text-muted-foreground">Cargando preferencias...</p>}
{notifError && <p role="alert" className="text-destructive">{notifError}</p>}
<fieldset disabled={!notifReady || loadingNotif} className="space-y-6">
                <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3 sm:p-4">
                  <div>
                    <Label className="text-foreground">Nuevos registros</Label>
                    <p className="text-sm text-muted-foreground">Recibir notificación cuando se registre un nuevo miembro</p>
                  </div>
                  <Switch
                    aria-label="Nuevos registros" className="shrink-0" checked={notifForm.nuevosRegistros}
                    onCheckedChange={(checked) => setNotifForm({ ...notifForm, nuevosRegistros: checked })}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3 sm:p-4">
                  <div>
                    <Label className="text-foreground">Membresías por vencer</Label>
                    <p className="text-sm text-muted-foreground">Alertas de membresías próximas a expirar</p>
                  </div>
                  <Switch
                    aria-label="Membresías por vencer" className="shrink-0" checked={notifForm.membresiasVencer}
                    onCheckedChange={(checked) => setNotifForm({ ...notifForm, membresiasVencer: checked })}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3 sm:p-4">
                  <div>
                    <Label className="text-foreground">Pagos recibidos</Label>
                    <p className="text-sm text-muted-foreground">Notificación de cada pago procesado</p>
                  </div>
                  <Switch
                    aria-label="Pagos recibidos" className="shrink-0" checked={notifForm.pagosRecibidos}
                    onCheckedChange={(checked) => setNotifForm({ ...notifForm, pagosRecibidos: checked })}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3 sm:p-4">
                  <div>
                    <Label className="text-foreground">Reservas de clases</Label>
                    <p className="text-sm text-muted-foreground">Alertas cuando se llene una clase</p>
                  </div>
                  <Switch
                    aria-label="Reservas de clases" className="shrink-0" checked={notifForm.reservasClases}
                    onCheckedChange={(checked) => setNotifForm({ ...notifForm, reservasClases: checked })}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3 sm:p-4"><Label htmlFor="expired-alert">Membresías vencidas</Label><Switch id="expired-alert" checked={notifForm.vencidas} onCheckedChange={v => setNotifForm(p => ({...p,vencidas:v}))}/></div>
                <div className="space-y-2"><Label htmlFor="expiration-days">Días de anticipación</Label><Input id="expiration-days" type="number" min={1} max={30} required value={notifForm.dias} onChange={e => setNotifForm(p => ({...p,dias:Number(e.target.value)}))}/></div>
                </fieldset>
                <Button
                  type="submit"
                  disabled={loadingNotif || !notifReady}
                  className="w-full sm:w-auto rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold gap-2"
                >
                  {loadingNotif ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Guardar Preferencias
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

