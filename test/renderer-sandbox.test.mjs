// El renderizador no ejecuta JavaScript ni va a la red: una plantilla solo pinta lo que trae
// dentro (`data:`). Pruebas contra `dist/` (`npm test` compila antes), con un servidor local
// que cuenta lo que le llega.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PdfRenderer } = require('../dist/index.js');

/** PNG de 1×1 rojo. */
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

let server;
let base;
const hits = [];
let connections = 0;

before(async () => {
  server = http.createServer((req, res) => {
    hits.push(req.url);
    if (req.url.startsWith('/img')) {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(Buffer.from(PNG.split(',')[1], 'base64'));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('');
  });
  server.on('connection', () => connections++);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await PdfRenderer.shutdown();
  await new Promise((resolve) => server.close(resolve));
});

/** Páginas del PDF: cada hoja es un objeto `/Type /Page`. */
const pageCount = (pdf) => (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
const hasImage = (pdf) => /\/Subtype\s*\/Image\b/.test(pdf.toString('latin1'));

test('un <script> no corre', async () => {
  // Con JavaScript, el script añade cinco hojas.
  const html = `<!doctype html><html><body><p>Hoja</p><script>
    for (let i = 0; i < 5; i++) {
      const d = document.createElement('div');
      d.style.pageBreakBefore = 'always';
      d.textContent = 'Hoja ' + i;
      document.body.appendChild(d);
    }
  </script></body></html>`;
  const pdf = await PdfRenderer.render(html, {});
  assert.equal(pageCount(pdf), 1);
});

test('ninguna petición a http:// llega, de ningún tipo', async () => {
  hits.length = 0;
  connections = 0;
  const html = `<!doctype html><html><head>
    <link rel="preconnect" href="${base}">
    <link rel="dns-prefetch" href="${base}">
    <link rel="stylesheet" href="${base}/css">
    <link rel="prefetch" href="${base}/prefetch">
    <style>
      @import url('${base}/import');
      @font-face { font-family: Fuera; src: url('${base}/font.woff2'); }
      body { font-family: Fuera; }
      .bg { width: 10px; height: 10px; background: url('${base}/bg'); }
    </style>
  </head><body>
    <img src="${base}/img.png">
    <img srcset="${base}/img-srcset.png 1x">
    <picture><source srcset="${base}/img-source.png"><img src="${base}/img-picture.png"></picture>
    <div class="bg"></div>
    <iframe src="${base}/iframe"></iframe>
    <object data="${base}/object"></object>
    <embed src="${base}/embed">
    <svg><image href="${base}/img-svg.png" width="10" height="10"/></svg>
    <video poster="${base}/poster.png"></video>
    <script>fetch('${base}/js')</script>
  </body></html>`;
  await PdfRenderer.render(html, {});
  // Un momento por si algo se queda en camino.
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(hits, []);
  // Tampoco se abre conexión (preconnect, dns-prefetch).
  assert.equal(connections, 0);
});

test('una redirección por <meta refresh> no sale', async () => {
  hits.length = 0;
  const html = `<!doctype html><html><head><meta http-equiv="refresh" content="0;url=${base}/refresh"></head><body>x</body></html>`;
  await PdfRenderer.render(html, {});
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(hits, []);
});

test('data: sí se pinta', async () => {
  const without = await PdfRenderer.render('<!doctype html><html><body><p>x</p></body></html>', {});
  const withImage = await PdfRenderer.render(
    `<!doctype html><html><body><p>x</p><img src="${PNG}" style="width:20px;height:20px"></body></html>`,
    {},
  );
  assert.equal(hasImage(without), false);
  assert.equal(hasImage(withImage), true);
});

test('una imagen de http:// no se pinta, y el log dice de dónde, sin la ruta', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  // Sin alt ni tamaño, Chrome no pinta el icono de imagen rota, que también es una imagen.
  const pdf = await PdfRenderer.render(
    `<!doctype html><html><body><p>x</p><img alt="" src="${base}/img.png?dato=secreto"></body></html>`,
    {},
  );
  assert.equal(hasImage(pdf), false);
  assert.equal(warned.mock.callCount(), 1);
  const message = String(warned.mock.calls[0].arguments[0]);
  assert.match(message, new RegExp(base.replace(/[.]/g, '\\.')));
  assert.doesNotMatch(message, /secreto|img\.png/);
});

test('un fichero local tampoco (file://)', async () => {
  // Chrome ya lo niega desde about:blank, antes de la interceptación; la prueba lo vigila.
  const pdf = await PdfRenderer.render(
    `<!doctype html><html><body><img alt="" src="file:///C:/Windows/win.ini"><img alt="" src="file:///etc/hostname"></body></html>`,
    {},
  );
  assert.equal(hasImage(pdf), false);
});

test('las plantillas de fábrica siguen saliendo, con el logo incrustado', async () => {
  const {
    buildVisualTemplate,
    NEUTRAL_VISUAL_OPTIONS,
    DEFAULT_VISUAL_OPTIONS,
  } = require('../dist/index.js');
  const payload = {
    doc: { docCode: 'FAC-1', total: 10, taxBreakdown: [] },
    partner: { name: 'Cliente' },
    company: { name: 'Empresa', logoUrl: PNG },
    lines: [],
    fiscal: { qr: { payload: 'QR-1' }, texts: ['Texto'] },
  };
  const neutral = await PdfRenderer.render(
    buildVisualTemplate('SINV', NEUTRAL_VISUAL_OPTIONS),
    payload,
  );
  assert.equal(pageCount(neutral), 1);
  assert.equal(hasImage(neutral), true);
  // El otro estilo pide sus fuentes a Google: se cortan y sale igual, con las de respaldo.
  const brand = await PdfRenderer.render(
    buildVisualTemplate('SINV', DEFAULT_VISUAL_OPTIONS),
    payload,
  );
  assert.equal(pageCount(brand), 1);
});

test('el logo propio de la plantilla solo entra incrustado: una URL no deja una imagen rota', () => {
  const {
    buildVisualTemplate,
    NEUTRAL_VISUAL_OPTIONS,
    DEFAULT_VISUAL_OPTIONS,
  } = require('../dist/index.js');
  for (const base of [NEUTRAL_VISUAL_OPTIONS, DEFAULT_VISUAL_OPTIONS]) {
    const withUrl = buildVisualTemplate('SINV', {
      ...base,
      logoUrl: 'https://cdn.example.com/logo.png',
    });
    // La opción se conserva en el meta (para editarla), pero no llega a un <img>.
    assert.doesNotMatch(withUrl, /<img[^>]*cdn\.example\.com/);
    const withData = buildVisualTemplate('SINV', { ...base, logoUrl: PNG });
    assert.ok(withData.includes(`<img src="${PNG}"`));
  }
});

test('una plantilla guardada con <img src="http…"> no deja el icono de imagen rota', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  // Con tamaño y alt, Chrome pinta el icono roto (que es una imagen en el PDF).
  const pdf = await PdfRenderer.render(
    `<!doctype html><html><body><p>x</p>
      <img alt="Logo" src="${base}/img.png?dato=secreto" style="width:40px;height:40px">
      <picture><source srcset="${base}/source.png"><img alt="Otro" src="${base}/pic.png" style="width:40px;height:40px"></picture>
      <img alt="Rel" src="logo.png" style="width:40px;height:40px">
    </body></html>`,
    {},
  );
  assert.equal(hasImage(pdf), false);
  const logged = warned.mock.calls.map((c) => String(c.arguments[0])).join('\n');
  assert.match(logged, new RegExp(base.replace(/[.]/g, '\\.')));
  assert.doesNotMatch(logged, /secreto|img\.png|source\.png/);
});

