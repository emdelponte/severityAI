// Checks that SeverityAI installs and, after one visit, opens and measures a leaf (AI selection included) with the server gone.
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), MODEL = path.join(__dirname, '.model'), HF = 'https://huggingface.co/';
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const VERSION = require('../package.json').version;
let failed = 0; const check = (n, ok, got) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${n}${got === undefined ? '' : `  (${got})`}`); if (!ok) failed++; };
function modelFile(url) {                              // downloaded once with curl, then reused
  const f = path.join(MODEL, url.slice(HF.length).split('?')[0].replace(/\//g, '_'));
  if (!fs.existsSync(f)) { fs.mkdirSync(MODEL, { recursive: true }); execFileSync('curl', ['-sfL', '--retry', '6', '--retry-all-errors', '-o', f, url]); }
  return fs.readFileSync(f);
}
(async () => {
  let title = null, stall = false, slow = 0, version = VERSION; const served = [];  // title: a newer version; stall: a network that never answers
  const srv = http.createServer(async (q, a) => {
    if (stall) return;
    if (slow) await new Promise((ok) => setTimeout(ok, slow));
    const u = q.url.split('?')[0], f = path.join(ROOT, u === '/' ? 'index.html' : u); served.push(u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { a.writeHead(404); return a.end(); }
    let b = fs.readFileSync(f); if (f.endsWith('index.html')) b = Buffer.from(b.toString().replace('<title>SeverityAI', '<title>' + (title || 'SeverityAI')).replace(/(<meta name="version" content=")[^"]+/, '$1' + version).replace('T.env.allowLocalModels = false;', `$& T.env.remoteHost = '${hfUrl}';`));
    const h = { 'Content-Type': TYPE[path.extname(f)] || 'text/plain', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' };   // as in _headers
    if (u.startsWith('/vendor/')) h['Cache-Control'] = 'public, max-age=31536000, immutable';
    a.writeHead(200, h); a.end(b);
  });
  // stands in for huggingface.co, from another origin (Playwright's own interception would switch the browser cache off)
  const hf = http.createServer((q, a) => {
    const h = { 'Access-Control-Allow-Origin': '*' };
    try { const b = modelFile(HF + q.url.slice(1)); a.writeHead(200, { ...h, 'Content-Length': b.length }); a.end(b); } catch (e) { a.writeHead(404, h); a.end(); }
  });
  await new Promise((ok) => hf.listen(0, '127.0.0.1', ok)); const hfUrl = `http://127.0.0.1:${hf.address().port}/`;
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${srv.address().port}/`, b = await chromium.launch(), ctx = await b.newContext(devices['Pixel 7']), out = new Set(), errs = [];
  ctx.on('request', (r) => { const u = new URL(r.url()); if (/^http/.test(u.protocol) && u.origin + '/' !== url) out.add(u.origin + '/'); });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(String(e))); if (process.env.LOG) p.on('console', (c) => console.log('  page:', c.text().slice(0, 300)));
  await p.goto(url); await p.waitForFunction(() => document.querySelector('#splashStatus').textContent === 'Ready to use offline', null, { timeout: 30000 }).catch(async (e) => { console.log('  stuck at:', await p.textContent('#splashStatus')); throw e; });
  check('says it is ready for offline use', true); check('only the model comes from another site', [...out].join() === hfUrl, [...out].join(' '));
  const times = served.filter((u) => u.endsWith('.wasm')).length; check('downloads the 21 MB AI library once', times === 1, times);
  const cdp = await ctx.newCDPSession(p), e = await cdp.send('Page.getInstallabilityErrors'), m = await cdp.send('Page.getAppManifest');
  check('can be installed', !e.installabilityErrors.filter((x) => x.errorId !== 'in-incognito').length && !m.errors.length, JSON.stringify([e.installabilityErrors, m.errors]));
  title = 'New'; await p.reload(); check('a new version arrives when there is a connection', await p.title() === 'New');
  const shown = () => p.locator('#newVersion').isVisible(), foot = () => p.textContent('#version'), back = () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  check('shows the version of package.json', await foot() === 'Version ' + VERSION, await foot());
  await p.waitForTimeout(1000); check('offers no update when there is none', !await shown());
  version = '8.0.0'; await p.clock.install(); await p.clock.fastForward(70000); await back();
  await p.waitForSelector('#newVersion:not([hidden])', { timeout: 5000 }).catch(() => { }); check('an app left open offers the new version', await shown(), await p.textContent('#newVersion span'));
  if (process.env.SHOT) { await p.click('#enter'); await p.clock.fastForward(1000); await p.screenshot({ path: process.env.SHOT.replace('.png', '-new.png') }); }
  await p.click('#renew'); await p.waitForFunction(() => document.querySelector('#version')?.textContent === 'Version 8.0.0', null, { timeout: 10000 }).catch(() => { }); check('and Update opens it', await foot() === 'Version 8.0.0' && !await shown(), await foot());
  await p.waitForTimeout(500); version = '9.0.0'; slow = 4500; await p.goto(url, { waitUntil: 'domcontentloaded' }); const first = await foot();
  await p.waitForSelector('#newVersion:not([hidden])', { timeout: 15000 }).catch(() => { }); check('with a weak signal opens the stored version, then offers the new one', first === 'Version 8.0.0' && await shown(), first);
  slow = 0; await p.reload();
  await p.waitForTimeout(500); stall = true; let t = Date.now(); await p.reload({ waitUntil: 'domcontentloaded' }); t = Date.now() - t;
  check('opens from the device when the signal is too weak', await p.title() === 'New' && t < 6000, t + ' ms');
  for (const s of [srv, hf]) { s.closeAllConnections(); s.close(); } await p.close();
  const q = await ctx.newPage(); q.on('pageerror', (x) => errs.push(String(x)));
  await q.goto(url); check('opens with no network', await q.title() === 'New');
  check('still allowed to use several processor threads', await q.evaluate(() => crossOriginIsolated));
  check('with its own lettering', await q.evaluate(async () => { await document.fonts.load('16px Inter'); await document.fonts.load('700 24px "Space Grotesk"'); return [...document.fonts].every((f) => f.status === 'loaded'); }));
  await q.click('#enter'); await q.waitForTimeout(500); await q.click('#tour summary'); await q.waitForSelector('#anim', { timeout: 5000 }).catch(() => { }); check('with the animated tutorial', await q.isVisible('#anim')); await q.click('#demo');
  await q.waitForFunction(() => severity2.ai.emb, null, { timeout: 30000 });
  const box = await q.locator('#vp').boundingBox(); await q.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await q.waitForFunction(() => severity2.ai.mask, null, { timeout: 60000 }).catch(() => { });
  const share = await q.evaluate(() => severity2.ai.mask ? severity2.ai.mask.reduce((a, v) => a + v, 0) / severity2.N : 0);
  check('selects the leaf with the AI and no network', share > 0.05 && share < 0.95, Math.round(share * 100) + '% of the photo');
  check('no script errors', !errs.length, errs.join('; '));
  if (process.env.SHOT) { await q.screenshot({ path: process.env.SHOT }); }
  await b.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
})();
