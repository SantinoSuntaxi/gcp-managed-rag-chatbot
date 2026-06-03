# Cómo trabajar con Claude Code en este proyecto (sin quemar tokens)

Guía práctica para entregar este proyecto **una sola persona** usando Claude Code
con una suscripción de ~100 USD. Objetivo: máxima calidad profesional gastando lo
mínimo en tokens/uso. Es una guía de proceso, no reemplaza [CLAUDE.md](../CLAUDE.md).

## 1. Qué modelo usar para qué (no quemar tokens)

La suscripción comparte un límite de uso entre todos los modelos. Regla mental:
**usa el modelo más barato que resuelva bien la tarea; sube de nivel solo cuando haga falta.**

| Tarea | Modelo recomendado | Por qué |
|---|---|---|
| Arquitectura, ADRs, debugging difícil, diseño de seguridad | **Opus** | Razonamiento profundo; vale el costo en decisiones que se pagan caras si salen mal. |
| Implementación normal de features, tests, refactors | **Sonnet** (default) | El caballo de batalla: buen código, costo moderado. |
| Renombrar, mover archivos, formato, edición mecánica, comandos repetitivos | **Haiku** | Barato y rápido para lo trivial. |

Cambia de modelo con `/model`. Patrón típico de este repo:
1. **Plan en Opus** (o plan mode) para una tarea grande de una fase.
2. **Implementación en Sonnet** siguiendo el plan.
3. **Limpieza/format en Haiku** si hace falta.

> No uses Opus para todo "por si acaso": quema el límite rápido. No uses Haiku
> para lógica de seguridad o RAG: ahí el error cuesta más que los tokens.

## 2. Hábitos que ahorran tokens (los que más impactan)

1. **Una tarea por sesión / conversación corta.** El costo crece con el tamaño
   del contexto. Cierra y abre conversación entre tareas no relacionadas (`/clear`).
2. **Apóyate en `CLAUDE.md` y los docs.** Ya cargan el contexto del proyecto;
   no hace falta re-explicar la arquitectura cada vez.
3. **Usa subagentes para explorar** (buscar dónde está algo) en lugar de leer
   archivos enteros en el hilo principal: devuelven la conclusión, no el volcado.
4. **Da rutas concretas.** "Edita `services/chat-bff/src/budget.ts`" gasta menos
   que "busca el archivo del presupuesto".
5. **Plan mode antes de tareas grandes:** acuerdas el plan barato y evitas
   rehacer código caro.
6. **Commits pequeños y frecuentes:** sesiones cortas, contexto chico, fácil revertir.
7. **No pidas que relea archivos que acaba de editar** para "verificar": la
   herramienta ya confirma el cambio.
8. **Evita pegar logs gigantes.** Pega solo el fragmento relevante del error.

## 3. Terminal vs extensión VS Code

Tienes Claude Code como **plugin/chat en VS Code** (lo que usas ahora) y también
como **CLI en terminal**. Cuándo conviene cada uno:

- **VS Code (default):** trabajo interactivo, ver diffs, selección de código,
  iterar en una feature. Es tu modo principal.
- **Terminal/CLI:** tareas headless y scriptables — por ejemplo correr una
  revisión, un commit guiado, o encadenar comandos. Útil para automatizar pasos
  repetibles del workflow sin gastar contexto interactivo.

No necesitas otra suscripción: es el mismo Claude Code. Elige el canal por
ergonomía de la tarea.

## 4. Slash commands / skills útiles en este repo

- **`/code-review`** — revisa el diff actual antes de la PR (bugs + limpieza).
  Niveles low/medium para revisiones rápidas y baratas; high+ para fases críticas
  (BFF, Armor, sync). Úsalo en cada PR de Fase 1+.
- **`/security-review`** — revisión de seguridad de los cambios de la rama.
  Obligatorio antes de cerrar Fase 4 y antes del go-live.
- **`/init`** — (ya hecho conceptualmente con CLAUDE.md) regenera documentación
  de la base si crece mucho.
- **Plan mode** — para diseñar una tarea de fase completa antes de tocar código.

## 5. Flujo recomendado por tarea (alineado a CLAUDE.md)

```
1. Abrir conversación nueva enfocada en UNA tarea del ROADMAP.
2. (tarea grande) Plan mode / Opus para acordar el plan + ADR si aplica.
3. (Sonnet) Implementar siguiendo el plan y las reglas de CLAUDE.md.
4. pnpm lint && pnpm typecheck && pnpm test  -> verde.
5. /code-review sobre el diff. Aplicar findings.
6. (si toca seguridad) /security-review.
7. Commit (Conventional Commits) + marcar tarea ✅ en ROADMAP.md.
8. Anotar cualquier sorpresa en docs/LECCIONES_APRENDIDAS.md.
```

## 6. Dos "IAs" (pruebas y producción) — qué significa aquí

Tu idea de "una IA en pruebas y otra en producción" se traduce en este proyecto a:

- **IA de desarrollo (tú + Claude Code):** construye y prueba en `local` y `dev`.
- **IA de operación (opcional, futuro):** un agente headless que en el entorno de
  prod consuma un archivo de "pendientes de deploy" y ejecute despliegues/rollbacks
  de forma controlada (patrón que ya usa tu proyecto `chatbot-widget`). Se diseña
  en Fase 6; por ahora basta con CI/CD + runbooks.

No confundir con el **modelo del chatbot** (Conversational Agents), que es el
producto final que ven los usuarios. Eso es independiente de Claude Code.
