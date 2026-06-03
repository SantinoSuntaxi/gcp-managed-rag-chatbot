import { NextResponse } from "next/server";
import { Storage } from "@google-cloud/storage";

// Proxy de imágenes desde GCS. Permite que el editor TipTap muestre imágenes
// subidas a GCS sin necesitar URLs públicas del bucket (útil en local con fake-gcs
// y como capa de control en GCP).
const storage = new Storage(
  process.env.STORAGE_EMULATOR_HOST
    ? { apiEndpoint: process.env.STORAGE_EMULATOR_HOST, projectId: "local" }
    : {},
);

const bucket = process.env.KB_BUCKET ?? "telco-rag-kb-dev";

export async function GET(_req: Request, { params }: { params: { path: string[] } }) {
  const gcsPath = params.path.join("/");
  try {
    const [data, meta] = await storage.bucket(bucket).file(gcsPath).download();
    const contentType = (meta as Record<string, unknown>)?.contentType as string | undefined ?? "image/jpeg";
    return new NextResponse(data, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "imagen no encontrada" }, { status: 404 });
  }
}
