import { NextResponse } from "next/server";
import { z } from "zod";
import { saveContent } from "@/lib/gcs";

// Endpoint que recibe el contenido del editor y lo persiste en GCS.
// La protección de acceso (solo IPs de la empresa + IAP) está en el borde
// (Cloud Armor Policy B), no aquí — ver ADR-0005.
const body = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  category: z.string().regex(/^[a-z0-9-]+$/),
  product: z.string().optional(),
  html: z.string().min(1),
});

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const { html, ...meta } = parsed.data;
  const { gcsPath } = await saveContent(meta, html);
  return NextResponse.json({ ok: true, gcsPath });
}
