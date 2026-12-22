// Dessin du terrain. Unités du moteur ; l'échelle est posée par l'appelant.
export const COLORS = ['#ffd83d', '#ff5fa2'];
const DARK = ['#b98500', '#b3245f'], TAU = Math.PI * 2;
const circle = (c, x, y, r, fill) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
const oval = (c, x, y, a, b, rot, fill) => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, a, b, rot, 0, TAU); c.fill(); };

export function frog(c, x, y, r, who, o = {}) {
  const k = r / 7, col = COLORS[who], dk = DARK[who];
  c.save(); c.translate(x, y); c.scale(k, k); if (o.lean) c.rotate(o.lean);
  if (o.stun) c.rotate(Math.sin(o.time * 30) * 0.2);
  oval(c, 0, 1.6, 8.6, 7.6, 0, '#0003');
  for (const s of [-1, 1]) { oval(c, s * 6, 4.2, 3.6, 2, s * 0.7, dk); oval(c, s * 6.2, -3.2, 2.4, 1.3, s * -0.8, dk); }
  oval(c, 0, 0.6, 6.4, 6.6, 0, col);
  oval(c, 0, 3, 3.6, 3, 0, '#fff5');
  for (const s of [-1, 1]) { circle(c, s * 3.4, -4.6, 2.5, col); circle(c, s * 3.4, -5, 1.7, '#fff'); circle(c, s * 3.4 + (o.look || 0), -5.5, 0.95, '#1b1b2a'); }
  const p = o.puff || 0;
  if (p > 0) { for (const s of [-1, 1]) circle(c, s * (4 + p), -1, 1 + 2 * p, p >= 1 ? '#fff' : dk); }
  oval(c, 0, -2.4, 1.5 + p * 0.6, 0.9 + p * 0.5, 0, '#5a1230');
  c.restore();
}
export function seed(c, s) {
  const a = Math.atan2(s.vy, s.vx);
  oval(c, s.x - s.vx * 0.02, s.y - s.vy * 0.02, s.r * 2, s.r * 0.6, a, COLORS[s.o] + '66');
  oval(c, s.x, s.y, s.r * 1.25, s.r * 0.95, a, COLORS[s.o]);
  oval(c, s.x, s.y, s.r * 0.7, s.r * 0.45, a, DARK[s.o]);
}
function pad(c, x, y, r, rot) {
  c.fillStyle = '#1b7a63'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, r, rot + 0.3, rot + TAU - 0.3); c.fill();
}
export function water(c, H, t) {
  c.fillStyle = '#0d5560'; c.fillRect(0, 0, 100, H);
  c.strokeStyle = '#ffffff14'; c.lineWidth = 0.7;
  for (let i = 0; i < 5; i++) { const q = (t * 0.12 + i * 0.37) % 1; c.beginPath(); c.arc((i * 37 + 15) % 100, (i * 0.23 + 0.1) % 1 * H, 4 + q * 14, 0, TAU); c.globalAlpha = 1 - q; c.stroke(); }
  c.globalAlpha = 1;
  pad(c, 9, H * 0.3, 9, 1); pad(c, 93, H * 0.52, 11, 2.6); pad(c, 5, H * 0.78, 7, 5);
}
function wasp(c, w, t) {
  c.save(); c.translate(w.x, w.y);
  const f = Math.sin(t * 40) * 0.4;
  for (const s of [-1, 1]) oval(c, s * 5, -2, 4.6, 2, s * (0.5 + f), '#ffffffaa');
  oval(c, 0, 0, 4.4, 6, 0, COLORS[w.c]);
  c.fillStyle = '#1b1b2a'; for (const y of [-1.6, 1.2]) c.fillRect(-4.1, y, 8.2, 1.4);
  c.beginPath(); c.moveTo(-1.2, 5.6); c.lineTo(1.2, 5.6); c.lineTo(0, 8.4); c.fill();
  circle(c, -1.7, -3.7, 1, '#fff'); circle(c, 1.7, -3.7, 1, '#fff');
  c.restore();
}
function heart(c, x, y, s, fill) {
  c.fillStyle = fill; c.beginPath(); c.moveTo(x, y + s);
  c.bezierCurveTo(x - s * 1.7, y - s * 0.2, x - s * 0.8, y - s * 1.3, x, y - s * 0.4);
  c.bezierCurveTo(x + s * 0.8, y - s * 1.3, x + s * 1.7, y - s * 0.2, x, y + s); c.fill();
}
const text = (c, s, x, y, size, fill, align = 'center') => { c.font = size + 'px "Titan One", Nunito, sans-serif'; c.textAlign = align; c.fillStyle = fill; c.fillText(s, x, y); };

