import type { DocType } from './types';

export type FontFamily = 'sans' | 'serif' | 'mono';
export type PageSize = 'A4' | 'Letter' | 'A5';
export type PageOrientation = 'portrait' | 'landscape';
export type MarginPreset = 'narrow' | 'normal' | 'wide';
export type LogoPosition = 'left' | 'center' | 'right';
export type TextAlignment = 'left' | 'center' | 'right';

export interface WatermarkOptions {
  enabled: boolean;
  text: string;
  color: string;
  opacity: number; // 0..1
  rotation: number; // degrees
  fontSize: number; // px
}

export interface FooterOptions {
  text: string;
  alignment: TextAlignment;
  showPageNumbers: boolean;
  showGeneratedAt: boolean;
}

export interface ColumnVisibility {
  code: boolean;
  description: boolean;
  quantity: boolean;
  uom: boolean;
  price: boolean;
  iva: boolean;
  lineTotal: boolean;
}

export interface VisualOptions {
  /** 'neutral' es el formato estándar sin color; 'brand' (o sin indicar), el
   *  diseño personalizable con los colores de abajo. */
  style?: 'brand' | 'neutral';

  /** 'commercial' (o sin indicar): cabecera, tercero, líneas y totales. 'record':
   *  una ficha con los campos de un registro, para las tablas propias. */
  layout?: 'commercial' | 'record';

  // Colores
  accentColor: string;
  headerBgColor: string;
  textColor: string;
  mutedColor: string;

  // Tipografía
  fontFamily: FontFamily;
  baseFontSize: number;

  // Página
  pageSize: PageSize;
  orientation: PageOrientation;
  margins: MarginPreset;

  // Cabecera / identidad
  logoUrl: string;
  logoPosition: LogoPosition;
  logoMaxHeight: number;
  customTitle: string;
  /** Etiqueta del tercero (Cliente/Proveedor). Opcional: si falta, se usa el
   *  mapa estático por tipo o 'Cliente' para tipos no core. */
  partnerLabel?: string;

  // Bloques de empresa (visibilidad)
  showCompanyTaxId: boolean;
  showCompanyAddress: boolean;
  showCompanyContact: boolean;

  // Bloques de cliente/proveedor (visibilidad)
  showPartnerTaxId: boolean;
  showPartnerAddress: boolean;
  showPartnerContact: boolean;
  showShipTo: boolean;
  showBillTo: boolean;
  showBaseDoc: boolean;
  showTaxBreakdown: boolean;
  showTotalInWords: boolean;

  // Trazabilidad
  showBatches: boolean;       // lotes/series bajo cada línea
  showDocBarcode: boolean;    // Code-128 del número de documento
  showDocQr: boolean;         // QR con payload de verificación

  // Columnas de la tabla
  columns: ColumnVisibility;

  // Marca de agua
  watermark: WatermarkOptions;

  // Pie de página
  footer: FooterOptions;

  // Campos personalizados
  /** Si true, pinta un bloque "Datos adicionales" con los `doc.customFields`
   *  presentes (claves y valores tal cual). Si está desactivado, solo se
   *  muestran si el template los referencia manualmente via Handlebars. */
  showCustomFields: boolean;
  /** Etiqueta del bloque. */
  customFieldsLabel: string;

  // Escape hatch
  customCss: string;
}

// Paleta Keirost (brand guide v1.0)
// - accent  = teal #0D9488
// - ink-900 = #0A1628 (cabeceras, bloques destacados)
// - ink-500 = #64748B (texto secundario)
export const DEFAULT_VISUAL_OPTIONS: VisualOptions = {
  accentColor: '#0D9488',
  headerBgColor: '#0A1628',
  textColor: '#0A1628',
  mutedColor: '#64748B',

  fontFamily: 'sans',
  baseFontSize: 10,

  pageSize: 'A4',
  orientation: 'portrait',
  margins: 'normal',

  logoUrl: '',
  logoPosition: 'left',
  logoMaxHeight: 60,
  customTitle: '',

  showCompanyTaxId: true,
  showCompanyAddress: true,
  showCompanyContact: true,

  showPartnerTaxId: true,
  showPartnerAddress: true,
  showPartnerContact: false,
  showShipTo: true,
  showBillTo: false,
  showBaseDoc: true,
  showTaxBreakdown: true,
  showTotalInWords: false,

  showBatches: true,
  showDocBarcode: true,
  showDocQr: true,

  columns: {
    code: true,
    description: true,
    quantity: true,
    uom: true,
    price: true,
    iva: true,
    lineTotal: true,
  },

  watermark: {
    enabled: false,
    text: 'BORRADOR',
    color: '#CBD5E1',
    opacity: 0.22,
    rotation: -30,
    fontSize: 120,
  },

  footer: {
    text: '',
    alignment: 'center',
    showPageNumbers: true,
    showGeneratedAt: true,
  },

  showCustomFields: true,
  customFieldsLabel: 'Datos adicionales',

  customCss: '',
};

