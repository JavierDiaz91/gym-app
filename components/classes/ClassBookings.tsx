"use client";
import { useEffect, useRef, useState } from "react";
import { getClassBookings,reserveGymClass,cancelGymClassBooking,markClassAttendance } from "@/app/class-booking-actions";

type Schedule={id:number;class_id:number;day_of_week:number;start_time:string;is_active:boolean};
type ClassItem={id:number;name:string;is_active:boolean};
type Data=Awaited<ReturnType<typeof getClassBookings>>;
function nextDate(day:number) {
 const d=new Date();const diff=(day-d.getDay()+7)%7;d.setDate(d.getDate()+diff);
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
}
export default function ClassBookings({schedules,classes,target}:{schedules:Schedule[];classes:ClassItem[];target?:{scheduleId:number;date:string;key:number}|null}) {
 const available=schedules.filter(s=>s.is_active&&classes.some(c=>c.id===s.class_id&&c.is_active));
 const [scheduleId,setScheduleId]=useState(available[0]?.id??0);
 const selected=available.find(s=>s.id===scheduleId);
 const [date,setDate]=useState(selected?nextDate(selected.day_of_week):"");
 const [data,setData]=useState<Data|null>(null);
 const [memberId,setMemberId]=useState(0);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const sectionRef=useRef<HTMLElement>(null);
 useEffect(()=>{if(!target)return;setScheduleId(target.scheduleId);setDate(target.date);setData(null);setMemberId(0);setMessage("");let active=true;setBusy(true);getClassBookings(target.scheduleId,target.date).then(result=>{if(active)setData(result)}).catch(()=>{if(active)setMessage("No se pudieron cargar las reservas")}).finally(()=>{if(active)setBusy(false)});sectionRef.current?.scrollIntoView({behavior:"smooth",block:"start"});return()=>{active=false}},[target]);
 async function mark(id:number,status:"present"|"absent"){setBusy(true);setMessage("");try{const r=await markClassAttendance(id,status);if(r.error)setMessage(r.error);else await load()}catch{setMessage("No se pudo registrar la asistencia")}finally{setBusy(false)}}
 const input="min-w-0 max-w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground";
 async function load(id=scheduleId,day=date){setBusy(true);setMessage("");try{setData(await getClassBookings(id,day))}catch{setData(null);setMessage("No se pudieron cargar las reservas")}finally{setBusy(false)}}
 async function reserve(){setBusy(true);try{const r=await reserveGymClass(scheduleId,memberId,date);if(r.error)setMessage(r.error);else await load()}catch{setMessage("Error al reservar")}finally{setBusy(false)}}
 async function cancel(id:number){setBusy(true);try{const r=await cancelGymClassBooking(id);if(r.error)setMessage(r.error);else await load()}catch{setMessage("Error al cancelar")}finally{setBusy(false)}}
 return <section ref={sectionRef} id="reservas-y-cupos" className="scroll-mt-6 rounded-2xl border border-border bg-card p-3 sm:p-5 space-y-4">
 <div><h2 className="text-xl font-bold">Reservas y cupos</h2><p className="text-sm text-muted-foreground">Consultá las inscripciones por fecha o seleccioná una clase del calendario semanal. Cada día tiene cupos independientes.</p></div>
 {!available.length?<p className="text-muted-foreground">Primero programá un horario activo.</p>:<>
 <div className="flex flex-wrap items-end gap-3"><label className="flex min-w-0 max-w-full flex-col gap-1 text-sm">Horario<select className={input} value={scheduleId} onChange={e=>{const id=Number(e.target.value);setScheduleId(id);setDate(nextDate(available.find(s=>s.id===id)!.day_of_week));setData(null);setMessage("")}}>{available.map(s=><option key={s.id} value={s.id}>{classes.find(c=>c.id===s.class_id)?.name} · {["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"][s.day_of_week]} {s.start_time.slice(0,5)}</option>)}</select></label>
 <label className="flex min-w-0 max-w-full flex-col gap-1 text-sm">Fecha<input className={input} type="date" value={date} min={new Date().toLocaleDateString("en-CA")} onChange={e=>{setDate(e.target.value);setData(null)}}/></label>
 <button className="rounded-lg bg-cyan-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50" disabled={busy||!date} onClick={()=>load()}>Consultar cupos</button></div>
 {data&&<><div className="grid grid-cols-3 gap-2">{[["Capacidad",data.capacity],["Reservados",data.bookings.length],["Disponibles",Math.max(0,data.capacity-data.bookings.length)]].map(([label,value])=><div key={label} className="rounded-xl border bg-muted/30 p-2 sm:p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold">{value}</p></div>)}</div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-cyan-500" style={{width:`${Math.min(100,data.bookings.length/Math.max(1,data.capacity)*100)}%`}}/></div>
 <div className="flex flex-wrap gap-2"><select className={input} value={memberId} onChange={e=>setMemberId(Number(e.target.value))}><option value={0}>Seleccionar alumno</option>{data.members.filter(m=>!data.bookings.some(b=>b.memberId===m.id)).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select><button className="rounded-lg bg-cyan-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50" disabled={busy||!memberId||data.bookings.length>=data.capacity} onClick={reserve}>Reservar lugar</button></div>
 <div className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Alumnos inscriptos y asistencia</h3><span className="text-xs text-muted-foreground">Marcá presente o ausente desde el día de la clase</span></div>{data.bookings.length===0?<p className="text-sm text-muted-foreground">No hay alumnos inscriptos para esta fecha.</p>:data.bookings.map(b=><div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"><div><span className="font-medium">{b.name}</span><p className="mt-1 text-xs text-muted-foreground">{b.attendanceStatus==="present"?"Asistió":b.attendanceStatus==="absent"?"Ausente":"Asistencia pendiente"}</p></div><div className="flex flex-wrap items-center gap-2"><button type="button" disabled={busy||date>new Date().toLocaleDateString("en-CA")} aria-pressed={b.attendanceStatus==="present"} className={`rounded-lg border px-3 py-2 text-sm disabled:opacity-40 ${b.attendanceStatus==="present"?"border-emerald-400 bg-emerald-950 text-emerald-300":"border-border text-foreground hover:border-emerald-500"}`} onClick={()=>mark(b.id,"present")}>Presente</button><button type="button" disabled={busy||date>new Date().toLocaleDateString("en-CA")} aria-pressed={b.attendanceStatus==="absent"} className={`rounded-lg border px-3 py-2 text-sm disabled:opacity-40 ${b.attendanceStatus==="absent"?"border-amber-400 bg-amber-950 text-amber-300":"border-border text-foreground hover:border-amber-500"}`} onClick={()=>mark(b.id,"absent")}>Ausente</button><button type="button" disabled={busy||!!b.attendanceStatus} className="text-sm text-rose-700 dark:text-rose-300 disabled:opacity-40" onClick={()=>cancel(b.id)}>Cancelar reserva</button></div></div>)}</div></>}
 {message&&<p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{message}</p>}
 </>}</section>;
}
