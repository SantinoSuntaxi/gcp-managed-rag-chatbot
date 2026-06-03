import { z } from "zod";

// Toda la configuración del BFF en un solo lugar, validada al arranque.
// Si falta algo crítico, el servicio NO arranca (fail-fast), evitando
// comportamientos inseguros con defaults silenciosos.
const schema = z.object({
  APP_MODE: z.enum(["local", "gcp"]).default("local"),
  BFF_PORT: z.coerce.number().default(8080),
  REDIS_URL: z.string().default("redis://localhost:6379"),

  WIDGET_ALLOWED_ORIGINS: z
    .string()
    .default("")
    .transform((s) => s.split(",").map((o) => o.trim()).filter(Boolean)),
  SESSION_SIGNING_KEY: z.string().min(16, "SESSION_SIGNING_KEY demasiado corta"),
  SESSION_TTL_SECONDS: z.coerce.number().default(1800),

  RATE_LIMIT_PER_SESSION_PER_MIN: z.coerce.number().default(10),
  RATE_LIMIT_PER_IP_PER_MIN: z.coerce.number().default(30),
  BUDGET_MAX_TURNS_PER_SESSION: z.coerce.number().default(40),
  BUDGET_MAX_TURNS_PER_DAY_GLOBAL: z.coerce.number().default(50000),

  DIALOGFLOW_AGENT_ID: z.string().default(""),
  DIALOGFLOW_LOCATION: z.string().default("global"),
  DIALOGFLOW_LANGUAGE_CODE: z.string().default("es"),
  GCP_PROJECT_ID: z.string().default(""),
});

export type Config = z.infer<typeof schema>;

export const config: Config = schema.parse(process.env);
