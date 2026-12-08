import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// En Vercel (Services) las pantallas y la API comparten dominio: sin NEXT_PUBLIC_API_URL
// se usa la misma dirección (""), y /api/... lo atiende el servicio del backend.
const sameOriginApi = process.env.VERCEL && process.env.NEXT_PUBLIC_API_URL === undefined;

// `next dev` usa su propia carpeta (.next-dev) para no pisar los archivos de `next build`.
export default function nextConfig(phase: string): NextConfig {
  return {
    reactStrictMode: true,
    ...(sameOriginApi ? { env: { NEXT_PUBLIC_API_URL: "" } } : {}),
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
    images: {
      unoptimized: true
    }
  };
}
