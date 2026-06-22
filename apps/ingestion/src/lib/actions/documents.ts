"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { saveContent, getDocumentHtml, deleteContent, contentExists } from "@/lib/gcs";
import { indexedPublishedAt } from "@/lib/datastore";
import { recordAudit } from "@/lib/audit";
import { validateDocument, type FieldErrors } from "@/lib/validation/document-schema";
import { injectFicha, stripFicha } from "@/lib/ficha";
import { parseFrontMatter, mdToSafeHtml, sanitizeEditorHtml, splitByHeadings, slugify } from "@/lib/markdown";

export type PublishResult =
  | { ok: true; gcsPath: string; publishedAt: string }
  | { ok: false; error: string; fieldErrors?: FieldErrors };

export async function publishDocument(input: unknown, isNew = false): Promise<PublishResult> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "no autenticado" };

  const result = validateDocument(input);
  if (!result.ok) {
    return { ok: false, error: "Revisa los campos marcados.", fieldErrors: result.fieldErrors };
  }

  const { html, price, tags, ...rest } = result.data;

  // XSS-1: el servidor es la frontera de confianza. Se sanea el HTML del editor ANTES de
  // persistirlo en GCS (de ahí pasa a Vertex/RAG y se re-renderiza en la vista previa).
  const safeHtml = sanitizeEditorHtml(html);
  if (!safeHtml) {
    return {
      ok: false,
      error: "Revisa los campos marcados.",
      fieldErrors: { html: ["El contenido quedó vacío tras quitar elementos no permitidos."] },
    };
  }

  const meta = {
    ...rest,
    author: session.user.email ?? undefined,
    tags: tags ? tags.split(",").map((t) => t.trim()).filter(Boolean) : undefined,
    price: price ? parseFloat(price) : undefined,
  };

  // Colisión de slug: si es un documento NUEVO y ya existe ese category/slug, no sobrescribir en
  // silencio el de otro autor. Al EDITAR (isNew=false) sí se permite reemplazar.
  if (isNew && (await contentExists(meta.category, meta.slug))) {
    return {
      ok: false,
      error: "Ya existe un documento con ese slug y categoría.",
      fieldErrors: { slug: ["Ya existe — usa otro slug o edita el documento existente."] },
    };
  }

  try {
    // Inyecta la "ficha" de metadata en el contenido (sin doble llenado; se regenera cada vez).
    const htmlConFicha = injectFicha(safeHtml, meta);
    const { gcsPath, publishedAt } = await saveContent(meta, htmlConFicha);

    await recordAudit({
      userId: session.user.id,
      action: "DOCUMENT_PUBLISH",
      target: `${meta.category}/${meta.slug}`,
      detail: { title: meta.title, bytes: htmlConFicha.length, gcsPath },
    });

    revalidatePath("/documents");
    return { ok: true, gcsPath, publishedAt };
  } catch (err) {
    console.error("[publishDocument] fallo al guardar/indexar", err);
    return { ok: false, error: "No se pudo guardar el documento (almacenamiento o índice). Reintenta." };
  }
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

export type BulkItem = { category: string; slug: string; title: string; publishedAt: string };
export type BulkResult = { ok: true; items: BulkItem[] } | { ok: false; error: string };

export interface MarkdownInput {
  markdown: string;
  category: string;
  mode: "none" | "h1" | "h2";
  baseSlug: string;
}

// Carga masiva: front-matter → MD→HTML seguro → (opcional) dividir por H1/H2 → un saveContent
// por sección (reusa el pipeline existente; cada sección lleva su ficha). Devuelve los items
// para que el cliente haga polling de indexado por cada uno.
export async function publishMarkdown(input: MarkdownInput): Promise<BulkResult> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "no autenticado" };

  const { markdown, category, mode } = input;
  if (typeof markdown !== "string" || markdown.trim().length === 0) return { ok: false, error: "el archivo está vacío" };
  if (markdown.length > 2_000_000) return { ok: false, error: "archivo demasiado grande (máx 2 MB)" };

  const { meta: fm, body } = parseFrontMatter(markdown);
  const cat = fm.category && SLUG_RE.test(fm.category) ? fm.category : category;
  if (!SLUG_RE.test(cat)) return { ok: false, error: "categoría inválida" };
  const base = SLUG_RE.test(input.baseSlug) ? input.baseSlug : slugify(fm.slug || input.baseSlug || "documento");

  const safeHtml = mdToSafeHtml(body);
  if (!safeHtml) return { ok: false, error: "el documento no tiene contenido" };
  const sections = splitByHeadings(safeHtml, mode, fm.title || base);

  const seen = new Set<string>();
  const items: BulkItem[] = [];
  for (const sec of sections) {
    let slug = sections.length === 1 ? base : `${base}--${slugify(sec.title)}`;
    while (seen.has(slug)) slug = `${slug}-2`;
    seen.add(slug);
    const meta = {
      slug,
      title: sec.title,
      category: cat,
      author: session.user.email ?? undefined,
      tags: fm.tags ? fm.tags.split(",").map((t) => t.trim()).filter(Boolean) : undefined,
    };
    const { publishedAt } = await saveContent(meta, injectFicha(sec.html, meta));
    items.push({ category: cat, slug, title: sec.title, publishedAt });
  }

  await recordAudit({
    userId: session.user.id,
    action: "DOCUMENT_BULK_PUBLISH",
    target: `${cat}/${base}`,
    detail: { count: items.length, mode },
  });
  revalidatePath("/documents");
  return { ok: true, items };
}
