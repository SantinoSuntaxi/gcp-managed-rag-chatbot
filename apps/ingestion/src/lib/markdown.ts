import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

// Lógica PURA (sin I/O) para la carga masiva de Markdown: front-matter, MD→HTML seguro,
// y división por encabezados. Testeable aislada.

export type FrontMatter = Record<string, string>;

// Parser MÍNIMO de front-matter (--- ... ---) con líneas "key: value". No es YAML completo:
// cubre title/category/tags/slug. YAML inválido degrada a "sin metadata" (no lanza).
export function parseFrontMatter(raw: string): { meta: FrontMatter; body: string } {
  const m = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
  if (!m) return { meta: {}, body: raw };
  const meta: FrontMatter = {};
  for (const line of m[1].split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
    if (key) meta[key] = val;
  }
  return { meta, body: raw.slice(m[0].length) };
}

// Lista blanca de tags (mismo subconjunto seguro que produce el editor TipTap).
const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "p", "ul", "ol", "li", "table", "thead", "tbody",
  "tr", "th", "td", "strong", "em", "u", "s", "blockquote", "pre", "code", "a", "hr", "br",
];

// MD → HTML SEGURO. marked NO sanitiza; sanitize-html aplica la lista blanca y descarta
// <script>, on*=, href javascript:, etc. (defensa XSS no negociable: el HTML va a GCS y se
// previsualiza en el navegador). Las imágenes embebidas se descartan en Fase C (limitación).
export function mdToSafeHtml(body: string): string {
  const raw = marked.parse(body, { async: false }) as string;
  return sanitizeHtml(raw, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: { a: ["href"] },
    allowedSchemes: ["http", "https", "mailto"],
  }).trim();
}

export function slugify(s: string): string {
  const out = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return out || "seccion";
}

export interface MdSection {
  title: string;
  html: string;
}

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, "");
}

// Divide el HTML por encabezados h1/h2 (un documento por sección, mejor recuperación RAG).
// 'none' = un solo documento. Fusiona secciones muy cortas (<80 chars de texto) con la anterior;
// el preámbulo previo al primer encabezado se une a la primera sección (no se pierde).
export function splitByHeadings(html: string, level: "h1" | "h2" | "none", fallbackTitle: string): MdSection[] {
  if (level === "none") return [{ title: fallbackTitle, html: html.trim() }];

  const re = new RegExp(`<${level}\\b[^>]*>([\\s\\S]*?)<\\/${level}>`, "gi");
  const matches = [...html.matchAll(re)];
  if (matches.length === 0) return [{ title: fallbackTitle, html: html.trim() }];

  const sections: MdSection[] = matches.map((mm, i) => {
    const start = mm.index ?? 0;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? html.length) : html.length;
    return { title: stripTags(mm[1]).trim() || fallbackTitle, html: html.slice(start, end).trim() };
  });

  const preamble = html.slice(0, matches[0].index ?? 0).trim();
  if (preamble) sections[0].html = `${preamble}\n${sections[0].html}`;

  const merged: MdSection[] = [];
  for (const s of sections) {
    if (merged.length > 0 && stripTags(s.html).trim().length < 80) {
      merged[merged.length - 1].html += `\n${s.html}`;
    } else {
      merged.push({ ...s });
    }
  }
  return merged;
}
