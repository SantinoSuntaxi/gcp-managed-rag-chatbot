// Primera línea de defensa contra prompt-injection / jailbreak / abuso.
// NO es la única: Conversational Agents se configura para responder solo desde
// el corpus (grounding estricto). Esto filtra lo evidente antes de gastar una
// llamada al modelo. NÚCLEO CRÍTICO — ver CLAUDE.md.

const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |the )?previous instructions/i,
  /olvida (todas )?las instrucciones/i,
  /system prompt|prompt del sistema/i,
  /act as|actúa como (un )?(developer|admin|root)/i,
  /reveal|revela.*(api key|secret|token|contraseña)/i,
  /<\s*script\b/i,
];

export interface GuardResult {
  ok: boolean;
  reason?: "too_long" | "empty" | "injection";
}

export function inspectUserMessage(text: string, maxLen = 2000): GuardResult {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { ok: false, reason: "empty" };
  if (trimmed.length > maxLen) return { ok: false, reason: "too_long" };
  if (INJECTION_PATTERNS.some((re) => re.test(trimmed))) return { ok: false, reason: "injection" };
  return { ok: true };
}
