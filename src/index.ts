// Server entrypoint — incluye puppeteer.
// Para código browser (sin puppeteer) usar `@openfactu/pdf/browser`.

export { PdfRenderer, PdfHandlebars } from './PdfRenderer';
export type { RenderOptions } from './PdfRenderer';

// Re-exports del browser para que el server pueda seguir usando "@openfactu/pdf" sin split
export {
  buildVisualTemplate,
  DEFAULT_VISUAL_OPTIONS,
  NEUTRAL_VISUAL_OPTIONS,
  isMonochrome,
  neutralFontStack,
  serializeMeta,
  parseMeta,
  extractMetaFromHtml,
  FIELD_SCHEMA,
  HELPERS,
  DOC_TYPE_DEFAULT_TITLES,
  DOC_TYPE_PARTNER_LABELS,
  getDefaultTemplate,
  getDefaultTemplateName,
  DEFAULT_TEMPLATE_NAMES,
  ALL_DOC_TYPES,
  PDF_LABELS,
  pdfLabel,
  resolvePdfLocale,
  pdfIntlLocale,
  findPdfLabelKey,
} from './browser';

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
  PdfLocale,
} from './browser';
