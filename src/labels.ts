/**
 * Catálogo de etiquetas fijas de las plantillas PDF, por idioma.
 *
 * Las plantillas generadas por `buildVisualTemplate` ya no llevan el texto
 * escrito a mano: usan `{{label "clave"}}`, que el renderer resuelve contra
 * este catálogo según `locale` del payload. Lo que varía con la normativa de
 * cada país (nombre del impuesto, identificación fiscal...) aquí es genérico: el
 * término real llega en `labels` del payload, que gana sobre este catálogo.
 *
 * Browser-safe: sin dependencias de Node.
 */

export type PdfLocale = 'es' | 'en';

export const PDF_LABELS: Record<PdfLocale, Record<string, string>> = {
  es: {
    htmlLang: 'es',

    // Títulos por tipo de documento
    'docTitle.SINV': 'Factura de Venta',
    'docTitle.PINV': 'Factura de Compra',
    'docTitle.SDN': 'Albarán de Venta',
    'docTitle.PDN': 'Albarán de Compra',
    'docTitle.SO': 'Pedido de Venta',
    'docTitle.PO': 'Pedido de Compra',
    'docTitle.SQ': 'Presupuesto',
    'docTitle.invoice': 'Factura',
    'docTitle.creditNote': 'Factura rectificativa',
    'docTitle.deliveryNote': 'Albarán',
    'docTitle.goodsReceipt': 'Albarán de entrada',
    'docTitle.order': 'Pedido',
    'docTitle.purchaseOrder': 'Pedido de compra',
    'docTitle.quote': 'Presupuesto',

    // Terceros
    customer: 'Cliente',
    supplier: 'Proveedor',
    billTo: 'Dirección de facturación',
    shipTo: 'Dirección de envío',
    priceList: 'Tarifa',

    // Cabecera
    date: 'Fecha',
    dueDate: 'Vencimiento',
    status: 'Estado',
    baseDoc: 'Origen',
    companyTaxId: 'Identificación fiscal',
    logo: 'Logo',

    // Tabla de líneas
    'col.code': 'Código',
    'col.description': 'Descripción',
    'col.qty': 'Cant.',
    'col.uom': 'U.M.',
    'col.price': 'Precio',
    'col.discount': 'Dto.',
    'col.vat': 'Impuesto',
    'col.total': 'Total',
    noLines: 'Sin líneas',

    // Totales
    taxBase: 'Base imponible',
    vat: 'Impuesto',
    taxOn: 'sobre',
    withholding: 'Retención',
    grandTotal: 'TOTAL',

    // Bloques finales
    additionalData: 'Datos adicionales',
    signature: 'Firma',
    bankTransfer: 'Datos para transferencia',
    bank: 'Banco',
    traceTitle: 'Trazabilidad — Lotes / números de serie',
    'trace.item': 'Artículo',
    'trace.batch': 'Lote / Serie',
    'trace.qty': 'Cantidad',

    // Pie por página (Puppeteer)
    page: 'Pág',
    pageOf: 'de',
  },
  en: {
    htmlLang: 'en',

    'docTitle.SINV': 'Invoice',
    'docTitle.PINV': 'Purchase Invoice',
    'docTitle.SDN': 'Delivery Note',
    'docTitle.PDN': 'Goods Receipt',
    'docTitle.SO': 'Sales Order',
    'docTitle.PO': 'Purchase Order',
    'docTitle.SQ': 'Quote',
    'docTitle.invoice': 'Invoice',
    'docTitle.creditNote': 'Credit Note',
    'docTitle.deliveryNote': 'Delivery Note',
    'docTitle.goodsReceipt': 'Goods Receipt',
    'docTitle.order': 'Order',
    'docTitle.purchaseOrder': 'Purchase Order',
    'docTitle.quote': 'Quote',

    customer: 'Customer',
    supplier: 'Supplier',
    billTo: 'Bill to',
    shipTo: 'Ship to',
    priceList: 'Price list',

    date: 'Date',
    dueDate: 'Due date',
    status: 'Status',
    baseDoc: 'Source',
    companyTaxId: 'Tax ID',
    logo: 'Logo',

    'col.code': 'Code',
    'col.description': 'Description',
    'col.qty': 'Qty',
    'col.uom': 'UoM',
    'col.price': 'Unit price',
    'col.discount': 'Disc.',
    'col.vat': 'Tax',
    'col.total': 'Total',
    noLines: 'No lines',

    taxBase: 'Tax base',
    vat: 'Tax',
    taxOn: 'on',
    withholding: 'Withholding',
    grandTotal: 'TOTAL',

    additionalData: 'Additional information',
    signature: 'Signature',
    bankTransfer: 'Bank transfer details',
    bank: 'Bank',
    traceTitle: 'Traceability — Batches / serial numbers',
    'trace.item': 'Item',
    'trace.batch': 'Batch / Serial',
    'trace.qty': 'Quantity',

    page: 'Page',
    pageOf: 'of',
  },
};

/**
 * Normaliza cualquier etiqueta de idioma ('en', 'en-GB', 'EN_us', 'es-ES',
 * undefined…) a uno de los idiomas del catálogo. Sin idioma, `es`. Un idioma que
 * el catálogo no trae cae a `en`: sus textos llegan en `labels` del payload.
 */
export function resolvePdfLocale(locale?: string | null): PdfLocale {
  const l = String(locale ?? '').trim().toLowerCase();
  return l === '' || l === 'es' || l.startsWith('es-') || l.startsWith('es_') ? 'es' : 'en';
}

/** Locale BCP-47 para `toLocaleString` según el idioma del PDF. */
export function pdfIntlLocale(locale?: string | null): string {
  const tag = String(locale ?? '').trim().replace('_', '-');
  const lang = resolvePdfLocale(locale);
  if (lang === 'es') return 'es-ES';
  return tag.toLowerCase().startsWith('en') || !tag ? 'en-GB' : tag;
}

/**
 * Texto de una etiqueta en el idioma pedido, con fallback a `es` y, en último
 * término, a la propia clave (para que una clave mal escrita se vea en el PDF).
 */
export function pdfLabel(locale: string | null | undefined, key: string): string {
  const lang = resolvePdfLocale(locale);
  return PDF_LABELS[lang][key] ?? PDF_LABELS.es[key] ?? key;
}

/**
 * Busca la clave cuyo texto en español coincide EXACTAMENTE con `text`,
 * restringida a las claves indicadas. Lo usa el builder para convertir títulos
 * o etiquetas de tercero que llegan como literal ('Cliente', 'Presupuesto'…)
 * en `{{label …}}` traducibles sin cambiar la salida en español.
 */
export function findPdfLabelKey(
  text: string | null | undefined,
  keys: readonly string[],
): string | undefined {
  if (!text) return undefined;
  return keys.find((k) => PDF_LABELS.es[k] === text);
}
