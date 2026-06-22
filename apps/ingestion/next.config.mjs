/** @type {import('next').NextConfig} */

// HDR-1: cabeceras de seguridad para todo el portal interno (login + dashboard con
// Server Actions y gestión de usuarios). frame-ancestors/X-Frame-Options bloquean
// clickjacking; CSP da defensa en profundidad sobre el XSS almacenado; HSTS fuerza HTTPS.
// La CSP permite 'unsafe-inline' en scripts/estilos porque Next (App Router) inyecta
// bootstrap inline sin nonce; aun así frame-ancestors/object-src son las protecciones clave.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig = {
  output: "standalone", // imagen Docker mínima para Cloud Run
  reactStrictMode: true,
  experimental: {
    // La carga masiva envía el .md (hasta ~2 MB) por server action; el default es 1 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};
export default nextConfig;
