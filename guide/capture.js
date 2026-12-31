// Makes the screens of the animation on the first page from the real app, in Portuguese and English:
//   node guide/capture.js      (needs Playwright, and Python with Pillow to write WebP)
// Run it again when the look of the app changes, then compare the printed positions with SCENES in index.html.
// For each scene it saves the screen without the photo (one per language) and the marking over the photo (the same in both).
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-')), MODEL = path.join(ROOT, 'test/.model');
const TOP = 60, TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };
const THRESHOLDS = [31, 29, 27, 25, 24];                  // the slider moves from the automatic threshold to a good one
(async () => {
  const srv = http.createServer((q, a) => {
    const f = path.join(ROOT, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { a.writeHead(404); return a.end(); }
    a.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' }); a.end(fs.readFileSync(f));
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const jpg = Buffer.from(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/SAMPLE_JPG = 'data:image\/jpeg;base64,([^']+)/)[1], 'base64');   // the example photo
  const b = await chromium.launch(), marks = new Set();
  for (const [lang, locale] of [['pt', 'pt-BR'], ['en', 'en-US']]) {
    const ctx = await b.newContext({ ...devices['Pixel 7'], viewport: { width: 360, height: 600 }, deviceScaleFactor: 2, locale, serviceWorkers: 'block' });
    await ctx.route(/huggingface\.co/, (r) => {             // the copy of the model that npm test keeps
      const f = path.join(MODEL, new URL(r.request().url()).pathname.slice(1).replace(/\//g, '_'));
      return fs.existsSync(f) ? r.fulfill({ path: f, headers: { 'Access-Control-Allow-Origin': '*' } }) : r.continue();
    });
    const p = await ctx.newPage(); await p.goto(`http://127.0.0.1:${srv.address().port}/`);
    await p.click('#enter'); await p.waitForTimeout(500);
    await p.setInputFiles('#file', { name: 'leaf.jpg', mimeType: 'image/jpeg', buffer: jpg });
    await p.waitForFunction(() => severity2.W);
    const at = async (q, fx = 0.5) => { const r = await p.locator(q).boundingBox(); return [r.x + r.width * fx, r.y + await p.evaluate(() => scrollY) - TOP + r.height / 2].map(Math.round).join(','); };
    const shot = async (n) => {
      await p.waitForTimeout(400);
      if (!marks.has(n)) { marks.add(n); fs.writeFileSync(path.join(TMP, `mark-${n}.png`), Buffer.from((await p.evaluate(() => document.querySelector('#ov').toDataURL())).split(',')[1], 'base64')); }
      await p.evaluate(() => { scrollTo(0, 0); document.querySelector('#vp').style.visibility = 'hidden'; });
      const end = await p.evaluate(() => document.querySelector('#next').getBoundingClientRect().bottom + 12);
      await p.screenshot({ path: path.join(TMP, `${lang}-${n}.png`), fullPage: true, clip: { x: 0, y: TOP, width: 360, height: Math.round(end) - TOP } });
      await p.evaluate(() => { document.querySelector('#vp').style.visibility = ''; });
      console.log(lang, n, 'height', Math.round(end) - TOP, 'severity', await p.textContent('#rSev'));
    };
    const tap = async (fx, fy) => { await p.evaluate(() => scrollTo(0, 0)); const v = await p.locator('#vp').boundingBox(); await p.mouse.click(v.x + v.width * fx, v.y + v.height * fy); await p.waitForTimeout(400); };
    const v = await p.locator('#vp').boundingBox(); console.log(lang, 'photo', v.x, v.y - TOP, v.width, v.height);
    await shot('color'); console.log(lang, 'AI button', await at('#mAI'));
    await p.click('#mAI'); await p.waitForFunction(() => severity2.ai.emb, null, { timeout: 120000 }); await shot('ai');
    await tap(0.5, 0.5); await p.waitForFunction(() => severity2.ai.mask, null, { timeout: 60000 }); await shot('leaf'); console.log(lang, 'Next', await at('#next'));
    await p.click('#next'); await shot('step2');
    await tap(0.41, 0.685); await shot('lesion');
    console.log(lang, 'first threshold', await p.inputValue('#tol'), 'slider', await at('#tol', 0), await at('#tol', 1), 'severity', await at('#rSev'));
    for (const t of THRESHOLDS) { await p.evaluate((t) => { const e = document.querySelector('#tol'); e.value = t; e.dispatchEvent(new Event('input', { bubbles: true })); }, t); await shot('t' + t); }
    await ctx.close();
  }
  await b.close(); srv.close();
  execFileSync('python3', ['-I', '-c', `
import sys, glob, os
from PIL import Image
src, out = sys.argv[1:]
for f in sorted(glob.glob(src + '/*.png')):
    im = Image.open(f); n = os.path.basename(f)[:-4]
    if n.startswith('mark-'):
        im = im.resize((468, 624), Image.LANCZOS)
        if not im.getbbox(): continue
        im.save(f'{out}/{n}.webp', quality=60, alpha_quality=80, method=6)
    else: im.convert('RGB').save(f'{out}/{n}.webp', lossless=True, method=6)
    print(n, os.path.getsize(f'{out}/{n}.webp'))
`, TMP, __dirname], { stdio: 'inherit' });
})().catch((e) => { console.error(e); process.exit(1); });
