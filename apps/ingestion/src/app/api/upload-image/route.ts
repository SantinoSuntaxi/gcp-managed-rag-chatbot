import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { uploadImage } from "@/lib/gcs";

// Recibe una imagen del editor TipTap, la sube a GCS y devuelve la URL de proxy.
// La URL de proxy (/api/images/...) funciona en local (fake-gcs) y en GCP.

// XSS-2: allow-list de tipos RÁSTER por magic bytes reales (NO por file.type, que el cliente
// puede falsificar). Se rechaza image/svg+xml, que puede llevar <script> y ejecutarse al
// navegar directamente al proxy. Cada entrada: el content-type seguro + su extensión.
const RASTER = [
  { type: "image/png", ext: "png", magic: (b: Buffer) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { type: "image/jpeg", ext: "jpg", magic: (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: "image/gif", ext: "gif", magic: (b: Buffer) => b.length > 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 },
  { type: "image/webp", ext: "webp", magic: (b: Buffer) => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" },
] as const;

function sniffRaster(buf: Buffer): { type: string; ext: string } | null {
  const hit = RASTER.find((r) => r.magic(buf));
  return hit ? { type: hit.type, ext: hit.ext } : null;
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "no autenticado" }, { status: 401 });

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file") as File | null;
  if (!file) {
    return NextResponse.json({ error: "archivo inválido" }, { status: 400 });
  }
  if (file.size > 5 * 1024 * 1024) {
    return NextResponse.json({ error: "imagen demasiado grande (máx 5 MB)" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  // El tipo se decide por los BYTES REALES, no por file.type ni la extensión del nombre.
  const kind = sniffRaster(buffer);
  if (!kind) {
    return NextResponse.json(
      { error: "formato no permitido: solo PNG, JPG, GIF o WEBP (SVG no permitido)" },
      { status: 400 },
    );
  }

  const gcsPath = await uploadImage(buffer, kind.ext, kind.type);

  // La URL base se deduce de la PROPIA petición (el host real que usó el navegador): así el
  // link de la imagen es correcto en cualquier dominio (run.app o dominio propio) sin
  // configurar nada. Cloud Run pone Host + x-forwarded-proto. Cae a env/localhost solo si no
  // hay host (p. ej. fuera de un request HTTP).
  const host = req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? "https";
  const appUrl = host
    ? `${proto}://${host}`
    : process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3002";
  return NextResponse.json({ url: `${appUrl}/api/images/${gcsPath}` });
}
