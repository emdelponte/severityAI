// Checks the choice of language: every text shown in Portuguese is translated, the choice is remembered, and the CSV does not change.
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS;      // SHOTS=folder: save screenshots there
let failed = 0; const check = (n, ok, got) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${n}${got === undefined ? '' : `  (${got})`}`); if (!ok) failed++; };
(async () => {
  const srv = http.createServer((q, a) => {
    const f = path.join(ROOT, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { a.writeHead(404); return a.end(); }
    a.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm' }[path.extname(f)] || 'application/octet-stream' }); a.end(fs.readFileSync(f));
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${srv.address().port}/`, b = await chromium.launch(), missing = new Set(), errs = [];
  async function open(locale, device = devices['Pixel 7']) {
    const ctx = await b.newContext({ ...device, locale, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
    await ctx.route(/huggingface|jsdelivr/, (r) => r.abort());            // the AI is tested in offline.js; here it shows its failure text
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(String(e)));
    p.on('console', (c) => { if (c.text().startsWith('No Portuguese for')) missing.add(c.text()); });
    await p.goto(url); return p;
  }
  const lang = (p) => p.evaluate(() => document.documentElement.lang), enter = (p) => p.textContent('#enter');
  const shot = (p, n) => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.png') });
  const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  // measures the example by color and returns what is on the screen and in the CSV
  async function measure(p, name) {
    await p.waitForTimeout(300); await shot(p, name + '-1-entrada'); await p.click('#enter'); await p.waitForTimeout(500); await shot(p, name + '-2-guia');
    const guide = await wide(p);
    // the animated tutorial: closed until asked for, in the language of the app, the finger taps where it should, and a tap pauses it
    const closed = await p.isVisible('#ph ol') && await p.isHidden('#anim'); await p.click('#tour summary'); await p.waitForSelector('#anim'); await p.waitForTimeout(700); await shot(p, name + '-7-tutorial'); const src = await p.getAttribute('#anim img.on', 'src');
    await p.waitForFunction(() => /-ai\./.test(document.querySelector('#anim img.on').src) && document.querySelector('#finger.press'), null, { timeout: 20000 }); await p.waitForTimeout(150);
    const off = await p.evaluate(() => { const m = (e) => { const r = document.querySelector(e).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, a = m('#finger'), b = m('#anim img.photo'); return Math.hypot(a[0] - b[0], a[1] - b[1]); });
    await p.click('#anim'); const still = await p.getAttribute('#anim img.on', 'src'); await p.waitForTimeout(2500);
    check(name + ': the animated tutorial opens on request, in the right language, and pauses', closed && src.startsWith(`guide/${name === 'en' ? 'en' : 'pt'}-`) && off < 3 && await p.getAttribute('#anim img.on', 'src') === still, `${src}, finger ${off.toFixed(1)} px off`);
    await p.click('#tour summary'); await p.waitForTimeout(200); check(name + ': and closes', await p.isHidden('#anim') && await p.locator('#anim img').count() === 0);
    await p.click('#aboutLink'); await shot(p, name + '-6-sobre'); const page = await p.innerText('#about'), aboutWide = await p.evaluate(() => { const a = document.querySelector('#about'); return a.scrollWidth - a.clientWidth; });
    const [mine, other] = name === 'en' ? ['About Severity', 'Sobre o'] : ['Sobre o Severity', 'About'];
    await p.keyboard.press('Escape'); const esc = await p.isHidden('#about'); await p.click('#aboutLink'); await p.locator('#about button:visible').click();
    check(name + ': the About page opens in one language, fits and closes', page.startsWith(mine) && !page.includes(other) && /Universidade Federal de Viçosa/.test(page) && aboutWide <= 0 && esc && await p.isHidden('#about'));
    await p.click('#demo'); await p.waitForFunction(() => severity2.W); await p.click('#aiSign');
    await p.waitForFunction(() => /failed|falhou/.test(document.querySelector('#aiStatus').textContent), null, { timeout: 60000 });
    const fail = await p.textContent('#aiStatus');
    await p.click('#mColor'); await p.waitForTimeout(100);
    const tap = async (x, y) => { const r = await p.locator('#vp').boundingBox(); await p.mouse.click(r.x + r.width * x, r.y + r.height * y); await p.waitForTimeout(700); };
    await tap(.05, .05); await shot(p, name + '-3-folha'); await p.click('#next'); await tap(.5, .5);
    const under = await p.evaluate(() => { const y = document.querySelector('#vp').getBoundingClientRect().bottom; return ['outl', 'eye'].every((id) => document.getElementById(id).getBoundingClientRect().top >= y); });
    // the lesions are drawn over the photo, disappear while "original" is held and come back
    const drawn = () => p.evaluate(() => { const c = document.querySelector('#ov'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v) => v); });
    const seen = [await drawn()], r = await p.locator('#eye').boundingBox(); await p.mouse.move(r.x + 20, r.y + 20); await p.mouse.down(); seen.push(await drawn()); await p.mouse.up(); seen.push(await drawn());
    await p.click('#outl'); await shot(p, name + '-5-contorno'); await p.click('#outl');
    check(name + ': the view buttons are under the photo and work', under && seen.join() === 'true,false,true', seen.join());
    await p.click('#more summary'); await shot(p, name + '-4-lesoes'); const over = Math.max(guide, await wide(p));
    const sev = await p.textContent('#rSev'); await p.click('#next'); await p.waitForTimeout(1300); await p.click('#saved summary'); await p.click('#copy'); await p.waitForTimeout(100);
    return { fail, over, sev, row: await p.textContent('#list'), sum: await p.textContent('#savedSum'), ins: await p.textContent('#ins'), csv: await p.evaluate(() => navigator.clipboard.readText()) };
  }

  let p = await open('pt-BR'); check('a phone in Portuguese opens in Portuguese', await lang(p) === 'pt-BR' && await enter(p) === 'Entrar', await enter(p));
  const pt = await measure(p, 'pt'); await p.context().close();
  p = await open('es-ES'); check('other languages open in English', await lang(p) === 'en' && await enter(p) === 'Enter', await enter(p));
  await p.click('#langPt'); check('the button changes to Portuguese', await enter(p) === 'Entrar' && /IA/.test(await p.textContent('#splashStatus')), await p.textContent('#splashStatus'));
  await p.reload(); check('and the choice is remembered', await enter(p) === 'Entrar' && await p.getAttribute('#langPt', 'aria-pressed') === 'true');
  await p.click('#langEn'); check('and goes back to English', await enter(p) === 'Enter' && /Take a photo/.test(await p.textContent('#ph')) && /^Version/.test(await p.textContent('#version')));
  const en = await measure(p, 'en'); await p.context().close();
  check('measures the same in both', pt.sev.replace(',', '.') === en.sev && /\d,\d%/.test(pt.sev), pt.sev + ' / ' + en.sev);
  check('instructions and saved list are translated', /^Toque em uma lesão/.test(pt.ins) && pt.sum === 'Salvos (1)' && /,\d\d%/.test(pt.row) && en.sum === 'Saved (1)', pt.sum);
  check('the failure of the AI is explained in Portuguese', /^O modelo de IA falhou/.test(pt.fail));
  const noTime = (s) => s.replace(/"[\d: -]+"$/, ''); check('the CSV is the same in both', noTime(pt.csv) === noTime(en.csv), pt.csv.split('\n')[1]);
  check('nothing is wider than the phone', pt.over <= 0 && en.over <= 0, `${pt.over}, ${en.over} px`);
  p = await open('pt-BR', { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await p.waitForTimeout(300); await shot(p, 'pequeno-entrada');
  const gap = await p.evaluate(() => document.querySelector('.credit').getBoundingClientRect().top - document.querySelector('#splashStatus').getBoundingClientRect().bottom);
  check('the entry screen fits a small phone', gap >= 0, Math.round(gap) + ' px free'); await p.click('#enter'); await p.waitForTimeout(500); await shot(p, 'pequeno-guia'); check('and the guide too', await wide(p) <= 0 && await p.evaluate(() => { const h = document.querySelector('h1'); return h.scrollWidth <= h.clientWidth; })); await p.context().close();
  p = await open('pt-BR', { viewport: { width: 1280, height: 800 } }); await measure(p, 'computador'); await p.context().close();
  {                                                                    // a screen is missing: the tutorial says so
    const ctx = await b.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' }); await ctx.route(/huggingface|jsdelivr|en-t24/, (r) => r.abort());
    p = await ctx.newPage(); await p.goto(url); await p.click('#enter'); await p.click('#tour summary');
    await p.waitForSelector('#noTour', { timeout: 5000 }).catch(() => { }); check('without its screens the tutorial says so', await p.isVisible('#noTour') && await p.isHidden('#anim')); await ctx.close();
  }
  // texts written in the code, including those this test does not reach
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), dict = src.slice(src.indexOf('const PT = {'), src.indexOf('const LANG_KEY'));
  for (const m of src.matchAll(/(?:\btr|\bsplashStatus)\('([^']+)'/g)) if (!dict.includes(`'${m[1]}':`)) missing.add(m[1]);
  check('every text has its Portuguese', !missing.size, [...missing].join(' | ') || undefined);
  check('no script errors', !errs.length, errs.join('; ') || undefined);
  await b.close(); srv.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
})();
