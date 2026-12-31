// Keeps the app's own files so it opens without a connection. With one, the file on the server always wins, so your changes show
// up at once. To take this away, delete the line that asks for app/base/offline.js in index.html.
const KEEP = 'scan-papers', HERE = new URL('./', self.location).href, WAIT = 4000;
const FILES = [
  './',
  'app/base/base.css',
  'app/base/idioma.js',
  'app/base/offline.js',
  'app/base/selector.css',
  'app/convertir/core/fail.js',
  'app/convertir/engines/heic.js',
  'app/firmar/core/fail.js',
  'app/firmar/core/form.js',
  'app/firmar/core/geometry.js',
  'app/firmar/core/library.js',
  'app/firmar/core/scan.js',
  'app/firmar/core/sign.js',
  'app/firmar/core/spots.js',
  'app/firmar/core/states.js',
  'app/firmar/core/text.js',
  'app/firmar/ui/pdf.js',
  'app/fonts/Geist-Variable.woff2',
  'app/papeles/core/build.js',
  'app/papeles/core/pages.js',
  'app/papeles/motor.js',
  'app/papeles/papeles.css',
  'app/papeles/papeles.js',
  'app/papeles/textos.json',
  'app/papeles/ui/camera.js',
  'app/papeles/ui/desk.js',
  'app/papeles/ui/drag.js',
  'app/papeles/ui/store.js',
  'app/papeles/worker.js',
  'app/taller/core/clean.js',
  'app/taller/core/find.js',
  'app/taller/core/page.js',
  'app/taller/taller.css',
  'app/taller/ui/corners.js',
  'app/taller/ui/dom.js',
  'app/taller/ui/icons.js',
  'app/taller/ui/keep.js',
  'app/taller/ui/photo.js',
  'app/taller/ui/place.js',
  'app/taller/ui/texts.js',
  'app/taller/vendor/fflate.js',
  'app/taller/vendor/pdf-lib.js',
  'app/taller/vendor/pdfjs/iccs/CGATS001Compat-v2-micro.icc',
  'app/taller/vendor/pdfjs/pdf.mjs',
  'app/taller/vendor/pdfjs/pdf.worker.mjs',
  'app/taller/vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf',
  'app/taller/vendor/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf',
  'app/taller/vendor/pdfjs/standard_fonts/LiberationSans-Italic.ttf',
  'app/taller/vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf',
  'app/taller/vendor/pdfjs/wasm/jbig2.wasm',
  'app/taller/vendor/pdfjs/wasm/jbig2_nowasm_fallback.js',
  'app/taller/vendor/pdfjs/wasm/openjpeg.wasm',
  'app/taller/vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js',
  'app/taller/vendor/pdfjs/wasm/qcms_bg.wasm',
  'app/taller/vendor/pdfjs/wasm/quickjs-eval.js',
  'app/taller/vendor/pdfjs/wasm/quickjs-eval.wasm',
];

self.addEventListener('install', (e) => e.waitUntil(caches.open(KEEP).then((box) => Promise.allSettled(FILES.map((f) => box.add(f)))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(HERE) || /\.bin$/.test(e.request.url)) return; // the .bin pieces of a model are kept by the page itself
  e.respondWith(answer(e.request, (work) => e.waitUntil(work)));
});
async function answer(request, later) {
  const box = await caches.open(KEEP), kept = await box.match(request, { ignoreSearch: true });
  const fresh = fetch(request).then((r) => { if (r.ok) later(box.put(request.url.split(/[?#]/)[0], r.clone())); return r; });
  if (!kept) return fresh;
  // A connection that hardly moves counts as none.
  const slow = new Promise((ok) => setTimeout(() => ok(kept), WAIT));
  return Promise.race([fresh.catch(() => kept), slow]);
}
