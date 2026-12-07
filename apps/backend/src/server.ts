// Servidor para desarrollo local (npm run dev). En Vercel la entrada es api/index.ts.
import { isDbConfigured, pingDatabase } from "./config/db";
import { env } from "./config/env";
import { app } from "./app";
import { checkSchema, recoverSchemaStatus, schemaBlockMessage, schemaStatus } from "./modules/system/migrations.service";

/** Cada cuánto se revisa si la base cambió de versión. */
const SCHEMA_CHECK_MS = 60_000;

async function start() {
  if (!isDbConfigured()) {
    console.warn("[base de datos] No hay base de datos configurada. Completa DB_HOST, DB_USER, DB_PASSWORD y DB_NAME en el .env.");
    listen();
    return;
  }

  if (!(await pingDatabase(10_000))) {
    console.warn("[base de datos] No hay conexión con la base de datos. El sistema lo seguirá intentando.");
  }

  // Versión del programa contra la base; con DB_AUTO_MIGRATE aplica las pendientes.
  const status = await checkSchema().catch((error: Error) => {
    console.error("[migraciones]", error.message);
    return schemaStatus();
  });
  const blocked = schemaBlockMessage();
  if (blocked) {
    console.warn(`[migraciones] ${blocked}`, status.unknown.length ? status.unknown : status.pending);
  }

  setInterval(() => {
    // Tras una caída de la base, la revisión completa (con migraciones si están habilitadas).
    if (!recoverSchemaStatus()) {
      void checkSchema(false).catch(() => undefined);
    }
  }, SCHEMA_CHECK_MS).unref();

  listen();
}

function listen() {
  app.listen(env.PORT, env.HOST, () => {
    console.log(`Backend listo en http://${env.HOST}:${env.PORT}`);
  });
}

start().catch((error) => {
  console.error("No se pudo iniciar el backend:", error);
  process.exit(1);
});
