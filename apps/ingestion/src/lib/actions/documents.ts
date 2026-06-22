"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { saveContent, getDocumentHtml, deleteContent } from "@/lib/gcs";
import { indexedPublishedAt } from "@/lib/datastore";
import { recordAudit } from "@/lib/audit";
import { validateDocument, type FieldErrors } from "@/lib/validation/document-schema";
import { injectFicha, stripFicha } from "@/lib/ficha";

export type PublishResult =
  | { ok: true; gcsPath: string; publishedAt: string }
  | { ok: false; error: string; fieldErrors?: FieldErrors };

export async function publishDocument(input: unknown): Promise<PublishResult> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "no autenticado" };

  const result = validateDocument(input);
  if (!result.ok) {
    return { ok: false, error: "Revisa los campos marcados.", fieldErrors: result.fieldErrors };
  }

  const { html, price, tags, ...rest } = result.data;
  const meta = {
    ...rest,
    author: session.user.email ?? undefined,
    tags: tags ? tags.split(",").map((t) => t.trim()).filter(Boolean) : undefined,
    price: price ? parseFloat(price) : undefined,
  };

  // Inyecta la "ficha" de metadata en el contenido (sin doble llenado; se regenera cada vez).
  const htmlConFicha = injectFicha(html, meta);
  const { gcsPath, publishedAt } = await saveContent(meta, htmlConFicha);

  await recordAudit({
    userId: session.user.id,
    action: "DOCUMENT_PUBLISH",
    target: `${meta.category}/${meta.slug}`,
    detail: { title: meta.title, bytes: htmlConFicha.length, gcsPath },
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

  // Se quita la ficha automática para que el editor muestre solo lo que escribió el redactor.
  return { ok: true, html: stripFicha(html) };
}

const SLUG_RE = /^[a-z0-9-]+$/;

export type DeleteResult = { ok: true } | { ok: false; error: string };

// Elimina un documento: borra .html + .meta.json del bucket, lo que dispara la purga del índice.
export async function deleteDocument(category: string, slug: string): Promise<DeleteResult> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "no autenticado" };
  if (!SLUG_RE.test(category) || !SLUG_RE.test(slug)) return { ok: false, error: "categoría o slug inválidos" };

  await deleteContent(category, slug);
  await recordAudit({
    userId: session.user.id,
    action: "DOCUMENT_DELETE",
    target: `${category}/${slug}`,
  });
  revalidatePath("/documents");
  return { ok: true };
}

export type PurgedResult = { ok: true; purged: boolean } | { ok: false; error: string };

// ¿La purga del índice ya terminó? La lista lo consulta en bucle tras eliminar.
//   purged=true  → ya no está en el Data Store (404), o no hay Vertex (entorno local).
//   purged=false → aún aparece en el índice (purga en curso).
export async function checkPurged(category: string, slug: string): Promise<PurgedResult> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "no autenticado" };
  const current = await indexedPublishedAt(category, slug);
  return { ok: true, purged: current === null || current === undefined };
}
