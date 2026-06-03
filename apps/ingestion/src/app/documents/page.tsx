import { listDocuments } from "@/lib/gcs";
import { DocumentEditor } from "./document-editor";

export const dynamic = "force-dynamic";

// Formatea la fecha de actualización de manera legible
function formatDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("es-EC", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: { edit?: string; category?: string };
}) {
  const docs = await listDocuments().catch(() => []);
  const editSlug = searchParams.edit;
  const editCategory = searchParams.category;
  const editingDoc = docs.find((d) => d.slug === editSlug && d.category === editCategory) ?? null;

  return (
    <main style={{ maxWidth: 1400, margin: "0 auto", padding: "1.5rem 1rem" }}>
      <h1 style={{ margin: "0 0 1.2rem", fontSize: "1.4rem" }}>Documentos del bot</h1>

      <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: 24, alignItems: "start" }}>

        {/* ── Columna izquierda: lista de documentos ── */}
        <div>
          <div style={{
            border: "1px solid #dee2e6",
            borderRadius: 8,
            overflow: "hidden",
            background: "#fff",
          }}>
            <div style={{
              padding: "10px 14px",
              background: "#f8f9fa",
              borderBottom: "1px solid #dee2e6",
              fontSize: 13,
              fontWeight: 600,
              color: "#495057",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}>
              <span>En el bucket ({docs.length})</span>
              <a
                href="/documents"
                style={{ fontSize: 12, color: "#0070f3", textDecoration: "none", fontWeight: 400 }}
              >
                + Nuevo
              </a>
            </div>

            {docs.length === 0 ? (
              <p style={{ padding: "16px", fontSize: 13, color: "#868e96", margin: 0 }}>
                Sin documentos aún. Crea el primero con el editor.
              </p>
            ) : (
              <div style={{ maxHeight: "calc(100vh - 220px)", overflowY: "auto" }}>
                {docs.map((doc) => {
                  const isEditing = doc.slug === editSlug && doc.category === editCategory;
                  return (
                    <div
                      key={doc.gcsPath}
                      style={{
                        padding: "10px 14px",
                        borderBottom: "1px solid #f0f0f0",
                        background: isEditing ? "#e8f0fe" : "transparent",
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 600, color: "#212529", marginBottom: 2 }}>
                        {doc.title || doc.slug}
                      </div>
                      <div style={{ fontSize: 11, color: "#868e96", marginBottom: 6 }}>
                        {doc.category}
                        {doc.price ? ` · $${doc.price}` : ""}
                        {doc.valid_until ? ` · hasta ${doc.valid_until}` : ""}
                      </div>
                      <div style={{ fontSize: 11, color: "#adb5bd", marginBottom: 6 }}>
                        {formatDate(doc.updated)}
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <a
                          href={`/documents?edit=${doc.slug}&category=${doc.category}`}
                          style={actionLinkStyle(isEditing)}
                        >
                          ✎ Editar
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── Columna derecha: editor ── */}
        <div style={{ background: "#fff", border: "1px solid #dee2e6", borderRadius: 8, padding: 20 }}>
          {editingDoc ? (
            <>
              <div style={{
                marginBottom: 16,
                padding: "8px 12px",
                background: "#e8f0fe",
                borderRadius: 6,
                fontSize: 13,
                color: "#1a56db",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}>
                <span>Editando: <strong>{editingDoc.title}</strong></span>
                <a href="/documents" style={{ color: "#1a56db", fontSize: 12 }}>Cancelar</a>
              </div>
              <DocumentEditor initialDoc={editingDoc} />
            </>
          ) : (
            <>
              <h2 style={{ margin: "0 0 1rem", fontSize: "1rem", color: "#495057" }}>Nuevo documento</h2>
              <DocumentEditor />
            </>
          )}
        </div>

      </div>
    </main>
  );
}

function actionLinkStyle(active: boolean): React.CSSProperties {
  return {
    fontSize: 11,
    padding: "2px 8px",
    borderRadius: 4,
    border: `1px solid ${active ? "#0070f3" : "#dee2e6"}`,
    background: active ? "#0070f3" : "#fff",
    color: active ? "#fff" : "#495057",
    textDecoration: "none",
    cursor: "pointer",
  };
}
