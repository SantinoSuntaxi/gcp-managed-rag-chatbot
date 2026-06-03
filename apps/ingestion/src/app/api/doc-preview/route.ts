import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getDocumentHtml } from "@/lib/gcs";

// Devuelve el HTML de un documento del bucket para la vista previa.
// Solo usuarios autenticados pueden leer contenido del bucket.
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "no autenticado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category") ?? "";
  const slug = searchParams.get("slug") ?? "";

  if (!category || !slug) {
    return NextResponse.json({ error: "faltan parámetros" }, { status: 400 });
  }

  const html = await getDocumentHtml(category, slug);
  if (!html) return NextResponse.json({ error: "documento no encontrado" }, { status: 404 });

  return NextResponse.json({ html });
}
