import Handlebars from 'handlebars';
import puppeteer, { Browser, Page, PaperFormat } from 'puppeteer';
import crypto from 'crypto';
import QRCode from 'qrcode';
// bwip-js no tiene tipos oficiales; la importación dinámica queda tolerante.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const bwipjs = require('bwip-js');
import { DocumentPdfPayload } from './types';
import { pdfLabel, pdfIntlLocale, resolvePdfLocale } from './labels';
import type { VisualOptions, PageSize, MarginPreset } from './visualOptionsSchema';
import { withEmbeddedFonts } from './embeddedFonts';

type CompiledTemplate = HandlebarsTemplateDelegate<any>;

/**
 * La instancia con la que se compilan las plantillas. Quien añada helpers propios
 * tiene que registrarlos en esta: con el paquete enlazado hay dos copias de
 * Handlebars y un helper registrado en la otra da "Missing helper" al renderizar.
 */
export const PdfHandlebars = Handlebars;

export interface RenderOptions {
  pageSize?: PageSize;
  orientation?: 'portrait' | 'landscape';
  margins?: MarginPreset;
  showPageNumbers?: boolean;
  footerAlignment?: 'left' | 'center' | 'right';
  /** Numeración de página en negro, para los formatos sin color. */
  neutral?: boolean;
  /** Si está presente, Puppeteer pintará un footer con QR + Code-128 + meta en CADA página. */
  pageFooter?: {
    docCode: string;
    docHash?: string;
    qrPayload?: string;
    generatedAt?: string;
    extraText?: string;
    /** Idioma del pie ('es' por defecto; acepta 'en', 'en-GB'…). */
    locale?: string;
  };
}

function escapeHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Lo único que puede cargar una página de PDF: lo que la plantilla ya trae dentro (`data:`) y
 * la página en blanco en la que se escribe. Todo lo demás (http, https, file, ws…) se aborta.
 */
const ALLOWED_REQUEST = /^(?:data:|about:blank$)/i;

/** Origen de una URL para el log, sin ruta ni consulta (pueden llevar datos). */
function originOf(url: string): string {
  try {
    const u = new URL(url);
    return u.origin !== 'null' ? u.origin : `${u.protocol}`;
  } catch {
    return 'una ruta relativa';
  }
}

/**
 * Corre en la página (sin JavaScript propio, desde DevTools): quita las imágenes que no van
 * incrustadas y devuelve sus URL. Un `srcset` vale si todos sus candidatos son `data:`.
 */
function stripExternalImages(): string[] {
  const isData = (value: string) => /^\s*data:/i.test(value);
  // URL de los candidatos de un srcset, como los lee el navegador: cada URL es un tramo sin
  // espacios (la coma de un data: va dentro), y su descriptor llega hasta la siguiente coma.
  const srcsetUrls = (set: string): string[] => {
    const urls: string[] = [];
    let i = 0;
    while (i < set.length) {
      while (i < set.length && /[\s,]/.test(set[i])) i++;
      const start = i;
      while (i < set.length && !/\s/.test(set[i])) i++;
      let url = set.slice(start, i);
      if (!url) break;
      if (/,+$/.test(url)) url = url.replace(/,+$/, '');
      else while (i < set.length && set[i] !== ',') i++;
      urls.push(url);
    }
    return urls;
  };
  const externalInSrcset = (set: string) => srcsetUrls(set).some((url) => !isData(url));
  const out: string[] = [];
  document.querySelectorAll('source').forEach((source) => {
    const set = (source.getAttribute('srcset') || source.getAttribute('src') || '').trim();
    if (set && externalInSrcset(set)) {
      out.push(set.split(/\s+/)[0]);
      source.remove();
    }
  });
  document.querySelectorAll<HTMLElement>('img, input[type="image" i]').forEach((img) => {
    const set = (img.getAttribute('srcset') || '').trim();
    if (set && externalInSrcset(set)) {
      out.push(set.split(/\s+/)[0]);
      img.removeAttribute('srcset');
    }
    const src = (img.getAttribute('src') || '').trim();
    if (src && !isData(src)) {
      out.push(src);
      img.removeAttribute('src');
      img.removeAttribute('alt');
      img.style.visibility = 'hidden';
    }
  });
  return out;
}

