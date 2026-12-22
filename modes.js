// LES MODES DE JEU. Pour en ajouter un : un objet de plus dans MODES (voir README.md).
//
// g.me          0 = créateur de la partie, 1 = invité      g.sc   scores [joueur0, joueur1]
// g.toPeer(t,d) envoie un évènement à l'autre écran        -> reçu dans peer(g,t,d)
// g.tell(t,d)   signale un fait à l'arbitre (le créateur)  -> reçu dans judge(g,qui,t,d)
// g.announce()  l'arbitre informe les DEUX écrans          -> reçu dans news(g,t,d)
// g.finish(w)   l'arbitre termine la partie (w = gagnant, -1 = coop)
import { num, clamp, dist } from './engine.js';

const hitFrog = (g, s) => dist(s, g.frog) < s.r + g.frog.r * 0.85;

// Objet qui passe d'un écran à l'autre : il appartient à l'écran où il se trouve.
function moveOrb(g, o, dt, pull) {
  o.vy += pull * dt;
  for (const s of g.seeds) {
    if (s.dead || dist(s, o) > s.r + o.r) continue;
    s.dead = true;
    const force = s.big ? 62 : 34;
    o.vy += Math.sign(s.vy) * force;
    o.vx += clamp((o.x - s.x) / o.r, -1, 1) * 22 + s.vx * 0.15;
    g.effect('bump', s.x, s.y, s.o);
  }
  const f = g.frog, d = dist(o, f);
  if (d < o.r + f.r && d > 0.01) {
    const nx = (o.x - f.x) / d, ny = (o.y - f.y) / d;
    o.x = f.x + nx * (o.r + f.r); o.y = f.y + ny * (o.r + f.r);
    const into = o.vx * nx + o.vy * ny;
    if (into < 30) { o.vx += nx * (30 - into); o.vy += ny * (30 - into); g.effect('bump', o.x, o.y, g.me); }
  }
  const v = Math.hypot(o.vx, o.vy);
  if (v > 115) { o.vx *= 115 / v; o.vy *= 115 / v; }
  o.x += o.vx * dt; o.y += o.vy * dt;
  if (o.x < o.r) { o.x = o.r; o.vx = Math.abs(o.vx); }
  if (o.x > 100 - o.r) { o.x = 100 - o.r; o.vx = -Math.abs(o.vx); }
}
function passOrb(g, o) {
  if (o.y > -o.r || o.vy >= 0) return false;
  g.toPeer('orb', { x: o.x, vx: o.vx, vy: Math.min(o.vy, -28), fuse: o.fuse });
  g.orb = null;
  return true;
}
const receiveOrb = (g, d, r) => {
  g.orb = { x: clamp(100 - num(d.x, 50), r, 100 - r), y: -r, vx: -num(d.vx), vy: clamp(-num(d.vy, -28), 28, 115), r, fuse: num(d.fuse, 5) };
};
const serve = (g, d, r) => {
  g.sc = [num(d.sc?.[0]), num(d.sc?.[1])];
  g.orb = null; g.rally = 0;
  g.serveIn = d.to === g.me ? 1.2 : 0;
  g.serveOrb = { x: 50, y: g.H * 0.35, vx: num(d.vx), vy: 0, r, fuse: num(d.fuse, 5) };
};
const tickServe = (g, dt) => {
  g.rally += dt;
  if (g.serveIn > 0 && (g.serveIn -= dt) <= 0) { g.orb = g.serveOrb; g.effect('pop', g.orb.x, g.orb.y, g.me); }
};

