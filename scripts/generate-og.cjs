const sharp = require("sharp");
const path = require("node:path");

async function generateOG() {
  const width = 1200;
  const height = 630;

  const logo = await sharp("public/icon.svg")
    .resize(100, 100)
    .png()
    .toBuffer();

  const design = `
    <svg width="${width}" height="${height}"
         xmlns="http://www.w3.org/2000/svg">

      <defs>
        <linearGradient id="background" x1="0" y1="0"
                        x2="1" y2="1">
          <stop offset="0%" stop-color="#102536"/>
          <stop offset="100%" stop-color="#071320"/>
        </linearGradient>
      </defs>

      <rect width="1200" height="630"
            fill="url(#background)"/>

      <circle cx="1200" cy="0" r="360"
              fill="#00d5d0" opacity="0.04"/>

      <circle cx="1200" cy="0" r="260"
              fill="none" stroke="#00d5d0"
              stroke-width="1" opacity="0.12"/>

      <g font-family="Arial, sans-serif">

        <text x="190" y="105"
              font-size="48" font-weight="700"
              fill="#ffffff">kivra</text>

        <text x="192" y="138"
              font-size="15" letter-spacing="3"
              fill="#94a3b8">
          GESTIÓN INTELIGENTE DE GIMNASIOS
        </text>

        <text x="72" y="290"
              font-size="82" font-weight="700"
              fill="#ffffff">Tu gimnasio.</text>

        <text x="72" y="382"
              font-size="82" font-weight="700"
              fill="#00d5d0">Todo conectado.</text>

        <text x="76" y="448"
              font-size="27" fill="#cbd5e1">
          Administración, entrenamiento y alumnos.
        </text>

        <text x="76" y="487"
              font-size="27" fill="#94a3b8">
          Una única plataforma.
        </text>

        <line x1="76" y1="540" x2="1124" y2="540"
              stroke="#ffffff" opacity="0.12"/>

        <text x="76" y="583"
              font-size="20" fill="#00d5d0">
          kivrasaas.vercel.app
        </text>

      </g>

      <rect x="0" y="624" width="1200" height="6"
            fill="#00d5d0"/>

    </svg>
  `;

  const output = path.join(
    "public",
    "landing",
    "og-kivra.png"
  );

  await sharp(Buffer.from(design))
    .composite([
      {
        input: logo,
        left: 72,
        top: 55,
      },
    ])
    .png()
    .toFile(output);

  console.log("Imagen Open Graph generada correctamente");
  console.log(output);
}

generateOG().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});