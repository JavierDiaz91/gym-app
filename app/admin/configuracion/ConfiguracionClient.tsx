"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import GymQrPrint from "@/components/admin/GymQrPrint";
import { QRCodeSVG } from "qrcode.react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QrCode, Copy, Check, Loader2, Plus, Trash2 } from "lucide-react";

const SETTINGS_URL = "/api/admin/gym-settings";

interface ScheduleItem {
  day_group: string;
  open_time?: string;
  close_time?: string;
  is_closed?: boolean;
}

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

export default function ConfiguracionClient({ gymId }: { gymId: number }) {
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

  // Mensaje de éxito global
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  // Formulario General
  const [generalForm, setGeneralForm] = useState({
    name: "",
    phone: "",
    address: "",
    email: "",
  });

  // Estado de horarios
  const [horariosForm, setHorariosForm] = useState({
    lunVieApertura: "06:00",
    lunVieCierre: "22:00",
    lunVieCerrado: false,
    sabApertura: "07:00",
    sabCierre: "20:00",
    sabCerrado: false,
    domApertura: "08:00",
    domCierre: "14:00",
    domCerrado: true,
  });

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
        const lunVie = schedules.find(s => s.day_group === "lun_vie");
        const sab = schedules.find(s => s.day_group === "sabado");
        const dom = schedules.find(s => s.day_group === "domingo");
        setHorariosForm({
          lunVieApertura: lunVie?.open_time || "06:00",
          lunVieCierre: lunVie?.close_time || "22:00",
          lunVieCerrado: lunVie?.is_closed ?? false,
          sabApertura: sab?.open_time || "07:00",
          sabCierre: sab?.close_time || "20:00",
          sabCerrado: sab?.is_closed ?? false,
          domApertura: dom?.open_time || "08:00",
          domCierre: dom?.close_time || "14:00",
          domCerrado: dom?.is_closed ?? true,
        });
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
    setSavedMessage(msg);
    setTimeout(() => setSavedMessage(null), 3000);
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
    setSavedMessage(null);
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
    setSavedMessage(null);

    try {
      const payload = {
        schedules: [
          {
            dayGroup: "lun_vie",
            openTime: horariosForm.lunVieApertura,
            closeTime: horariosForm.lunVieCierre,
            isClosed: horariosForm.lunVieCerrado,
          },
          {
            dayGroup: "sabado",
            openTime: horariosForm.sabApertura,
            closeTime: horariosForm.sabCierre,
            isClosed: horariosForm.sabCerrado,
          },
          {
            dayGroup: "domingo",
            openTime: horariosForm.domApertura,
            closeTime: horariosForm.domCierre,
            isClosed: horariosForm.domCerrado,
          },
        ],
        holidays: feriados.map(({ fecha, motivo }) => ({ fecha, motivo })),
      };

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
    <div className="space-y-8 text-gray-100">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1
            className="text-3xl font-bold tracking-tight text-white"
            style={{ fontFamily: "var(--font-heading)" }}
          >
            Configuración
          </h1>
          <p className="text-gray-400">
            Administrá la configuración del sistema y accesos de tu sede
          </p>
        </div>

        {savedMessage && (
          <div role="status" className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-2 rounded-xl text-sm font-medium animate-in fade-in flex items-center gap-2">
            <Check className="w-4 h-4" />
            {savedMessage}
          </div>
        )}
      </div>

      <Tabs defaultValue="general" className="space-y-6">
        <TabsList className="bg-[#14171d] border border-gray-800 p-1 rounded-xl !grid !h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="qr">Acceso / QR</TabsTrigger>
          <TabsTrigger value="horarios">Horarios</TabsTrigger>
          <TabsTrigger value="notificaciones">Notificaciones</TabsTrigger>
        </TabsList>

        {/* Pestaña: GENERAL */}
        <TabsContent value="general">
          <Card className="bg-[#14171d] border-gray-800 text-gray-100">
            <CardHeader>
              <CardTitle className="text-white">Información del Gimnasio</CardTitle>
              <CardDescription className="text-gray-400">Datos básicos de tu negocio</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveGeneral} className="space-y-4">
                {generalError && <p role="alert" className="text-sm text-red-400">{generalError}{!generalReady && " Recargá la página para reintentar."}</p>}
                {!generalReady && !generalError && <p role="status" className="text-sm text-gray-400">Cargando configuración...</p>}
                <fieldset disabled={!generalReady || loadingGeneral} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="gymName" className="text-gray-300">Nombre del Gimnasio</Label>
                    <Input
                      id="gymName" required maxLength={150}
                      value={generalForm.name}
                      onChange={(e) => setGeneralForm({ ...generalForm, name: e.target.value })}
                      className="bg-[#0d0f12] border-gray-800 text-white"
                      placeholder="Ej: Kivra Gym"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone" className="text-gray-300">Teléfono</Label>
                    <Input
                      id="phone" maxLength={50}
                      value={generalForm.phone}
                      onChange={(e) => setGeneralForm({ ...generalForm, phone: e.target.value })}
                      className="bg-[#0d0f12] border-gray-800 text-white"
                      placeholder="Ej: (3492) 12-3456"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="address" className="text-gray-300">Dirección</Label>
                  <Input
                    id="address" maxLength={500}
                    value={generalForm.address}
                    onChange={(e) => setGeneralForm({ ...generalForm, address: e.target.value })}
                    className="bg-[#0d0f12] border-gray-800 text-white"
                    placeholder="Ej: Av. Principal 123, Centro"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-gray-300">Email de Contacto</Label>
                  <Input
                    id="email" maxLength={255}
                    type="email"
                    value={generalForm.email}
                    onChange={(e) => setGeneralForm({ ...generalForm, email: e.target.value })}
                    className="bg-[#0d0f12] border-gray-800 text-white"
                    placeholder="Ej: info@tugimnasio.com"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={!generalReady || loadingGeneral}
                  className="bg-primary hover:bg-primary/90 text-black font-bold gap-2"
                >
                  {loadingGeneral && <Loader2 className="w-4 h-4 animate-spin" />}
                  Guardar Cambios
                </Button>
              </fieldset>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Pestaña: ACCESO / QR */}
        <TabsContent value="qr">
          <Card className="bg-[#14171d] border-gray-800 text-gray-100 shadow-2xl">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-primary/10 border border-primary/30 rounded-xl flex items-center justify-center text-primary">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <CardTitle className="text-xl font-bold text-white">Código QR de Auto-Registro</CardTitle>
                  <CardDescription className="text-gray-400">
                    Código QR único para que los alumnos escaneen en recepción y se registren en tu gimnasio.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              <div className="flex flex-col md:flex-row items-center gap-4 sm:gap-8 bg-[#0d0f12] p-3 sm:p-6 rounded-2xl border border-gray-800">
                <div className="bg-white p-4 rounded-2xl shadow-xl flex flex-col items-center justify-center flex-shrink-0" id="qr-printable">
                  {registerUrl ? (
                    <QRCodeSVG
                      value={registerUrl}
                      size={200}
                      level="H"
                      includeMargin={true}
                    />
                  ) : (
                    <div className="w-[200px] h-[200px] flex items-center justify-center text-gray-400 text-xs">
                      Cargando QR...
                    </div>
                  )}
                  <p className="text-[11px] font-black text-black mt-2 uppercase tracking-widest text-center">
                    Escanear para Registrarse
                  </p>
                </div>

                <div className="space-y-4 w-full">
                  <div>
                    <Label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-2">
                      Enlace directo de alta de la sede
                    </Label>
                    <div className="flex items-center gap-2">
                      <Input
                        type="text"
                        readOnly
                        value={registerUrl}
                        className="bg-[#14171d] border-gray-800 text-gray-300 font-mono text-sm"
                      />
                      <Button
                        variant="outline"
                        onClick={handleCopy}
                        className="border-gray-800 hover:bg-gray-800 text-gray-200"
                      >
                        {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>

                  {copyError && <p role="alert" className="text-sm text-red-400">{copyError}</p>}
                  <div className="flex flex-wrap gap-3 pt-2">
                    <GymQrPrint gymName={savedGymName} registerUrl={generalReady ? registerUrl : ""} />
                    {!generalReady && <p className="text-sm text-gray-400">Cargá la información general para imprimir el cartel.</p>}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Pestaña: HORARIOS */}
        <TabsContent value="horarios">
          <Card className="bg-[#14171d] border-gray-800 text-gray-100">
            <CardHeader>
              <CardTitle className="text-white">Horarios de Operación y Feriados</CardTitle>
              <CardDescription className="text-gray-400">
                Define los horarios de apertura y los días festivos o cierres especiales para notificar a los socios.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-8">
              <form onSubmit={handleSaveHorarios} className="space-y-6">
                {horariosError && <p role="alert" className="text-sm text-red-400">{horariosError}{!horariosReady && " Recargá la página para reintentar."}</p>}
                {!horariosReady && !horariosError && <p role="status" className="text-sm text-gray-400">Cargando configuración...</p>}
                <fieldset disabled={!horariosReady || loadingHorarios} className="space-y-6">
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Horarios Semanales</h3>

                  {/* Lunes a Viernes */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-center bg-[#0d0f12] p-3 rounded-xl border border-gray-800">
                    <Label className="text-gray-200 font-medium">Lunes a Viernes</Label>
                    <Input
                      type="time"
                      value={horariosForm.lunVieApertura}
                      onChange={(e) => setHorariosForm({ ...horariosForm, lunVieApertura: e.target.value })}
                      disabled={horariosForm.lunVieCerrado}
                      className="bg-[#14171d] border-gray-800 text-white disabled:opacity-40"
                    />
                    <Input
                      type="time"
                      value={horariosForm.lunVieCierre}
                      onChange={(e) => setHorariosForm({ ...horariosForm, lunVieCierre: e.target.value })}
                      disabled={horariosForm.lunVieCerrado}
                      className="bg-[#14171d] border-gray-800 text-white disabled:opacity-40"
                    />
                    <div className="flex items-center gap-2 justify-end sm:justify-start">
                      <Switch
                        checked={horariosForm.lunVieCerrado}
                        onCheckedChange={(checked) => setHorariosForm({ ...horariosForm, lunVieCerrado: checked })}
                      />
                      <span className="text-xs text-gray-400">{horariosForm.lunVieCerrado ? "Cerrado" : "Abierto"}</span>
                    </div>
                  </div>

                  {/* Sábado */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-center bg-[#0d0f12] p-3 rounded-xl border border-gray-800">
                    <Label className="text-gray-200 font-medium">Sábado</Label>
                    <Input
                      type="time"
                      value={horariosForm.sabApertura}
                      onChange={(e) => setHorariosForm({ ...horariosForm, sabApertura: e.target.value })}
                      disabled={horariosForm.sabCerrado}
                      className="bg-[#14171d] border-gray-800 text-white disabled:opacity-40"
                    />
                    <Input
                      type="time"
                      value={horariosForm.sabCierre}
                      onChange={(e) => setHorariosForm({ ...horariosForm, sabCierre: e.target.value })}
                      disabled={horariosForm.sabCerrado}
                      className="bg-[#14171d] border-gray-800 text-white disabled:opacity-40"
                    />
                    <div className="flex items-center gap-2 justify-end sm:justify-start">
                      <Switch
                        checked={horariosForm.sabCerrado}
                        onCheckedChange={(checked) => setHorariosForm({ ...horariosForm, sabCerrado: checked })}
                      />
                      <span className="text-xs text-gray-400">{horariosForm.sabCerrado ? "Cerrado" : "Abierto"}</span>
                    </div>
                  </div>

                  {/* Domingo */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-center bg-[#0d0f12] p-3 rounded-xl border border-gray-800">
                    <Label className="text-gray-200 font-medium">Domingo</Label>
                    <Input
                      type="time"
                      value={horariosForm.domApertura}
                      onChange={(e) => setHorariosForm({ ...horariosForm, domApertura: e.target.value })}
                      disabled={horariosForm.domCerrado}
                      className="bg-[#14171d] border-gray-800 text-white disabled:opacity-40"
                    />
                    <Input
                      type="time"
                      value={horariosForm.domCierre}
                      onChange={(e) => setHorariosForm({ ...horariosForm, domCierre: e.target.value })}
                      disabled={horariosForm.domCerrado}
                      className="bg-[#14171d] border-gray-800 text-white disabled:opacity-40"
                    />
                    <div className="flex items-center gap-2 justify-end sm:justify-start">
                      <Switch
                        checked={horariosForm.domCerrado}
                        onCheckedChange={(checked) => setHorariosForm({ ...horariosForm, domCerrado: checked })}
                      />
                      <span className="text-xs text-gray-400">{horariosForm.domCerrado ? "Cerrado" : "Abierto"}</span>
                    </div>
                  </div>
                </div>

                {/* Cierres Especiales / Feriados */}
                <div className="space-y-4 pt-4 border-t border-gray-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Feriados y Cierres Especiales</h3>
                      <p className="text-xs text-gray-500">Se mostrarán avisos automáticos en la app de los alumnos.</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleAddFeriado}
                      className="border-gray-800 hover:bg-gray-800 text-gray-300 text-xs gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Agregar Fecha
                    </Button>
                  </div>

                  {feriados.length === 0 ? (
                    <p className="text-xs text-gray-500 italic bg-[#0d0f12] p-4 rounded-xl border border-gray-800 text-center">
                      No hay feriados ni cierres programados.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {feriados.map((f) => (
                        <div key={f.id} className="flex flex-wrap items-center gap-3 bg-[#0d0f12] p-3 rounded-xl border border-gray-800">
                          <Input
                            type="date" required
                            value={f.fecha}
                            onChange={(e) => handleUpdateFeriado(f.id, "fecha", e.target.value)}
                            className="bg-[#14171d] border-gray-800 text-white w-auto"
                          />
                          <Input
                            type="text"
                            required maxLength={255}
                            placeholder="Ej: Año Nuevo / Mantenimiento"
                            value={f.motivo}
                            onChange={(e) => handleUpdateFeriado(f.id, "motivo", e.target.value)}
                            className="bg-[#14171d] border-gray-800 text-white flex-1"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => handleRemoveFeriado(f.id)}
                            className="text-red-400 hover:text-red-300 hover:bg-red-500/10 p-2 h-auto"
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
                  className="bg-primary hover:bg-primary/90 text-black font-bold gap-2"
                >
                  {loadingHorarios && <Loader2 className="w-4 h-4 animate-spin" />}
                  Guardar Horarios y Feriados
                </Button>
              </fieldset>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Pestaña: NOTIFICACIONES */}
        <TabsContent value="notificaciones">
          <Card className="bg-[#14171d] border-gray-800 text-gray-100">
            <CardHeader>
              <CardTitle className="text-white">Preferencias de Notificaciones</CardTitle>
              <CardDescription className="text-gray-400">Configurá las alertas del sistema</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveNotificaciones} className="space-y-6">
{notifError && <p role="alert" className="text-red-400">{notifError}</p>}
<fieldset disabled={!notifReady || loadingNotif} className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Label className="text-white">Nuevos registros</Label>
                    <p className="text-sm text-gray-400">Recibir notificación cuando se registre un nuevo miembro</p>
                  </div>
                  <Switch
                    checked={notifForm.nuevosRegistros}
                    onCheckedChange={(checked) => setNotifForm({ ...notifForm, nuevosRegistros: checked })}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Label className="text-white">Membresías por vencer</Label>
                    <p className="text-sm text-gray-400">Alertas de membresías próximas a expirar</p>
                  </div>
                  <Switch
                    checked={notifForm.membresiasVencer}
                    onCheckedChange={(checked) => setNotifForm({ ...notifForm, membresiasVencer: checked })}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Label className="text-white">Pagos recibidos</Label>
                    <p className="text-sm text-gray-400">Notificación de cada pago procesado</p>
                  </div>
                  <Switch
                    checked={notifForm.pagosRecibidos}
                    onCheckedChange={(checked) => setNotifForm({ ...notifForm, pagosRecibidos: checked })}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Label className="text-white">Reservas de clases</Label>
                    <p className="text-sm text-gray-400">Alertas cuando se llene una clase</p>
                  </div>
                  <Switch
                    checked={notifForm.reservasClases}
                    onCheckedChange={(checked) => setNotifForm({ ...notifForm, reservasClases: checked })}
                  />
                </div>
                <div className="flex items-center justify-between gap-3"><Label htmlFor="expired-alert">Membresías vencidas</Label><Switch id="expired-alert" checked={notifForm.vencidas} onCheckedChange={v => setNotifForm(p => ({...p,vencidas:v}))}/></div>
                <div className="space-y-2"><Label htmlFor="expiration-days">Días de anticipación</Label><Input id="expiration-days" type="number" min={1} max={30} required value={notifForm.dias} onChange={e => setNotifForm(p => ({...p,dias:Number(e.target.value)}))}/></div>
                </fieldset>
                <Button
                  type="submit"
                  disabled={loadingNotif || !notifReady}
                  className="bg-primary hover:bg-primary/90 text-black font-bold gap-2"
                >
                  {loadingNotif && <Loader2 className="w-4 h-4 animate-spin" />}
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
