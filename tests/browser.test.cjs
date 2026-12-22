// node tests/browser.test.cjs [--duel] [--peer | --room]   deux téléphones simulés (iPhone + Android)
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = process.env.SHOTS || '/tmp', room = process.argv.includes('--room'), peer = room || process.argv.includes('--peer');
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': type[path.extname(f)] || 'text/plain' }); r.end(d); }); });
const duelOnly = process.argv.includes('--duel');
const ok = (c, m) => { if (!c) throw new Error('ÉCHEC ' + m); console.log('ok', m); };
srv.listen(0, async () => {
  const base = `http://localhost:${srv.address().port}/${peer ? '' : '?local'}`;
  const b = await chromium.launch({ args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'], ...(process.env.HTTPS_PROXY && { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost' } }) });
  const errs = [];
  try {
    const cx = await b.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    // Imitation du salon claude.ai : présence fusionnée, regroupée à 30/s, sans garantie d'ordre d'arrivée des pairs.
    if (room) await cx.addInitScript(() => {
      window.claude = { use: async n => n !== 'room' ? null : { join: async name => {
        const ch = new BroadcastChannel('mock-' + name), id = Math.random().toString(36), seen = new Set(), subs = []; let mine = {}, dirty = false;
        const iv = setInterval(() => { if (dirty) { dirty = false; const s = JSON.stringify(mine); if (s.length > 4096) throw new Error('présence > 4 Kio'); ch.postMessage({ id, s }); } }, 33);
        ch.onmessage = e => { const p = { peer: e.data.id, sameTab: false, presence: JSON.parse(e.data.s) }, isNew = !seen.has(p.peer); seen.add(p.peer); subs.forEach(f => f({ joined: isNew ? [p] : [], updated: isNew ? [] : [p], left: [] })); };
        return { presence: async p => { Object.assign(mine, p); dirty = true; }, onPeers: f => { subs.push(f); }, leave: async () => { clearInterval(iv); ch.close(); } };
      } } };
    });
    const pg = async (w, h) => { const p = await cx.newPage(); await p.setViewportSize({ width: w, height: h }); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && errs.push(m.text())); await p.goto(base, { waitUntil: 'domcontentloaded' }); return p; };
    const A = await pg(390, 664), B = await pg(360, 740);
    await A.waitForTimeout(700); await A.screenshot({ path: out + '/home.png' });
    await A.click('#create'); await A.waitForFunction(() => /attente|impossible|répond/.test(document.getElementById('waitText').textContent), null, { timeout: 20000 });
    console.log(await A.textContent('#waitText')); await A.waitForTimeout(400); await A.screenshot({ path: out + '/wait.png' });
    const code = await A.textContent('#bigCode');
    await B.fill('#code', code.toLowerCase()); await B.click('#joinForm button');
    for (const p of [A, B]) await p.waitForSelector('#lobby:not([hidden])', { timeout: 25000 });
    ok(true, 'reliés'); await B.screenshot({ path: out + '/lobby.png' });
    const names = ['Duel', 'Bulle au but', 'Patate chaude', 'L’essaim'];
    for (let i = duelOnly ? 0 : 1; i < (duelOnly ? 1 : 4); i++) {
      await (i % 2 ? B : A).click(`#modes button:nth-child(${i + 1})`);
      for (const p of [A, B]) await p.waitForSelector('#fire', { timeout: 5000 });
      await A.waitForTimeout(3600);
      for (let k = 0; k < 6; k++) for (const p of [A, B]) { await p.keyboard.down(k % 2 ? 'ArrowLeft' : 'ArrowRight'); await p.keyboard.down('Space'); await p.waitForTimeout(90); await p.keyboard.up('Space'); await p.waitForTimeout(120); await p.keyboard.up(k % 2 ? 'ArrowLeft' : 'ArrowRight'); }
      await A.screenshot({ path: `${out}/m${i}a.png` }); await B.screenshot({ path: `${out}/m${i}b.png` });
      ok(await A.isVisible('#fire') && await B.isVisible('#fire'), names[i]);
      if (i === 0) {
        // A au bord droit, B au bord gauche : ils sont exactement face à face.
        await A.keyboard.down('ArrowRight'); await B.keyboard.down('ArrowLeft'); await A.waitForTimeout(1500);
        for (let k = 0; k < 50 && !await A.isVisible('#end'); k++) { await A.keyboard.down('Space'); await A.waitForTimeout(60); await A.keyboard.up('Space'); await A.waitForTimeout(260); }
        await A.keyboard.up('ArrowRight'); await B.keyboard.up('ArrowLeft');
        ok(await A.isVisible('#end'), 'fin du duel'); await B.waitForSelector('#end:not([hidden])');
        ok((await A.textContent('#endTitle')) === 'Gagné !' && (await B.textContent('#endTitle')) === 'Perdu…', 'même résultat des deux côtés');
        await A.screenshot({ path: out + '/end.png' });
        await B.click('#again'); await A.waitForSelector('#end', { state: 'hidden' }); ok(await A.isVisible('#fire'), 'revanche demandée par l’invité');
      }
      await A.click('#quit'); for (const p of [A, B]) await p.waitForSelector('#lobby:not([hidden])');
    }
    if (duelOnly) { ok(errs.length === 0, 'aucune erreur ' + errs.join(' | ')); await b.close(); srv.close(); return; }
    await B.click('#lobby [data-home]'); await A.waitForSelector('#wait:not([hidden])'); ok(true, 'départ signalé');
    await B.fill('#code', code); await B.click('#joinForm button'); await A.waitForSelector('#lobby:not([hidden])', { timeout: 25000 }); ok(true, 'retour avec le même code');
    await A.click('#lobby [data-home]'); await B.waitForFunction(() => /quitté/.test(document.getElementById('waitText').textContent), null, { timeout: 5000 }); ok(true, 'fin de partie signalée à l’invité');
    // Doigt réel : glisser + bouton, contre le robot
    await A.click('#solo'); await A.click('#modes button'); await A.waitForTimeout(3300);
    const cdp = await cx.newCDPSession(A), f = await A.locator('#fire').boundingBox(), F = { x: f.x + f.width / 2, y: f.y + f.height / 2, id: 2 };
    const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [{ x: 150, y: 300, id: 1 }]);
    for (let x = 150; x < 260; x += 10) { await send('touchMove', [{ x, y: 300, id: 1 }]); await A.waitForTimeout(16); }
    await send('touchStart', [{ x: 260, y: 300, id: 1 }, F]); await A.waitForTimeout(900);
    ok(await A.evaluate(() => document.getElementById('fire').classList.contains('down')), 'deux doigts à la fois');
    await A.screenshot({ path: out + '/touch.png' }); await send('touchEnd', []); await A.waitForTimeout(200); await A.screenshot({ path: out + '/touch2.png' });
    ok(errs.length === 0, 'aucune erreur ' + errs.join(' | '));
  } catch (e) { console.log(e.message, errs); process.exitCode = 1; }
  await b.close(); srv.close();
});