const MARGIN_MM: Record<
  MarginPreset,
  { top: string; right: string; bottom: string; left: string }
> = {
  narrow: { top: '10mm', right: '10mm', bottom: '10mm', left: '10mm' },
  normal: { top: '18mm', right: '18mm', bottom: '18mm', left: '18mm' },
  wide: { top: '28mm', right: '24mm', bottom: '28mm', left: '24mm' },
};

/**
 * Singleton service que renderiza HTML + Handlebars a PDF usando Puppeteer.
 * Reutiliza una instancia única de Browser y cachea las plantillas compiladas.
 */
export class PdfRenderer {
  private static browser: Browser | null = null;
  private static browserPromise: Promise<Browser> | null = null;
  private static templateCache: Map<string, CompiledTemplate> = new Map();
  private static helpersRegistered = false;

  private static registerHelpers() {
    if (this.helpersRegistered) return;

    // Idioma del PDF: `locale` en la raíz del payload. Sin locale → español,
    // con la misma salida que antes de existir el soporte multi-idioma.
    // Handlebars pasa `options` como ÚLTIMO argumento de cualquier helper.
    const rootLocale = (args: any[]): string | undefined =>
      args[args.length - 1]?.data?.root?.locale;

    Handlebars.registerHelper('label', (key: any, ...rest: any[]) => {
      const name = String(key ?? '');
      const root = rest[rest.length - 1]?.data?.root;
      return root?.labels?.[name] ?? pdfLabel(root?.locale, name);
    });

    Handlebars.registerHelper('formatCurrency', (value: any, ...rest: any[]) => {
      const n = Number(value) || 0;
      const currency = rest[rest.length - 1]?.data?.root?.currency || 'EUR';
      const locale = rootLocale(rest);
      if (resolvePdfLocale(locale) === 'en' || currency !== 'EUR') {
        return new Handlebars.SafeString(
          n.toLocaleString(pdfIntlLocale(locale), { style: 'currency', currency }),
        );
      }
      return new Handlebars.SafeString(
        n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €',
      );
    });

    Handlebars.registerHelper('formatNumber', (value: any, decimals: number, ...rest: any[]) => {
      const n = Number(value) || 0;
      const d = typeof decimals === 'number' ? decimals : 2;
      // Llamado sin `decimals`, el options llega en su lugar.
      const intl = pdfIntlLocale(rootLocale([decimals, ...rest]));
      return n.toLocaleString(intl, { minimumFractionDigits: d, maximumFractionDigits: d });
    });

    Handlebars.registerHelper('formatDate', (value: any, ...rest: any[]) => {
      if (!value) return '';
      const d = value instanceof Date ? value : new Date(value);
      return d.toLocaleDateString(pdfIntlLocale(rootLocale(rest)));
    });

    Handlebars.registerHelper('padLeft', (value: any, length: number, char: string) => {
      const str = String(value ?? '');
      return str.padStart(length, char ?? '0');
    });

    Handlebars.registerHelper('multiply', (a: any, b: any) => {
      return (Number(a) || 0) * (Number(b) || 0);
    });

    Handlebars.registerHelper('eq', (a: any, b: any) => a === b);
    Handlebars.registerHelper('gt', (a: any, b: any) => Number(a) > Number(b));
    Handlebars.registerHelper('neq', (a: any, b: any) => a !== b);
    Handlebars.registerHelper('lt', (a: any, b: any) => Number(a) < Number(b));

    // Formatea una dirección estructurada (PartnerAddressObject) como texto
    // multilínea. Si el valor no es objeto (null, string ya formateada...), se
    // devuelve tal cual para no romper plantillas antiguas.
    Handlebars.registerHelper('formatAddress', (value: any) => {
      if (!value) return '';
      if (typeof value === 'string') return new Handlebars.SafeString(escapeHtml(value));
      if (typeof value !== 'object') return String(value);
      const street = value.street ?? '';
      const city = value.city ?? '';
      const state = value.state ?? '';
      const zip = value.zipCode ?? '';
      const country = value.country ?? '';
      const line2 = [zip, city].filter(Boolean).join(' ');
      const line3 = [state, country].filter(Boolean).join(', ');
      const lines = [street, line2, line3].filter((s) => s && String(s).trim().length > 0);
      return new Handlebars.SafeString(lines.map(escapeHtml).join('<br/>'));
    });

    // QR como data URI de SVG. Uso síncrono vía QRCode.toString con type 'svg'.
    Handlebars.registerHelper('qrCode', (value: any, _options: any) => {
      try {
        const text = String(value ?? '');
        if (!text) return new Handlebars.SafeString('');
        // qrcode no expone una versión síncrona oficial de toString; usamos
        // la interna `create` para generar la matriz y pintamos el SVG a mano.
        const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
        const size = qr.modules.size;
        let path = '';
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            if (qr.modules.get(x, y)) path += `M${x},${y}h1v1h-1z`;
          }
        }
        // `xMidYMid meet` evita que el QR se deforme cuando el contenedor no es
        // cuadrado (un QR estirado puede volverse ilegible para el lector).
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="${path}"/></svg>`;
        return new Handlebars.SafeString(
          `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
        );
      } catch {
        return new Handlebars.SafeString('');
      }
    });

    // Barcode 1D — usa bwip-js a SVG.
    Handlebars.registerHelper('barcode', function (this: any, value: any, options: any) {
      const hash = options?.hash || {};
      let symbology = (hash.symbology as string) || 'code128';
      const includeText = Boolean(hash.includeText);
      const text = String(value ?? '');

      // Detecta la simbología más adecuada cuando `symbology="auto"`. Usa el
      // algoritmo mod-10 estándar de EAN/UPC para validar el dígito de control;
      // cualquier cosa que no encaje cae a Code 128 (universal). Sin esto, pasar
      // `bcid:'auto'` a bwip-js lanza `unknown encoder name: auto`.
      const computeMod10 = (digits: string): number => {
        let sum = 0;
        for (let i = 0; i < digits.length; i++) {
          const d = parseInt(digits[i], 10);
          const weight = (digits.length - i) % 2 === 0 ? 1 : 3;
          sum += d * weight;
        }
        return (10 - (sum % 10)) % 10;
      };
      const detectSymbology = (txt: string): string => {
        if (!/^\d+$/.test(txt)) return 'code128';
        if (txt.length === 13) {
          return computeMod10(txt.slice(0, 12)) === parseInt(txt[12], 10) ? 'ean13' : 'code128';
        }
        if (txt.length === 12) {
          return computeMod10(txt.slice(0, 11)) === parseInt(txt[11], 10) ? 'upca' : 'code128';
        }
        if (txt.length === 8) {
          return computeMod10(txt.slice(0, 7)) === parseInt(txt[7], 10) ? 'ean8' : 'code128';
        }
        if (txt.length === 14) return 'itf14';
        return 'code128';
      };
      if (symbology === 'auto') {
        symbology = detectSymbology(text);
      }

      // Genera el SVG para un bcid concreto. Separarlo permite reintentar con
      // code128 cuando una simbología estricta (EAN-13/EAN-8/UPC-A) rechaza el
      // valor por longitud o checksum.
      const tryRender = (bcid: string, txt: string): string => {
        const svg = bwipjs.toSVG({
          bcid,
          text: txt,
          scale: 2,
          height: 10,
          includetext: includeText,
          textxalign: 'center',
        });
        return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
      };

      // Sin valor → placeholder VISIBLE (no un hueco silencioso) para que el
      // diseñador detecte que el campo origen llegó vacío.
      if (!text) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><rect width="200" height="40" fill="#fee2e2" stroke="#dc2626" stroke-width="1"/><text x="100" y="25" font-family="monospace" font-size="11" fill="#991b1b" text-anchor="middle">barcode vacío</text></svg>`;
        return new Handlebars.SafeString(
          `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
        );
      }

      // 1) Simbología pedida/detectada.
      try {
        return new Handlebars.SafeString(tryRender(symbology, text));
      } catch (err: any) {
        console.warn(
          `[barcode helper] ${symbology} falló para "${text}": ${err?.message || err}. Reintentando con code128.`,
        );
      }

      // 2) Fallback: code128 acepta cualquier ASCII y casi nunca falla, así una
      // etiqueta no sale en blanco por una incompatibilidad de longitud/checksum.
      try {
        return new Handlebars.SafeString(tryRender('code128', text));
      } catch (err: any) {
        console.error('[barcode helper] code128 fallback también falló:', err?.message || err);
        const msg = String(err?.message || err)
          .slice(0, 60)
          .replace(/[<>&]/g, '');
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><rect width="320" height="40" fill="#fee2e2" stroke="#dc2626" stroke-width="1"/><text x="160" y="25" font-family="monospace" font-size="10" fill="#991b1b" text-anchor="middle">⚠ ${msg}</text></svg>`;
        return new Handlebars.SafeString(
          `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
        );
      }
    });

    this.helpersRegistered = true;
  }

  private static async getBrowser(): Promise<Browser> {
    if (this.browser && this.browser.connected) return this.browser;
    if (this.browserPromise) return this.browserPromise;

    this.browserPromise = puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        // Ningún nombre se resuelve: un `preconnect` o un `dns-prefetch`, que no pasan por la
        // interceptación de peticiones, no pueden sacar nada por DNS.
        '--host-resolver-rules=MAP * ~NOTFOUND',
      ],
    });
    this.browser = await this.browserPromise;
    this.browserPromise = null;
    return this.browser;
  }

  private static compile(html: string): CompiledTemplate {
    const hash = crypto.createHash('sha1').update(html).digest('hex');
    let compiled = this.templateCache.get(hash);
    if (!compiled) {
      compiled = Handlebars.compile(html, { noEscape: false });
      this.templateCache.set(hash, compiled);
      if (this.templateCache.size > 50) {
        const firstKey = this.templateCache.keys().next().value;
        if (firstKey) this.templateCache.delete(firstKey);
      }
    }
    return compiled;
  }

  public static invalidateCache() {
    this.templateCache.clear();
  }

  private static buildFooterTemplate(alignment: string, neutral = false): string {
    const align =
      alignment === 'left' ? 'flex-start' : alignment === 'right' ? 'flex-end' : 'center';
    return `<div style="font-size:8pt; color:${neutral ? '#000' : '#94a3b8'}; width:100%; padding:0 15mm; display:flex; justify-content:${align}; font-family:-apple-system,sans-serif;">
      <span><span class="pageNumber"></span> / <span class="totalPages"></span></span>
    </div>`;
  }

  /**
   * Construye el footer HTML que Puppeteer pinta en CADA página: QR + Code-128
   * + línea meta con docCode · hash · timestamp · página X/Y. Los códigos se
   * generan aquí como data URIs porque Puppeteer no ejecuta Handlebars en los
   * templates de header/footer.
   */
  private static buildDocumentFooterTemplate(
    meta: NonNullable<RenderOptions['pageFooter']>,
  ): string {
    // QR SVG data URI (mismo algoritmo que el helper Handlebars `qrCode`)
    let qrDataUri = '';
    try {
      const text = meta.qrPayload || meta.docCode;
      if (text) {
        const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
        const size = qr.modules.size;
        let path = '';
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            if (qr.modules.get(x, y)) path += `M${x},${y}h1v1h-1z`;
          }
        }
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="${path}"/></svg>`;
        qrDataUri = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
      }
    } catch {
      /* noop */
    }

    // Code-128 data URI
    let bcDataUri = '';
    try {
      if (meta.docCode) {
        const svg = bwipjs.toSVG({
          bcid: 'code128',
          text: meta.docCode,
          scale: 2,
          height: 8,
          includetext: false,
        });
        bcDataUri = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
      }
    } catch {
      /* noop */
    }

    const metaParts: string[] = [];
    metaParts.push(meta.docCode);
    if (meta.docHash) metaParts.push(`Hash&nbsp;${meta.docHash}`);
    if (meta.generatedAt) metaParts.push(meta.generatedAt);
    if (meta.extraText) metaParts.push(meta.extraText);

    const metaLine = metaParts.join(' · ');

    const qrImg = qrDataUri
      ? `<img src="${qrDataUri}" style="width:26px;height:26px;display:block;flex-shrink:0;" />`
      : '';
    const bcImg = bcDataUri
      ? `<img src="${bcDataUri}" style="height:22px;width:auto;max-width:140px;display:block;flex-shrink:0;" />`
      : '';

    return `<div style="width:100%; padding:0 10mm 4mm 10mm; font-family:'JetBrains Mono','SFMono-Regular',Menlo,monospace; font-size:7pt; color:#64748B; letter-spacing:0.3px; box-sizing:border-box;">
  <div style="display:flex; align-items:center; gap:10px; border-top:1px solid #E2E8F0; padding-top:4mm;">
    ${qrImg}
    ${bcImg}
    <span style="flex:1; text-align:right; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; text-transform:uppercase;">
      ${metaLine} · ${escapeHtml(pdfLabel(meta.locale, 'page'))}&nbsp;<span class="pageNumber"></span>/<span class="totalPages"></span>
    </span>
  </div>
</div>`;
  }

  /**
   * Escribe el HTML en la página sin JavaScript y sin red: solo carga lo que lleva dentro como
   * `data:`. Una plantilla (de un administrador, de la IA o de un plugin) no puede ejecutar nada
   * en el servidor ni sacar datos ni llegar a direcciones internas. Lo que tenga que salir en el
   * PDF (logo, firma, QR, fuentes) se incrusta antes. Devuelve lo que se ha cortado.
   */
  public static async loadSandboxed(page: Page, html: string): Promise<string[]> {
    const blocked: string[] = [];
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      if (request.isInterceptResolutionHandled()) return;
      const url = request.url();
      if (ALLOWED_REQUEST.test(url)) {
        request.continue().catch(() => undefined);
        return;
      }
      blocked.push(url);
      request.abort('blockedbyclient').catch(() => undefined);
    });
    // Las fuentes de marca que nombra van dentro, como `data:` (no hay red para pedirlas).
    await page.setContent(withEmbeddedFonts(html), { waitUntil: 'load' });
    // Sin red, un <img> de fuera (una plantilla guardada con una URL) pintaría el icono de imagen
    // rota: se quita su src y se oculta, y un <source> de fuera se quita, antes de imprimir. En
    // cada frame (un iframe con srcdoc o data: pinta su propio HTML). `evaluate` corre desde
    // DevTools aunque la página no tenga JavaScript.
    for (const frame of page.frames()) {
      const stripped = await frame.evaluate(stripExternalImages).catch(() => [] as string[]);
      for (const url of stripped) if (!blocked.includes(url)) blocked.push(url);
    }
    // La lista sigue viva: lo que se pida después (al imprimir) también se anota.
    return blocked;
  }

  /**
   * Resuelve un trozo de plantilla con los mismos helpers que el PDF, sin generarlo. Lo usa
   * el diseñador para enseñar en pantalla lo mismo que saldrá impreso.
   */
  public static renderHtml(templateHtml: string, data: unknown): string {
    this.registerHelpers();
    return Handlebars.compile(templateHtml, { noEscape: false })(data);
  }

  /**
   * Renderiza el HTML+Handlebars con los datos del documento y devuelve el Buffer del PDF.
   */
  public static async render(
    templateHtml: string,
    data: DocumentPdfPayload,
    options: RenderOptions = {},
  ): Promise<Buffer> {
    this.registerHelpers();
    const compiled = this.compile(templateHtml);
    const renderedHtml = compiled(data);

    const browser = await this.getBrowser();
    const page = await browser.newPage();
    // Lo cortado hasta cerrar la página: también lo que se pide al imprimir (`@media print`).
    let blocked: string[] = [];
    try {
      // Sin red no hay nada que esperar: con `load` ya están las imágenes `data:`.
      blocked = await this.loadSandboxed(page, renderedHtml);

      const margin = options.margins ? MARGIN_MM[options.margins] : MARGIN_MM.normal;
      // Si hay pageFooter con códigos, ampliamos el margen inferior para dejar
      // hueco sin recortar el contenido. 28mm cubre QR 26px + línea meta cómoda.
      const hasDocFooter = !!options.pageFooter;
      const marginFinal = hasDocFooter ? { ...margin, bottom: '28mm' } : margin;

      const displayHeaderFooter = hasDocFooter || !!options.showPageNumbers;

      let footerTemplate: string | undefined;
      if (hasDocFooter && options.pageFooter) {
        footerTemplate = this.buildDocumentFooterTemplate(options.pageFooter);
      } else if (options.showPageNumbers) {
        footerTemplate = this.buildFooterTemplate(
          options.footerAlignment || 'center',
          options.neutral,
        );
      }

      const buffer = await page.pdf({
        format: (options.pageSize || 'A4') as PaperFormat,
        landscape: options.orientation === 'landscape',
        printBackground: true,
        margin: marginFinal,
        displayHeaderFooter,
        headerTemplate: displayHeaderFooter ? '<span></span>' : undefined,
        footerTemplate,
        preferCSSPageSize: true,
      });
      return Buffer.from(buffer);
    } finally {
      await page.close();
      if (blocked.length > 0) {
        const origins = [...new Set(blocked.map(originOf))].slice(0, 5).join(', ');
        console.warn(
          `[PdfRenderer] La plantilla pide ${blocked.length} recurso(s) de fuera (${origins}): el PDF no va a la red, solo pinta lo incrustado como data: (las imágenes de fuera se quitan).`,
        );
      }
    }
  }

  /**
   * Construye RenderOptions a partir de unas VisualOptions parseadas del meta del HTML.
   */
  public static renderOptionsFromVisual(opts: VisualOptions): RenderOptions {
    return {
      pageSize: opts.pageSize,
      orientation: opts.orientation,
      margins: opts.margins,
      showPageNumbers: opts.footer.showPageNumbers,
      footerAlignment: opts.footer.alignment,
      neutral: opts.style === 'neutral',
    };
  }

  /**
   * Atajo para construir `pageFooter` desde el payload del documento.
   * `renderDocumentPdf` lo llama para activar el pie per-page con QR+Code-128.
   */
  public static pageFooterFromPayload(payload: DocumentPdfPayload, extraText?: string) {
    return {
      docCode: payload.doc.docCode,
      docHash: payload.docHash,
      qrPayload: payload.qrPayload,
      generatedAt: payload.generatedAt,
      extraText,
      locale: payload.locale,
    };
  }

  public static async shutdown() {
    if (this.browser) {
      try {
        await this.browser.close();
      } catch {
        /* ignore */
      }
      this.browser = null;
    }
  }
}
