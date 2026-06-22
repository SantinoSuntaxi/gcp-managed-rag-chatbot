import { NextResponse } from "next/server";
import { Storage } from "@google-cloud/storage";
import { auth } from "@/auth";

// Proxy de imágenes desde GCS. Permite que el editor TipTap muestre imágenes
// subidas a GCS sin necesitar URLs públicas del bucket (útil en local con fake-gcs
// y como capa de control en GCP). Requiere sesión y SOLO sirve el prefijo images/
// (nunca contenido arbitrario del bucket como los .meta.json).
const storage = new Storage(
  process.env.STORAGE_EMULATOR_HOST
    ? { apiEndpoint: process.env.STORAGE_EMULATOR_HOST, projectId: "local" }
    : {},
);

const bucket = process.env.KB_BUCKET ?? "telco-rag-kb-dev";

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "no autenticado" }, { status: 401 });

  const { path } = await params;
  const gcsPath = path.join("/");
  if (gcsPath.includes("..") || !gcsPath.startsWith("images/")) {
    return NextResponse.json({ error: "ruta no permitida" }, { status: 403 });
  }
  try {
    const file = storage.bucket(bucket).file(gcsPath);
    const [data] = await file.download();
    const [meta] = await file.getMetadata();
    // XSS-2: solo se sirven tipos ráster conocidos. Cualquier otro (p.ej. un SVG legacy
    // subido antes del allow-list) se entrega como descarga opaca, nunca como documento
    // renderizable same-origin. CSP + nosniff + sandbox cierran la ejecución de scripts.
    const ALLOWED = ["image/png", "image/jpeg", "image/gif", "image/webp"];
    const stored = meta.contentType ?? "";
    const safe = ALLOWED.includes(stored);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": safe ? stored : "application/octet-stream",
        "Content-Disposition": safe ? "inline" : "attachment",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "imagen no encontrada" }, { status: 404 });
  }
}
