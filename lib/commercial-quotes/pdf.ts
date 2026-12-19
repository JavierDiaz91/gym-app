import { currency, dateLabel, quoteNumber, type Quote } from "./model";
import { quoteLogo } from "./quote-logo";

// A small PDF writer using standard Type 1 fonts. Text is selectable and does
// not require a browser, external asset fetch, custom font or added dependency.
type Color = [number, number, number];
const dark: Color = [0.04, 0.12, 0.18];
const teal: Color = [0.01, 0.48, 0.50];
const muted: Color = [0.33, 0.39, 0.45];
const pale: Color = [0.92, 0.97, 0.97];
const white: Color = [1, 1, 1];
// Match the supplied logo background without changing the body palette.
const header: Color = [8/255, 20/255, 32/255];
const width = 595.28, height = 841.89, left = 44, right = 551;
const rgb = (c: Color) => c.join(" ");
function literal(value: string) {
  // WinAnsi handles Spanish accents; normalize punctuation and unsupported
  // scripts safely. Octal escaping prevents PDF operator injection.
  const s = value.replace(/\u00a0|\u202f/g, " ").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/←|→/g, "-").normalize("NFC");
  return "(" + [...s].map(ch => {
    const n = ch.codePointAt(0)!;
    if (n < 32 || n > 255 || (n >= 127 && n < 160)) return "?";
    if (n === 40 || n === 41 || n === 92 || n >= 128) return "\\" + n.toString(8).padStart(3,"0");
    return ch;
  }).join("") + ")";
}
function lines(value: string, max: number): string[] {
  const result: string[] = [];
  for (const paragraph of value.split(/\r?\n/)) {
    let current = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const parts = word.match(new RegExp(".{1," + max + "}", "gu")) ?? [];
      for (const part of parts) {
        if (current && current.length + part.length + 1 > max) { result.push(current); current = ""; }
        current += (current ? " " : "") + part;
      }
    }
    if (current) result.push(current);
  }
  return result.length ? result : [""];
}
export function buildQuotePdf(q: Quote): Buffer {
  const pages: string[][] = [];
  let commands: string[] = [];
  let y = 0;
  const code = quoteNumber(q.id,q.createdDate);
  const text = (value: string, x: number, top: number, size = 10, bold = false, color = dark) => commands.push("BT " + rgb(color) + " rg /" + (bold ? "F2" : "F1") + " " + size + " Tf 1 0 0 1 " + x + " " + (height-top).toFixed(2) + " Tm " + literal(value) + " Tj ET");
  const rect = (x: number, top: number, w: number, h: number, color: Color) => commands.push(rgb(color) + " rg " + [x,height-top-h,w,h].map(n=>n.toFixed(2)).join(" ") + " re f");
  const rule = (top: number) => rect(left,top,right-left,0.7,[0.86,0.89,0.91]);
  function page() {
    commands = []; pages.push(commands);
    rect(0,0,width,95,header); rect(0,95,width,4,teal);
    const logoSize=65, logoTop=15;
    commands.push("q "+logoSize+" 0 0 "+logoSize+" "+(left-9)+" "+(height-logoTop-logoSize).toFixed(2)+" cm /KivraLogo Do Q");
    text("Kivra",left+63,50,25,true,white);
    text("Gestión deportiva y administrativa",left+63,66,10,false,white);
    text(code,394,41,12,true,white);
    text("Emitida: "+dateLabel(q.createdDate),394,59,10,false,white);
    text("Válida hasta: "+dateLabel(q.validUntil),394,73,10,false,white);
    y = 122;
  }
  function room(h: number) { if (y+h>778) page(); }
  function paragraph(value: string, size=10, color=dark, bold=false) {
    const max = Math.floor((right-left)/(size*0.61));
    for (const line of lines(value,max)) { room(size+5); text(line,left,y+size,size,bold,color); y+=size+5; }
  }
  function section(label: string) { room(35); y+=8; rule(y); y+=10; paragraph(label,11,teal,true); }
  // Keep ordinary proposals on one page without shrinking the body text.
  // Wrap each module independently so long names cannot overlap the next column.
  function moduleGrid(names: string[]) {
    const columnWidth = (right-left-20)/2;
    const max = Math.floor((columnWidth-12)/(10*0.61));
    for (let i=0;i<names.length;i+=2) {
      const cells = names.slice(i,i+2).map(name=>lines(name,max));
      const rowHeight = Math.max(...cells.map(cell=>cell.length))*14+3;
      room(rowHeight);
      cells.forEach((cell,col)=>{
        const x=left+col*(columnWidth+20);
        text("-",x,y+10,10,true,teal);
        cell.forEach((line,index)=>text(line,x+12,y+10+index*14,10));
      });
      y+=rowHeight;
    }
  }
  function priceRow(label: string, usd: number, ars: number) {
    room(25);
    text(label,left+8,y+15,10,false,dark);
    text(currency(usd,"USD"),276,y+15,11,true);
    text(currency(ars,"ARS"),407,y+15,11,true);
    y+=24;
  }
  page();
  paragraph("Propuesta comercial",22,dark,true);
  paragraph(q.customer,15,dark,true);
  if(q.contact || q.city) paragraph([q.contact,q.city].filter(Boolean).join(" | "),10,muted);
  if(q.email || q.phone) paragraph([q.email,q.phone].filter(Boolean).join(" | "),10,muted);
  section("PLAN Y SERVICIOS");
  paragraph(q.planName,14,dark,true);
  paragraph("Alumnos: "+(q.members===null?"A definir":q.members)+"   |   Entrenadores: "+(q.trainers===null?"A definir":q.trainers),11);
  moduleGrid(q.moduleNames);
  section("INVERSIÓN");
  if (q.discount) {
    paragraph("Abono de lista: "+currency(q.monthlyUsd,"USD")+" | Descuento mensual: "+q.discount+"%",10,muted);
  }
  room(72);
  rect(left,y,right-left,20,pale);
  text("CONCEPTO",left+8,y+13,9,true,teal);
  text("PRECIO EN USD",276,y+13,9,true,teal);
  text("EQUIVALENTE EN ARS",407,y+13,9,true,teal);
  y+=20;
  priceRow("Abono mensual",q.monthlyNetUsd,q.monthlyArs);
  rule(y);
  priceRow("Implementación (pago único)",q.setupUsd,q.setupArs);
  y+=8;
  room(82);
  rect(left,y,right-left,60,pale);
  text("PRIMER PAGO ESTIMADO",left+12,y+18,10,true,teal);
  text(currency(q.monthlyArs+q.setupArs,"ARS"),left+12,y+44,22,true,dark);
  text(currency(q.monthlyNetUsd+q.setupUsd,"USD"),350,y+43,14,true,teal);
  y+=70;
  paragraph("Tipo de cambio: "+currency(q.exchange.sale,"ARS")+" por USD | "+dateLabel(q.exchange.date)+" | BNA billete vendedor ("+(q.exchange.source==="bna"?"consulta automática":"carga manual")+")",10,muted);
  paragraph("Fuente: www.bna.com.ar/Personas",9,muted);
  section("CONDICIONES COMERCIALES");
  const conditions = [
    "Pago en pesos al dólar billete vendedor del Banco Nación al emitir cada liquidación (último valor publicado). Los equivalentes en ARS de esta propuesta son estimativos.",
    "Cada liquidación conserva su importe en pesos durante su vigencia.",
    "El abono incluye acceso a Kivra, alojamiento y actualizaciones. La implementación, si corresponde, se abona por única vez.",
    "Las comisiones de Mercado Pago por cobros a alumnos no están incluidas.",
    "Contratación del servicio mediante acuerdo comercial previo."
  ];
  for (const condition of conditions) {
    const wrapped=lines(condition,Math.floor((right-left-12)/(10*0.61)));
    room(wrapped.length*15);
    text("-",left,y+10,10,true,teal);
    for (const line of wrapped) {
      text(line,left+12,y+10,10);
      y+=15;
    }
  }
  if(q.notes){ section("OBSERVACIONES"); paragraph(q.notes,10); }
  // Add a compact footer to every page after pagination.
  pages.forEach((p,i)=>{commands=p;rule(796);text("Kivra | kivra.com.ar",left,814,10,true,teal);text("Propuesta comercial - "+(i+1)+"/"+pages.length,386,814,9,false,muted);});
  // ASCIIHex wraps the compressed RGB stream to keep byte offsets reliable
  // with the existing ASCII PDF writer. One image is shared by every page.
  const logoStream=Buffer.from(quoteLogo.rgbFlateBase64,"base64").toString("hex")+">\n";
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids ["+pages.map((_,i)=>(6+i*2)+" 0 R").join(" ")+"] /Count "+pages.length+" >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    "<< /Type /XObject /Subtype /Image /Width "+quoteLogo.width+" /Height "+quoteLogo.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /FlateDecode] /Interpolate true /Length "+Buffer.byteLength(logoStream,"ascii")+" >>\nstream\n"+logoStream+"endstream"
  ];
  pages.forEach((p,i)=>{
    const stream=p.join("\n")+"\n";
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+width+" "+height+"] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /KivraLogo 5 0 R >> >> /Contents "+(7+i*2)+" 0 R >>");
    objects.push("<< /Length "+Buffer.byteLength(stream,"ascii")+" >>\nstream\n"+stream+"endstream");
  });
  let output="%PDF-1.4\n";
  const offsets=[0];
  objects.forEach((obj,i)=>{offsets.push(Buffer.byteLength(output,"ascii"));output+=(i+1)+" 0 obj\n"+obj+"\nendobj\n";});
  const xref=Buffer.byteLength(output,"ascii");
  output+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n";
  for(const offset of offsets.slice(1))output+=String(offset).padStart(10,"0")+" 00000 n \n";
  output+="trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  return Buffer.from(output,"ascii");
}
