import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { cors } from "hono/cors";
import { z } from "zod";
import { config } from "./config.js";
import { db } from "./db.js";
import { issueSession, verifySession } from "./session.js";
import { checkRateLimit } from "./ratelimit.js";
import { consumeTurn } from "./budget.js";
import { inspectUserMessage } from "./promptGuard.js";
import { makeAgentClient } from "./dialogflow.js";

const agent = makeAgentClient();
const app = new Hono();

// Endurecimiento: evita que el navegador interprete respuestas con un tipo distinto.
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
});

// CORS: el navegador bloquea el fetch del widget (otro origen) sin estas cabeceras.
// Solo se permiten los orígenes de WIDGET_ALLOWED_ORIGINS (la web del cliente).
app.use(
  "*",
  cors({
    origin: config.WIDGET_ALLOWED_ORIGINS,
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type"],
  }),
);

const now = () => Math.floor(Date.now() / 1000);
const clientIp = (h: Headers) => h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
const dayKey = () => new Date().toISOString().slice(0, 10);

function originAllowed(origin: string | null): origin is string {
  return !!origin && config.WIDGET_ALLOWED_ORIGINS.includes(origin);
}

app.get("/healthz", (c) => c.json({ ok: true, mode: config.APP_MODE }));

// Emite una sesión de corta vida ligada al origen. El widget la llama al abrir.
// Rate-limit por IP para evitar una "fábrica de sesiones" (cada sesión da N preguntas).
app.post("/session", async (c) => {
  const origin = c.req.header("origin") ?? null;
  if (!originAllowed(origin)) return c.json({ error: "origin_not_allowed" }, 403);

  const ip = clientIp(c.req.raw.headers);
  const rl = await checkRateLimit(db, `sess:ip:${ip}`, config.SESSION_CREATE_PER_IP_PER_MIN, now());
  if (!rl.allowed) return c.json({ error: "rate_limited" }, 429);

  return c.json({ token: issueSession(origin, now()), ttl: config.SESSION_TTL_SECONDS });
});

// Mensaje acotado: rechaza payloads gigantes antes de procesarlos (defensa DoS).
const chatBody = z.object({ message: z.string().min(1).max(4000), token: z.string().max(2000) });

// Turno de chat: pasa por TODAS las defensas antes de tocar el agente (que cobra).
app.post("/chat", async (c) => {
  const origin = c.req.header("origin") ?? null;
  if (!originAllowed(origin)) return c.json({ error: "origin_not_allowed" }, 403);

  const parsed = chatBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "bad_request" }, 400);
  const { message, token } = parsed.data;

  const session = verifySession(token, origin, now());
  if (!session) return c.json({ error: "invalid_session" }, 401);

  const ip = clientIp(c.req.raw.headers);
  const t = now();
  const ipRl = await checkRateLimit(db, `ip:${ip}`, config.RATE_LIMIT_PER_IP_PER_MIN, t);
  const sidRl = await checkRateLimit(db, `sid:${session.sid}`, config.RATE_LIMIT_PER_SESSION_PER_MIN, t);
  if (!ipRl.allowed || !sidRl.allowed) return c.json({ error: "rate_limited" }, 429);

  const guard = inspectUserMessage(message);
  if (!guard.ok) return c.json({ error: "rejected", reason: guard.reason }, 422);

  const budget = await consumeTurn(db, session.sid, dayKey());
  if (!budget.allowed) return c.json({ error: "budget_exceeded", reason: budget.reason }, 429);

  // Recién aquí incurrimos en costo.
  return streamSSE(c, async (stream) => {
    for await (const chunk of agent.streamReply(session.sid, message)) {
      await stream.writeSSE({ data: chunk });
    }
    await stream.writeSSE({ event: "done", data: "" });
    // TODO(T-501): auditar el turno a BigQuery (sin PII): sid hash, latencia, citas.
  });
});

const port = config.BFF_PORT;
serve({ fetch: app.fetch, port });
console.log(`chat-bff escuchando en :${port} (APP_MODE=${config.APP_MODE})`);

export { app };
