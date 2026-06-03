// Plantillas de contenido para el editor TipTap.
// Cada plantilla pre-llena el editor con la estructura óptima para que
// Vertex AI Search la chunkee correctamente al indexar el documento.
// Estructura clara con H1/H2 = mejor RAG.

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

export const EMPTY_META: DocMeta = {
  slug: "",
  title: "",
  category: "planes-internet",
  product: "",
  tags: "",
  price: "",
  currency: "USD",
  valid_from: "",
  valid_until: "",
};

export const CATEGORIES = [
  { value: "planes-internet", label: "Planes Internet" },
  { value: "television", label: "Televisión" },
  { value: "telefonia", label: "Telefonía" },
  { value: "nube-publica", label: "Nube Pública GCP" },
  { value: "nube-privada", label: "Nube Privada" },
  { value: "promociones", label: "Promociones" },
  { value: "precios", label: "Precios / Tarifas" },
  { value: "soporte", label: "Manual de Soporte" },
  { value: "faq", label: "Preguntas Frecuentes" },
  { value: "general", label: "General" },
];

export const TEMPLATES: Record<string, Template> = {
  plan: {
    label: "📦 Plan / Servicio",
    category: "planes-internet",
    defaultMeta: { category: "planes-internet", currency: "USD" },
    html: `<h1>Nombre del Plan</h1>
<h2>Características principales</h2>
<ul>
  <li><strong>Precio:</strong> $XX/mes</li>
  <li><strong>Velocidad de bajada:</strong> XX Mbps</li>
  <li><strong>Velocidad de subida:</strong> XX Mbps</li>
  <li><strong>Tipo de conexión:</strong> Fibra óptica / Cable</li>
  <li><strong>Disponible en:</strong> Lista de ciudades o zonas</li>
</ul>
<h2>¿Qué incluye?</h2>
<ul>
  <li>Elemento 1</li>
  <li>Elemento 2</li>
</ul>
<h2>Condiciones y requisitos</h2>
<p>Describe los requisitos de instalación, contrato mínimo, depósito si aplica, etc.</p>
<h2>¿Cómo contratar?</h2>
<ol>
  <li>Paso 1</li>
  <li>Paso 2</li>
  <li>Paso 3</li>
</ol>
<h2>Vigencia</h2>
<p>Este plan está disponible desde <strong>DD/MM/YYYY</strong> hasta <strong>DD/MM/YYYY</strong>.</p>`,
  },

  promocion: {
    label: "🎯 Promoción",
    category: "promociones",
    defaultMeta: { category: "promociones", currency: "USD" },
    html: `<h1>Nombre de la Promoción</h1>
<h2>Detalles de la oferta</h2>
<ul>
  <li><strong>Descuento:</strong> XX% de descuento / $XX de ahorro</li>
  <li><strong>Válida del:</strong> DD/MM/YYYY <strong>al:</strong> DD/MM/YYYY</li>
  <li><strong>Código promocional:</strong> PROMO-XXXX</li>
</ul>
<h2>Aplica a</h2>
<ul>
  <li>Plan 1</li>
  <li>Plan 2</li>
</ul>
<h2>¿Cómo activar la promoción?</h2>
<ol>
  <li>Paso 1 para activar</li>
  <li>Paso 2 para activar</li>
</ol>
<h2>Términos y condiciones</h2>
<p>La promoción aplica a clientes nuevos. No acumulable con otras ofertas. Sujeto a disponibilidad en su zona.</p>`,
  },

  precios: {
    label: "💰 Precio / Tarifario",
    category: "precios",
    defaultMeta: { category: "precios" },
    html: `<h1>Tarifario — [Producto] — Vigente desde DD/MM/YYYY</h1>
<h2>Planes disponibles</h2>
<table>
  <thead>
    <tr>
      <th>Plan</th>
      <th>Velocidad</th>
      <th>Precio/mes</th>
      <th>Instalación</th>
      <th>Contrato</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Plan Básico</td>
      <td>25 Mbps</td>
      <td>$XX</td>
      <td>Gratis</td>
      <td>12 meses</td>
    </tr>
    <tr>
      <td>Plan Estándar</td>
      <td>100 Mbps</td>
      <td>$XX</td>
      <td>Gratis</td>
      <td>12 meses</td>
    </tr>
    <tr>
      <td>Plan Premium</td>
      <td>300 Mbps</td>
      <td>$XX</td>
      <td>Gratis</td>
      <td>12 meses</td>
    </tr>
  </tbody>
</table>
<h2>Cargos adicionales</h2>
<ul>
  <li><strong>Reconexión:</strong> $XX</li>
  <li><strong>Equipos en arriendo:</strong> $XX/mes</li>
</ul>
<h2>Notas</h2>
<p>Precios incluyen IVA. Sujetos a cambio sin previo aviso.</p>`,
  },

  manual: {
    label: "📋 Manual / Procedimiento",
    category: "soporte",
    defaultMeta: { category: "soporte" },
    html: `<h1>Título del Procedimiento</h1>
<h2>Información general</h2>
<ul>
  <li><strong>Área:</strong> Soporte Técnico / Ventas / Atención al Cliente</li>
  <li><strong>Aplica a:</strong> Describe a quién aplica este procedimiento</li>
  <li><strong>Tiempo estimado:</strong> X minutos</li>
</ul>
<h2>Pasos a seguir</h2>
<ol>
  <li>Primer paso del procedimiento</li>
  <li>Segundo paso del procedimiento</li>
  <li>Tercer paso del procedimiento</li>
</ol>
<h2>Notas importantes</h2>
<blockquote>
  <p>⚠️ Precaución: añade aquí advertencias o casos especiales que el agente debe tener en cuenta.</p>
</blockquote>
<h2>Escalamiento</h2>
<p>Si el procedimiento no resuelve el problema, escalar a: <strong>[área o persona]</strong> indicando [información requerida].</p>`,
  },

  faq: {
    label: "❓ Preguntas Frecuentes",
    category: "faq",
    defaultMeta: { category: "faq" },
    html: `<h1>Preguntas Frecuentes — [Tema]</h1>
<h2>¿Cuál es la primera pregunta frecuente del cliente?</h2>
<p>Respuesta directa y clara a la primera pregunta. Usa lenguaje sencillo, como si le hablaras directamente al cliente.</p>
<h2>¿Cuál es la segunda pregunta frecuente?</h2>
<p>Respuesta a la segunda pregunta. Si requiere pasos, úsalos:</p>
<ol>
  <li>Paso 1</li>
  <li>Paso 2</li>
</ol>
<h2>¿Cómo puedo contactar a soporte?</h2>
<p>Puedes contactarnos por los siguientes canales:</p>
<ul>
  <li><strong>Teléfono:</strong> XXX-XXXX (24/7)</li>
  <li><strong>Chat en línea:</strong> www.telco.com.ec/chat</li>
  <li><strong>Email:</strong> soporte@telco.com.ec</li>
</ul>`,
  },

  libre: {
    label: "📝 Documento libre",
    category: "general",
    defaultMeta: { category: "general" },
    html: `<h1>Título del documento</h1>
<p>Escribe aquí el contenido del documento...</p>`,
  },
};
