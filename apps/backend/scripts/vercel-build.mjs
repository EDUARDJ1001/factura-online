// Compilación del servicio "backend" en Vercel (vercel.json de la raíz).
// La función de Vercel se arma desde apps/backend, así que se copian aquí las
// migraciones de la raíz del repositorio (las usa la revisión de versión de la base
// y Sistema > Base de datos). Las copias no se suben al repositorio (.gitignore).
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(backend, "../..");

for (const folder of ["migrations", "migrations-mssql"]) {
  const source = path.join(root, folder);
  const target = path.join(backend, folder);
  if (!fs.existsSync(source)) {
    throw new Error(`No se encontró ${source}.`);
  }
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(source, target, { recursive: true });
  console.log(`Copiado ${folder} -> apps/backend/${folder}`);
}
