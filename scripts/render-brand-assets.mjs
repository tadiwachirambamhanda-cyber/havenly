// Renders the app icon, Android adaptive icon, favicon and splash PNGs from the logo geometry
// (design/brand/logo-mark.svg and the wordmark in Schibsted Grotesk ExtraBold).
//
// No SVG library is installed, so this draws each image on a <canvas> in a headless Chromium
// (the browser Playwright keeps in ~/Library/Caches/ms-playwright, or CHROME_PATH) and reads the
// pixels back. Nothing is downloaded.
//
//   node scripts/render-brand-assets.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const BERRY = '#C8234F';
const CREAM = '#FBF5EA';
const INK = '#1C1418';
const DARK_DOT = '#FF6B8E';
const MARK = 'M140 92V360M140 246L224 166L308 246V360'; // viewBox 100 52 248 348, stroke 62

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  if (!existsSync(cache)) return null;
  for (const dir of readdirSync(cache).filter((d) => d.startsWith('chromium')).sort().reverse()) {
    for (const sub of readdirSync(join(cache, dir))) {
      for (const bin of ['chrome-headless-shell', 'Chromium.app/Contents/MacOS/Chromium']) {
        const p = join(cache, dir, sub, bin);
        if (existsSync(p)) return p;
      }
    }
  }
  return null;
}

const fontUrl = pathToFileURL(join(root, 'node_modules/@expo-google-fonts/schibsted-grotesk/800ExtraBold/SchibstedGrotesk_800ExtraBold.ttf')).href;

// Each job: file name, width, height, and a draw function body (runs in the page).
const jobs = [
  // App icon: the mark fills the square (the phone rounds the corners).
  { file: 'icon.png', w: 1024, h: 1024, draw: `bg(BERRY, 0); mark(CREAM, 0.62);` },
  // Android foreground: transparent, mark at half height so it sits inside the 66 % safe circle.
  { file: 'adaptive-icon.png', w: 1024, h: 1024, draw: `mark(CREAM, 0.5);` },
  // Favicon: rounded square.
  { file: 'favicon.png', w: 256, h: 256, draw: `bg(BERRY, 0.22); mark(CREAM, 0.62);` },
  { file: 'splash.png', w: 969, h: 241, draw: `word(INK, BERRY);` },
  { file: 'splash-dark.png', w: 969, h: 241, draw: `word(CREAM, DARK_DOT);` },
];

const page = `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:SG;src:url('${fontUrl}');font-weight:800}</style>
<body><pre id="out"></pre><script>
const BERRY='${BERRY}', CREAM='${CREAM}', INK='${INK}', DARK_DOT='${DARK_DOT}';
const jobs = ${JSON.stringify(jobs.map(({ file, w, h }) => ({ file, w, h })))};
const draws = [${jobs.map((j) => `(ctx, W, H, bg, mark, word) => { ${j.draw} }`).join(',')}];
(async () => {
  await document.fonts.load('800 100px SG');
  const out = {};
  jobs.forEach((job, i) => {
    const c = document.createElement('canvas'); c.width = job.w; c.height = job.h;
    const ctx = c.getContext('2d'); const W = job.w, H = job.h;
    const bg = (color, radius) => { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(0, 0, W, H, radius * W); ctx.fill(); };
    const mark = (color, heightShare) => {
      const s = (H * heightShare) / 348; // mark height in the 348-unit box
      ctx.save();
      ctx.translate((W - 248 * s) / 2 - 100 * s, (H - 348 * s) / 2 - 52 * s);
      ctx.scale(s, s);
      ctx.strokeStyle = color; ctx.lineWidth = 62; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke(new Path2D('${MARK}'));
      ctx.restore();
    };
    const word = (ink, dot) => {
      // Draw "havenly." large on a scratch canvas (letter-spacing -0.03em like Wordmark), find the
      // inked pixels, then scale that box to fit this canvas with a small margin.
      const S = 400; const sc = document.createElement('canvas'); sc.width = S * 6; sc.height = S * 2;
      const s = sc.getContext('2d');
      s.font = '800 ' + S + 'px SG'; s.letterSpacing = (-0.03 * S) + 'px'; s.textBaseline = 'alphabetic';
      const bx = S * 0.5, by = S * 1.3;
      s.fillStyle = ink; s.fillText('havenly', bx, by);
      s.fillStyle = dot; s.fillText('.', bx + s.measureText('havenly').width, by);
      const px = s.getImageData(0, 0, sc.width, sc.height).data;
      let x0 = sc.width, y0 = sc.height, x1 = 0, y1 = 0;
      for (let yy = 0; yy < sc.height; yy++) for (let xx = 0; xx < sc.width; xx++) {
        if (px[(yy * sc.width + xx) * 4 + 3] > 0) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, pad = 8;
      const k = Math.min((W - 2 * pad) / bw, (H - 2 * pad) / bh);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sc, x0, y0, bw, bh, (W - bw * k) / 2, (H - bh * k) / 2, bw * k, bh * k);
    };
    draws[i](ctx, W, H, bg, mark, word);
    out[job.file] = c.toDataURL('image/png');
  });
  document.getElementById('out').textContent = JSON.stringify(out);
})();
</script>`;

const chrome = findChrome();
if (!chrome) {
  console.error('No Chromium found. Set CHROME_PATH to a Chrome or Chromium binary.');
  process.exit(1);
}
const dir = mkdtempSync(join(tmpdir(), 'havenly-brand-'));
const html = join(dir, 'render.html');
writeFileSync(html, page);
const dom = execFileSync(chrome, [
  '--headless', '--disable-gpu', '--allow-file-access-from-files', '--virtual-time-budget=10000', '--dump-dom', pathToFileURL(html).href,
], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
const match = dom.match(/<pre id="out">(\{.*?\})<\/pre>/s);
if (!match) {
  console.error('The page did not finish drawing.');
  process.exit(1);
}
const images = JSON.parse(match[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
const { PNG } = await import('pngjs'); // already in node_modules (an Expo dependency)
for (const [file, dataUrl] of Object.entries(images)) {
  let bytes = Buffer.from(dataUrl.split(',')[1], 'base64');
  // The iOS app icon must have no alpha channel.
  if (file === 'icon.png') bytes = PNG.sync.write(PNG.sync.read(bytes), { colorType: 2 });
  writeFileSync(join(root, 'assets', file), bytes);
  console.log('wrote assets/' + file);
}
