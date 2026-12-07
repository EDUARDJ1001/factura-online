# Facturación Multiempresa — versión en línea (Vercel)

Variante web del sistema de facturación, pensada para publicarse en Vercel desde un repositorio de GitHub.
Frente a la versión de escritorio:

- **Sin licencias:** se entra solo con usuario y contraseña. No hay código de equipo, `equipo.dat`, gestor de licencias ni bloqueo por equipo.
- **Sin actualizaciones automáticas ni modo escritorio:** cada versión nueva se publica con un `git push` (Vercel despliega solo).
- **Sin agente de impresión en el repositorio:** cada caja imprime desde el navegador o con el agente de impresión de la versión de escritorio instalado en esa PC (`http://127.0.0.1:17777`).

## Stack

- Frontend: Next.js 15 + TypeScript + Tailwind CSS (`apps/frontend`)
- Backend: Express + TypeScript (`apps/backend`), en Vercel corre como una función (`apps/backend/api/index.ts`)
- Base de datos: MySQL 8 / MariaDB o SQL Server / Azure SQL, **en la nube** (por ejemplo Aiven)

## Estructura

```
apps/backend     API Express (en Vercel: api/index.ts + vercel.json)
apps/frontend    Pantallas Next.js
migrations       Migraciones MySQL / MariaDB (base/instalacion_completa.sql = base nueva)
migrations-mssql Migraciones SQL Server
docs             Documentación técnica heredada (validaciones, migraciones...)
```

## Despliegue en Vercel

Se crean **dos proyectos de Vercel apuntando al mismo repositorio**: uno para el backend y otro para el frontend.

### 1. Base de datos

1. Crea una base MySQL en la nube (Aiven, por ejemplo) que acepte conexiones desde internet.
2. Base nueva: importa `migrations/base/instalacion_completa.sql`. Crea las tablas y el usuario inicial
   `superadmin` / `Admin123!`: **cámbiale la contraseña al entrar**.
3. Base existente: aplica las migraciones pendientes desde tu PC, con el `.env` apuntando a esa base:

   ```powershell
   npm install
   npm run db:actualizar -- --aplicar
   ```

   En Vercel las migraciones **no** se aplican solas (varias instancias podrían intentarlo a la vez).
   También se pueden aplicar desde **Sistema > Base de datos** con un usuario SUPERADMIN.

### Logos de una base existente

La versión en línea no puede leer archivos del servidor local, así que el logo y el favicon de cada empresa
(tabla `companies`, columnas `logo_url` y `favicon_url`) deben estar guardados dentro de la base, como los
guarda la ficha de la empresa al subir una imagen. Si en la base hay rutas del servidor (`C:\...\logo.png`,
`/branding/...` o `http://IP-DEL-SERVIDOR/...`), pásalas a la base desde la PC donde están los archivos, con
el `.env` apuntando a esa base:

```powershell
npm run db:logos-a-base
```

```powershell
npm run db:logos-a-base -- --aplicar
```

El primero solo muestra qué haría; el segundo guarda los cambios. Con `-- --carpeta D:\logos` busca además en
esa carpeta. Las imágenes que pasan del límite (logo 800 KB, favicon 300 KB) se achican; los `.ico` y los
archivos que no encuentra quedan igual y se suben a mano desde la ficha de la empresa.

### 2. Proyecto del backend

En Vercel: **Add New > Project**, importa el repositorio y configura:

| Ajuste | Valor |
|---|---|
| Root Directory | `apps/backend` |
| Framework Preset | Other |
| Include files outside the root directory in the Build Step | Activado (viene activado) |
| Build / Output | Los toma de `apps/backend/vercel.json` |

Variables de entorno (Settings > Environment Variables). Ver `apps/backend/.env.example`:

| Variable | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `FRONTEND_URL` | URL del frontend en Vercel (p. ej. `https://facturacion-online.vercel.app`) |
| `FRONTEND_ALLOWED_ORIGINS` | Otros dominios del frontend, separados por coma (opcional) |
| `DB_CLIENT` | `mysql` o `mssql` |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Datos de la base en la nube |
| `DB_SSL_MODE` | `REQUIRED` para bases en la nube |
| `DB_SSL_CA` | Contenido completo del `ca.pem` del proveedor (texto) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Dos claves aleatorias distintas (mínimo 16 caracteres) |

Para generar cada clave JWT:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Al terminar el despliegue, comprueba `https://<backend>.vercel.app/api/health`: debe responder `{"ok":true,"database":true,...}`.

### 3. Proyecto del frontend

Otro proyecto con el mismo repositorio:

| Ajuste | Valor |
|---|---|
| Root Directory | `apps/frontend` |
| Framework Preset | Next.js |

Variables de entorno (ver `apps/frontend/.env.example`):

| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_API_URL` | URL del backend, sin barra final (p. ej. `https://facturacion-online-api.vercel.app`) |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Opcionales, para subir logos e imágenes |

`NEXT_PUBLIC_API_URL` se fija al compilar: si la cambias, vuelve a desplegar el frontend.

### 4. Orden recomendado

1. Despliega el backend (con `FRONTEND_URL` provisional) y revisa `/api/health`.
2. Despliega el frontend con `NEXT_PUBLIC_API_URL` = URL del backend.
3. Corrige `FRONTEND_URL` en el backend con la URL real del frontend y vuelve a desplegar el backend.

## Desarrollo local

```powershell
npm install
copy apps\backend\.env.example .env
copy apps\frontend\.env.example apps\frontend\.env.local
```

Completa el `.env` (base de datos y claves JWT) y luego, en dos terminales:

```powershell
npm run dev:backend
```

```powershell
npm run dev:frontend
```

- Backend: `http://localhost:4000` (salud: `/api/health`)
- Frontend: `http://localhost:3000`

## Notas

- La seguridad de los datos está en el backend: validación por empresa, recálculo de montos, permisos por rol y auditoría.
- La conexión a la base no se cambia desde las pantallas en la versión en línea: se cambia en las variables de Vercel y se vuelve a desplegar.
- Las tablas de licencias (`system_licenses`, `license_devices`, `license_revocations`) siguen en las migraciones para que la base sea compatible con la versión de escritorio, pero esta versión no las usa.
- Las funciones de Vercel duran hasta 60 s por petición (`maxDuration` en `apps/backend/vercel.json`); reportes muy grandes deben caber en ese tiempo.
