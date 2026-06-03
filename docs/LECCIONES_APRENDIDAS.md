# Lecciones aprendidas

> Bitácora para aprender a hacer esto profesionalmente con IA y GCP. Anota aquí
> lo que **costó, sorprendió o se hizo bien**, no lo obvio. Una entrada por
> aprendizaje. Esto es lo que conviertes en experiencia vendible.

Formato de cada entrada:

```
## YYYY-MM-DD — Título corto
**Contexto:** qué estabas haciendo.
**Qué pasó / qué aprendí:** el insight.
**Cómo lo aplico a futuro:** la regla que te llevas.
**Fase/Tarea:** T-NNN.
```

---

## 2026-06-03 — Arrancar por arquitectura y decisiones, no por código
**Contexto:** Inicio del proyecto con Claude Code.
**Qué aprendí:** Definir ARCHITECTURE.md + ADRs + ROADMAP **antes** de escribir
código hace que cada sesión posterior sea más barata y consistente: Claude ya
tiene el contexto en `CLAUDE.md` y no hay que re-explicar nada. Las decisiones
quedan justificadas y reversibles.
**Cómo lo aplico:** En todo proyecto serio con IA, la Fase 0 es documentación y
decisiones. El código viene después, guiado por esos documentos.
**Fase/Tarea:** T-001, T-002.

## 2026-06-03 — RAG gestionado vs self-hosted depende de quién mantiene
**Contexto:** Ya existía un motor RAG propio (`chatbot-widget`), pero aquí se
eligió GCP gestionado.
**Qué aprendí:** Para una entrega **individual** a una empresa grande, minimizar
operación pesa más que el control fino. El mismo equipo no puede operar un motor
self-hosted Y entregar a tiempo. La elección "managed vs DIY" es de **operación**,
no solo técnica.
**Cómo lo aplico:** Decidir build-vs-buy según quién va a operar y mantener, no
según qué es "más cool" técnicamente.
**Fase/Tarea:** ADR-0001.

<!-- Próximas entradas: control de costos en Conversational Agents, latencia GCP
     hacia Ecuador, sorpresas de Eventarc/idempotencia, tuning de grounding en CX,
     uso de modelos de Claude por tipo de tarea, etc. -->
