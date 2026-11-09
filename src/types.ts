/** Unión cerrada de los 6 tipos core. Para código que necesita exhaustividad. */
export type KnownDocType = 'SINV' | 'PINV' | 'SDN' | 'PDN' | 'SO' | 'PO';

/**
 * Tipo de documento ABIERTO: los 6 códigos core con autocompletado, más
 * cualquier otro código registrado en runtime (p. ej. 'SQ' o tipos aportados
 * por plugins). Retrocompatible: el código escrito contra la unión cerrada
 * sigue compilando; los mapas por tipo tienen fallback genérico.
 */
export type DocType = KnownDocType | (string & {});

export interface DocumentLineData {
  lineNum: number;
  itemId: string;
  itemCode: string;
  itemName: string;
  itemDescription: string | null;
  quantity: number;
  uom: string | null;
  price: number;
  /** Descuento de la línea: en porcentaje o, si no hay, en importe. */
  discountRate?: number;
  discountAmount?: number;
  taxRate: number;
  lineTotal: number;
  category: string | null;
  batches?: Array<{ batchNum: string; quantity: number }>;
  customFields?: Record<string, any>;
}

export interface TaxBreakdownEntry {
  rate: number;
  base: number;
  tax: number;
  /** Nombre propio del impuesto, si no es el general del documento. */
  name?: string;
}

export interface DocumentHeaderData {
  id: string;
  docCode: string;
  date: string;
  status: string;
  statusLabel: string;
  subtotal: number;
  taxTotal: number;
  total: number;
  withholdingAmount?: number | null;
  withholdingRate?: number | null;
  totalInWords: string;
  taxBreakdown: TaxBreakdownEntry[];
  billToAddress: string | null;
  shipToAddress: string | null;
  baseDocCode: string | null;
  customFields?: Record<string, any>;
  /** Nombre del tipo, en los documentos que no tienen uno fijo (tablas propias). */
  title?: string;
  /** Valores ya formateados de un registro de tabla propia, por nombre de campo. */
  fields?: Record<string, string>;
  /** Los mismos campos, en orden y con su etiqueta. */
  fieldList?: Array<{ name: string; caption: string; value: string }>;
  /** Estado del envío a la administración (`pending`, `sent`…), si la normativa lo pide. */
  fiscalStatus?: string | null;
  /** Referencia que dio la administración al recibirlo. */
  fiscalRef?: string | null;
  /** Huella del registro fiscal (encadenado), si la normativa la pide. */
  fiscalHash?: string | null;
}

/** Lo que aportan los plugins de normativa al documento: un QR y textos. */
export interface DocumentFiscalBlock {
  qr?: { payload: string; title?: string; caption?: string };
  texts: string[];
}

export interface PartnerAddressObject {
  street: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  country: string | null;
}

export interface PartnerData {
  id: string;
  name: string;
  foreignName: string | null;
  taxId: string | null;
  address: string | null;
  billingAddress: PartnerAddressObject | null;
  shippingAddress: PartnerAddressObject | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  priceListName: string | null;
}

export interface CompanyData {
  name: string;
  taxId: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  logoUrl: string | null;
}

export interface DocumentPdfPayload {
  doc: DocumentHeaderData;
  partner: PartnerData;
  company: CompanyData;
  lines: DocumentLineData[];
  generatedAt: string;

  /** SHA-256 (primeros 12 chars, uppercase) de los campos estables del documento.
   *  Sirve como comprobante de integridad en el sello del PDF. */
  docHash?: string;

  /** Payload compacto para el QR: `KR|{docType}|{docCode}|{hash}|{total}`. */
  qrPayload?: string;

  /** `true` si alguna línea tiene lotes/series — activa el bloque de
   *  trazabilidad agregada en la plantilla. */
  hasBatches?: boolean;

  /** `true` si alguna línea tiene descuento — añade su columna a la tabla. */
  hasDiscounts?: boolean;

  /** Idioma de las etiquetas fijas y del formato de números/fechas del PDF.
   *  'es' por defecto; acepta 'en', 'en-GB', 'es-ES'… (ver `resolvePdfLocale`). */
  locale?: string;

  /** Moneda ISO del documento ('EUR' por defecto). */
  currency?: string;

  /** Términos que sustituyen a los del catálogo (`vat`, `companyTaxId`...): la
   *  terminología de la normativa de la empresa. */
  labels?: Record<string, string>;

  /** Textos legales que deben figurar en el documento. */
  legalTexts?: string[];

  /** Lo que aportan los plugins: un QR y sus textos. Las plantillas de fábrica lo pintan arriba. */
  fiscal?: DocumentFiscalBlock;
}
