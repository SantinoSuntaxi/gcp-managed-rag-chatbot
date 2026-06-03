# ingestion (app interna)

Next.js + TipTap. El personal de la telco crea/edita contenido del bot. Al
publicar, exporta HTML + metadata a GCS, lo que dispara `kb-sync` → Vertex AI
Search. **Acceso restringido a las IPs públicas de la empresa + IAP** en el borde
(Cloud Armor Policy B, ADR-0005); la identidad por usuario la da Auth.js (ADR-0007).

## Funcionalidad

- **Login** con roles **EDITOR** y **ADMIN** (Auth.js Credentials, contraseña bcrypt).
- **/documents** — editor TipTap + lista de lo que hay en el bucket (para ver cómo
  se actualiza al publicar). Cualquier usuario autenticado.
- **/admin** — gestión de usuarios (crear, activar/desactivar, cambiar rol) y
  **visor de auditoría**. Solo ADMIN.
- **Auditoría** en Postgres: `LOGIN`, `DOCUMENT_PUBLISH`, `USER_CREATE`, `USER_UPDATE`.

## Estructura

- `src/auth.config.ts` / `src/auth.ts` — Auth.js (split edge/Node).
- `src/middleware.ts` — protege rutas (redirige a /login).
- `prisma/schema.prisma` — `User`, `AuditLog`. `prisma/seed.ts` — admin inicial.
- `src/lib/db.ts` — cliente Prisma. `src/lib/audit.ts` — registro de auditoría.
- `src/lib/gcs.ts` — guardar/listar/leer en GCS + ping a kb-sync (simula Eventarc en local).
- `src/lib/actions/*` — server actions (publicar documento, gestión de usuarios).
- `src/app/{login,documents,admin}` — páginas.

## Local (vía docker compose en la raíz)

```bash
docker compose up postgres fake-gcs kb-sync ingestion
# http://localhost:3000  → login: admin@telco.local / Admin12345!
```

El contenedor aplica el schema (`prisma db push`), siembra el admin y arranca
`next dev` con hot reload (el código se monta desde el host).

## Pendiente

- Migraciones Prisma formales al montar Cloud SQL (hoy `db push` en local).
- Editar documentos existentes desde la lista (hoy se re-publica por slug).
- Versionado de contenido expuesto en UI (el bucket ya tiene versioning).
