import type { DocType } from './types';
import {
  DEFAULT_VISUAL_OPTIONS,
  DOC_TYPE_DEFAULT_TITLES,
  DOC_TYPE_PARTNER_LABELS,
  type VisualOptions,
  type WatermarkOptions,
  type PageSize,
  type MarginPreset,
} from './visualOptionsSchema';
import { serializeMeta } from './metaParser';
import { PDF_LABELS, findPdfLabelKey } from './labels';
import { buildNeutralCss } from './neutralStyle';

// ============================================================================
// CONFIG TABLES
// ============================================================================

// Fuentes Keirost brand guide v1.0: Space Grotesk (display), DM Sans (body),
// JetBrains Mono (código). Cargadas desde Google Fonts en el <head> del PDF.
const FONT_FAMILY_CSS: Record<VisualOptions['fontFamily'], string> = {
  sans: `'DM Sans', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif`,
  serif: `Georgia, 'Times New Roman', Times, serif`,
  mono: `'JetBrains Mono', 'SFMono-Regular', Menlo, Monaco, 'Courier New', monospace`,
};

const DISPLAY_FONT = `'Space Grotesk', 'DM Sans', system-ui, sans-serif`;
const MONO_FONT = `'JetBrains Mono', 'SFMono-Regular', Menlo, monospace`;

// <link> de Google Fonts incluido en todas las plantillas. Puppeteer lo
// descarga al renderizar — imprescindible para que Space Grotesk esté
// disponible en el PDF.
const GOOGLE_FONTS_LINK = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=DM+Sans:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">`;

const PAGE_SIZE_CSS: Record<PageSize, string> = {
  A4: 'A4',
  Letter: 'letter',
  A5: 'A5',
};

const MARGIN_MM: Record<
  MarginPreset,
  { top: number; right: number; bottom: number; left: number }
> = {
  narrow: { top: 10, right: 10, bottom: 10, left: 10 },
  normal: { top: 18, right: 18, bottom: 18, left: 18 },
  wide: { top: 28, right: 24, bottom: 28, left: 24 },
};

// ============================================================================
// UTILITIES
// ============================================================================

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toBase64(str: string): string {
  if (typeof window !== 'undefined' && typeof window.btoa === 'function') {
    // Browser: btoa necesita ASCII; envolvemos en encodeURIComponent → unescape
    return window.btoa(unescape(encodeURIComponent(str)));
  }
  // Node
  return Buffer.from(str, 'utf-8').toString('base64');
}

function buildWatermarkDataUrl(wm: WatermarkOptions): string {
  const text = escapeXml(wm.text || '');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid meet" overflow="visible">` +
    `<text x="400" y="300" ` +
    `fill="${wm.color}" fill-opacity="${wm.opacity}" ` +
    `font-size="${wm.fontSize}" font-family="Helvetica, Arial, sans-serif" font-weight="800" ` +
    `text-anchor="middle" dominant-baseline="middle" ` +
    `transform="rotate(${wm.rotation} 400 300)">${text}</text>` +
    `</svg>`;
  return `data:image/svg+xml;base64,${toBase64(svg)}`;
}

const TITLE_LABEL_KEYS = Object.keys(PDF_LABELS.es).filter((k) => k.startsWith('docTitle.'));

/**
 * Convierte un texto fijo en `{{label "clave"}}` si coincide EXACTAMENTE con el
 * texto español de alguna de las claves candidatas (así se traduce según el
 * `locale` del payload y en español sale igual que antes). Si no coincide —
 * texto personalizado por el usuario— se deja literal con `fallback`.
 */
function labelOrLiteral(
  text: string,
  keys: readonly string[],
  fallback: (t: string) => string = (t) => t,
): string {
  const key = findPdfLabelKey(text, keys);
  return key ? `{{label "${key}"}}` : fallback(text);
}

function alignToCss(alignment: 'left' | 'center' | 'right'): string {
  return alignment;
}

// ============================================================================
// MAIN GENERATOR
// ============================================================================

