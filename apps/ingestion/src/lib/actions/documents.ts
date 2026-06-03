"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { saveContent } from "@/lib/gcs";
import { recordAudit } from "@/lib/audit";

const schema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/, "usa minúsculas, números y guiones"),
  title: z.string().min(1),
  category: z.string().regex(/^[a-z0-9-]+$/),
  product: z.string().optional(),
  html: z.string().min(1),
});

export type PublishResult = { ok: true; gcsPath: string } | { ok: false; error: string };

// Publica un documento al bucket. Cualquier usuario autenticado (EDITOR/ADMIN).
export async function publishDocument(input: unknown): Promise<PublishResult> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "no autenticado" };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "datos inválidos" };

  const { html, ...meta } = parsed.data;
  const { gcsPath } = await saveContent(meta, html);

  await recordAudit({
    userId: session.user.id,
    action: "DOCUMENT_PUBLISH",
    target: `${meta.category}/${meta.slug}`,
    detail: { title: meta.title, bytes: html.length },
  });

  revalidatePath("/documents");
  return { ok: true, gcsPath };
}
