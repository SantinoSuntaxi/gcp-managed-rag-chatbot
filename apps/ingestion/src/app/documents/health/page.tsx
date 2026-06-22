import Link from "next/link";
import { listDocuments, type DocumentEntry } from "@/lib/gcs";
import { listIndexedDocIds, documentIdFor } from "@/lib/datastore";
import "../docs-page.css";

export const dynamic = "force-dynamic";

const ymd = (d: Date) => d.toISOString().slice(0, 10);

function HealthCard({ title, tone, docs, empty }: {
  title: string;
  tone: "danger" | "warning" | "neutral";
  docs: DocumentEntry[];
  empty: string;
}) {
  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">{title}</span>
        <span className={`badge badge--${docs.length ? tone : "success"}`}>{docs.length}</span>
      </div>
      <div className="card-body">
        {docs.length === 0 ? (
          <p className="hint">{empty} ✓</p>
        ) : (
          <ul className="health-list">
            {docs.map((d) => (
              <li key={d.gcsPath} className="health-item">
                <Link href={`/documents?edit=${d.slug}&category=${d.category}`} className="health-link">
                  {d.title || d.slug}
                </Link>
                <span className="health-meta">
                  {d.category}{d.valid_until ? ` · hasta ${d.valid_until}` : " · sin vigencia"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default async function HealthPage() {
  const [docs, indexedIds] = await Promise.all([
    listDocuments().catch(() => []),
    listIndexedDocIds().catch(() => null),
  ]);

  const hoy = ymd(new Date());
  const en30 = ymd(new Date(Date.now() + 30 * 86400000));

  const vencidos = docs.filter((d) => d.valid_until && d.valid_until < hoy);
  const porVencer = docs.filter((d) => d.valid_until && d.valid_until >= hoy && d.valid_until <= en30);
  const sinVigencia = docs.filter((d) => ["precios", "promociones"].includes(d.category) && !d.valid_until);

  const byTitle = new Map<string, DocumentEntry[]>();
  for (const d of docs) {
    const k = (d.title || d.slug).trim().toLowerCase();
    const arr = byTitle.get(k);
    if (arr) arr.push(d); else byTitle.set(k, [d]);
  }
  const duplicados = [...byTitle.values()].filter((g) => g.length > 1).flat();

  const noIndexados = indexedIds === null
    ? []
    : docs.filter((d) => !indexedIds.has(documentIdFor(d.category, d.slug)));

  return (
    <main className="bulk-page">
      <Link href="/documents" className="btn btn-secondary btn-sm">← Volver a documentos</Link>
      <h1 className="docs-main-title mt-4">Salud del contenido</h1>
      <p className="docs-main-sub">Qué conviene corregir para que el chatbot responda bien ({docs.length} documentos).</p>
      <div className="health-grid mt-4">
        <HealthCard title="Vencidos" tone="danger" docs={vencidos} empty="Ninguno vencido" />
        <HealthCard title="Por vencer (30 días)" tone="warning" docs={porVencer} empty="Ninguno por vencer" />
        <HealthCard title="Sin vigencia (precios / promociones)" tone="warning" docs={sinVigencia} empty="Todos con vigencia" />
        <HealthCard title="Posibles duplicados (mismo título)" tone="warning" docs={duplicados} empty="Sin duplicados" />
        {indexedIds !== null && (
          <HealthCard title="No indexados aún" tone="neutral" docs={noIndexados} empty="Todos indexados" />
        )}
      </div>
    </main>
  );
}
