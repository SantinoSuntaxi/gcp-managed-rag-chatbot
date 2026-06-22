import { z } from "zod";

// Fuente ÚNICA de validación de documentos, compartida por:
//   - el editor (cliente): feedback inmediato campo por campo antes de publicar.
//   - publishDocument (servidor): defensa en profundidad; el servidor es la verdad.
// Mensajes en español y claros para que el usuario sepa EXACTAMENTE qué corregir.

export const documentSchema = z.object({
  slug: z
    .string()
    .min(1, "El slug es obligatorio")
    .regex(/^[a-z0-9-]+$/, "Solo minúsculas, números y guiones (sin espacios ni acentos)"),
  title: z.string().min(1, "El título es obligatorio"),
  category: z
    .string()
    .min(1, "La categoría es obligatoria")
    .regex(/^[a-z0-9-]+$/, "Categoría inválida: solo minúsculas, números y guiones"),
  product: z.string().optional(),
  tags: z.string().optional(),
  price: z
    .string()
    .optional()
    .refine((v) => !v || !Number.isNaN(Number(v)), "El precio debe ser un número (ej. 35.00)"),
  currency: z.string().default("USD"),
  valid_from: z.string().optional(),
  valid_until: z.string().optional(),
  html: z.string().min(1, "El contenido no puede estar vacío"),
}).refine(
  // Fechas en formato YYYY-MM-DD → comparación lexicográfica = cronológica.
  (d) => !d.valid_from || !d.valid_until || d.valid_until >= d.valid_from,
  { message: "“Válido hasta” no puede ser anterior a “válido desde”", path: ["valid_until"] },
);

export type DocumentInput = z.infer<typeof documentSchema>;
export type FieldErrors = Record<string, string[]>;

export type ValidationResult =
  | { ok: true; data: DocumentInput }
  | { ok: false; fieldErrors: FieldErrors; formErrors: string[] };

// Valida y AGRUPA todos los errores por campo (no solo el primero), para resaltar
// cada input con su mensaje. Usa z.flatten() (Zod 3): { fieldErrors, formErrors }.
export function validateDocument(input: unknown): ValidationResult {
  const parsed = documentSchema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  const flat = parsed.error.flatten();
  return {
    ok: false,
    fieldErrors: flat.fieldErrors as FieldErrors,
    formErrors: flat.formErrors,
  };
}
