import Link from "next/link";
import { BulkUpload } from "../bulk-upload";
import "../docs-page.css";

export const dynamic = "force-dynamic";

export default function BulkPage() {
  return (
    <main className="bulk-page">
      <Link href="/documents" className="btn btn-secondary btn-sm">← Volver a documentos</Link>
      <h1 className="docs-main-title mt-4">Carga masiva de Markdown</h1>
      <p className="docs-main-sub">Sube un archivo .md grande y lo indexamos por secciones.</p>
      <div className="mt-4">
        <BulkUpload />
      </div>
    </main>
  );
}
