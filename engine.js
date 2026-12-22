// Moteur : aucune dépendance au navigateur. Largeur du terrain = 100 unités, y = 0 est le bord commun.
export const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const SPEED = 125, AMMO = 4, RELOAD = 0.5, CHARGE = 0.7;

export class Game {
  // send(message) : canal fiable et ordonné vers l'autre écran
  constructor({ me, mode, rid, H, send, rand = Math.random }) {
    Object.assign(this, { me, mode, rid, H, send, rand });
    this.count = 3; this.time = 0; this.over = null; this.sc = [0, 0];
    this.seeds = []; this.fx = []; this.state = null; this.hints = [];
    this.triple = 0; this.ammo = AMMO; this.charge = 0; this.held = false; this.cool = 0;
    this.frog = { x: 50, y: H - 22, vx: 0, vy: 0, r: 7, safe: 0, stun: 0 };
    mode.start(this);
  }
  get maxAmmo() { return AMMO; }
  get charged() { return this.charge >= CHARGE; }
  effect(t, x, y, c) { if (this.fx.length < 80) this.fx.push({ t, x, y, c }); }

  #post(k, t, d) { this.send({ rid: this.rid, k, t, d }); }
  toPeer(t, d) { this.#post('p', t, d); }
  tell(t, d) { if (this.me === 0) this.#judge(0, t, d); else this.#post('j', t, d); }
  announce(t, d) {
    const copy = JSON.parse(JSON.stringify(d));
    this.#post('a', t, copy);
    this.mode.news?.(this, t, copy);
  }
  finish(winner) {
    if (this.over || this.me !== 0) return;
    this.over = { w: winner };
    this.#post('o', 'over', { w: winner });
  }
  #judge(who, t, d) { if (!this.over) this.mode.judge?.(this, who, t, d); }

  recv(m) {
    if (!m || m.rid !== this.rid) return;
    const d = m.d ?? {};
    if (m.k === 'o' && this.me === 1) { this.over = { w: num(d.w, -1) }; return; }
    if (m.k === 'j' && this.me === 0) { this.#judge(1, m.t, d); return; }
    if (this.over) return;
    if (m.k === 'a' && this.me === 1) this.mode.news?.(this, m.t, d);
    if (m.k !== 'p') return;
    if (m.t === 'seed') {
      const r = d.big ? 4.2 : 2.3;
      this.seeds.push({ x: clamp(100 - num(d.x, 50), r, 100 - r), y: -r, vx: clamp(-num(d.vx), -90, 90), vy: clamp(-num(d.vy, -130), 40, 200), r, big: !!d.big, o: 1 - this.me });
    } else this.mode.peer?.(this, m.t, d);
  }

  #shoot(big) {
    const f = this.frog, fan = this.triple > 0 ? [-26, 0, 26] : [0];
    if (this.triple > 0) this.triple--;
    for (const a of fan) this.seeds.push({ x: f.x, y: f.y - f.r, vx: f.vx * 0.28 + a, vy: big ? -112 : -138, r: big ? 4.2 : 2.3, big, o: this.me });
    this.ammo -= 1; this.cool = 0.16;
    this.effect(big ? 'spitBig' : 'spit', f.x, f.y - f.r, this.me);
  }

  // input : { vx, vy } entre -1 et 1 (inclinaison, clavier, robot), { mx, my } en unités (doigt), fire (bouton tenu)
  step(dt, input) {
    if (this.over) { this.#moveSeeds(dt); return; }
    if (this.count > 0) { this.count -= dt; this.held = input.fire; return; }
    this.time += dt;
    const f = this.frog;
    f.safe = Math.max(0, f.safe - dt); f.stun = Math.max(0, f.stun - dt);
    let dx = num(input.vx) * SPEED * dt + num(input.mx), dy = num(input.vy) * SPEED * dt + num(input.my);
    const len = Math.hypot(dx, dy), max = SPEED * dt;
    if (len > max) { dx *= max / len; dy *= max / len; }
    if (f.stun > 0) dx = dy = 0;
    const x = clamp(f.x + dx, f.r, 100 - f.r), y = clamp(f.y + dy, this.H * 0.32, this.H - f.r - 1);
    f.vx += ((x - f.x) / dt - f.vx) * 0.35; f.vy += ((y - f.y) / dt - f.vy) * 0.35;
    // Mouvement réellement effectué : l'appelant garde le reste du geste du doigt.
    this.moved = { x: dx, y: dy };
    f.x = x; f.y = y;

    this.cool = Math.max(0, this.cool - dt);
    this.ammo = Math.min(AMMO, this.ammo + dt / RELOAD);
    const fire = !!input.fire && f.stun <= 0;
    if (fire && this.held) this.charge += dt;
    if (!fire && this.held && f.stun <= 0 && this.cool <= 0 && this.ammo >= 1) this.#shoot(this.charge >= CHARGE);
    if (!fire) this.charge = 0;
    this.held = fire;

    this.#moveSeeds(dt);
    this.mode.step(this, dt);
    this.seeds = this.seeds.filter(s => !s.dead);
  }
  #moveSeeds(dt) {
    for (const s of this.seeds) {
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.x < s.r) { s.x = s.r; s.vx = Math.abs(s.vx); }
      if (s.x > 100 - s.r) { s.x = 100 - s.r; s.vx = -Math.abs(s.vx); }
      if (s.y > this.H + 6) s.dead = true;
      if (s.y < -s.r && s.vy < 0) {
        s.dead = true;
        if (!this.over) this.toPeer('seed', { x: +s.x.toFixed(1), vx: +s.vx.toFixed(1), vy: s.vy, big: s.big ? 1 : 0 });
      }
    }
    // Deux graines adverses qui se croisent s'annulent.
    for (const a of this.seeds) if (!a.dead && a.o === this.me)
      for (const b of this.seeds) if (!b.dead && b.o !== this.me && dist(a, b) < a.r + b.r) {
        if (!(a.big && !b.big)) a.dead = true;
        if (!(b.big && !a.big)) b.dead = true;
        this.effect('bump', b.x, b.y, b.o);
        if (a.dead) break;
      }
    this.seeds = this.seeds.filter(s => !s.dead);
  }
}

// Robot d'entraînement : joue comme une personne, à travers les mêmes entrées.
export class Bot {
  t = 0; press = 0; wait = 1; goal = 50;
  input(g, dt) {
    const f = g.frog; let tx = null, aim = null;
    if ((this.t -= dt) <= 0) { this.t = 0.5 + g.rand() * 0.9; this.goal = 14 + g.rand() * 72; }
    if (g.mode.coop) {
      const mine = g.wasps.filter(w => w.c === g.me && w.y < f.y - 8).sort((a, b) => b.y - a.y)[0];
      aim = mine ? mine.x : g.hints[0] ?? null;
    } else if (g.orb && g.orb.y < f.y) aim = g.orb.x;
    if (!g.mode.coop && !g.mode.orb) {
      let best = 0.75;
      for (const s of g.seeds) {
        if (s.o === g.me || s.vy <= 0) continue;
        const t = (f.y - s.y) / s.vy, x = s.x + s.vx * t;
        if (t > 0 && t < best && Math.abs(x - f.x) < f.r + s.r + 2) { best = t; tx = f.x + (x > f.x ? -30 : 30); if (tx < 5) tx = f.x + 30; if (tx > 95) tx = f.x - 30; }
      }
    }
    const x = tx ?? aim ?? this.goal, ready = aim === null || Math.abs(aim - f.x) < 7;
    if (this.press > 0) this.press -= dt;
    else if ((this.wait -= dt) <= 0 && ready) { this.press = g.rand() < 0.15 ? 0.85 : 0.07; this.wait = this.press + 0.35 + g.rand() * 0.7; }
    return { vx: clamp((x - f.x) / 12, -1, 1) * 0.72, vy: clamp((g.H * 0.8 - f.y) / 15, -1, 1), fire: this.press > 0 };
  }
}