// ============================================================================
// FIELD SCHEMA — usado por el FieldExplorer del frontend
// ============================================================================

/**
 * Formato estándar de los documentos: el que reciben todas las empresas si no
 * diseñan el suyo. Negro sobre blanco y sin códigos gráficos en el pie.
 */
export const NEUTRAL_VISUAL_OPTIONS: VisualOptions = {
  ...DEFAULT_VISUAL_OPTIONS,
  style: 'neutral',
  accentColor: '#000000',
  headerBgColor: '#000000',
  textColor: '#000000',
  mutedColor: '#000000',
  showDocBarcode: false,
  showDocQr: false,
  showBillTo: true,
  footer: { ...DEFAULT_VISUAL_OPTIONS.footer, showGeneratedAt: false },
  watermark: {
    ...DEFAULT_VISUAL_OPTIONS.watermark,
    color: '#000000',
    opacity: 0.08,
    fontSize: 72,
  },
};

export type FieldType = 'string' | 'number' | 'boolean' | 'date' | 'object' | 'array';

export interface FieldDef {
  path: string;
  type: FieldType;
  description: string;
  example?: string;
}

export interface FieldGroup {
  group: 'doc' | 'partner' | 'company' | 'lines' | 'generatedAt';
  label: string;
  icon: 'FileText' | 'Users' | 'Building2' | 'ListOrdered' | 'Clock';
  note?: string;
  fields: FieldDef[];
}

export const FIELD_SCHEMA: FieldGroup[] = [
  {
    group: 'doc',
    label: 'Documento',
    icon: 'FileText',
    fields: [
      {
        path: 'doc.docCode',
        type: 'string',
        description: 'Código completo del documento',
        example: 'FAC-A-2026-000042',
      },
      {
        path: 'doc.date',
        type: 'string',
        description: 'Fecha formateada (dd/mm/yyyy)',
        example: '14/04/2026',
      },
      { path: 'doc.status', type: 'string', description: 'Código de estado', example: 'O' },
      {
        path: 'doc.statusLabel',
        type: 'string',
        description: 'Estado legible',
        example: 'Abierto',
      },
      { path: 'doc.subtotal', type: 'number', description: 'Base imponible', example: '1000.00' },
      { path: 'doc.taxTotal', type: 'number', description: 'Total de impuestos', example: '210.00' },
      { path: 'doc.total', type: 'number', description: 'Total del documento', example: '1210.00' },
      {
        path: 'doc.totalInWords',
        type: 'string',
        description: 'Total en letras (español)',
        example: 'mil doscientos diez euros',
      },
      {
        path: 'doc.billToAddress',
        type: 'string',
        description: 'Dirección de facturación (texto libre)',
      },
      {
        path: 'doc.shipToAddress',
        type: 'string',
        description: 'Dirección de envío (texto libre)',
      },
      {
        path: 'doc.baseDocCode',
        type: 'string',
        description: 'Código del documento origen (albarán facturado), null si no aplica',
      },
      {
        path: 'doc.taxBreakdown',
        type: 'array',
        description: 'Desglose de impuestos. Usar #each con .rate, .base, .tax, .name',
      },
      {
        path: 'doc.fiscalStatus',
        type: 'string',
        description: 'Estado del envío a la administración (pending, sent, rejected…)',
        example: 'sent',
      },
      {
        path: 'doc.fiscalRef',
        type: 'string',
        description: 'Referencia que dio la administración al recibirlo',
      },
      {
        path: 'doc.fiscalHash',
        type: 'string',
        description: 'Huella del registro fiscal, si la normativa la pide',
      },
      {
        path: 'fiscal.qr.payload',
        type: 'string',
        description:
          'Contenido del QR que aporta el plugin de normativa. Pintarlo con {{qrCode fiscal.qr.payload}}',
      },
      {
        path: 'fiscal.qr.title',
        type: 'string',
        description: 'Texto que va encima del QR',
      },
      {
        path: 'fiscal.qr.caption',
        type: 'string',
        description: 'Texto que va debajo del QR',
      },
      {
        path: 'fiscal.texts',
        type: 'array',
        description: 'Textos que aportan los plugins de normativa. Usar #each con {{this}}',
      },
    ],
  },
  {
    group: 'partner',
    label: 'Cliente / Proveedor',
    icon: 'Users',
    fields: [
      { path: 'partner.name', type: 'string', description: 'Nombre fiscal' },
      { path: 'partner.foreignName', type: 'string', description: 'Nombre extranjero / alias' },
      { path: 'partner.taxId', type: 'string', description: 'Identificación fiscal' },
      { path: 'partner.email', type: 'string', description: 'Email de contacto' },
      { path: 'partner.phone', type: 'string', description: 'Teléfono' },
      { path: 'partner.website', type: 'string', description: 'Web' },
      { path: 'partner.address', type: 'string', description: 'Dirección principal formateada' },
      {
        path: 'partner.billingAddress',
        type: 'object',
        description: 'Dirección de facturación: .street, .city, .state, .zipCode, .country',
      },
      {
        path: 'partner.shippingAddress',
        type: 'object',
        description: 'Dirección de envío: .street, .city, .state, .zipCode, .country',
      },
      {
        path: 'partner.priceListName',
        type: 'string',
        description: 'Nombre de la tarifa asociada',
      },
    ],
  },
  {
    group: 'company',
    label: 'Empresa (emisor)',
    icon: 'Building2',
    fields: [
      { path: 'company.name', type: 'string', description: 'Nombre legal de la empresa' },
      { path: 'company.taxId', type: 'string', description: 'Identificación fiscal de la empresa' },
      { path: 'company.address', type: 'string', description: 'Dirección de la empresa' },
      { path: 'company.phone', type: 'string', description: 'Teléfono' },
      { path: 'company.email', type: 'string', description: 'Email' },
      { path: 'company.website', type: 'string', description: 'Web' },
      { path: 'company.logoUrl', type: 'string', description: 'URL del logo' },
    ],
  },
  {
    group: 'lines',
    label: 'Líneas del documento',
    icon: 'ListOrdered',
    note: 'Envolver en {{#each lines}} ... {{/each}}. Dentro del bucle, usar los campos sin prefijo.',
    fields: [
      { path: 'lineNum', type: 'number', description: 'Número de línea (1-indexado)' },
      { path: 'itemCode', type: 'string', description: 'Código del artículo' },
      { path: 'itemName', type: 'string', description: 'Nombre del artículo' },
      { path: 'itemDescription', type: 'string', description: 'Descripción larga del artículo' },
      { path: 'quantity', type: 'number', description: 'Cantidad' },
      { path: 'uom', type: 'string', description: 'Unidad de medida (ej. "u", "kg")' },
      { path: 'price', type: 'number', description: 'Precio unitario' },
      { path: 'discountRate', type: 'number', description: 'Descuento de la línea, en porcentaje' },
      { path: 'discountAmount', type: 'number', description: 'Descuento de la línea, en importe' },
      { path: 'taxRate', type: 'number', description: 'Porcentaje de impuesto' },
      { path: 'lineTotal', type: 'number', description: 'Total de línea con impuestos' },
      { path: 'category', type: 'string', description: 'Nombre de la categoría del artículo' },
      {
        path: 'batches',
        type: 'array',
        description: 'Lotes/números de serie (array con .batchNum, .quantity)',
      },
    ],
  },
  {
    group: 'generatedAt',
    label: 'Generación',
    icon: 'Clock',
    fields: [
      { path: 'generatedAt', type: 'string', description: 'Fecha y hora de generación del PDF' },
    ],
  },
];

