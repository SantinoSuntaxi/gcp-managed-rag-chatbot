import { z } from "zod";

// Toda la configuración del BFF en un solo lugar, validada al arranque.
// Si falta algo crítico, el servicio NO arranca (fail-fast), evitando
// comportamientos inseguros con defaults silenciosos.
const schema = z.object({
  APP_MODE: z.enum(["local", "gcp"]).default("local"),
  BFF_PORT: z.coerce.number().default(8080),
  // Contadores (rate-limit/budget) viven en Firestore — ver ADR-0009. Sin Redis.
  GOOGLE_CLOUD_PROJECT: z.string().default("telco-rag-dev"),

  WIDGET_ALLOWED_ORIGINS: z
    .string()
    .default("")
    .transform((s) => s.split(",").map((o) => o.trim()).filter(Boolean)),
  SESSION_SIGNING_KEY: z.string().min(16, "SESSION_SIGNING_KEY demasiado corta"),
  SESSION_TTL_SECONDS: z.coerce.number().default(1800),

  // Anti-abuso (ventana por minuto)
  RATE_LIMIT_PER_SESSION_PER_MIN: z.coerce.number().default(10), // ráfagas por sesión
  RATE_LIMIT_PER_IP_PER_MIN: z.coerce.number().default(20),      // ráfagas por IP
  SESSION_CREATE_PER_IP_PER_MIN: z.coerce.number().default(30),  // creación de sesiones por IP
  // Kill-switch de presupuesto (se evalúa ANTES de llamar a Dialogflow, que cobra)
  BUDGET_MAX_TURNS_PER_SESSION: z.coerce.number().default(10),    // máx. preguntas por sesión
  BUDGET_MAX_TURNS_PER_DAY_GLOBAL: z.coerce.number().default(3000), // tope total diario

  DIALOGFLOW_AGENT_ID: z.string().default(""),
  DIALOGFLOW_LOCATION: z.string().default("global"),
  DIALOGFLOW_LANGUAGE_CODE: z.string().default("es"),
  GCP_PROJECT_ID: z.string().default(""),
});

export type Config = z.infer<typeof schema>;

export const config: Config = schema.parse(process.env);

// Hardening (CRYPTO-2): en CUALQUIER entorno de producción NO se permite arrancar con un
// secreto débil o de dev — antes solo se exigía con APP_MODE=gcp, dejando un hueco si se
// desplegaba con NODE_ENV=production pero APP_MODE!=gcp. Evita firmar sesiones con una
// clave por defecto (que permitiría falsificarlas). El dev local (NODE_ENV!=production y
// APP_MODE=local) sigue aceptando la clave del .env.example.
const WEAK_KEYS = ["dev-only-change-me", "dev-only-change-me-aaaaaaaaaaaa", "dev-secret-cambia-esto-min-32-chars-aaaa"];
const isProd = config.APP_MODE === "gcp" || process.env.NODE_ENV === "production";
if (isProd) {
  if (config.SESSION_SIGNING_KEY.length < 32 || WEAK_KEYS.includes(config.SESSION_SIGNING_KEY)) {
    throw new Error(
      "Seguridad: en producción, SESSION_SIGNING_KEY debe ser fuerte (>=32 chars, no un valor de dev). " +
        "Genera uno con `openssl rand -base64 32` y guárdalo en Secret Manager.",
    );
  }
}
