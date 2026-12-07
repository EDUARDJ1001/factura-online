// Compilación en Vercel (proyecto con Root Directory = apps/backend).
// La función de Vercel solo incluye archivos de apps/backend, así que se copian aquí
// las migraciones de la raíz del repositorio (las usa la revisión de versión de la base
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
    throw new Error(`No se encontró ${source}. En Vercel activa "Include files outside the root directory in the Build Step".`);
  }
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(source, target, { recursive: true });
  console.log(`Copiado ${folder} -> apps/backend/${folder}`);
}

// Vercel espera una carpeta de salida estática aunque todo sea la función de api/.
fs.mkdirSync(path.join(backend, "public"), { recursive: true });
