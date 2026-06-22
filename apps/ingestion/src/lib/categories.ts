// Categorías de negocio GENÉRICAS. Vive en lib/ (no en el árbol de UI) para poder usarse
// también desde el servidor (p. ej. la ficha de metadata), sin arrastrar código de cliente.

// Valor sentinela del <select> para activar el input de categoría personalizada.
export const CUSTOM_CATEGORY_VALUE = "__custom__";

export const CATEGORIES = [
  { value: "productos", label: "Productos" },
  { value: "servicios", label: "Servicios" },
  { value: "precios", label: "Precios / Tarifas" },
  { value: "promociones", label: "Promociones" },
  { value: "soporte", label: "Soporte / Procedimientos" },
  { value: "faq", label: "Preguntas Frecuentes" },
  { value: "politicas", label: "Políticas / Términos" },
  { value: "general", label: "General" },
];

// Etiqueta legible de una categoría; si es personalizada (no está en la lista), devuelve el valor.
export function categoryLabel(value: string): string {
  return CATEGORIES.find((c) => c.value === value)?.label ?? value;
}
