// Deux robots jouent chaque mode sur un réseau qui perd 30 % des paquets et en retarde d'autres.
import assert from 'node:assert/strict';
import { Game, Bot } from '../engine.js';
import { MODES } from '../modes.js';
import { Link } from '../net.js';
let seed = 1; const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
let clock = 0; const now = () => clock;
for (const mode of MODES) for (let run = 0; run < 12; run++) {
  seed = 1000 + run * 77; clock = 0;
  const wire = [], T = i => ({ send: p => { if (rand() > 0.3) wire.push({ at: clock + 20 + rand() * 160, to: 1 - i, p: structuredClone(p) }); }, close() {} });
  const tr = [T(0), T(1)], links = tr.map((t, i) => new Link(t, 'hg'[i], now)), got = [[], []], sent = [[], []];
  links.forEach(l => clearInterval(l.timer));
  const games = [0, 1].map(me => new Game({ me, mode, rid: 1, H: 160, rand, send: m => { sent[me].push(JSON.stringify(m)); links[me].emit('g', m); } }));
  const bots = [new Bot, new Bot];
  links.forEach((l, i) => { l.onEvent = (_, m) => { got[i].push(JSON.stringify(m)); games[i].recv(m); }; l.onState = s => { games[i].hints = s || []; }; });
  const pump = () => { for (let i = wire.length; i--;) if (wire[i].at <= clock) { const [w] = wire.splice(i, 1); tr[w.to].onPacket(w.p); } };
  for (let k = 0; k < 200 && !(links[0].remote && links[1].remote); k++) { clock += 50; links.forEach(l => l.flush()); pump(); }
  assert(links[0].remote && links[1].remote);
  let orbless = 0, f = 0;
  for (; f < 60 * 900 && !(games[0].over && games[1].over); f++) {
    clock += 1000 / 60;
    if (f % 12 === 0) links.forEach((l, i) => { l.state = games[i].state; l.flush(); });
    pump();
    games.forEach((g, i) => { g.step(1 / 60, bots[i].input(g, 1 / 60)); g.fx.length = 0; assert(Number.isFinite(g.frog.x + g.frog.y)); });
    if (mode.orb) {
      assert(!(games[0].orb && games[1].orb), 'objet dupliqué');
      orbless = games[0].orb || games[1].orb ? 0 : orbless + 1;
      assert(orbless < 60 * 12, 'objet perdu');
    }
  }
  assert(games[0].over && games[1].over, mode.id + ' ne se termine pas');
  for (let k = 0; k < 400; k++) { clock += 50; links.forEach(l => l.flush()); pump(); }
  assert.deepEqual(games[0].over, games[1].over);
  assert.deepEqual(got[1], sent[0]); assert.deepEqual(got[0], sent[1]);
  assert.deepEqual(games[0].sc, games[1].sc);
  if (mode.coop) assert.deepEqual(games[0].team, games[1].team);
  if (run < 3) console.log(mode.id, Math.round(f / 60) + 's', 'gagnant', games[0].over.w, mode.coop ? games[0].team : games[0].sc);
}
console.log('OK');
