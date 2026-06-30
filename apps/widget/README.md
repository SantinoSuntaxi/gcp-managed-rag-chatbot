# widget — DakyBot

Chat embebible en la web del cliente. JS vanilla + **Shadow DOM** (closed), sin
frameworks ni secretos. Ver [ADR-0004](../../docs/adr/0004-widget-bff-pattern.md).

## Archivos

| Archivo | Qué es |
|---|---|
| `src/widget.js` | La fuente (el IIFE, sin `<script>`). |
| `dakylabs-embed.html` | **El bloque listo para pegar** (el IIFE envuelto en `<script>` con `data-bff`). |
| `demo.html` / `demo-prod.html` | Páginas de prueba locales. |

## Qué hace (features)

- **Burbuja flotante** + panel de chat (diseño estilo Apple, `#C0142A`).
- **Markdown saneado** en las respuestas: negritas, *cursivas*, `código`, listas, encabezados, links, bloques de código. Se escapa el HTML **antes** de formatear → sin XSS.
- **Streaming SSE** con buffer correcto (eventos partidos) + **efecto máquina de escribir**.
- **Indicador "escribiendo…"** animado (puntos).
- **Resaltado de selección propio** (`::selection`) visible sobre cualquier color de burbuja (al copiar texto).

## Integración (lo único que el cliente pega en su web)

Es **un solo bloque** autocontenido (Shadow DOM, sin dependencias). Copia todo el
contenido de [`dakylabs-embed.html`](./dakylabs-embed.html) y pégalo **antes de `</body>`**.
Lo único configurable es `data-bff` (la URL del BFF):

```html
<script data-bff="https://chat-bff-XXXX.run.app">
  ...(el IIFE)...
</script>
```

### Por CMS (dónde pegarlo)

| CMS | Dónde |
|---|---|
| **Astro** | `<script is:inline data-bff="…">` (Astro **requiere** `is:inline`). |
| **WordPress** | Plugin "WPCode" → Footer; o `footer.php`. |
| **Wix** | Settings → Custom Code → "Body - end". |
| **Squarespace** | Settings → Advanced → Code Injection → Footer. |
| **Shopify** | `theme.liquid`, antes de `</body>`. |
| **Webflow** | Project Settings → Custom Code → Footer; o un "Embed". |
| **HTML estático** | Directo, antes de `</body>`. |

> En todos salvo Astro puedes quitar `is:inline` (en otros se ignora). Usa la sección de
> **código personalizado** del CMS, no un bloque de texto (esos borran el `<script>`).

## Seguridad (resumen)

- **Shadow DOM closed**: aísla estilos/DOM; la página anfitriona no lo inspecciona ni lo rompe.
- **Sin credenciales**: pide token de sesión de corta vida al BFF (`/session`).
- **Nunca llama a GCP** directamente; todo va por el BFF, que aplica rate-limit/budget.
- El BFF valida el `Origin`; CORS restringe a `WIDGET_ALLOWED_ORIGINS`.
- El markdown del bot se renderiza con `escapeHtml` primero (sin inyección de HTML).

## Tests

Sintaxis verificable con `node --check src/widget.js`. Pruebas de aislamiento, sesión y
abuso se ejecutan vía Playwright contra una página anfitriona de prueba + BFF en
`APP_MODE=local`. Ver `docs/TESTING.md`.
