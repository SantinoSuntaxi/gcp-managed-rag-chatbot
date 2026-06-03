# ADR-0008 — Firestore en vez de Cloud SQL para la persistencia de la ingesta

- **Status:** Accepted
- **Fecha:** 2026-06-03
- **Supersede:** la parte de persistencia de [ADR-0007](0007-ingestion-auth-prisma.md)
  (Prisma/Postgres). La decisión de auth (Auth.js + Credentials + JWT) **se mantiene**.

## Contexto

ADR-0007 eligió Cloud SQL (Postgres) + Prisma. Tras aclarar el contexto real:
- **Presupuesto ajustado** (el fee de implementación no deja margen para costo cloud alto).
- **Volumen bajo:** ~30.000 preguntas/mes al chatbot (esos logs van a BigQuery, no a esta BD).
- La BD de la ingesta solo guarda **usuarios** (decenas) y **audit logs** (cientos/mes).
- El usuario quiere minimizar el costo *always-on* y no perder información.

## Decisión

Usar **Firestore** (modo Native) para usuarios y audit logs de la app de ingesta.
Local: **emulador de Firestore** en Docker. GCP: Firestore gestionado.

Modelo de datos:
- `users/{email}` → `{ email, name, passwordHash, role, active, createdAt }`
  (email como ID del documento = unicidad garantizada sin constraint).
- `auditLogs/{autoId}` → `{ userId, action, target, detail, createdAt }`.

**Redis se mantiene** (Memorystore) para rate-limit, presupuesto y sesiones del BFF
— decisión del usuario; se recomienda **tier Standard (HA)** en prod para durabilidad.

## Por qué

- **Costo:** a este volumen Firestore está en la **capa gratis** (~$0/mes) frente a
  Cloud SQL ~$15-25/mes corriendo 24/7. Es el único componente de BD always-on que se elimina.
- **Durabilidad:** Firestore replica automáticamente entre zonas; no hay instancia que
  administrar ni que "se caiga". Backups automáticos + point-in-time recovery.
- **Simplicidad operativa:** sin migraciones de esquema que mantener en prod.
- El caso de uso es trivial para NoSQL: 3 operaciones (crear/leer/listar), sin JOINs.

## Consecuencias

- (+) ~$0/mes para la BD; sin instancia que gestionar; escala a cero.
- (+) Datos durables y replicados por Google (responde al miedo de "perder información").
- (−) Se pierde Prisma (tipado/migraciones declarativas). Se compensa con tipos TS propios
  (`UserDoc`, `Role`) y validación con Zod en las server actions.
- (−) Firestore tiene límite ~1 escritura/seg por documento. Irrelevante a este volumen
  y Cloud Armor limita ráfagas en el borde antes de llegar al backend.
- (−) Sin integridad referencial real; la unicidad de email se logra usándolo como ID del doc.

## Notas

- `lib/db.ts` inicializa Firebase Admin; el emulador se usa con `FIRESTORE_EMULATOR_HOST`.
- En GCP, Firestore usa ADC de la service account de Cloud Run (sin llaves).
- Si el volumen creciera a miles/seg, se evalúa volver a una BD relacional o
  contadores con sharding; hoy sería sobre-ingeniería.
