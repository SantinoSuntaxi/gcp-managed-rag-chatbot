# widget

Chat embebible en la web del cliente. JS vanilla + **Shadow DOM** (closed), sin
frameworks ni secretos. Ver [ADR-0004](../../docs/adr/0004-widget-bff-pattern.md).

## Integración (lo único que el cliente pega en su web)

```html
<script src="https://cdn.telco-rag.ec/widget.js"
        data-bff="https://chat.telco.com.ec"
        integrity="sha384-…"  <!-- SRI recomendado -->
        crossorigin="anonymous" defer></script>
```

## Seguridad (resumen)

- **Shadow DOM closed**: aísla estilos/DOM; la página anfitriona no lo inspecciona ni lo rompe.
- **Sin credenciales**: pide token de sesión de corta vida al BFF (`/session`).
- **Nunca llama a GCP** directamente; todo va por el BFF, que aplica rate-limit/budget.
- El BFF valida el `Origin`; CORS restringe a `WIDGET_ALLOWED_ORIGINS`.

## Build

```bash
pnpm install && pnpm build   # genera dist/widget.js (minificado) -> se publica al CDN
```

## Tests

Pruebas de aislamiento, sesión y abuso del widget se ejecutan vía Playwright
contra una página anfitriona de prueba + BFF en `APP_MODE=local`. Ver `docs/TESTING.md`.
