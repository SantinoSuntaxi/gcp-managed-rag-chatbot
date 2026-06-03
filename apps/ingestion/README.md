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
- **Auditoría** en Firestore (`auditLogs`): `LOGIN`, `DOCUMENT_PUBLISH`, `USER_CREATE`, `USER_UPDATE`.

## Estructura

- `src/auth.config.ts` / `src/auth.ts` — Auth.js (split edge/Node); `authorize` lee Firestore.
- `src/middleware.ts` — protege rutas (redirige a /login).
- `src/lib/db.ts` — Firebase Admin + Firestore. `src/lib/roles.ts` — tipo `Role`, `UserDoc`.
- `src/lib/audit.ts` — registro de auditoría en Firestore.
- `src/lib/gcs.ts` — guardar/listar/leer en GCS + ping a kb-sync (simula Eventarc en local).
- `src/lib/actions/*` — server actions (publicar documento, gestión de usuarios).
- `src/app/{login,documents,admin}` — páginas. `scripts/seed.ts` — admin inicial en Firestore.

## Datos (Firestore)

- `users/{email}` → `{ email, name, passwordHash, role, active, createdAt }`.
- `auditLogs/{autoId}` → `{ userId, action, target, detail, createdAt }`.

Ver [ADR-0008](../../docs/adr/0008-firestore-en-vez-de-cloudsql.md).

## Local (vía docker compose en la raíz)

```bash
docker compose up firestore fake-gcs kb-sync ingestion
# http://localhost:3002  → login: admin@telco.local / Admin12345!
```

El contenedor siembra el admin en el **emulador de Firestore** y arranca `next dev`
con hot reload (el código se monta desde el host).

## Pendiente

- Editar documentos existentes desde la lista (hoy se re-publica por slug).
- Versionado de contenido expuesto en UI (el bucket ya tiene versioning).
- Reglas de seguridad de Firestore (en GCP el acceso es solo vía service account del BFF/app).
