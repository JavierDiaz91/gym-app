import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { checkContactRateLimit } from "@/lib/contact-rate-limit";
import { buildContactEmail } from "@/lib/contact-email";

export const runtime = "nodejs";

const CONTACT_EMAIL = "kivrasaas@gmail.com";

function getText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type");

    if (!contentType?.startsWith("application/json")) {
      return NextResponse.json(
        { error: "Formato de solicitud inválido." },
        { status: 415 }
      );
    }

    const rawBody = await request.text();

    if (Buffer.byteLength(rawBody, "utf8") > 12000) {
      return NextResponse.json(
        { error: "La solicitud es demasiado extensa." },
        { status: 413 }
      );
    }

    let body;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "Solicitud inválida." },
        { status: 400 }
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Solicitud inválida." },
        { status: 400 }
      );
    }

    const name = getText(body.name);
    const gym = getText(body.gym);
    const email = getText(body.email).toLowerCase();
    const phone = getText(body.phone);
    const locality = getText(body.locality);
    const message = getText(body.message);

    // Campo oculto antispam.
    const website = getText(body.website);

    if (website) {
      return NextResponse.json({ success: true });
    }

    // Validación de campos obligatorios.
    if (
      name.length < 2 || name.length > 100 ||
      gym.length < 2 || gym.length > 120 ||
      locality.length < 2 || locality.length > 100 ||
      phone.length < 6 || phone.length > 30 ||
      email.length > 254 ||
      message.length > 1500
    ) {
      return NextResponse.json(
        { error: "Revisá los datos ingresados." },
        { status: 400 }
      );
    }

    if (!/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(email)) {
      return NextResponse.json(
        { error: "Ingresá un correo electrónico válido." },
        { status: 400 }
      );
    }

    if (!/^[0-9+()\s.-]+$/.test(phone)) {
      return NextResponse.json(
        { error: "Ingresá un teléfono válido." },
        { status: 400 }
      );
    }

    if ([name, gym, email, phone, locality].some(
      (value) => /[\r\n\u0000]/.test(value)
    )) {
      return NextResponse.json(
        { error: "Los datos contienen caracteres inválidos." },
        { status: 400 }
      );
    }

    // Reutilizar la configuración SMTP existente.
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT || "465");
    const username = process.env.SMTP_USER;
    const password = process.env.SMTP_PASSWORD;

    if (
      !host ||
      !username ||
      !password ||
      ![465, 587].includes(port)
    ) {
      console.error("Contact SMTP configuration is incomplete");

      return NextResponse.json(
        { error: "El servicio no está disponible temporalmente." },
        { status: 503 }
      );
    }

    // Protección persistente contra envíos masivos.
    const allowed = await checkContactRateLimit();

    if (!allowed) {
      return NextResponse.json(
        {
          error: "Demasiadas solicitudes. Intentá nuevamente más tarde.",
        },
        { status: 429 }
      );
    }

    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: {
        user: username,
        pass: password,
      },
    });

    await transport.sendMail({
  from: `Kivra <${username}>`,
  to: CONTACT_EMAIL,
  replyTo: email,
  subject: "Kivra | Nueva solicitud de demostración",

  html: buildContactEmail({
    name,
    gym,
    email,
    phone,
    locality,
    message,
  }),

  text: [
    "NUEVA SOLICITUD DE DEMOSTRACIÓN",
    "",
    `Nombre: ${name}`,
    `Gimnasio: ${gym}`,
    `Correo electrónico: ${email}`,
    `Teléfono / WhatsApp: ${phone}`,
    `Localidad: ${locality}`,
    "",
    "Mensaje:",
    message || "Sin mensaje adicional.",
    "",
    "Solicitud recibida desde la página comercial de Kivra.",
  ].join("\n"),
});

    return NextResponse.json({
      success: true,
      message: "¡Gracias por contactarnos! Pronto nos comunicaremos con vos.",
    });

  } catch (error) {
    console.error(
      "Contact request failed",
      error instanceof Error ? error.name : "UnknownError"
    );

    return NextResponse.json(
      {
        error: "No pudimos enviar tu solicitud. Intentá nuevamente más tarde.",
      },
      { status: 500 }
    );
  }
}