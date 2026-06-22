import type { DocumentMeta } from "@/lib/gcs";
import { categoryLabel } from "@/lib/categories";

// "Ficha" = bloque HTML con la metadata (precio, vigencia, categoría…) inyectado en el CONTENIDO
// al publicar, para que Vertex AI Search lo indexe y el redactor NO lo escriba dos veces.
// Es 100% derivado de la metadata: se regenera en cada publicación y se quita al editar.
// Helper PURO (sin I/O) → testeable aislado.

// El bloque se identifica por data-ficha="auto". El regex es no-greedy hasta el primer </section>;
// es seguro porque NOSOTROS generamos el bloque y NO anidamos otra <section> dentro.
const FICHA_RE = /<section\b[^>]*\bdata-ficha=("|')auto\1[^>]*>[\s\S]*?<\/section>\s*/gi;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;",
  );
}

function vigencia(meta: DocumentMeta): string | null {
  const from = meta.valid_from?.trim();
  const to = meta.valid_until?.trim();
  if (from && to) return `desde ${from} hasta ${to}`;
  if (from) return `desde ${from}`;
  if (to) return `hasta ${to}`;
  return null;
}

// Arma el bloque ficha. Devuelve "" si no hay datos "de valor" (no ensucia docs sin
// precio/vigencia/producto/etiquetas; solo categoría no justifica una ficha).
export function buildFichaHtml(meta: DocumentMeta): string {
  const hasPrice = meta.price !== undefined && meta.price !== null && !Number.isNaN(meta.price);
  const vig = vigencia(meta);
  const hasValue = Boolean(meta.product?.trim()) || hasPrice || Boolean(vig) || Boolean(meta.tags?.length);
  if (!hasValue) return "";

  const items: string[] = [];
  if (meta.category) items.push(`<li><strong>Categoría:</strong> ${escapeHtml(categoryLabel(meta.category))}</li>`);
  if (meta.product?.trim()) items.push(`<li><strong>Producto:</strong> ${escapeHtml(meta.product)}</li>`);
  if (hasPrice) items.push(`<li><strong>Precio:</strong> ${escapeHtml(String(meta.price))} ${escapeHtml(meta.currency ?? "USD")}</li>`);
  if (vig) items.push(`<li><strong>Vigencia:</strong> ${escapeHtml(vig)}</li>`);
  if (meta.tags?.length) items.push(`<li><strong>Etiquetas:</strong> ${escapeHtml(meta.tags.join(", "))}</li>`);

  return `<section data-ficha="auto" data-ficha-version="1">\n<h2>Ficha</h2>\n<ul>\n${items.join("\n")}\n</ul>\n</section>`;
}

// Quita la ficha automática del HTML (si existe). No-op si no hay.
export function stripFicha(html: string): string {
  return html.replace(FICHA_RE, "");
}

// Reemplaza cualquier ficha previa por una nueva y la antepone al contenido (así el precio/
// vigencia caen en el primer chunk de Vertex, junto al título). Idempotente.
export function injectFicha(html: string, meta: DocumentMeta): string {
  const clean = stripFicha(html);
  const ficha = buildFichaHtml(meta);
  return ficha ? `${ficha}\n${clean}` : clean;
}
