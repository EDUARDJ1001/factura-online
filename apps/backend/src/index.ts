/**
 * Entrada del backend en Vercel (servicio "backend" de vercel.json en la raíz).
 * Vercel recibe la app Express exportada por defecto y la corre como función; las
 * rutas llegan con su prefijo /api, igual que en local. Para desarrollo local se usa
 * server.ts, que sí abre un puerto.
 *
 * En Vercel no hay un servidor encendido todo el tiempo: cada instancia revisa la
 * versión de la base al arrancar (y otra vez cada pocos minutos mientras siga viva).
 * Las migraciones NO se aplican desde aquí: se aplican con
 * `npm run db:actualizar -- --aplicar` o desde Sistema > Base de datos.
 */
import express from "express";

import { app } from "./app";
import { isDbConfigured } from "./config/db";
import { checkSchema } from "./modules/system/migrations.service";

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

const server = express();
server.disable("x-powered-by");
server.use((_req, _res, next) => {
  void ensureSchemaChecked().then(() => next());
});
server.use(app);

export default server;
