import type { VisualOptions } from './visualOptionsSchema';

/**
 * Formato estándar de los documentos: una sola tipografía del sistema, sin fondos
 * y líneas finas solo para separar. La jerarquía va por tamaño y peso. Tiene que
 * verse bien impreso en una láser de oficina y no depende de fuentes descargadas
 * ni de la marca de nadie.
 *
 * De serie es negro sobre blanco. Si alguien elige colores o fuente en el
 * formulario se respetan, sin cambiar el diseño.
 */
export const NEUTRAL_FONT_STACK = `Arial, Helvetica, 'Liberation Sans', FreeSans, sans-serif`;

const FONT_STACKS: Record<VisualOptions['fontFamily'], string> = {
  sans: NEUTRAL_FONT_STACK,
  serif: `Georgia, 'Times New Roman', 'Liberation Serif', serif`,
  mono: `'Courier New', 'Liberation Mono', monospace`,
};

export const neutralFontStack = (fontFamily: VisualOptions['fontFamily']): string =>
  FONT_STACKS[fontFamily];

const isBlack = (color: string) => /^#0{3}(0{3})?$/.test(color.trim());

/** ¿Sigue sin color? Mientras lo esté, hasta el logo y la firma van en grises. */
export function isMonochrome(opts: VisualOptions): boolean {
  return (
    opts.style === 'neutral' &&
    [opts.accentColor, opts.headerBgColor, opts.textColor, opts.mutedColor].every(isBlack)
  );
}

export function buildNeutralCss(args: {
  opts: VisualOptions;
  pageSizeCss: string;
  orientationCss: string;
  margin: { top: number; right: number; bottom: number; left: number };
  watermarkCss: string;
}): string {
  const { opts, pageSizeCss, orientationCss, margin, watermarkCss } = args;
  const base = opts.baseFontSize;
  // El mismo reparto que en el diseño con color, salvo que aquí nada lleva fondo.
  const { accentColor: accent, headerBgColor: ink, textColor: text, mutedColor: muted } = opts;
  const grayscale = isMonochrome(opts) ? 'filter: grayscale(100%);' : '';
  return `
  ${watermarkCss}
  @page {
    size: ${pageSizeCss}${orientationCss};
    margin: ${margin.top}mm ${margin.right}mm ${margin.bottom}mm ${margin.left}mm;
  }
  * { box-sizing: border-box; }
  body {
    font-family: ${neutralFontStack(opts.fontFamily)};
    color: ${text};
    background: #fff;
    font-size: ${base}pt;
    margin: 0;
    padding: 0;
    line-height: 1.4;
  }
  .mono, .muted { color: ${muted}; }

  .page-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 20px;
    padding-bottom: 10px;
    margin-bottom: 18px;
    border-bottom: 1px solid ${accent};
  }
  .page-header.logo-center { flex-direction: column; align-items: center; text-align: center; }
  .page-header.logo-right { flex-direction: row-reverse; }
  .company { display: flex; flex-direction: column; gap: 1px; max-width: 60%; }
  .company h1 { font-size: ${base + 3}pt; font-weight: 700; margin: 0 0 3px 0; color: ${ink}; }
  .company small { font-size: ${base - 1}pt; display: block; color: ${muted}; }
  .company-logo {
    max-height: ${opts.logoMaxHeight}px;
    max-width: 200px;
    display: block;
    margin-bottom: 6px;
    ${grayscale}
  }
  .doc-info { text-align: right; }
  .doc-info .tag { display: block; font-size: ${base + 3}pt; font-weight: 700; color: ${accent}; }
  .doc-info .code { font-size: ${base + 1}pt; font-weight: 700; margin-top: 2px; color: ${ink}; }
  .doc-info .date { font-size: ${base - 1}pt; margin-top: 1px; color: ${muted}; }

  .parties { display: flex; gap: 24px; margin-bottom: 16px; flex-wrap: wrap; }
  .party { flex: 1; min-width: 200px; }
  .party .label { font-size: ${base - 1}pt; font-weight: 700; margin-bottom: 2px; color: ${muted}; }
  .party .name { font-weight: 700; margin-bottom: 1px; color: ${ink}; }
  .party .meta { font-size: ${base - 1}pt; color: ${muted}; }

  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  thead { display: table-header-group; }
  thead th {
    text-align: left;
    padding: 4px 6px 4px 0;
    font-size: ${base - 1}pt;
    font-weight: 700;
    color: ${ink};
    border-bottom: 1px solid ${accent};
  }
  thead th.num { text-align: right; padding-right: 0; padding-left: 6px; }
  tbody td {
    padding: 4px 6px 4px 0;
    font-size: ${base - 1}pt;
    vertical-align: top;
    border-bottom: 0.5pt solid ${muted};
  }
  tbody td.num {
    text-align: right;
    padding-right: 0;
    padding-left: 6px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  tbody td.mono { white-space: nowrap; }
  tr { page-break-inside: avoid; }

  .trace-inline { margin-top: 2px; font-size: ${base - 2}pt; }
  .trace-chip { margin-right: 8px; color: ${accent}; }
  .trace-chip em { font-style: normal; }

  .totals { float: right; width: 280px; margin-top: 4px; page-break-inside: avoid; }
  .totals .row {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 2px 0;
    font-variant-numeric: tabular-nums;
  }
  .totals .row.tax { color: ${accent}; }
  .totals .row.grand {
    font-size: ${base + 2}pt;
    font-weight: 700;
    margin-top: 4px;
    padding-top: 5px;
    color: ${ink};
    border-top: 1px solid ${accent};
  }
  .total-in-words { clear: both; padding-top: 10px; font-size: ${base - 1}pt; color: ${muted}; }

  .signature-block { clear: both; margin-top: 24px; width: 220px; page-break-inside: avoid; }
  .signature-image { max-height: 64px; max-width: 200px; display: block; ${grayscale} }
  .signature-line { margin-top: 40px; }
  .signature-meta { border-top: 0.5pt solid ${muted}; padding-top: 3px; margin-top: 3px; }
  .signature-name { font-weight: 700; color: ${ink}; }
  .signature-role { font-size: ${base - 1}pt; color: ${muted}; }

  .bank-info { clear: both; padding-top: 14px; page-break-inside: avoid; }
  .bank-info__label { font-size: ${base - 1}pt; font-weight: 700; margin-bottom: 2px; color: ${muted}; }
  .bank-info__row { display: flex; gap: 10px; font-size: ${base - 1}pt; }
  .bank-info__key { min-width: 50px; color: ${muted}; }

  .trace-block { clear: both; margin-top: 16px; page-break-inside: avoid; }
  .trace-title { font-size: ${base}pt; font-weight: 700; margin: 0 0 4px 0; color: ${ink}; }
  .trace-table { margin: 0; }

  .legal-text { clear: both; margin: 14px 0 0; font-size: ${base - 2}pt; color: ${muted}; }

  ${opts.customCss}
  `;
}
