import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { uploadImage } from "@/lib/gcs";

// Recibe una imagen del editor TipTap, la sube a GCS y devuelve la URL de proxy.
// La URL de proxy (/api/images/...) funciona en local (fake-gcs) y en GCP.
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "no autenticado" }, { status: 401 });

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file") as File | null;
  if (!file || !file.type.startsWith("image/")) {
    return NextResponse.json({ error: "archivo inválido" }, { status: 400 });
  }
  if (file.size > 5 * 1024 * 1024) {
    return NextResponse.json({ error: "imagen demasiado grande (máx 5 MB)" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
  const gcsPath = await uploadImage(buffer, ext, file.type);

  // Devuelve la URL del proxy interno — funciona en local y en GCP.
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3002";
  return NextResponse.json({ url: `${appUrl}/api/images/${gcsPath}` });
}
