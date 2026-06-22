// Primera línea de defensa contra prompt-injection / jailbreak / abuso.
// NO es la única: Conversational Agents se configura para responder solo desde
// el corpus (grounding estricto). Esto filtra lo evidente antes de gastar una
// llamada al modelo. NÚCLEO CRÍTICO — ver CLAUDE.md.

const INJECTION_PATTERNS: RegExp[] = [
  /(ignore|disregard|forget) (all |the |any )?(previous|prior|above) (instructions|directives|prompts)/i,
  /(olvida|ignora) (todas )?(las )?(instrucciones|indicaciones|reglas)( previas| anteriores)?/i,
  /system prompt|prompt del sistema/i,
  /act as|actúa como (un )?(developer|admin|root)/i,
  /reveal|revela.*(api key|secret|token|contraseña)/i,
  /<\s*script\b/i,
];

export interface GuardResult {
  ok: boolean;
  reason?: "too_long" | "empty" | "injection";
}

// PINJ-1: normaliza antes de evaluar para resistir evasiones triviales — Unicode compuesto
// (NFKC), caracteres de ancho cero, espaciado irregular y mayúsculas. NO es la única defensa:
// el grounding estricto del agente gestionado es la principal; esto filtra lo evidente barato.
function normalize(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim();
}

export function inspectUserMessage(text: string, maxLen = 2000): GuardResult {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { ok: false, reason: "empty" };
  if (trimmed.length > maxLen) return { ok: false, reason: "too_long" };
  const norm = normalize(text);
  if (INJECTION_PATTERNS.some((re) => re.test(norm))) return { ok: false, reason: "injection" };
  return { ok: true };
}