export function drawGame(c, g, t, parts, bottom) {
  const H = g.H, me = g.me;
  water(c, H, t);
  // Bord commun : à la couleur de l'autre joueur
  c.fillStyle = COLORS[1 - me]; c.fillRect(0, 0, 100, 1);
  if (g.mode.coop) for (const x of g.hints) { c.fillStyle = COLORS[me]; c.beginPath(); c.moveTo(x, 0.5); c.lineTo(x - 4, 7); c.lineTo(x + 4, 7); c.fill(); }
  if (g.mode.coop) for (let i = 0; i < g.team.eggs; i++) oval(c, 50 + (i - (g.team.eggs - 1) / 2) * 9, H - 3, 3, 3.8, 0, '#fff8e1');
  if (g.mode.id === 'ball') { c.fillStyle = COLORS[me]; for (let x = 1; x < 100; x += 8) c.fillRect(x, H - 1.2, 5, 1.2); }
  if (g.fly) {
    const f = g.fly; circle(c, f.x, f.y, 5 + Math.sin(t * 6) * 0.6, '#fff3');
    for (const s of [-1, 1]) oval(c, f.x + s * 2.6, f.y - 1.4, 2.6, 1.4, s * 0.5 + Math.sin(t * 40) * 0.3, '#fffc');
    circle(c, f.x, f.y, 2.2, f.kind ? '#ff9d2e' : '#9be8ff');
  }
  for (const s of g.seeds) seed(c, s);
  for (const w of g.wasps || []) wasp(c, w, t);
  const f = g.frog;
  if (!(f.safe > 0 && Math.sin(t * 35) > 0.3)) frog(c, f.x, f.y, f.r, me, { lean: Math.max(-0.35, Math.min(0.35, f.vx / 250)), puff: Math.min(1, g.charge / 0.7), stun: f.stun > 0, time: t });
  if (g.shield) { c.strokeStyle = '#9be8ff'; c.lineWidth = 1; c.beginPath(); c.arc(f.x, f.y, f.r + 3, 0, TAU); c.stroke(); }
  const o = g.orb;
  if (o && g.mode.orb === 'ball') { circle(c, o.x, o.y, o.r, '#c9f4ff66'); c.strokeStyle = '#e9fcff'; c.lineWidth = 1; c.beginPath(); c.arc(o.x, o.y, o.r - 0.5, 0, TAU); c.stroke(); oval(c, o.x - 3, o.y - 3.6, 2.6, 1.3, -0.7, '#fff'); }
  if (o && g.mode.orb === 'bomb') {
    const hot = Math.sin(t * (o.fuse < 3 ? 34 : o.fuse < 6 ? 17 : 8)) > 0;
    oval(c, o.x, o.y, o.r * 1.1, o.r * 0.9, 0.4, hot ? '#ff6a3d' : '#b9793f');
    for (const [a, b] of [[-3, -1], [2, 2], [3, -3], [-1, 3.4]]) circle(c, o.x + a, o.y + b, 0.7, '#6b3d18');
    c.strokeStyle = '#fff8e1'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(o.x + 3, o.y - 6); c.quadraticCurveTo(o.x + 4, o.y - 10, o.x + 7, o.y - 10); c.stroke();
    circle(c, o.x + 7, o.y - 10, 1.6 + Math.sin(t * 50) * 0.6, '#ffd83d');
  }
  if (g.serveIn > 0 && g.count <= 0) text(c, 'À toi !', 50, H * 0.35, 9, '#fff8e1');
  for (const p of parts) { c.globalAlpha = Math.max(0, p.l / p.L); circle(c, p.x, p.y, p.r, p.c); }
  c.globalAlpha = 1;

  // Rive : score et munitions
  c.fillStyle = '#083c45'; c.fillRect(0, H, 100, bottom - H + 1);
  if (g.mode.id === 'duel') for (let i = 0; i < 5; i++) heart(c, 7 + i * 7.4, H + 6, 2.8, i < g.hp ? COLORS[me] : '#ffffff26');
  else if (g.mode.coop) text(c, 'Guêpes : ' + g.team.kills, 4, H + 8.5, 6, '#fff8e1', 'left');
  else { text(c, String(g.sc[me]), 4, H + 9.5, 9, COLORS[me], 'left'); text(c, 'à', 13.5, H + 8.6, 5, '#fff8e1', 'center'); text(c, String(g.sc[1 - me]), 18, H + 9.5, 9, COLORS[1 - me], 'left'); }
  for (let i = 0; i < g.maxAmmo; i++) circle(c, 47 + i * 5.4, H + 6, 1.9, i < Math.floor(g.ammo) ? '#fff8e1' : '#ffffff26');
  if (g.count > 0) { text(c, String(Math.ceil(g.count)), 50, H * 0.45, 34, '#fff8e1'); text(c, g.mode.name, 50, H * 0.56, 8, COLORS[me]); }
}

// Illustration d'accueil : deux téléphones tête contre tête.
export function drawHero(c, w, h, t) {
  c.clearRect(0, 0, w, h);
  const ph = h * 0.485, pw = Math.min(w * 0.5, ph * 0.86), s = pw / 100, H = ph / s;
  const u = (t % 3.2) / 3.2, up = u < 0.5;
  for (const who of [1, 0]) {
    c.save(); c.translate(w / 2, h / 2); if (who) c.rotate(Math.PI);
    c.translate(-pw / 2, h * 0.008);
    c.fillStyle = '#04242a'; c.beginPath(); c.roundRect(-7, 0, pw + 14, ph, [6, 6, 22, 22]); c.fill();
    c.beginPath(); c.roundRect(0, 0, pw, ph - 8, [2, 2, 15, 15]); c.clip(); c.scale(s, s);
    water(c, H, t); c.fillStyle = COLORS[1 - who]; c.fillRect(0, 0, 100, 1.6);
    frog(c, 50 + Math.sin(t * 1.3 + who * 2) * 7, H * 0.66, 15, who, { puff: up === !who ? Math.max(0, 1 - (u % 0.5) * 6) : 0 });
    c.restore();
  }
  const q = (u % 0.5) * 2, dir = up ? -1 : 1, y = h / 2 - dir * h * 0.25 + dir * q * h * 0.44;
  c.save(); c.translate(w / 2, y); c.scale(s * 1.9, s * 1.9); seed(c, { x: 0, y: 0, vx: 0, vy: dir * 130, r: 3.4, o: up ? 0 : 1 }); c.restore();
}
