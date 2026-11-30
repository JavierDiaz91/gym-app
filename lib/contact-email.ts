import "server-only";

type ContactEmailData = {
  name: string;
  gym: string;
  email: string;
  phone: string;
  locality: string;
  message: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildContactEmail(data: ContactEmailData): string {
  const name = escapeHtml(data.name);
  const gym = escapeHtml(data.gym);
  const email = escapeHtml(data.email);
  const phone = escapeHtml(data.phone);
  const locality = escapeHtml(data.locality);

  const message = escapeHtml(
    data.message || "Sin mensaje adicional."
  ).replace(/\r\n|\r|\n/g, "<br>");

  const date = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());

  const emailLink = `mailto:${encodeURIComponent(data.email)}`;

  const whatsappNumber = data.phone.replace(/\D/g, "");

  const validWhatsapp =
    data.phone.startsWith("+") &&
    /^[1-9]\d{7,14}$/.test(whatsappNumber);

  const whatsappButton = validWhatsapp
    ? `
      <tr>
        <td align="center" style="padding-top:12px;">
          <a href="https://wa.me/${whatsappNumber}"
             style="display:block;padding:14px 20px;
                    border:1px solid #008c91;
                    border-radius:8px;
                    color:#008c91;
                    text-decoration:none;
                    font-size:14px;font-weight:bold;">
            Contactar por WhatsApp
          </a>
        </td>
      </tr>
    `
    : "";

  const fields = [
    ["Nombre y apellido", name],
    ["Nombre del gimnasio", gym],
    ["Correo electrónico", email],
    ["Teléfono / WhatsApp", phone],
    ["Localidad", locality],
  ];

  const rows = fields
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:13px 18px;
                     border-bottom:1px solid #e2e8f0;">
            <div style="font-size:12px;color:#64748b;
                        margin-bottom:5px;">
              ${label}
            </div>
            <div style="font-size:15px;color:#071320;
                        font-weight:600;
                        overflow-wrap:anywhere;">
              ${value}
            </div>
          </td>
        </tr>
      `
    )
    .join("");

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport"
        content="width=device-width, initial-scale=1.0">
  <title>Nueva solicitud de demostración | Kivra</title>
</head>

<body style="margin:0;padding:0;background:#edf1f5;
             font-family:Arial,Helvetica,sans-serif;">

<table role="presentation" width="100%"
       cellspacing="0" cellpadding="0"
       style="background:#edf1f5;">

  <tr>
    <td align="center" style="padding:24px 12px;">

      <table role="presentation" width="100%"
             cellspacing="0" cellpadding="0"
             style="max-width:620px;background:#ffffff;
                    border-radius:16px;overflow:hidden;
                    border:1px solid #dce4eb;">

        <!-- ENCABEZADO -->
        <tr>
          <td style="background:#071320;padding:30px 28px;
                     border-bottom:4px solid #00d5d0;">

            <div style="font-size:34px;font-weight:700;
                        letter-spacing:-1px;color:#ffffff;">
              kivra
            </div>

            <div style="margin-top:8px;font-size:10px;
                        letter-spacing:2px;color:#94a3b8;">
              GESTIÓN INTELIGENTE DE GIMNASIOS
            </div>

          </td>
        </tr>

        <!-- PRESENTACIÓN -->
        <tr>
          <td style="padding:30px 28px 22px;">

            <div style="font-size:11px;font-weight:bold;
                        letter-spacing:1.5px;color:#008c91;">
              CONTACTO COMERCIAL
            </div>

            <h1 style="margin:12px 0;font-size:26px;
                       line-height:1.3;color:#071320;">
              Nueva solicitud de demostración
            </h1>

            <p style="margin:0;font-size:14px;
                      line-height:1.7;color:#64748b;">
              Un nuevo potencial cliente está interesado
              en conocer la plataforma Kivra.
            </p>

            <p style="margin:14px 0 0;font-size:12px;
                      color:#64748b;">
              Recibida: ${escapeHtml(date)} (Argentina)
            </p>

          </td>
        </tr>

        <!-- DATOS DEL INTERESADO -->
        <tr>
          <td style="padding:0 28px 26px;">

            <div style="margin-bottom:12px;
                        font-size:11px;font-weight:bold;
                        letter-spacing:1px;color:#008c91;">
              INFORMACIÓN DEL POTENCIAL CLIENTE
            </div>

            <table role="presentation" width="100%"
                   cellspacing="0" cellpadding="0"
                   style="background:#f5f7fa;
                          border:1px solid #e2e8f0;
                          border-radius:10px;">
              ${rows}
            </table>

          </td>
        </tr>

        <!-- MENSAJE -->
        <tr>
          <td style="padding:0 28px 26px;">

            <div style="margin-bottom:12px;
                        font-size:11px;font-weight:bold;
                        letter-spacing:1px;color:#008c91;">
              MENSAJE DEL INTERESADO
            </div>

            <div style="padding:20px;background:#f5f7fa;
                        border-left:4px solid #00d5d0;
                        border-radius:6px;color:#334155;
                        font-size:14px;line-height:1.8;
                        overflow-wrap:anywhere;">
              ${message}
            </div>

          </td>
        </tr>

        <!-- BOTONES DE CONTACTO -->
        <tr>
          <td style="padding:0 28px 32px;">

            <table role="presentation" width="100%"
                   cellspacing="0" cellpadding="0">

              <tr>
                <td align="center">

                  <a href="${escapeHtml(emailLink)}"
                     style="display:block;
                            background:#00d5d0;
                            color:#071320;
                            padding:15px 20px;
                            border-radius:8px;
                            font-size:14px;
                            font-weight:bold;
                            text-decoration:none;">
                    Responder al interesado
                  </a>

                </td>
              </tr>

              ${whatsappButton}

            </table>

          </td>
        </tr>

        <!-- PIE DEL CORREO -->
        <tr>
          <td align="center"
              style="background:#071320;padding:26px 20px;">

            <div style="font-size:17px;font-weight:bold;
                        color:#ffffff;">
              Kivra SaaS
            </div>

            <p style="font-size:12px;line-height:1.7;
                      color:#94a3b8;margin:10px 0;">
              Notificación automática generada desde
              la página comercial de Kivra.
            </p>

            <div style="font-size:12px;color:#00d5d0;">
              kivrasaas@gmail.com
            </div>

          </td>
        </tr>

      </table>

    </td>
  </tr>

</table>

</body>
</html>
  `;
}