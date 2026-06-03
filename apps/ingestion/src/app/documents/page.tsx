import { listDocuments } from "@/lib/gcs";
import { Editor } from "./editor";

// Server component: lista los documentos del bucket (para "ver cómo se actualiza"
// tras publicar) y monta el editor para crear/editar.
export default async function DocumentsPage() {
  const docs = await listDocuments().catch(() => []);

  return (
    <main style={{ maxWidth: 900, margin: "1.5rem auto", padding: "0 1rem" }}>
      <h1>Documentos del bot</h1>

      <section style={{ marginBottom: 24 }}>
        <h2>En el bucket ({docs.length})</h2>
        {docs.length === 0 ? (
          <p>Aún no hay documentos. Crea el primero abajo.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>
                <th>Título</th>
                <th>Categoría</th>
                <th>Ruta en bucket</th>
                <th>Actualizado</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.gcsPath} style={{ borderBottom: "1px solid #f0f0f0" }}>
                  <td>{d.title}</td>
                  <td>{d.category}</td>
                  <td>
                    <code>{d.gcsPath}</code>
                  </td>
                  <td>{d.updated ? new Date(d.updated).toLocaleString() : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2>Editor</h2>
        <Editor />
      </section>
    </main>
  );
}