export const MODES = [
  {
    id: 'duel', name: 'Duel', tag: 'Versus',
    desc: 'Crache tes graines chez l’autre, esquive les siennes. Cinq cœurs chacun.',
    start(g) { g.sc = [5, 5]; g.hp = 5; g.fly = null; g.flyIn = 6; g.shield = false; },
    step(g, dt) {
      for (const s of g.seeds) {
        if (s.dead || s.o === g.me || !hitFrog(g, s)) continue;
        if (g.frog.safe > 0) continue;
        s.dead = true;
        if (g.shield) { g.shield = false; g.frog.safe = 0.5; g.effect('bump', s.x, s.y, g.me); continue; }
        g.hp = Math.max(0, g.hp - (s.big ? 2 : 1));
        g.frog.safe = 0.9;
        g.effect('hurt', g.frog.x, g.frog.y, g.me);
        g.tell('hp', g.hp);
      }
      // Mouche dorée : bouclier ou triple tir
      if (g.fly) {
        g.fly.t += dt;
        g.fly.x += Math.cos(g.fly.t * 2.3) * 16 * dt;
        g.fly.y += Math.sin(g.fly.t * 3.1) * 12 * dt;
        if (dist(g.fly, g.frog) < g.frog.r + 4) {
          if (g.fly.kind) g.triple = 3; else g.shield = true;
          g.effect('bonus', g.fly.x, g.fly.y, g.me); g.fly = null; g.flyIn = 9;
        } else if (g.fly.t > 7) { g.fly = null; g.flyIn = 6; }
      } else if ((g.flyIn -= dt) <= 0) {
        g.fly = { x: 18 + g.rand() * 64, y: g.H * (0.42 + g.rand() * 0.3), t: 0, kind: g.rand() < 0.5 ? 1 : 0 };
      }
    },
    judge(g, who, t, d) {
      if (t !== 'hp') return;
      g.sc[who] = clamp(num(d), 0, 5);
      g.announce('sc', g.sc);
      if (g.sc[who] <= 0) g.finish(1 - who);
    },
    news(g, t, d) { if (t === 'sc') g.sc = [num(d?.[0]), num(d?.[1])]; },
  },
  {
    id: 'ball', name: 'Bulle au but', tag: 'Versus', orb: 'ball',
    desc: 'Pousse la bulle à coups de graines jusqu’à la rive d’en face. Premier à 5.',
    start(g) { serve(g, { to: 0, sc: [0, 0], vx: 12 }, 9); if (g.me) g.serveIn = 0; },
    step(g, dt) {
      tickServe(g, dt);
      if (!g.orb) return;
      moveOrb(g, g.orb, dt, 16 + Math.min(110, g.rally)); // le courant forcit pendant l'échange
      if (passOrb(g, g.orb)) return;
      if (g.orb.y > g.H + g.orb.r) { g.effect('hurt', g.orb.x, g.H, 1 - g.me); g.orb = null; g.tell('goal'); }
    },
    peer(g, t, d) { if (t === 'orb') receiveOrb(g, d, 9); },
    judge(g, who, t) {
      if (t !== 'goal') return;
      g.sc[1 - who]++;
      g.announce('serve', { to: who, sc: g.sc, vx: g.rand() * 30 - 15 });
      if (g.sc[1 - who] >= 5) g.finish(1 - who);
    },
    news(g, t, d) { if (t === 'serve') serve(g, d, 9); },
  },
  {
    id: 'bomb', name: 'Patate chaude', tag: 'Versus', orb: 'bomb',
    desc: 'La mèche brûle : renvoie la patate avant qu’elle n’explose chez toi. Premier à 3.',
    start(g) { serve(g, { to: 0, sc: [0, 0], vx: 14, fuse: 14 }, 8); if (g.me) g.serveIn = 0; },
    step(g, dt) {
      tickServe(g, dt);
      const o = g.orb;
      if (!o) return;
      moveOrb(g, o, dt, 12);
      if (o.y > g.H - o.r) { o.y = g.H - o.r; o.vy = -Math.abs(o.vy) * 0.6; }
      o.fuse -= dt;
      if (o.fuse <= 0) { g.effect('boom', o.x, o.y, g.me); g.orb = null; g.tell('boom'); return; }
      passOrb(g, o);
    },
    peer(g, t, d) { if (t === 'orb') receiveOrb(g, d, 8); },
    judge(g, who, t) {
      if (t !== 'boom') return;
      g.sc[1 - who]++;
      g.announce('serve', { to: 1 - who, sc: g.sc, vx: g.rand() * 30 - 15, fuse: 9 + g.rand() * 9 });
      if (g.sc[1 - who] >= 3) g.finish(1 - who);
    },
    news(g, t, d) { if (t === 'serve') serve(g, d, 8); },
  },
  {
    id: 'swarm', name: 'L’essaim', tag: 'Ensemble', coop: true,
    desc: 'Protégez vos œufs. Une guêpe ne craint que les graines de sa couleur : parlez-vous !',
    start(g) { g.wasps = []; g.nextWasp = 0.6; g.team = { eggs: 6, kills: 0 }; },
    step(g, dt) {
      const hard = Math.min(1, g.time / 100);
      if ((g.nextWasp -= dt) <= 0 && g.wasps.length < 9) {
        g.nextWasp = 3.4 - 2.1 * hard + g.rand() * 0.8;
        g.wasps.push({ x0: 18 + g.rand() * 64, x: 50, y: -5, r: 6, c: g.rand() < 0.4 ? 1 - g.me : g.me, ph: g.rand() * 6, v: 9 + 9 * hard });
      }
      for (const w of g.wasps) {
        w.y += w.v * dt; w.ph += dt * 1.5;
        w.x = w.x0 + Math.sin(w.ph) * 11;
        for (const s of g.seeds) {
          if (s.dead || dist(s, w) > s.r + w.r) continue;
          s.dead = true;
          if (s.o === w.c) { w.dead = true; g.effect('pop', w.x, w.y, w.c); g.tell('kill'); break; }
          g.effect('bump', s.x, s.y, s.o);
        }
        if (w.dead) continue;
        if (w.y > g.H - 3) { w.dead = true; g.effect('hurt', w.x, g.H - 3, w.c); g.tell('egg'); }
        else if (g.frog.safe <= 0 && dist(w, g.frog) < w.r + g.frog.r * 0.8) {
          g.frog.stun = 1; g.frog.safe = 2.4; g.effect('bump', g.frog.x, g.frog.y, g.me);
        }
      }
      g.wasps = g.wasps.filter(w => !w.dead);
      // L'autre joueur voit en haut de son écran où sont ses cibles chez moi.
      g.state = g.wasps.filter(w => w.c !== g.me).map(w => Math.round(100 - w.x));
    },
    judge(g, who, t) {
      if (t === 'kill') g.team.kills++;
      else if (t === 'egg') g.team.eggs--;
      else return;
      g.announce('team', g.team);
      if (g.team.eggs <= 0) g.finish(-1);
    },
    news(g, t, d) { if (t === 'team') g.team = { eggs: Math.max(0, num(d.eggs)), kills: num(d.kills) }; },
  },
];
export const modeById = id => MODES.find(m => m.id === id);
