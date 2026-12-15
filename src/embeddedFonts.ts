import fs from 'fs';
import path from 'path';

/**
 * Fuentes de la guía de marca (Space Grotesk, DM Sans, JetBrains Mono, licencia SIL OFL 1.1, en
 * `fonts/` con su licencia). El renderizador no va a la red, así que se incrustan como `data:`
 * en cada página que las nombra. Latín y latín extendido, variables de 400 a 700.
 */
const LATIN =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
const LATIN_EXT =
  'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF';

const FAMILIES: Array<{ family: string; file: string }> = [
  { family: 'DM Sans', file: 'dmsans' },
  { family: 'Space Grotesk', file: 'spacegrotesk' },
  { family: 'JetBrains Mono', file: 'jetbrainsmono' },
];

/** Carpeta `fonts/` del paquete: al lado de `dist/` (y de `src/` en desarrollo). */
const FONTS_DIR = path.join(__dirname, '..', 'fonts');

const cssByFamily = new Map<string, string>();

function faceCss(family: string, file: string): string {
  const cached = cssByFamily.get(family);
  if (cached !== undefined) return cached;
  let css = '';
  for (const [subset, range] of [
    ['latin-ext', LATIN_EXT],
    ['latin', LATIN],
  ] as const) {
    try {
      const data = fs.readFileSync(path.join(FONTS_DIR, `${file}-${subset}.woff2`));
      css +=
        `@font-face{font-family:'${family}';font-style:normal;font-weight:400 700;font-display:block;` +
        `src:url(data:font/woff2;base64,${data.toString('base64')}) format('woff2');unicode-range:${range};}`;
    } catch {
      // Sin el fichero sale la fuente de respaldo de la pila, como en 0.5.0.
    }
  }
  cssByFamily.set(family, css);
  return css;
}

/** Las reglas `@font-face` de las fuentes de marca que nombra el HTML (nada si no nombra ninguna). */
export function embeddedFontCss(html: string): string {
  let css = '';
  for (const { family, file } of FAMILIES) {
    if (html.includes(family)) css += faceCss(family, file);
  }
  return css;
}

/**
 * El HTML con las fuentes que usa incrustadas al principio del `<head>` (o del documento), para
 * que una regla de la plantilla con el mismo nombre siga mandando.
 */
export function withEmbeddedFonts(html: string): string {
  const css = embeddedFontCss(html);
  if (!css) return html;
  const style = `<style data-embedded-fonts>${css}</style>`;
  const head = /<head\b[^>]*>/i.exec(html);
  if (head) {
    const at = head.index + head[0].length;
    return html.slice(0, at) + style + html.slice(at);
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  if (doctype) {
    const at = doctype[0].length;
    return html.slice(0, at) + style + html.slice(at);
  }
  return style + html;
}
