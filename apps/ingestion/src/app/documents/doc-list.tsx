"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "./confirm-dialog";
import { deleteDocument, checkPurged } from "@/lib/actions/documents";
import { CATEGORIES } from "@/lib/categories";
import type { DocumentEntry } from "@/lib/gcs";

type DocRow = DocumentEntry & { indexed?: boolean | null };

interface Props {
  docs: DocRow[];
  editSlug?: string;
  editCategory?: string;
}

function timeAgo(iso: string): string {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins  < 1)   return "ahora mismo";
  if (mins  < 60)  return `hace ${mins} min`;
  if (hours < 24)  return `hace ${hours} h`;
  return `hace ${days} d`;
}

export function DocList({ docs, editSlug, editCategory }: Props) {
  const router = useRouter();
  const [toDelete, setToDelete] = useState<DocumentEntry | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [purging, setPurging] = useState<string | null>(null); // gcsPath en proceso de purga
  const pollGen = useRef(0);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");

  const query = q.trim().toLowerCase();
  const filtered = docs.filter((d) => {
    if (cat && d.category !== cat) return false;
    if (!query) return true;
    const hay = `${d.title ?? ""} ${d.slug} ${d.category} ${(d.tags ?? []).join(" ")}`.toLowerCase();
    return hay.includes(query);
  });

  async function confirmDelete() {
    const doc = toDelete;
    if (!doc) return;
    setDeletingBusy(true);
    const res = await deleteDocument(doc.category, doc.slug);
    setDeletingBusy(false);
    setToDelete(null);
    if (!res.ok) { alert(`No se pudo eliminar: ${res.error}`); return; }
    // Si el documento estaba abierto en el editor, salir de él.
    if (doc.slug === editSlug && doc.category === editCategory) router.push("/documents");
    setPurging(doc.gcsPath);
    const gen = ++pollGen.current;
    void waitForPurge(gen, doc.category, doc.slug);
  }

  // Espera a que el documento se purgue del índice (o se agote el tiempo) y refresca la lista.
  async function waitForPurge(gen: number, category: string, slug: string) {
    for (let i = 0; i < 40; i++) {
      const r = await checkPurged(category, slug);
      if (pollGen.current !== gen) return;
      if (r.ok && r.purged) { setPurging(null); router.refresh(); return; }
      await new Promise((resolve) => setTimeout(resolve, 6000));
      if (pollGen.current !== gen) return;
    }
    setPurging(null);
    router.refresh();
  }

  return (
    <>
      <div className="docs-filters">
        <input
          className="input"
          type="search"
          placeholder="Buscar por título, slug o tag…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select className="select" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filtrar por categoría">
          <option value="">Todas las categorías</option>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>
      <div className="docs-list">
        {docs.length === 0 ? (
          <div className="docs-empty">
            <p>Sin documentos todavía.</p>
            <p>Crea el primero con el editor.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="docs-empty"><p>Sin resultados.</p></div>
        ) : (
          filtered.map((doc) => {
            const active = doc.slug === editSlug && doc.category === editCategory;
            const isPurging = purging === doc.gcsPath;
            return (
              <div
                key={doc.gcsPath}
                className={`doc-item${active ? " doc-item-active" : ""}`}
              >
                {/* Clic en la tarjeta = VISTA PREVIA full-width en el panel principal. */}
                <Link
                  className="doc-item-clickable"
                  href={`/documents?preview=${doc.slug}&category=${doc.category}`}
                  title="Ver vista previa"
                >
                  <div className="doc-item-title">{doc.title || doc.slug}</div>
                  <div className="doc-item-meta">
                    <span className="badge badge-editor">{doc.category}</span>
                    {doc.indexed === true && <span className="badge badge--success">Indexado</span>}
                    {doc.indexed === false && <span className="badge badge--warning">Pendiente</span>}
                    {doc.price ? <span className="doc-price">${doc.price}</span> : null}
                    {doc.valid_until ? <span className="doc-until">hasta {doc.valid_until}</span> : null}
                  </div>
                  <div className="doc-item-time">
                    {isPurging ? "Eliminando del índice…" : timeAgo(doc.updated)}
                  </div>
                </Link>
                <div className="doc-item-actions">
                  <Link
                    href={`/documents?edit=${doc.slug}&category=${doc.category}`}
                    className="doc-action-btn"
                  >
                    ✎ Editar
                  </Link>
                  <button
                    type="button"
                    className="doc-action-btn doc-action-delete"
                    onClick={() => setToDelete(doc)}
                    disabled={isPurging}
                  >
                    {isPurging ? "…" : "🗑 Eliminar"}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <ConfirmDialog
        open={toDelete !== null}
        danger
        title="¿Eliminar este documento?"
        message={
          toDelete
            ? `Se eliminará “${toDelete.title || toDelete.slug}” del bucket y del buscador del chatbot. Esta acción no se puede deshacer.`
            : ""
        }
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        busy={deletingBusy}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
