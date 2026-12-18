import { test } from "node:test";
import assert from "node:assert/strict";
import { totals, argentinaDate, allowedTransitions, addDays, type QuoteInput } from "../lib/commercial-quotes/model";
import { parseBnaRate } from "../lib/commercial-quotes/rate";
import { validateQuote } from "../lib/commercial-quotes/validation";
import { buildQuotePdf } from "../lib/commercial-quotes/pdf";

const today = argentinaDate();
const date = today.split("-").reverse().join("/");
const table = (value: string) => '<table><tr><th>'+date+'</th><th>Compra</th><th>Venta</th></tr><tr><td>Dolar U.S.A</td><td>1595,00</td><td>'+value+'</td></tr></table>';
const exchange = { sale:1645, date:today, source:"manual" as const, observedAt:new Date().toISOString() };
const raw: QuoteInput = { customer:"Fitness Centro (Demo)",contact:"María López",email:"demo@example.com",phone:"",city:"Rafaela",planId:null,planName:"Profesional",members:250,trainers:8,modules:["training"],monthlyUsd:95,setupUsd:100,discount:10,validity:15,notes:"Implementación",exchange };
const modules=[{code:"members",name:"Gestión de alumnos",essential:true},{code:"training",name:"Planificación deportiva",essential:false}];
test("uses BNA billetes and rejects ambiguous or divisas-only markup",()=>{
  assert.equal(parseBnaRate(table("1.645,00")+table("1619.0000")).sale,1645);
  assert.throws(()=>parseBnaRate(table("1619.0000")));
  assert.throws(()=>parseBnaRate(table("1645,00")+table("1650,00")));
});
test("calculates amounts in cents",()=>{
  assert.deepEqual(totals(95,100,10,1645),{monthlyNetUsd:85.5,monthlyArs:140647.5,setupArs:164500});
});
test("validates amounts and module selections",()=>{
  assert.equal(validateQuote(raw,[],modules,exchange).modules.length,2);
  assert.throws(()=>validateQuote({...raw,monthlyUsd:-1},[],modules,exchange));
  assert.throws(()=>validateQuote({...raw,modules:["fake"]},[],modules,exchange));
});
test("creates a downloadable PDF and prevents transitions after expiration",()=>{
  const q={...validateQuote(raw,[],modules,exchange),createdDate:today,validUntil:addDays(today,15),id:1,status:"draft" as const};
  assert.deepEqual(allowedTransitions(q,today),["sent"]);
  assert.deepEqual(allowedTransitions(q,addDays(today,16)),[]);
  const pdf=buildQuotePdf(q);
  assert.match(pdf.toString("ascii"),/^%PDF-1\.4/);
  assert.match(pdf.toString("ascii"),/COT-/);
  const long=buildQuotePdf({...q,moduleNames:Array.from({length:40},(_,i)=>"Módulo "+i+" de entrenamiento y gestión")}).toString("ascii");
  assert.match(long,/\/Count [2-9]/);
});

test("fits a standard nine-module proposal in a single A4 page",()=>{
  const q={...validateQuote({...raw,monthlyUsd:70,setupUsd:100,discount:0,notes:""},[],modules,exchange),
    createdDate:today,validUntil:addDays(today,15),id:1,status:"draft" as const,
    moduleNames:["Inicio","Miembros","Membresías","Pagos y cobros","Entrenadores","Planificación y ejercicios","Configuración","Mi suscripción Kivra","Mi perfil"]};
  const pdf=buildQuotePdf(q).toString("ascii");
  assert.match(pdf,/\/Count 1 >>/);
  assert.match(pdf,/PRECIO EN USD/);
  assert.match(pdf,/EQUIVALENTE EN ARS/);
  assert.match(pdf,/\/Subtype \/Image \/Width 192 \/Height 192/);
  assert.match(pdf,/\/KivraLogo 5 0 R/);
  assert.match(pdf,/\/KivraLogo Do/);
});
