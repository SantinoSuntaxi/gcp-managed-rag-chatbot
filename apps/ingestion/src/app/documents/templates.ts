// Plantillas de contenido para el editor TipTap.
// Cada plantilla pre-llena el editor con la estructura óptima para que
// Vertex AI Search la chunkee correctamente al indexar el documento.
// Estructura clara con H1/H2 = mejor RAG. Contenido NEUTRAL de dominio:
// sirve para cualquier negocio (telco, retail, software, servicios, etc.).

export interface Template {
  label: string;
  category: string;
  defaultMeta: Partial<DocMeta>;
  html: string;
}

export interface DocMeta {
  slug: string;
  title: string;
  category: string;
  product: string;
  tags: string;        // comma-separated
  price: string;       // string para el input, se convierte a number al guardar
  currency: string;
  valid_from: string;  // YYYY-MM-DD
  valid_until: string;
}

// Valor sentinela del <select> de categoría para activar el input de categoría personalizada.
export const CUSTOM_CATEGORY_VALUE = "__custom__";

export const EMPTY_META: DocMeta = {
  slug: "",
  title: "",
  category: "general",
  product: "",
  tags: "",
  price: "",
  currency: "USD",
  valid_from: "",
  valid_until: "",
};

// Categorías GENÉRICAS de negocio. El usuario puede además crear una personalizada.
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

export const TEMPLATES: Record<string, Template> = {
  plan: {
    label: "📦 Producto / Servicio",
    category: "productos",
    defaultMeta: { category: "productos", currency: "USD" },
    html: `<h1>Nombre del producto o servicio</h1>
<h2>Características principales</h2>
<ul>
  <li><strong>Qué es:</strong> descripción breve en una línea</li>
  <li><strong>Para quién:</strong> a qué cliente o necesidad responde</li>
  <li><strong>Disponibilidad:</strong> zonas, canales o condiciones de acceso</li>
</ul>
<h2>¿Qué incluye?</h2>
<ul>
  <li>Beneficio o componente 1</li>
  <li>Beneficio o componente 2</li>
</ul>
<h2>Condiciones y requisitos</h2>
<p>Describe requisitos, contrato mínimo, depósito u otras condiciones si aplican.</p>
<h2>¿Cómo adquirirlo?</h2>
<ol>
  <li>Paso 1</li>
  <li>Paso 2</li>
  <li>Paso 3</li>
</ol>`,
  },

  promocion: {
    label: "🎯 Promoción",
    category: "promociones",
    defaultMeta: { category: "promociones", currency: "USD" },
    html: `<h1>Nombre de la promoción</h1>
<h2>Detalles de la oferta</h2>
<ul>
  <li><strong>Beneficio:</strong> XX% de descuento / monto de ahorro / regalo</li>
  <li><strong>Código promocional:</strong> PROMO-XXXX (si aplica)</li>
</ul>
<h2>Aplica a</h2>
<ul>
  <li>Producto o servicio 1</li>
  <li>Producto o servicio 2</li>
</ul>
<h2>¿Cómo activar la promoción?</h2>
<ol>
  <li>Paso 1 para activar</li>
  <li>Paso 2 para activar</li>
</ol>
<h2>Términos y condiciones</h2>
<p>Indica restricciones: clientes nuevos, no acumulable con otras ofertas, sujeto a disponibilidad, etc.</p>`,
  },

  precios: {
    label: "💰 Precio / Tarifario",
    category: "precios",
    defaultMeta: { category: "precios" },
    html: `<h1>Tarifario — [Producto o categoría]</h1>
<h2>Opciones disponibles</h2>
<table>
  <thead>
    <tr>
      <th>Opción</th>
      <th>Detalle</th>
      <th>Precio</th>
      <th>Condiciones</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Opción básica</td>
      <td>Descripción</td>
      <td>$XX</td>
      <td>—</td>
    </tr>
    <tr>
      <td>Opción estándar</td>
      <td>Descripción</td>
      <td>$XX</td>
      <td>—</td>
    </tr>
    <tr>
      <td>Opción premium</td>
      <td>Descripción</td>
      <td>$XX</td>
      <td>—</td>
    </tr>
  </tbody>
</table>
<h2>Cargos adicionales</h2>
<ul>
  <li><strong>Cargo 1:</strong> $XX</li>
  <li><strong>Cargo 2:</strong> $XX</li>
</ul>
<h2>Notas</h2>
<p>Indica si los precios incluyen impuestos y si están sujetos a cambio.</p>`,
  },

  manual: {
    label: "📋 Procedimiento / Manual",
    category: "soporte",
    defaultMeta: { category: "soporte" },
    html: `<h1>Título del procedimiento</h1>
<h2>Información general</h2>
<ul>
  <li><strong>Área:</strong> Soporte / Ventas / Atención al cliente</li>
  <li><strong>Aplica a:</strong> a quién o a qué caso aplica</li>
  <li><strong>Tiempo estimado:</strong> X minutos</li>
</ul>
<h2>Pasos a seguir</h2>
<ol>
  <li>Primer paso</li>
  <li>Segundo paso</li>
  <li>Tercer paso</li>
</ol>
<h2>Notas importantes</h2>
<blockquote>
  <p>⚠️ Precaución: añade advertencias o casos especiales que el asistente debe tener en cuenta.</p>
</blockquote>
<h2>Escalamiento</h2>
<p>Si el procedimiento no resuelve el caso, escalar a: <strong>[área o persona]</strong> indicando [información requerida].</p>`,
  },

  faq: {
    label: "❓ Preguntas Frecuentes",
    category: "faq",
    defaultMeta: { category: "faq" },
    html: `<h1>Preguntas Frecuentes — [Tema]</h1>
<h2>¿Cuál es la primera pregunta frecuente del cliente?</h2>
<p>Respuesta directa y clara. Usa lenguaje sencillo, como si le hablaras directamente al cliente.</p>
<h2>¿Cuál es la segunda pregunta frecuente?</h2>
<p>Respuesta a la segunda pregunta. Si requiere pasos, úsalos:</p>
<ol>
  <li>Paso 1</li>
  <li>Paso 2</li>
</ol>
<h2>¿Cómo puedo contactar a soporte?</h2>
<p>Indica los canales de contacto disponibles (teléfono, chat, correo, horarios).</p>`,
  },

  libre: {
    label: "📝 Documento libre",
    category: "general",
    defaultMeta: { category: "general" },
    html: `<h1>Título del documento</h1>
<p>Escribe aquí el contenido del documento…</p>`,
  },
};
