# ingestion (app interna)

Next.js + TipTap. El personal de la telco crea/edita contenido del bot. Al
publicar, exporta HTML + metadata a GCS, lo que dispara `kb-sync` → Vertex AI
Search. **Acceso restringido a las IPs públicas de la empresa + IAP** en el borde
(Cloud Armor Policy B, ADR-0005); la app no implementa ese control.

## Estructura

- `src/app/page.tsx` — editor TipTap + publicar.
- `src/app/api/content/route.ts` — recibe y valida el contenido, lo guarda en GCS.
- `src/lib/gcs.ts` — cliente Storage (emulador en local, ADC en GCP).

## Local

```bash
pnpm install
STORAGE_EMULATOR_HOST=http://localhost:4443 KB_BUCKET=telco-rag-kb-dev pnpm dev
# http://localhost:3000
```

## Pendiente (Fase 2)

Auth de editores, lista/edición de documentos existentes, control de versiones
en UI, vista previa, y validación de calidad del contenido antes de publicar.
