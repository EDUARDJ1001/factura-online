/**
 * Pasa los logos y favicons de las empresas (tabla companies) que apuntan a un archivo
 * o a una dirección del servidor local a imágenes guardadas dentro de la base (data URI),
 * que es como los guarda la ficha de la empresa. Así se ven en la versión en línea, que
 * no tiene acceso a los archivos del servidor.
 *
 * Ejecutarlo en la PC donde están los archivos (o desde donde se abre esa dirección),
 * con el .env apuntando a la base que usa la versión en línea.
 *
 *   npm run db:logos-a-base                        solo muestra qué haría
 *   npm run db:logos-a-base -- --aplicar           guarda los cambios
 *   npm run db:logos-a-base -- --carpeta D:\logos  busca también en esa carpeta
 *
 * No toca los que ya están guardados en la base ni los que no encuentra.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import Jimp from "jimp";

import { dbPool } from "../src/config/db";
import { invoiceAssetPath } from "../src/modules/invoices/invoice-assets";
import { flagValue, hasFlag } from "./lib/cli-args";

/** Los mismos límites que la ficha de la empresa (companies.schemas.ts). */
const FIELDS = [
  { column: "logo_url", label: "logo", maxBytes: 800 * 1024, maxWidth: 800 },
  { column: "favicon_url", label: "favicon", maxBytes: 300 * 1024, maxWidth: 128 }
] as const;

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml"
};

/** Tipos que la ficha de la empresa acepta al guardar (si no, la empresa no se podría editar). */
const ACCEPTED = new Set(Object.values(MIME));

const apply = hasFlag("aplicar");
const extraFolder = flagValue("carpeta");

interface Image {
  bytes: Buffer;
  mime: string;
  source: string;
}

function mimeFor(name: string, contentType?: string | null) {
  const fromHeader = contentType?.split(";")[0]?.trim().toLowerCase();
  if (fromHeader?.startsWith("image/")) return fromHeader === "image/jpg" ? "image/jpeg" : fromHeader;
  return MIME[path.extname(name.split("?")[0]!).toLowerCase()] ?? null;
}

/** Ruta local del archivo guardado (absoluta, file://, relativa a las carpetas conocidas). */
function findFile(value: string) {
  const raw = value.startsWith("file:") ? fileURLToPath(value) : value;
  const candidates = [
    raw,
    ...(extraFolder ? [path.join(extraFolder, raw), path.join(extraFolder, path.basename(raw.replace(/\\/g, "/")))] : []),
    invoiceAssetPath(raw),
    invoiceAssetPath(path.basename(raw.replace(/\\/g, "/")))
  ];
  return candidates.find((candidate): candidate is string => Boolean(candidate) && path.isAbsolute(candidate!) && fs.existsSync(candidate!) && fs.statSync(candidate!).isFile()) ?? null;
}

async function load(value: string): Promise<Image | string> {
  if (/^https?:\/\//i.test(value)) {
    try {
      const response = await fetch(value, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) return `la dirección respondió ${response.status}`;
      const mime = mimeFor(value, response.headers.get("content-type"));
      if (!mime) return "la dirección no devolvió una imagen";
      return { bytes: Buffer.from(await response.arrayBuffer()), mime, source: value };
    } catch (error) {
      return `no se pudo abrir la dirección (${(error as Error).message})`;
    }
  }

  const file = findFile(value);
  if (!file) return "no se encontró el archivo en esta PC (usa --carpeta si están en otra carpeta)";
  const mime = mimeFor(file);
  if (!mime) return `tipo de archivo no soportado (${path.extname(file) || "sin extensión"})`;
  return { bytes: fs.readFileSync(file), mime, source: file };
}

/** Si pasa del límite, la achica (PNG o JPG) hasta que quepa. */
async function fit(image: Image, maxBytes: number, maxWidth: number): Promise<Image | string> {
  if (image.bytes.length <= maxBytes) return image;
  if (!["image/png", "image/jpeg", "image/gif"].includes(image.mime)) {
    return `pesa ${Math.round(image.bytes.length / 1024)} KB (máximo ${maxBytes / 1024} KB) y no se puede achicar automáticamente`;
  }
  const original = await Jimp.read(image.bytes);
  const mime = image.mime === "image/jpeg" ? Jimp.MIME_JPEG : Jimp.MIME_PNG;
  for (let width = Math.min(maxWidth, original.bitmap.width); width >= 64; width = Math.floor(width * 0.8)) {
    const resized = original.clone().resize(width, Jimp.AUTO);
    if (mime === Jimp.MIME_JPEG) resized.quality(85);
    const bytes = await resized.getBufferAsync(mime);
    if (bytes.length <= maxBytes) return { bytes, mime, source: `${image.source} (achicada a ${width}px)` };
  }
  return `no se pudo achicar por debajo de ${maxBytes / 1024} KB`;
}

async function main() {
  const [rows] = await dbPool.query<Array<{ id: number; code: string; name: string; logo_url: string | null; favicon_url: string | null }>>(
    "SELECT id, code, commercial_name AS name, logo_url, favicon_url FROM companies ORDER BY id"
  );

  let changes = 0;
  let problems = 0;

  for (const company of rows) {
    for (const field of FIELDS) {
      const value = company[field.column]?.trim();
      const who = `${company.code} (${company.name}) ${field.label}`;
      if (!value) continue;
      if (value.startsWith("data:")) {
        console.log(`  ya está en la base   ${who}`);
        continue;
      }

      const loaded = await load(value);
      const image = typeof loaded === "string" ? loaded : await fit(loaded, field.maxBytes, field.maxWidth);
      if (typeof image === "string") {
        problems += 1;
        console.log(`  SIN CAMBIOS          ${who}: ${value}\n                       -> ${image}`);
        continue;
      }
      if (!ACCEPTED.has(image.mime)) {
        problems += 1;
        console.log(`  SIN CAMBIOS          ${who}: ${value}\n                       -> tipo ${image.mime} no admitido; súbelo como PNG o JPG desde la ficha de la empresa`);
        continue;
      }

      const dataUri = `data:${image.mime};base64,${image.bytes.toString("base64")}`;
      changes += 1;
      console.log(`  ${apply ? "GUARDADO" : "se guardaría"}${apply ? "             " : "         "}${who}: ${Math.round(image.bytes.length / 1024)} KB desde ${image.source}`);
      if (apply) {
        await dbPool.query(`UPDATE companies SET ${field.column} = ? WHERE id = ?`, [dataUri, company.id]);
      }
    }
  }

  console.log(
    `\n${changes} ${changes === 1 ? "imagen" : "imágenes"} ${apply ? "guardadas en la base" : "por guardar"}` +
      (problems ? `, ${problems} sin resolver (súbelas desde la ficha de la empresa)` : "") +
      "."
  );
  if (!apply && changes > 0) {
    console.log("Nada se cambió todavía. Para guardarlas: npm run db:logos-a-base -- --aplicar");
  }
}

main()
  .catch((error) => {
    console.error("Error:", (error as Error).message);
    process.exitCode = 1;
  })
  .finally(() => dbPool.end().catch(() => undefined));