export function buildVisualTemplate(docType: DocType, opts: VisualOptions): string {
  // Fallbacks para tipos no core: el propio código como título y 'Cliente'
  // como etiqueta de tercero (sobreescribibles vía opts).
  const title = opts.customTitle || DOC_TYPE_DEFAULT_TITLES[docType] || docType;
  const partnerLabel = opts.partnerLabel || DOC_TYPE_PARTNER_LABELS[docType] || 'Cliente';
  // Títulos y etiquetas que coinciden con el catálogo → `{{label …}}` traducible;
  // los personalizados quedan literales (mismo escapado que antes).
  const titleHtml = labelOrLiteral(
    title,
    [`docTitle.${docType}`, ...TITLE_LABEL_KEYS],
    escapeXml,
  );
  const partnerLabelHtml = labelOrLiteral(partnerLabel, ['customer', 'supplier']);
  const customFieldsLabelHtml = labelOrLiteral(
    opts.customFieldsLabel || 'Datos adicionales',
    ['additionalData'],
  );
  const meta = serializeMeta(opts);
  const margin = MARGIN_MM[opts.margins];
  const pageSizeCss = PAGE_SIZE_CSS[opts.pageSize];
  const orientationCss = opts.orientation === 'landscape' ? ' landscape' : '';
  const fontStack = FONT_FAMILY_CSS[opts.fontFamily];
  const neutral = opts.style === 'neutral';
  // Los iconos de contacto se imprimen como emoji en color: el neutro va sin ellos.
  const icon = (glyph: string) => (neutral ? '' : `${glyph} `);

  // === Fragmentos condicionales ===

  const watermarkHtml = opts.watermark.enabled
    ? `<div class="watermark" aria-hidden="true"></div>`
    : '';

  const watermarkCss = opts.watermark.enabled
    ? `.watermark {
         position: fixed;
         top: 0; left: 0; right: 0; bottom: 0;
         background: url('${buildWatermarkDataUrl(opts.watermark)}') center center / 80% no-repeat;
         pointer-events: none;
         z-index: 9999;
       }`
    : '';

  // El neutro no lleva un logo fijo en la plantilla: usa el de la empresa, si tiene.
  const logoHtml = opts.logoUrl
    ? `<img src="${escapeXml(opts.logoUrl)}" alt="Logo" class="company-logo" />`
    : neutral
      ? `{{#if company.logoUrl}}<img src="{{company.logoUrl}}" alt="" class="company-logo" />{{/if}}`
      : '';

  const logoAlignClass = `logo-${opts.logoPosition}`;

  // === Bloques de cliente ===
  const partnerTaxIdBlock = opts.showPartnerTaxId
    ? '{{#if partner.taxId}}<div class="meta">{{partner.taxId}}</div>{{/if}}'
    : '';
  const partnerAddressBlock = opts.showPartnerAddress
    ? '{{#if partner.address}}<div class="meta">{{partner.address}}</div>{{/if}}'
    : '';
  const partnerContactBlock = opts.showPartnerContact
    ? `{{#if partner.email}}<div class="meta">${icon('✉')}{{partner.email}}</div>{{/if}}{{#if partner.phone}}<div class="meta">${icon('☎')}{{partner.phone}}</div>{{/if}}`
    : '';

  const shipToBlock = opts.showShipTo
    ? `{{#if doc.shipToAddress}}
    <div class="party">
      <div class="label">{{label "shipTo"}}</div>
      <div class="meta">{{doc.shipToAddress}}</div>
    </div>
    {{/if}}`
    : '';

  const billToBlock = opts.showBillTo
    ? `{{#if doc.billToAddress}}
    <div class="party">
      <div class="label">{{label "billTo"}}</div>
      <div class="meta">{{doc.billToAddress}}</div>
    </div>
    {{/if}}`
    : '';

  const baseDocBlock = opts.showBaseDoc
    ? '{{#if doc.baseDocCode}}<div class="date">{{label "baseDoc"}}: {{doc.baseDocCode}}</div>{{/if}}'
    : '';

  // === Bloques de empresa ===
  const companyTaxIdBlock = opts.showCompanyTaxId
    ? '{{#if company.taxId}}<small>{{label "companyTaxId"}}: {{company.taxId}}</small>{{/if}}'
    : '';
  const companyAddressBlock = opts.showCompanyAddress
    ? '{{#if company.address}}<small>{{company.address}}</small>{{/if}}'
    : '';
  const companyContactBlock = opts.showCompanyContact
    ? `{{#if company.phone}}<small>${icon('☎')}{{company.phone}}</small>{{/if}}{{#if company.email}}<small>${icon('✉')}{{company.email}}</small>{{/if}}{{#if company.website}}<small>${icon('🌐')}{{company.website}}</small>{{/if}}`
    : '';

  // === Columnas de la tabla ===
  const col = opts.columns;
  const colCount =
    Number(col.code) +
    Number(col.description) +
    Number(col.quantity) +
    Number(col.uom) +
    Number(col.price) +
    Number(col.iva) +
    Number(col.lineTotal);

  const headerCells: string[] = [];
  if (col.code) headerCells.push('<th style="width:12%; white-space:nowrap;">{{label "col.code"}}</th>');
  if (col.description) headerCells.push('<th>{{label "col.description"}}</th>');
  if (col.quantity) headerCells.push('<th class="num" style="width:9%; white-space:nowrap;">{{label "col.qty"}}</th>');
  if (col.uom) headerCells.push('<th class="num" style="width:7%; white-space:nowrap;">{{label "col.uom"}}</th>');
  if (col.price) headerCells.push('<th class="num" style="width:13%; white-space:nowrap;">{{label "col.price"}}</th>');
  // Sin esta columna, precio por cantidad no cuadra con el total de la línea.
  if (col.price) headerCells.push('{{#if hasDiscounts}}<th class="num" style="width:8%; white-space:nowrap;">{{label "col.discount"}}</th>{{/if}}');
  if (col.iva) headerCells.push(`<th class="num" style="width:${neutral ? 10 : 8}%; white-space:nowrap;">{{label "col.vat"}}</th>`);
  if (col.lineTotal) headerCells.push('<th class="num" style="width:14%; white-space:nowrap;">{{label "col.total"}}</th>');

  const bodyCells: string[] = [];
  if (col.code) bodyCells.push('<td class="mono">{{itemCode}}</td>');
  if (col.description) {
    // Bloque de trazabilidad dentro de la celda de descripción: si la línea
    // tiene lotes o series, los listamos debajo del nombre en compacto.
    const tracingInline = opts.showBatches
      ? `{{#if batches.length}}<div class="trace-inline">{{#each batches}}<span class="trace-chip">${icon('⬢')}{{batchNum}} <em>×{{formatNumber quantity 2}}</em></span>{{/each}}</div>{{/if}}`
      : '';
    bodyCells.push(
      `<td><strong>{{itemName}}</strong>{{#if itemDescription}}<br><small class="muted">{{itemDescription}}</small>{{/if}}${tracingInline}</td>`,
    );
  }
  if (col.quantity) bodyCells.push('<td class="num">{{formatNumber quantity 2}}</td>');
  if (col.uom) bodyCells.push('<td class="num">{{uom}}</td>');
  if (col.price) bodyCells.push('<td class="num">{{formatCurrency price}}</td>');
  if (col.price) bodyCells.push('{{#if @root.hasDiscounts}}<td class="num">{{#if discountRate}}{{formatNumber discountRate 2}}%{{else}}{{#if discountAmount}}{{formatCurrency discountAmount}}{{/if}}{{/if}}</td>{{/if}}');
  if (col.iva) bodyCells.push('<td class="num">{{taxRate}}%</td>');
  if (col.lineTotal)
    bodyCells.push('<td class="num"><strong>{{formatCurrency lineTotal}}</strong></td>');

  // === Tax breakdown ===
  const taxBreakdownBlock = opts.showTaxBreakdown
    ? `{{#each doc.taxBreakdown}}
    <div class="row tax"><span>{{#if name}}{{name}}{{else}}{{label "vat"}}{{/if}} {{rate}}% {{label "taxOn"}} {{formatCurrency base}}:</span><span>{{formatCurrency tax}}</span></div>
    {{/each}}`
    : '';

  const totalInWordsBlock = opts.showTotalInWords
    ? `{{#if doc.totalInWords}}<div class="total-in-words"><em>{{doc.totalInWords}}</em></div>{{/if}}`
    : '';

  // === Bloque de trazabilidad agregada (lotes/series por línea) ===
  // Agrupamos todos los lotes del documento en una tabla al final — da una
  // vista consolidada que facilita el control de cadena de custodia.
  const batchSummaryBlock = opts.showBatches
    ? `{{#if hasBatches}}
    <section class="trace-block">
      <h3 class="trace-title">{{label "traceTitle"}}</h3>
      <table class="trace-table">
        <thead><tr><th>{{label "trace.item"}}</th><th>{{label "trace.batch"}}</th><th class="num">{{label "trace.qty"}}</th></tr></thead>
        <tbody>
          {{#each lines}}{{#if batches.length}}{{#each batches}}
          <tr>
            <td><span class="mono">{{../itemCode}}</span> {{../itemName}}</td>
            <td class="mono">{{batchNum}}</td>
            <td class="num">{{formatNumber quantity 2}}</td>
          </tr>
          {{/each}}{{/if}}{{/each}}
        </tbody>
      </table>
    </section>
    {{/if}}`
    : '';

  // === Pie minimalista: QR pequeño + Code-128 + meta en una tira fina ===
  const footerQr = opts.showDocQr
    ? '<img class="page-footer__qr" src="{{qrCode qrPayload}}" alt="QR" />'
    : '';
  const footerBc = opts.showDocBarcode
    ? '<img class="page-footer__bc" src="{{barcode doc.docCode symbology=\'code128\'}}" alt="{{doc.docCode}}" />'
    : '';

  const metaParts: string[] = [];
  metaParts.push('{{doc.docCode}}');
  if (opts.showDocBarcode || opts.showDocQr) metaParts.push('Hash&nbsp;{{docHash}}');
  if (opts.footer.showGeneratedAt) metaParts.push('{{generatedAt}}');
  if (opts.footer.text) metaParts.push(opts.footer.text);
  const footerMeta = `<span class="page-footer__meta">${metaParts.join(' · ')}</span>`;

  const hasCodes = opts.showDocQr || opts.showDocBarcode;
  const footerBlock = hasCodes || metaParts.length > 0
    ? `<footer class="page-footer">
    ${footerQr}
    ${footerBc}
    ${footerMeta}
  </footer>`
    : '';

  // El neutro no tiene la tira de códigos del pie: el mensaje y la fecha cierran el documento.
  const closingLine = [
    opts.footer.text && escapeXml(opts.footer.text),
    opts.footer.showGeneratedAt && '{{generatedAt}}',
  ]
    .filter(Boolean)
    .join(' · ');
  const invoiceFooterBlock = neutral
    ? `{{#if company.invoiceFooter}}<p class="legal-text">{{company.invoiceFooter}}</p>{{/if}}${
        closingLine
          ? `<p class="legal-text" style="text-align:${opts.footer.alignment};">${closingLine}</p>`
          : ''
      }`
    : '';

  // === Bloque fiscal: el QR y los textos que aportan los plugins de normativa ===
  // Arriba, bajo la cabecera: la administración pide que el QR se vea sin buscarlo. Sin triple
  // llave: Handlebars escapa todo lo que llega del plugin.
  const fiscalBlock = `{{#if fiscal}}
  <section class="fiscal-block">
    {{#if fiscal.qr}}
    <div class="fiscal-qr">
      {{#if fiscal.qr.title}}<div class="fiscal-qr__title">{{fiscal.qr.title}}</div>{{/if}}
      <img class="fiscal-qr__img" src="{{qrCode fiscal.qr.payload}}" alt="QR" />
      {{#if fiscal.qr.caption}}<div class="fiscal-qr__caption">{{fiscal.qr.caption}}</div>{{/if}}
    </div>
    {{/if}}
    {{#if fiscal.texts.length}}
    <div class="fiscal-texts">
      {{#each fiscal.texts}}<p class="fiscal-text">{{this}}</p>{{/each}}
    </div>
    {{/if}}
  </section>
  {{/if}}`;

  // Va antes del CSS de la plantilla, para que el CSS propio (`customCss`) pueda cambiarlo.
  // En neutro, nada lleva fondo; en el de marca, los colores del tema.
  const fiscalCss = `
  .fiscal-block {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    margin: 0 0 ${neutral ? 16 : 20}px 0;
    page-break-inside: avoid;
    ${
      neutral
        ? `padding: 0 0 10px 0; border-bottom: 0.5pt solid ${opts.mutedColor};`
        : `padding: 10px 14px; border: 1px solid #E2E8F0; border-left: 3px solid ${opts.accentColor}; border-radius: 4px;`
    }
  }
  .fiscal-qr { width: 35mm; flex-shrink: 0; text-align: center; }
  .fiscal-qr__img { width: 35mm; height: 35mm; display: block; margin: 0 auto; }
  .fiscal-qr__title {
    font-size: ${opts.baseFontSize - 1}pt;
    font-weight: 700;
    margin-bottom: 3px;
    color: ${opts.headerBgColor};
  }
  .fiscal-qr__caption { font-size: ${opts.baseFontSize - 2}pt; margin-top: 3px; color: ${opts.mutedColor}; }
  .fiscal-texts { flex: 1; min-width: 0; }
  .fiscal-text {
    margin: 0 0 4px 0;
    font-size: ${opts.baseFontSize - 1}pt;
    color: ${neutral ? opts.textColor : opts.headerBgColor};
    word-break: break-word;
  }`;

  // === CSS — Keirost brand guide v1.0 ===
  const brandCss = () => `
  ${watermarkCss}
  @page {
    size: ${pageSizeCss}${orientationCss};
    margin: ${margin.top}mm ${margin.right}mm ${margin.bottom}mm ${margin.left}mm;
  }
  * { box-sizing: border-box; }
  body {
    font-family: ${fontStack};
    color: ${opts.textColor};
    font-size: ${opts.baseFontSize}pt;
    margin: 0;
    padding: 0;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }
  .mono { font-family: ${MONO_FONT}; font-size: ${opts.baseFontSize - 1}pt; color: ${opts.mutedColor}; }
  .muted { color: ${opts.mutedColor}; }

  /* ---------- Cabecera ---------- */
  .page-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid ${opts.headerBgColor};
    padding-bottom: 14px;
    margin-bottom: 22px;
    gap: 20px;
  }
  .page-header.logo-center { flex-direction: column; align-items: center; text-align: center; }
  .page-header.logo-right  { flex-direction: row-reverse; }
  .company { display: flex; flex-direction: column; gap: 2px; max-width: 60%; }
  .company h1 {
    font-family: ${DISPLAY_FONT};
    font-size: ${opts.baseFontSize + 10}pt;
    font-weight: 700;
    margin: 0 0 4px 0;
    color: ${opts.headerBgColor};
    letter-spacing: -0.4px;
  }
  .company small { color: ${opts.mutedColor}; font-size: ${opts.baseFontSize - 1}pt; display: block; line-height: 1.35; }
  .company-logo { max-height: ${opts.logoMaxHeight}px; max-width: 240px; display: block; margin-bottom: 6px; }
  .doc-info { text-align: right; }
  .doc-info .tag {
    display: inline-block;
    background: ${opts.accentColor};
    color: white;
    padding: 3px 10px;
    font-size: ${opts.baseFontSize - 2}pt;
    font-weight: 700;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    border-radius: 2px;
    font-family: ${MONO_FONT};
  }
  .doc-info .code {
    font-family: ${MONO_FONT};
    font-size: ${opts.baseFontSize + 5}pt;
    font-weight: 600;
    margin-top: 8px;
    color: ${opts.headerBgColor};
    letter-spacing: 0.2px;
  }
  .doc-info .date {
    color: ${opts.mutedColor};
    font-size: ${opts.baseFontSize - 1}pt;
    margin-top: 4px;
  }

  /* ---------- Partes (emisor / receptor) ---------- */
  .parties { display: flex; gap: 12px; margin-bottom: 20px; flex-wrap: wrap; }
  .party {
    flex: 1;
    min-width: 220px;
    background: #FAFBFC;
    border: 1px solid #E2E8F0;
    border-left: 3px solid ${opts.accentColor};
    border-radius: 4px;
    padding: 11px 14px;
  }
  .party .label {
    font-family: ${MONO_FONT};
    font-size: ${opts.baseFontSize - 3}pt;
    font-weight: 600;
    color: ${opts.mutedColor};
    text-transform: uppercase;
    letter-spacing: 1.4px;
    margin-bottom: 5px;
  }
  .party .name {
    font-family: ${DISPLAY_FONT};
    font-weight: 600;
    font-size: ${opts.baseFontSize + 2}pt;
    color: ${opts.headerBgColor};
    margin-bottom: 4px;
    letter-spacing: -0.1px;
  }
  .party .meta { color: ${opts.mutedColor}; font-size: ${opts.baseFontSize - 1}pt; line-height: 1.4; }

  /* ---------- Tabla de líneas ---------- */
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
  thead th {
    background: ${opts.headerBgColor};
    color: white;
    text-align: left;
    padding: 8px 10px;
    font-size: ${opts.baseFontSize - 2}pt;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.9px;
    font-family: ${MONO_FONT};
  }
  thead th.num { text-align: right; }
  tbody td { padding: 9px 10px; border-bottom: 1px solid #E2E8F0; font-size: ${opts.baseFontSize - 1}pt; vertical-align: top; }
  tbody td.num { text-align: right; font-variant-numeric: tabular-nums; font-family: ${MONO_FONT}; white-space: nowrap; }
  tbody td.mono { white-space: nowrap; }
  tbody tr:nth-child(even) { background: #FAFBFC; }

  /* Chips de trazabilidad inline dentro de la descripción */
  .trace-inline { margin-top: 4px; display: flex; flex-wrap: wrap; gap: 4px; }
  .trace-chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    background: ${opts.accentColor}14;
    border: 1px solid ${opts.accentColor}40;
    color: ${opts.accentColor};
    font-family: ${MONO_FONT};
    font-size: ${opts.baseFontSize - 3}pt;
    padding: 1px 6px;
    border-radius: 2px;
  }
  .trace-chip em { color: ${opts.headerBgColor}; font-style: normal; font-weight: 600; }

  /* ---------- Totales ---------- */
  .totals { float: right; width: 300px; margin-top: 8px; }
  .totals .row {
    display: flex;
    justify-content: space-between;
    padding: 5px 12px;
    font-size: ${opts.baseFontSize}pt;
  }
  .totals .row.tax { color: ${opts.accentColor}; font-weight: 500; }
  .totals .row.grand {
    background: ${opts.headerBgColor};
    color: white;
    font-family: ${DISPLAY_FONT};
    font-size: ${opts.baseFontSize + 5}pt;
    font-weight: 700;
    padding: 11px 14px;
    border-radius: 4px;
    margin-top: 6px;
    letter-spacing: 0.2px;
  }
  .total-in-words {
    clear: both;
    margin-top: 12px;
    padding: 10px 14px;
    background: #FAFBFC;
    border-left: 3px solid ${opts.accentColor};
    color: ${opts.mutedColor};
    font-size: ${opts.baseFontSize - 1}pt;
    font-style: italic;
    border-radius: 2px;
  }

  /* ---------- Firma del representante ---------- */
  .signature-block {
    clear: both;
    margin-top: 24px;
    padding: 10px 0;
    width: 240px;
    page-break-inside: avoid;
  }
  .signature-image {
    max-height: 64px;
    max-width: 200px;
    display: block;
    margin-bottom: 4px;
  }
  .signature-line {
    border-top: 1px solid ${opts.headerBgColor};
    margin-top: 40px;
    margin-bottom: 4px;
  }
  .signature-meta {
    border-top: 1px solid #E2E8F0;
    padding-top: 4px;
  }
  .signature-name {
    font-family: ${DISPLAY_FONT};
    font-size: ${opts.baseFontSize}pt;
    font-weight: 600;
    color: ${opts.headerBgColor};
  }
  .signature-role {
    color: ${opts.mutedColor};
    font-size: ${opts.baseFontSize - 2}pt;
    margin-top: 1px;
  }

  /* ---------- Datos bancarios para transferencia ---------- */
  .bank-info {
    clear: both;
    margin-top: 18px;
    padding: 10px 14px;
    background: ${opts.accentColor}0A;
    border-left: 3px solid ${opts.accentColor};
    border-radius: 2px;
    page-break-inside: avoid;
  }
  .bank-info__label {
    font-family: ${MONO_FONT};
    font-size: ${opts.baseFontSize - 3}pt;
    text-transform: uppercase;
    letter-spacing: 1.5px;
    color: ${opts.mutedColor};
    margin-bottom: 4px;
  }
  .bank-info__row {
    display: flex;
    gap: 10px;
    font-size: ${opts.baseFontSize - 1}pt;
    color: ${opts.headerBgColor};
  }
  .bank-info__key {
    min-width: 50px;
    color: ${opts.mutedColor};
    font-weight: 600;
  }
  .bank-info__val {
    color: ${opts.headerBgColor};
  }
  .bank-info__val.mono {
    font-family: ${MONO_FONT};
  }

  /* ---------- Bloque de trazabilidad agregada ---------- */
  .trace-block {
    clear: both;
    margin-top: 20px;
    border: 1px solid #E2E8F0;
    border-top: 2px solid ${opts.accentColor};
    border-radius: 4px;
    padding: 10px 14px 4px;
    page-break-inside: avoid;
  }
  .trace-title {
    font-family: ${DISPLAY_FONT};
    font-size: ${opts.baseFontSize}pt;
    font-weight: 600;
    color: ${opts.headerBgColor};
    margin: 0 0 8px 0;
    letter-spacing: -0.1px;
  }
  .trace-table { width: 100%; border: 0; margin: 0; }
  .trace-table thead th {
    background: transparent;
    color: ${opts.mutedColor};
    padding: 4px 6px;
    font-size: ${opts.baseFontSize - 3}pt;
    border-bottom: 1px solid #E2E8F0;
  }
  .trace-table tbody td { padding: 4px 6px; font-size: ${opts.baseFontSize - 2}pt; border-bottom: 1px solid #F1F5F9; }
  .trace-table tbody tr:nth-child(even) { background: transparent; }

  /* ---------- Pie minimalista (una línea, QR + Code-128 + meta mono) ---------- */
  .page-footer {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 20px;
    padding-top: 10px;
    border-top: 1px solid #E2E8F0;
    page-break-inside: avoid;
    font-family: ${MONO_FONT};
    font-size: ${opts.baseFontSize - 3}pt;
    color: ${opts.mutedColor};
    letter-spacing: 0.2px;
  }
  .page-footer__qr {
    width: 32px; height: 32px; display: block; flex-shrink: 0;
  }
  .page-footer__bc {
    height: 26px; width: auto; max-width: 160px; display: block; flex-shrink: 0;
  }
  .page-footer__meta {
    flex: 1;
    text-align: right;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  ${opts.customCss}
  `;

  const css = neutral
    ? buildNeutralCss({ opts, pageSizeCss, orientationCss, margin, watermarkCss })
    : brandCss();

  // === Lo que comparten el documento comercial y la ficha ===
  const companyHtml = `<div class="company">
      ${logoHtml}
      <h1>{{company.name}}</h1>
      ${companyTaxIdBlock}
      ${companyAddressBlock}
      ${companyContactBlock}
    </div>`;

  const signatureHtml = `{{#if company.signature.show}}
  <section class="signature-block">
    {{#if company.signature.imageUrl}}
    <img class="signature-image" src="{{company.signature.imageUrl}}" alt="{{label "signature"}}" />
    {{else}}
    <div class="signature-line"></div>
    {{/if}}
    <div class="signature-meta">
      <div class="signature-name">{{company.signature.name}}</div>
      {{#if company.signature.role}}<div class="signature-role">{{company.signature.role}}</div>{{/if}}
    </div>
  </section>
  {{/if}}`;

  const closingHtml = `{{#each legalTexts}}<p class="legal-text">{{this}}</p>{{/each}}
  ${invoiceFooterBlock}`;

  // === Ficha de un registro: sin tercero, líneas ni totales ===
  if (opts.layout === 'record') {
    const recordTitle = opts.customTitle ? escapeXml(opts.customTitle) : '{{doc.title}}';
    const recordCss = `
  .record th {
    text-align: left;
    font-weight: 700;
    width: 35%;
    padding: ${neutral ? '4px 6px 4px 0' : '9px 10px'};
    font-size: ${opts.baseFontSize - 1}pt;
    vertical-align: top;
    border-bottom: ${neutral ? `0.5pt solid ${opts.mutedColor}` : '1px solid #E2E8F0'};
  }
  .record td { white-space: pre-wrap; word-break: break-word; }`;
    return `${meta}
<!DOCTYPE html>
<html lang="{{label "htmlLang"}}">
<head>
<meta charset="UTF-8">
<title>{{doc.docCode}}</title>
${neutral ? '' : GOOGLE_FONTS_LINK}
<style>${recordCss}</style>
<style>${css}</style>
</head>
<body>
  ${watermarkHtml}
  <header class="page-header ${logoAlignClass}">
    ${companyHtml}
    <div class="doc-info">
      <span class="tag">${recordTitle}</span>
      <div class="code">{{doc.docCode}}</div>
      <div class="date">{{label "date"}}: {{doc.date}}</div>
    </div>
  </header>

  <table class="record">
    <tbody>
      {{#each doc.fieldList}}
      <tr><th scope="row">{{caption}}</th><td>{{value}}</td></tr>
      {{/each}}
    </tbody>
  </table>

  ${signatureHtml}

  ${closingHtml}
</body>
</html>`;
  }

  // === HTML ===
  return `${meta}
<!DOCTYPE html>
<html lang="{{label "htmlLang"}}">
<head>
<meta charset="UTF-8">
<title>{{doc.docCode}}</title>
${neutral ? '' : GOOGLE_FONTS_LINK}
<style>${fiscalCss}</style>
<style>${css}</style>
</head>
<body>
  ${watermarkHtml}
  <header class="page-header ${logoAlignClass}">
    ${companyHtml}
    <div class="doc-info">
      <span class="tag">${titleHtml}</span>
      <div class="code">{{doc.docCode}}</div>
      <div class="date">{{label "date"}}: {{doc.date}}</div>
      ${baseDocBlock}
      {{#if doc.statusLabel}}<div class="date">{{label "status"}}: {{doc.statusLabel}}</div>{{/if}}
    </div>
  </header>

  ${fiscalBlock}

  <div class="parties">
    <div class="party">
      <div class="label">${partnerLabelHtml}</div>
      <div class="name">{{partner.name}}{{#if partner.foreignName}} <span class="muted">({{partner.foreignName}})</span>{{/if}}</div>
      ${partnerTaxIdBlock}
      ${partnerAddressBlock}
      ${partnerContactBlock}
      {{#if partner.priceListName}}<div class="meta">{{label "priceList"}}: {{partner.priceListName}}</div>{{/if}}
    </div>
    ${billToBlock}
    ${shipToBlock}
  </div>

  <table>
    <thead>
      <tr>${headerCells.join('')}</tr>
    </thead>
    <tbody>
      {{#each lines}}
      <tr>${bodyCells.join('')}</tr>
      {{/each}}
      {{#unless lines.length}}
      <tr><td colspan="${colCount}" style="text-align:center; color:${opts.mutedColor}; padding:20px; font-style:italic;">{{label "noLines"}}</td></tr>
      {{/unless}}
    </tbody>
  </table>

  <div class="totals">
    <div class="row"><span>{{label "taxBase"}}:</span><span>{{formatCurrency doc.subtotal}}</span></div>
    ${taxBreakdownBlock}
    {{#if doc.withholdingAmount}}
    <div class="row" style="color:${opts.mutedColor};"><span>{{label "withholding"}}{{#if doc.withholdingRate}} ({{doc.withholdingRate}}%){{/if}}:</span><span>− {{formatCurrency doc.withholdingAmount}}</span></div>
    {{/if}}
    <div class="row grand"><span>{{label "grandTotal"}}</span><span>{{formatCurrency doc.total}}</span></div>
  </div>

  ${totalInWordsBlock}

  ${
    opts.showCustomFields
      ? `
  {{#if doc.customFields}}
  <section class="custom-fields" style="margin-top:18px;border-top:1px dashed ${opts.mutedColor};padding-top:12px;">
    <div style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:${opts.mutedColor};margin-bottom:6px;">
      ${customFieldsLabelHtml}
    </div>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 16px;font-size:10px;">
      {{#each doc.customFields}}
      <div style="display:flex;justify-content:space-between;gap:12px;">
        <span style="color:${opts.mutedColor};">{{@key}}</span>
        <span style="font-weight:600;text-align:right;word-break:break-word;">{{this}}</span>
      </div>
      {{/each}}
    </div>
  </section>
  {{/if}}
  `
      : ''
  }

  ${signatureHtml}

  {{#if company.iban}}
  <section class="bank-info">
    <div class="bank-info__label">{{label "bankTransfer"}}</div>
    <div class="bank-info__row">
      <span class="bank-info__key">IBAN</span>
      <span class="bank-info__val mono">{{company.iban}}</span>
    </div>
    {{#if company.bankName}}
    <div class="bank-info__row"><span class="bank-info__key">{{label "bank"}}</span><span class="bank-info__val">{{company.bankName}}</span></div>
    {{/if}}
    {{#if company.bankSwift}}
    <div class="bank-info__row"><span class="bank-info__key">SWIFT</span><span class="bank-info__val mono">{{company.bankSwift}}</span></div>
    {{/if}}
  </section>
  {{/if}}

  ${batchSummaryBlock}

  ${closingHtml}
  {{!-- El pie con QR + Code-128 + hash se renderiza vía Puppeteer footerTemplate --}}
  {{!-- en CADA página. No se incluye aquí para evitar duplicación. --}}
</body>
</html>`;
}

// Re-export convenience
export { DEFAULT_VISUAL_OPTIONS };
export type { VisualOptions };
