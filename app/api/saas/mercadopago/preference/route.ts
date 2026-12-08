import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "El circuito de pago anterior fue retirado." },
    { status: 410 }
  );
}