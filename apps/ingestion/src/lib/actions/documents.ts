"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { saveContent, getDocumentHtml } from "@/lib/gcs";
import { indexedPublishedAt } from "@/lib/datastore";
import { recordAudit } from "@/lib/audit";

const schema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/, "usa minúsculas, números y guiones"),
  title: z.string().min(1),
  category: z.string().regex(/^[a-z0-9-]+$/),
  product: z.string().optional(),
  tags: z.string().optional(),    // comma-separated string del input
  price: z.string().optional(),
  currency: z.string().default("USD"),
  valid_from: z.string().optional(),
  valid_until: z.string().optional(),
  html: z.string().min(1),
});

export type PublishResult = { ok: true; gcsPath: string; publishedAt: string } | { ok: false; error: string };

export async function publishDocument(input: unknown): Promise<PublishResult> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "no autenticado" };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "datos inválidos" };

  const { html, price, tags, ...rest } = parsed.data;
  const meta = {
    ...rest,
    author: session.user.email ?? undefined,
    tags: tags ? tags.split(",").map((t) => t.trim()).filter(Boolean) : undefined,
    price: price ? parseFloat(price) : undefined,
  };

  const { gcsPath, publishedAt } = await saveContent(meta, html);

  await recordAudit({
    userId: session.user.id,
    action: "DOCUMENT_PUBLISH",
    target: `${meta.category}/${meta.slug}`,
    detail: { title: meta.title, bytes: html.length, gcsPath },
  });

  revalidatePath("/documents");
  return { ok: true, gcsPath, publishedAt };
}

export type IndexedResult = { ok: true; indexed: boolean | null } | { ok: false; error: string };

// ¿La VERSIÓN recién publicada ya quedó indexada? El editor lo consulta en bucle tras
// publicar. Compara el published_at esperado con el que tiene el doc en el Data Store:
// así espera a que ESTA importación termine (no se conforma con una versión vieja).
//   indexed=true  → esta versión ya está indexada
//   indexed=false → aún no (importación en curso o doc ausente)
//   indexed=null  → sin Vertex configurado (entorno local)
export async function checkIndexed(
  category: string,
  slug: string,
  expectedPublishedAt: string,
): Promise<IndexedResult> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "no autenticado" };
  const current = await indexedPublishedAt(category, slug);
  if (current === undefined) return { ok: true, indexed: null };
  return { ok: true, indexed: current === expectedPublishedAt };
}

export type LoadResult = { ok: true; html: string } | { ok: false; error: string };

// Carga el HTML del bucket para editar un documento existente.
export async function loadDocument(category: string, slug: string): Promise<LoadResult> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "no autenticado" };

  const html = await getDocumentHtml(category, slug);
  if (!html) return { ok: false, error: "documento no encontrado" };

  await recordAudit({
    userId: session.user.id,
    action: "DOCUMENT_EDIT",
    target: `${category}/${slug}`,
  });

  return { ok: true, html };
}
