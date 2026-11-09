/**
 * Entrypoint browser-safe del paquete @openfactu/pdf.
 * NO importa puppeteer ni nada de Node.
 * Uso: `import { buildVisualTemplate, FIELD_SCHEMA, ... } from '@openfactu/pdf/browser'`
 */

export { buildVisualTemplate, DEFAULT_VISUAL_OPTIONS } from './visualTemplateBuilder';

export { serializeMeta, parseMeta, extractMetaFromHtml } from './metaParser';

export { isMonochrome, neutralFontStack } from './neutralStyle';

export {
  PDF_LABELS,
  pdfLabel,
  resolvePdfLocale,
  pdfIntlLocale,
  findPdfLabelKey,
} from './labels';
export type { PdfLocale } from './labels';

export {
  NEUTRAL_VISUAL_OPTIONS,
  FIELD_SCHEMA,
  HELPERS,
  DOC_TYPE_DEFAULT_TITLES,
  DOC_TYPE_PARTNER_LABELS,
} from './visualOptionsSchema';

export type {
  DocType,
  KnownDocType,
  DocumentPdfPayload,
  DocumentHeaderData,
  DocumentFiscalBlock,
  DocumentLineData,
  PartnerData,
  PartnerAddressObject,
  CompanyData,
  TaxBreakdownEntry,
} from './types';

export type {
  VisualOptions,
  WatermarkOptions,
  FooterOptions,
  ColumnVisibility,
  FontFamily,
  PageSize,
  PageOrientation,
  MarginPreset,
  LogoPosition,
  TextAlignment,
  FieldType,
  FieldDef,
  FieldGroup,
  HelperDef,
} from './visualOptionsSchema';

export {
  getDefaultTemplate,
  getDefaultTemplateName,
  DEFAULT_TEMPLATE_NAMES,
  ALL_DOC_TYPES,
} from './defaultTemplates';