test('las imágenes incrustadas siguen ahí, también junto a una de fuera', async () => {
  const pdf = await PdfRenderer.render(
    `<!doctype html><html><body>
      <img alt="Fuera" src="${base}/img.png" style="width:40px;height:40px">
      <img alt="Dentro" src="${PNG}" style="width:40px;height:40px">
    </body></html>`,
    {},
  );
  assert.equal(hasImage(pdf), true);
});

test('un srcset de imágenes incrustadas se queda: la coma del data: no parte la URL', async () => {
  const pdf = await PdfRenderer.render(
    `<!doctype html><html><body>
      <img alt="" srcset="${PNG} 1x, ${PNG} 2x" style="width:40px;height:40px">
    </body></html>`,
    {},
  );
  assert.equal(hasImage(pdf), true);
});

test('lo que se pide durante la impresión también se corta y se cuenta', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  hits.length = 0;
  // Un fondo que solo se aplica al imprimir: se pide dentro de page.pdf.
  await PdfRenderer.render(
    `<!doctype html><html><head><style>
      @media print { .fondo { background-image: url('${base}/solo-al-imprimir.png'); } }
      .fondo { width: 40px; height: 40px; }
    </style></head><body><div class="fondo"></div></body></html>`,
    {},
  );
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(hits, []);
  const logged = warned.mock.calls.map((c) => String(c.arguments[0])).join('\n');
  assert.match(logged, new RegExp(base.replace(/[.]/g, '\\.')));
});

test('las imágenes de fuera se quitan también dentro de un iframe y en <input type=image>', async () => {
  const inner = `<img alt="Dentro" src="${base}/frame.png" style="width:40px;height:40px">`;
  const pdf = await PdfRenderer.render(
    `<!doctype html><html><body>
      <iframe srcdoc="${inner.replace(/"/g, '&quot;')}" style="width:200px;height:100px;border:0"></iframe>
      <input type="image" alt="Enviar" src="${base}/boton.png" style="width:40px;height:40px">
    </body></html>`,
    {},
  );
  assert.equal(hasImage(pdf), false);
});

/** Nombres de las fuentes que lleva el PDF (`/FontName /XXXXXX+Nombre`). */
const fontNames = (pdf) =>
  [...pdf.toString('latin1').matchAll(/\/FontName\s*\/(?:[A-Z]{6}\+)?([^\s/<>\[\]()]+)/g)].map((m) => m[1]);

test('las fuentes de marca van incrustadas sin red', async () => {
  const before = hits.length;
  const html = `<!doctype html><html><head><style>
    h1 { font-family: 'Space Grotesk', sans-serif; }
    p { font-family: 'DM Sans', sans-serif; }
    code { font-family: 'JetBrains Mono', monospace; }
  </style></head><body><h1>Factura Ñandú</h1><p>Cliente áéíóú</p><code>F-2026/001</code></body></html>`;
  const names = fontNames(await PdfRenderer.render(html, {}));
  assert.ok(names.some((n) => /Space-?Grotesk/i.test(n)), `sin Space Grotesk: ${names}`);
  assert.ok(names.some((n) => /DM-?Sans/i.test(n)), `sin DM Sans: ${names}`);
  assert.ok(names.some((n) => /JetBrains-?Mono/i.test(n)), `sin JetBrains Mono: ${names}`);
  assert.equal(hits.length, before);
});

test('una página que no las nombra no las lleva', async () => {
  const names = fontNames(await PdfRenderer.render('<!doctype html><html><body><p>x</p></body></html>', {}));
  assert.ok(!names.some((n) => /Space-?Grotesk|DM-?Sans|JetBrains-?Mono/i.test(n)), `${names}`);
});
