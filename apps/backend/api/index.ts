/**
 * Entrada del backend en Vercel: toda la API Express corre como una sola función.
 * vercel.json envía todas las rutas aquí.
 *
 * En Vercel no hay un servidor encendido todo el tiempo: cada instancia revisa la
 * versión de la base una vez al arrancar (y otra vez cada pocos minutos mientras siga
 * viva). Las migraciones NO se aplican desde aquí: se aplican con
 * `npm run db:actualizar -- --aplicar` o desde Sistema > Base de datos.
 */
import type { IncomingMessage, ServerResponse } from "http";

import { app } from "../src/app";
import { isDbConfigured } from "../src/config/db";
import { checkSchema } from "../src/modules/system/migrations.service";

const SCHEMA_RECHECK_MS = 5 * 60_000;

let lastCheck = 0;
let checked = false;
let checking: Promise<unknown> | null = null;

/** La primera petición de cada instancia espera la revisión; las siguientes revisan en segundo plano. */
function ensureSchemaChecked() {
  if (!isDbConfigured()) return Promise.resolve();
  if (!checking && Date.now() - lastCheck > SCHEMA_RECHECK_MS) {
    lastCheck = Date.now();
    checking = checkSchema(false)
      .then(() => {
        checked = true;
      })
      .catch((error: Error) => {
        console.error("[migraciones]", error.message);
        lastCheck = 0;
      })
      .finally(() => {
        checking = null;
      });
  }
  return checked ? Promise.resolve() : (checking ?? Promise.resolve());
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await ensureSchemaChecked();
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
