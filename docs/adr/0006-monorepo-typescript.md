# ADR-0006 — Monorepo TypeScript con pnpm workspaces

- **Status:** Accepted
- **Fecha:** 2026-06-03
- **Contexto:** Cuatro piezas (ingestion, widget, chat-bff, kb-sync) + infra,
  entregadas y mantenidas por una sola persona.

## Decisión

Monorepo único con **pnpm workspaces**. Todo en **TypeScript** (Node 20+):
- `apps/ingestion` (Next.js + TipTap), `apps/widget` (vanilla + Shadow DOM).
- `services/chat-bff` y `services/kb-sync` (Hono).
- `infra/terraform`, `docs/`, CI compartido.

## Por qué

- Un solo lenguaje = menos carga cognitiva y de tooling para un dev único.
- Tipos compartidos (contratos BFF↔widget, payloads de eventos) sin publicar paquetes.
- CI unificado; cambios atómicos cross-paquete en un PR.
- Hono es liviano, arranca rápido (cold start bajo en Cloud Run) y es portable.

## Consecuencias

- (+) DX simple, refactors atómicos, un solo `pnpm install`.
- (−) Build/CI debe filtrar por paquete afectado para no correr todo siempre.
- (−) El widget vanilla convive con build TS; se compila a un bundle estático servido por CDN.

## Alternativas descartadas

- **Repos separados:** overhead de versionado y sincronización de contratos.
- **Python para los servicios:** el otro proyecto usa Python, pero aquí Next.js
  ya impone Node; mantener un solo runtime simplifica la entrega individual.