// Helpers de Handlebars disponibles (documentados para el explorer)
export interface HelperDef {
  name: string;
  usage: string;
  description: string;
}

export const HELPERS: HelperDef[] = [
  {
    name: 'formatCurrency',
    usage: '{{formatCurrency doc.total}}',
    description: 'Formatea un número como moneda (€)',
  },
  {
    name: 'formatNumber',
    usage: '{{formatNumber quantity 2}}',
    description: 'Formatea un número con N decimales',
  },
  {
    name: 'formatDate',
    usage: '{{formatDate doc.date}}',
    description: 'Formatea una fecha ISO a dd/mm/yyyy',
  },
  {
    name: 'padLeft',
    usage: "{{padLeft doc.docNum 6 '0'}}",
    description: 'Rellena por la izquierda con un carácter',
  },
  {
    name: 'eq',
    usage: '{{#if (eq doc.status "O")}}...{{/if}}',
    description: 'Comparación de igualdad',
  },
  { name: 'gt', usage: '{{#if (gt doc.total 1000)}}...{{/if}}', description: 'Mayor que' },
  {
    name: 'label',
    usage: '{{label "taxBase"}}',
    description: 'Etiqueta fija traducida según el idioma del payload (locale: es/en)',
  },
];

// Tipos de documento para convenience del frontend
export const DOC_TYPE_DEFAULT_TITLES: Record<DocType, string> = {
  SINV: 'Factura de Venta',
  PINV: 'Factura de Compra',
  SDN: 'Albarán de Venta',
  PDN: 'Albarán de Compra',
  SO: 'Pedido de Venta',
  PO: 'Pedido de Compra',
};

export const DOC_TYPE_PARTNER_LABELS: Record<DocType, string> = {
  SINV: 'Cliente',
  PINV: 'Proveedor',
  SDN: 'Cliente',
  PDN: 'Proveedor',
  SO: 'Cliente',
  PO: 'Proveedor',
};
