
const sharp = require("sharp");
const fs = require("node:fs/promises");

const SOURCE = "public/icon.svg";
const BACKGROUND = "#071320";

async function generateIcons() {
  const source = await fs.readFile(SOURCE);

  const icons = [
    { file: "public/icon-192.png", size: 192 },
    { file: "public/icon-512.png", size: 512 },
    { file: "public/apple-icon.png", size: 180 },
    { file: "public/icon-dark-32x32.png", size: 32 },
    { file: "public/icon-light-32x32.png", size: 32 },
  ];

  for (const icon of icons) {
    await sharp(source)
      .resize(icon.size, icon.size)
      .png()
      .toFile(icon.file);

    console.log(`OK: ${icon.file}`);
  }

  // Icono adaptable: mantener el simbolo dentro
  // de la zona segura de Android.
  const safeIcon = await sharp(source)
    .resize(384, 384)
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: 512,
      height: 512,
      channels: 4,
      background: BACKGROUND,
    },
  })
    .composite([
      {
        input: safeIcon,
        gravity: "center",
      },
    ])
    .png()
    .toFile("public/icon-maskable-512.png");

  console.log("OK: public/icon-maskable-512.png");
  console.log("Todos los iconos fueron generados.");
}

generateIcons().catch((error) => {
  console.error("Error al generar los iconos:", error);
  process.exitCode = 1;
});
