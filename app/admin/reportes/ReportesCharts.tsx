"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, ChartNoAxesCombined, CreditCard, Wallet, Clock, Users, TrendingUp } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ReportesChartsProps {
  monthly: boolean;
  paymentMethods: { name: string; total: number }[];
  attendanceData: { date: string; visitas: number }[];
  revenueData: { month: string; ingresos: number }[];
  membershipDist: { name: string; count: number }[];
  metrics: { avgVisitsPerMember: string; peakHour: string; avgRevenuePerMember: string };
}
const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const percent = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 1 }) + "%";
const colors = ["#0891a5", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899"];
const tooltip = { backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--foreground)" };
const axis = { fontSize: 11, fill: "currentColor" };
function Empty({ text }: { text: string }) {
  return <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground"><ChartNoAxesCombined className="size-9 opacity-40"/>{text}</div>;
}
export function ReportesCharts({monthly,paymentMethods,attendanceData,revenueData,membershipDist,metrics}: ReportesChartsProps) {
  const revenue = revenueData.reduce((sum,r)=>sum+r.ingresos,0);
  const visits = attendanceData.reduce((sum,r)=>sum+r.visitas,0);
  const sales = membershipDist.reduce((sum,r)=>sum+r.count,0);
  const paymentTotal = paymentMethods.reduce((sum,r)=>sum+r.total,0);
  const positiveMethods = paymentMethods.filter(r=>r.total>0);
  const canShowShare = paymentTotal>0 && paymentMethods.every(r=>r.total>=0);
  const methodColor = (name:string) => ({"Mercado Pago":colors[0],"Efectivo":colors[1],"Transferencia":colors[2],"Tarjeta presencial":colors[3]} as Record<string,string>)[name] || colors[4];
  return <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
    <Card className="min-w-0 rounded-2xl">
      <CardHeader><CardTitle className="flex items-center gap-2"><TrendingUp className="size-5 text-primary"/>Evolución de ingresos</CardTitle><CardDescription>Cobros completados por {monthly?"mes":"día"}</CardDescription></CardHeader>
      <CardContent className="space-y-4"><div className="text-2xl font-bold tabular-nums">{money(revenue)}</div><div className="h-[240px] min-w-0 text-muted-foreground sm:h-[280px]">
        {revenueData.some(r=>r.ingresos!==0)?<ResponsiveContainer width="100%" height="100%"><BarChart data={revenueData} margin={{left:0,right:8,top:8,bottom:0}}><CartesianGrid vertical={false} strokeDasharray="4 4" stroke="currentColor" opacity={0.12}/><XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} minTickGap={18}/><YAxis tick={axis} axisLine={false} tickLine={false} width={65} tickFormatter={v=>Number(v).toLocaleString("es-AR",{notation:"compact"})}/><Tooltip contentStyle={tooltip} itemStyle={{color:"var(--foreground)"}} formatter={(v:number)=>[money(v),"Ingresos"]}/><Bar dataKey="ingresos" fill={colors[0]} radius={[5,5,0,0]} maxBarSize={48} isAnimationActive={false}/></BarChart></ResponsiveContainer>:<Empty text="No hay cobros en el período seleccionado."/>}
      </div></CardContent>
    </Card>
    <Card className="min-w-0 rounded-2xl"><CardHeader><CardTitle className="flex items-center gap-2"><Wallet className="size-5 text-primary"/>Ingresos por método de pago</CardTitle><CardDescription>Distribución de cobros completados</CardDescription></CardHeader><CardContent className="space-y-4">
      <div className="relative mx-auto h-40 w-40">{canShowShare?<ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={positiveMethods} dataKey="total" nameKey="name" innerRadius={57} outerRadius={75} stroke="none" isAnimationActive={false}>{positiveMethods.map(m=><Cell key={m.name} fill={methodColor(m.name)}/>)}</Pie><Tooltip contentStyle={tooltip} formatter={(v:number)=>money(v)}/></PieChart></ResponsiveContainer>:<div className="absolute inset-2 rounded-full border-[16px] border-muted"/>}<div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center"><span className="max-w-full break-all text-sm font-bold tabular-nums">{money(paymentTotal)}</span><span className="text-xs text-muted-foreground">Total ARS</span></div></div>
      {paymentMethods.map(m=>{const share=canShowShare?m.total/paymentTotal*100:0;return <div key={m.name} className="space-y-1.5"><div className="flex flex-wrap items-center justify-between gap-1 text-sm"><span className="flex items-center gap-2"><span className="size-2 shrink-0 rounded-full" style={{backgroundColor:methodColor(m.name)}}/>{m.name}</span><strong className="tabular-nums">{money(m.total)}</strong></div>{canShowShare&&<><div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{width:`${share}%`,backgroundColor:methodColor(m.name)}}/></div><p className="text-xs text-muted-foreground">{percent(share)}</p></>}</div>})}
    </CardContent></Card>
    <Card className="min-w-0 rounded-2xl"><CardHeader><CardTitle className="flex items-center gap-2"><Activity className="size-5 text-primary"/>Actividad del gimnasio</CardTitle><CardDescription>Asistencias registradas por {monthly?"mes":"día"}</CardDescription></CardHeader><CardContent className="space-y-4"><div className="text-2xl font-bold tabular-nums">{visits.toLocaleString("es-AR")} <span className="text-sm font-normal text-muted-foreground">visitas</span></div><div className="h-[220px] min-w-0 text-muted-foreground">{visits>0?<ResponsiveContainer width="100%" height="100%"><AreaChart data={attendanceData} margin={{left:0,right:8,top:8,bottom:0}}><CartesianGrid vertical={false} strokeDasharray="4 4" stroke="currentColor" opacity={0.12}/><XAxis dataKey="date" tick={axis} axisLine={false} tickLine={false} minTickGap={18}/><YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} width={35}/><Tooltip contentStyle={tooltip} formatter={(v:number)=>[v,"Visitas"]}/><Area type="linear" dataKey="visitas" stroke={colors[0]} strokeWidth={2.5} fill={colors[0]} fillOpacity={0.12} dot={attendanceData.length<=31?{r:3}:false} isAnimationActive={false}/></AreaChart></ResponsiveContainer>:<Empty text="No hay asistencias en el período seleccionado."/>}</div><div className="grid grid-cols-2 gap-2"><div className="min-w-0 rounded-xl bg-muted/50 p-3"><Users className="mb-2 size-4 text-primary"/><p className="text-xs text-muted-foreground">Promedio por asistente</p><p className="mt-1 font-semibold">{metrics.avgVisitsPerMember}</p></div><div className="min-w-0 rounded-xl bg-muted/50 p-3"><Clock className="mb-2 size-4 text-primary"/><p className="text-xs text-muted-foreground">Mayor concurrencia</p><p className="mt-1 font-semibold">{metrics.peakHour}</p></div></div></CardContent></Card>
    <Card className="min-w-0 rounded-2xl"><CardHeader><CardTitle className="flex items-center gap-2"><CreditCard className="size-5 text-primary"/>Rendimiento de membresías</CardTitle><CardDescription>Distribución de ventas por plan</CardDescription></CardHeader><CardContent className="space-y-5">{sales>0?membershipDist.map((p,i)=><div key={p.name} className="space-y-2"><div className="flex items-start justify-between gap-3 text-sm"><span className="min-w-0 break-words font-medium">{p.name}</span><strong>{p.count}</strong></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{width:`${p.count/sales*100}%`,backgroundColor:colors[i%colors.length]}}/></div><p className="text-xs text-muted-foreground">{percent(p.count/sales*100)} de las ventas por plan</p></div>):<div className="h-32"><Empty text="No hay ventas por plan en el período."/></div>}<div className="space-y-3 border-t pt-4"><div><p className="text-xs text-muted-foreground">Plan más popular</p><p className="break-words font-semibold">{membershipDist[0]?.name||"Sin datos"}</p></div><div><p className="text-xs text-muted-foreground">Ingreso promedio por membresía o pase vendido</p><p className="mt-1 text-xl font-bold tabular-nums">{metrics.avgRevenuePerMember}</p></div></div></CardContent></Card>
  </div>;
}
