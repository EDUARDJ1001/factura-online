import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import Jimp from "jimp";

const assetDirectories = [
  path.resolve(process.cwd(), "apps/backend/assets/invoices"),
  path.resolve(process.cwd(), "apps/frontend/public"),
  path.resolve(process.cwd(), "../frontend/public"),
  path.resolve(process.cwd(), "assets/invoices"),
  path.resolve(__dirname, "../../../assets/invoices"),
  path.resolve(__dirname, "../../../../assets/invoices"),
  path.resolve(__dirname, "../../../../frontend/public"),
  path.resolve(__dirname, "../../../../../frontend/public")
];

const mimeTypes: Record<string, string> = {
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png"
};

export function invoiceAssetPath(fileName: string) {
  for (const directory of assetDirectories) {
    const candidate = path.join(directory, fileName);

    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

export function invoiceAssetDataUri(fileName: string) {
  const assetPath = invoiceAssetPath(fileName);

  if (!assetPath) {
    return null;
  }

  const extension = path.extname(fileName).toLowerCase();
  const mimeType = mimeTypes[extension] ?? "application/octet-stream";
  const base64 = fs.readFileSync(assetPath).toString("base64");

  return `data:${mimeType};base64,${base64}`;
}

/**
 * Identidad de los documentos (facturas, proformas, cotizaciones) a partir de
 * los datos guardados de cada empresa: logo, color y marcas del pie. No hay
 * reglas por nombre de empresa.
 */

const DATA_IMAGE = /^data:image\/[a-z0-9.+-]+;base64,(.+)$/i;

/** Archivo local del logo: file://, ruta absoluta o asset conocido (por ruta o por nombre). */
function localLogoPath(value: string) {
  let raw = value;
  if (/^file:/i.test(value)) {
    try {
      raw = fileURLToPath(value);
    } catch (_error) {
      return null;
    }
  }
  if (path.isAbsolute(raw) && fs.existsSync(raw) && fs.statSync(raw).isFile()) {
    return raw;
  }
  return invoiceAssetPath(raw.replace(/^[\\/]+/, "")) ?? invoiceAssetPath(path.basename(raw.replace(/\\/g, "/")));
}

function isPngOrJpeg(bytes: Buffer) {
  const png = bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const jpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return png ? "image/png" : jpeg ? "image/jpeg" : null;
}

/** PDFKit solo dibuja PNG y JPG: los demás formatos que Jimp entiende (GIF, BMP, TIFF) se pasan a PNG. */
async function toPdfImage(bytes: Buffer) {
  const mime = isPngOrJpeg(bytes);
  if (mime) {
    return `data:${mime};base64,${bytes.toString("base64")}`;
  }
  try {
    const png = await (await Jimp.read(bytes)).getBufferAsync(Jimp.MIME_PNG);
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch (_error) {
    return null;
  }
}

const REMOTE_LOGO_TTL_MS = 10 * 60 * 1000;
const remoteLogoCache = new Map<string, { value: string | null; expires: number }>();

async function downloadLogo(url: string) {
  const cached = remoteLogoCache.get(url);
  if (cached && cached.expires > Date.now()) {
    return cached.value;
  }
  let value: string | null = null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (response.ok) {
      value = await toPdfImage(Buffer.from(await response.arrayBuffer()));
    }
  } catch (_error) {
    value = null;
  }
  remoteLogoCache.set(url, { value, expires: Date.now() + (value ? REMOTE_LOGO_TTL_MS : 60_000) });
  return value;
}

/**
 * Logo de la empresa listo para los documentos: lo descarga si es una URL
 * (Cloudinary, servidor propio...) o lo lee si es un archivo local, y lo devuelve
 * como data URI PNG/JPG. Si no se puede obtener, devuelve el valor original
 * (el HTML todavía puede mostrar una URL; el PDF sale sin logo).
 */
export async function inlineCompanyLogo(stored: string | null | undefined): Promise<string | null> {
  const value = stored?.trim();
  if (!value) {
    return null;
  }

  const match = DATA_IMAGE.exec(value);
  if (match) {
    return (await toPdfImage(Buffer.from(match[1]!, "base64"))) ?? value;
  }

  if (/^https?:\/\//i.test(value)) {
    return (await downloadLogo(value)) ?? value;
  }

  const file = localLogoPath(value);
  if (!file) {
    return value;
  }
  return (await toPdfImage(fs.readFileSync(file))) ?? value;
}

/**
 * Logo guardado de la empresa para PDFKit: Buffer (data URI) o ruta de un archivo
 * local. Las URL remotas se descargan antes con inlineCompanyLogo; aquí se omiten.
 * null si no hay logo utilizable.
 */
export function companyLogoForPdf(stored: string | null | undefined): Buffer | string | null {
  const value = stored?.trim();

  if (!value) {
    return null;
  }

  const match = DATA_IMAGE.exec(value);
  if (match) {
    return Buffer.from(match[1]!, "base64");
  }

  if (/^https?:\/\//i.test(value)) {
    return null;
  }

  return localLogoPath(value);
}

/** Logo guardado de la empresa para HTML (src de <img>), o null si no hay. */
export function companyLogoSrc(stored: string | null | undefined) {
  const value = stored?.trim();

  if (!value) {
    return null;
  }

  if (value.startsWith("data:") || /^https?:\/\//i.test(value)) {
    return value;
  }

  return invoiceAssetDataUri(value);
}

/** Marcas del pie guardadas (JSON con data URIs). Ignora valores inválidos. */
export function parseFooterBrands(raw: string | null | undefined): string[] {
  if (!raw?.trim()) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string" && DATA_IMAGE.test(item)) : [];
  } catch (_error) {
    return [];
  }
}

/** Marcas del pie como Buffer para PDFKit. */
export function footerBrandBuffers(raw: string | null | undefined) {
  return parseFooterBrands(raw).map((uri) => Buffer.from(DATA_IMAGE.exec(uri)![1]!, "base64"));
}

export const DEFAULT_DOCUMENT_COLOR = "#416986";

function hexColor(value: string | null | undefined) {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : null;
}

/** Color de los documentos: el propio de documentos, o el principal de la empresa. */
export function documentAccentColor(colors: {
  documentColor?: string | null;
  primaryColor?: string | null;
  headerColor?: string | null;
  sidebarColor?: string | null;
}) {
  return (
    hexColor(colors.documentColor) ??
    hexColor(colors.primaryColor) ??
    hexColor(colors.headerColor) ??
    hexColor(colors.sidebarColor) ??
    DEFAULT_DOCUMENT_COLOR
  );
}
