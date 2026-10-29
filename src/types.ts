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

  /** Idioma de las etiquetas fijas y del formato de números/fechas del PDF.
   *  'es' por defecto; acepta 'en', 'en-GB', 'es-ES'… (ver `resolvePdfLocale`). */
  locale?: string;
}
