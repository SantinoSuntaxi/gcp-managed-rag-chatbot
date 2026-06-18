/**
 * Widget de chat embebible. JS vanilla + Shadow DOM (sin frameworks, ADR-0006).
 *
 * Garantías de seguridad (ver ADR-0004 / SECURITY.md):
 *  - Aislado en Shadow DOM: no toca ni es tocado por el DOM/CSS de la página anfitriona.
 *  - Cero secretos: solo obtiene un token de sesión de corta vida del BFF.
 *  - Nunca habla con GCP directamente; todo pasa por el BFF.
 *
 * Uso (snippet de 1 línea en la web del cliente):
 *   <script src="https://cdn.telco-rag.ec/widget.js" data-bff="https://chat.telco.com.ec" defer></script>
 */
(function () {
  "use strict";

  const script = document.currentScript;
  const BFF = (script && script.getAttribute("data-bff")) || "";
  if (!BFF) return console.error("[widget] falta data-bff");

  let token = null;

  async function getSession() {
    const res = await fetch(`${BFF}/session`, { method: "POST" });
    if (!res.ok) throw new Error("session_failed");
    token = (await res.json()).token;
  }

  // Stream SSE de la respuesta del bot a través del BFF.
  async function send(message, onChunk, onDone) {
    if (!token) await getSession();
    const res = await fetch(`${BFF}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message, token }),
    });
    if (res.status === 401) {
      token = null;
      return send(message, onChunk, onDone); // sesión expirada: reintenta una vez
    }
    if (!res.ok) {
      onChunk("[El asistente no está disponible ahora mismo.]");
      return onDone();
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      decoder
        .decode(value)
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        // Preservar el espacio del contenido (no usar trim, que pega las palabras).
        .forEach((l) => onChunk(l.replace(/^data:\s?/, "")));
    }
    onDone();
  }

  function mount() {
    const host = document.createElement("div");
    host.id = "telco-rag-widget";
    document.body.appendChild(host);
    const root = host.attachShadow({ mode: "closed" }); // closed = la página no puede inspeccionarlo

    root.innerHTML = `
      <style>
        :host { all: initial; }
        .panel { position: fixed; bottom: 20px; right: 20px; width: 340px; max-height: 70vh;
          display: flex; flex-direction: column; border: 1px solid #ddd; border-radius: 12px;
          background: #fff; font-family: system-ui, sans-serif; box-shadow: 0 8px 24px rgba(0,0,0,.15); }
        .log { flex: 1; overflow-y: auto; padding: 12px; font-size: 14px; }
        .row { display: flex; border-top: 1px solid #eee; }
        input { flex: 1; border: 0; padding: 12px; font-size: 14px; outline: none; }
        button { border: 0; background: #0b5; color: #fff; padding: 0 16px; cursor: pointer; }
      </style>
      <div class="panel">
        <div class="log" id="log"></div>
        <div class="row"><input id="q" placeholder="Escribe tu pregunta…" /><button id="s">Enviar</button></div>
      </div>`;

    const log = root.getElementById("log");
    const q = root.getElementById("q");
    const add = (who, text) => {
      const p = document.createElement("p");
      p.textContent = `${who}: ${text}`;
      log.appendChild(p);
      log.scrollTop = log.scrollHeight;
      return p;
    };

    function ask() {
      const text = q.value.trim();
      if (!text) return;
      add("Tú", text);
      q.value = "";
      const bot = add("Bot", "");
      send(text, (chunk) => (bot.textContent += chunk), () => {}).catch(() =>
        (bot.textContent = "Bot: error de conexión."),
      );
    }
    root.getElementById("s").addEventListener("click", ask);
    q.addEventListener("keydown", (e) => e.key === "Enter" && ask());
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})();
