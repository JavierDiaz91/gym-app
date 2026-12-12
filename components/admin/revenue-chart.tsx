'use client';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
const money = (n: number) => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:2}).format(n);
export function RevenueChart({data}:{data:{date:string;total:number}[]}) {
  return <ResponsiveContainer width="100%" height={210}><BarChart data={data} margin={{left:4,right:8}}><CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3"/><XAxis dataKey="date" tick={{fill:'var(--muted-foreground)',fontSize:11}} axisLine={false} tickLine={false}/><YAxis width={65} tickFormatter={n=>new Intl.NumberFormat('es-AR',{notation:'compact'}).format(n)} tick={{fill:'var(--muted-foreground)',fontSize:11}} axisLine={false} tickLine={false}/><Tooltip formatter={v=>[money(Number(v)),'Ingresos']} contentStyle={{background:'var(--card)',border:'1px solid var(--border)',borderRadius:12}} itemStyle={{color:'var(--foreground)'}}/><Bar dataKey="total" fill="var(--primary)" radius={[6,6,0,0]} maxBarSize={48} isAnimationActive={false}/></BarChart></ResponsiveContainer>;
}
