# ADR-0007 — Auth y persistencia de la app de ingesta (Auth.js + Prisma/Postgres)

- **Status:** Accepted
- **Fecha:** 2026-06-03
- **Contexto:** La app de ingesta (Next.js + TipTap) necesita login con roles
  (EDITOR/ADMIN), una página de administración de usuarios, y **auditoría** de
  quién entró y qué hizo. Pocos usuarios. Local primero (Docker), luego GCP.

## Decisión

- **Autenticación:** **Auth.js (NextAuth v5)** con provider **Credentials** y
  sesión **JWT**. Contraseñas con **bcryptjs**. El rol viaja en el token/sesión.
- **Persistencia:** **Prisma + PostgreSQL** (Docker local → Cloud SQL en GCP).
  Modelos `User` y `AuditLog`.
- **Autorización:** el rol ADMIN se verifica **del lado servidor** en cada server
  action y en la página `/admin` (no se confía en ocultar botones en la UI).
- **Config partida** (`auth.config.ts` edge-safe / `auth.ts` Node) para que el
  middleware corra en edge sin arrastrar Prisma/bcrypt.

## Por qué

- Auth.js es el estándar de facto en Next.js App Router; sesión segura por cookie,
  fácil de extender a login con Google/IAP más adelante.
- Prisma da migraciones y un schema legible — buen balance para una persona que
  además quiere aprender el proceso profesional.
- JWT (sin tabla de sesiones) simplifica para pocos usuarios; Credentials lo exige.

## Consecuencias

- (+) Roles, admin y auditoría con poco código y patrones estándar.
- (+) Mismo stack (TS) que el resto del monorepo.
- (−) Credentials obliga a JWT (no sesión en BD); aceptable aquí.
- (−) En local usamos `prisma db push` (sin historial de migraciones); las
  **migraciones formales** se introducen al montar Cloud SQL (tarea de Fase 2/3).

## Notas de seguridad

- El acceso a la app sigue restringido en el borde a las IPs de la empresa + IAP
  (Cloud Armor Policy B, ADR-0005). Auth.js es la capa de identidad por usuario.
- `AUTH_SECRET` y credenciales nunca en el repo; en GCP van a Secret Manager.
- La auditoría registra LOGIN y acciones de contenido/usuarios; nunca contraseñas.
