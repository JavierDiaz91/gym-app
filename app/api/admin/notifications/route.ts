import { NextResponse } from "next/server";
import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";
import { notificationInboxQuery } from "@/lib/notification-inbox";
export const dynamic = "force-dynamic";
async function tenant() {
 const s = await getSession();
 if (s?.role !== "admin" || s.gymId == null) return null;
 const [g] = await sql`SELECT id FROM gyms WHERE id=${s.gymId} AND status IS DISTINCT FROM 'suspended'`;
 return g ? s.gymId : null;
}
export async function GET() {
 try {
 const id = await tenant();
 if (id == null) return NextResponse.json({error:"Acceso denegado"},{status:403});
 await sql`SELECT public.kivra_generate_membership_notifications(${id})`;
 const { query, parameters } = notificationInboxQuery({kind:"admin", gymId:Number(id)});
 const [inbox] = await sql.query(query, parameters);
 return NextResponse.json({items:inbox.items,unread:inbox.unread},{headers:{"Cache-Control":"no-store"}});
 } catch {return NextResponse.json({error:"No se pudieron cargar las notificaciones"},{status:500});}
}
export async function PATCH(request: Request) {
 try {
 const id = await tenant();
 if (id == null || request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({error:"Acceso denegado"},{status:403});
 const b = await request.json().catch(()=>null);
 if (b?.all === true) await sql`UPDATE gym_notifications SET read_at=NOW() WHERE gym_id=${id} AND read_at IS NULL`;
 else if (typeof b?.id === "string" && /^[1-9][0-9]{0,18}$/.test(b.id)) await sql`UPDATE gym_notifications SET read_at=NOW() WHERE gym_id=${id} AND id=${b.id}::bigint AND read_at IS NULL`;
 else return NextResponse.json({error:"Solicitud inválida"},{status:400});
 return NextResponse.json({success:true});
 } catch {return NextResponse.json({error:"No se pudo actualizar la notificación"},{status:500});}
}
