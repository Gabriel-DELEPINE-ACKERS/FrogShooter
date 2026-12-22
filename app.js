import { Game, Bot, clamp, num } from './engine.js';
import { MODES, modeById } from './modes.js';
import { Link, newId, onClaude, openTransport } from './net.js';
import { COLORS, drawGame, drawHero } from './render.js';

const $ = id => document.getElementById(id);
const store = { get(k) { try { return localStorage.getItem('vav-' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('vav-' + k, v); } catch { /* sans stockage */ } } };
const SCREENS = ['home', 'wait', 'lobby', 'play', 'end'];
const show = id => { for (const s of SCREENS) $(s).hidden = s !== id && !(s === 'play' && id === 'end'); view = id; };
let view = 'home', link = null, game = null, rival = null, bot = null, rid = 0, attempt = 0, role = 'h';
let solo = false, awayMe = false, awayPeer = false, parts = [], lastMode = 'duel';

/* ---------- Son ---------- */
let audio = null, muted = store.get('mute') === '1';
function wakeAudio() {
  try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume().catch(() => {}); } catch { /* sans son */ }
}
function beep(from, to, len, type = 'sine', vol = 0.16) {
  if (muted || audio?.state !== 'running') return;
  const o = audio.createOscillator(), g = audio.createGain(), n = audio.currentTime;
  o.type = type; o.frequency.setValueAtTime(from, n); o.frequency.exponentialRampToValueAtTime(to, n + len);
  g.gain.setValueAtTime(vol, n); g.gain.exponentialRampToValueAtTime(0.001, n + len);
  o.connect(g).connect(audio.destination); o.start(); o.stop(n + len);
}
const SOUND = {
  spit: () => beep(520, 180, 0.09), spitBig: () => beep(300, 70, 0.22, 'triangle', 0.3), bump: () => beep(240, 330, 0.06),
  pop: () => beep(420, 980, 0.12), bonus: () => beep(500, 1400, 0.25, 'triangle'),
  hurt: () => { beep(190, 60, 0.3, 'sawtooth', 0.14); navigator.vibrate?.(60); },
  boom: () => { beep(130, 32, 0.7, 'sawtooth', 0.3); navigator.vibrate?.([90, 40, 160]); },
};
const showMute = () => { $('mute').classList.toggle('off', muted); $('mute').setAttribute('aria-pressed', muted); };
$('mute').onclick = () => { muted = !muted; store.set('mute', muted ? '1' : '0'); showMute(); };
showMute();
addEventListener('pointerup', wakeAudio, true);

/* ---------- Commandes ---------- */
const keys = new Set(), pointers = new Map();
let pendX = 0, pendY = 0, tilt = null, zero = null, control = 'touch', scale = 4, offX = 0;
const stage = $('stage'), fireBtn = $('fire');
let firing = new Set();
stage.addEventListener('pointerdown', e => {
  if (view !== 'play') return;
  e.preventDefault(); try { stage.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
  if (control === 'tilt') firing.add(e.pointerId); else pointers.set(e.pointerId, [e.clientX, e.clientY]);
});
stage.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId); if (!p) return;
  pendX += (e.clientX - p[0]) / scale * 1.35; pendY += (e.clientY - p[1]) / scale * 1.35;
  p[0] = e.clientX; p[1] = e.clientY;
});
const release = e => { pointers.delete(e.pointerId); firing.delete(e.pointerId); if (!pointers.size) pendX = pendY = 0; fireBtn.classList.toggle('down', firing.size > 0); };
for (const t of ['pointerup', 'pointercancel']) { stage.addEventListener(t, release); fireBtn.addEventListener(t, release); }
fireBtn.addEventListener('pointerdown', e => { e.preventDefault(); try { fireBtn.setPointerCapture(e.pointerId); } catch { /* idem */ } firing.add(e.pointerId); fireBtn.classList.add('down'); });
addEventListener('contextmenu', e => { if (view === 'play') e.preventDefault(); });
for (const t of ['gesturestart', 'dblclick']) document.addEventListener(t, e => e.preventDefault());
document.addEventListener('touchmove', e => { if (view === 'play') e.preventDefault(); }, { passive: false });
addEventListener('keydown', e => { if (view !== 'play') return; if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); keys.add(e.code); });
addEventListener('keyup', e => keys.delete(e.code));
const dropInput = () => { keys.clear(); pointers.clear(); firing.clear(); pendX = pendY = 0; fireBtn.classList.remove('down'); };
addEventListener('blur', dropInput);

function readInput() {
  let vx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), vy = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
  if (control === 'tilt' && tilt) {
    zero ??= { ...tilt };
    const curve = a => Math.sign(a) * clamp((Math.abs(a) - 1.5) / 16, 0, 1);
    vx += curve(tilt.x); vy += curve(tilt.y - zero.y);
  }
  return { vx, vy, mx: pendX, my: pendY, fire: firing.size > 0 || keys.has('Space') };
}

/* Inclinaison : demande d'accès depuis le geste, puis on vérifie que le capteur parle vraiment. */
let perms = null, motionState = '';
if (onClaude()) window.claude.use('permissions').then(async p => { perms = p; motionState = p ? await p.state('motion') : 'unavailable'; }).catch(() => { motionState = 'unavailable'; });
const onTilt = e => { if (Number.isFinite(e.gamma) && Number.isFinite(e.beta)) tilt = { x: e.gamma, y: e.beta }; };
function useTouch(msg = 'Glisse un doigt pour bouger, maintiens «\u00a0Cracher\u00a0» pour un gros tir.') {
  control = 'touch'; $('ctlTouch').checked = true; removeEventListener('deviceorientation', onTilt); $('ctlText').textContent = msg;
}
$('ctlTouch').onchange = () => { store.set('ctl', 'touch'); useTouch(); };
$('ctlTilt').onchange = async () => {
  const fail = 'L’inclinaison n’est pas disponible ici. Le doigt marche partout.';
  try {
    if (onClaude() && motionState !== 'granted') {
      if (!perms || motionState === 'unavailable') return useTouch(fail);
      await perms.request(['motion']); motionState = await perms.state('motion');
      return useTouch(motionState === 'granted' ? 'Accès accordé : choisis «\u00a0Inclinaison\u00a0» encore une fois.' : fail);
    }
    const ask = window.DeviceOrientationEvent?.requestPermission;
    if (ask && await ask.call(window.DeviceOrientationEvent) !== 'granted') return useTouch('Accès aux capteurs refusé. Tu joues au doigt.');
  } catch { return useTouch(fail); }
  tilt = null; addEventListener('deviceorientation', onTilt);
  $('ctlText').textContent = 'Je cherche le capteur…';
  await new Promise(r => setTimeout(r, 1000));
  if (!$('ctlTilt').checked) return;
  if (!tilt) return useTouch(fail);
  control = 'tilt';
  $('ctlText').textContent = 'Penche le téléphone pour bouger, touche l’écran pour cracher. Verrouille la rotation de l’écran.';
};
useTouch();

/* ---------- Mise en page ---------- */
const ctx = stage.getContext('2d'), hero = $('hero'), hctx = hero.getContext('2d');
const BANK = 34;
let bottom = 0;
const localH = () => clamp(innerHeight / Math.min(innerWidth, innerHeight * 0.56) * 100 - BANK, 120, 175);
function layout() {
  const dpr = Math.min(2.5, devicePixelRatio || 1);
  for (const [c, w, h] of [[stage, innerWidth, innerHeight], [hero, hero.clientWidth, hero.clientHeight]]) {
    const W = Math.round(w * dpr), Hh = Math.round(h * dpr);
    if (c.width !== W || c.height !== Hh) { c.width = W; c.height = Hh; }
  }
  if (link) link.H = localH();
  if (!game) return dpr;
  scale = Math.min(innerWidth / 100, innerHeight / (game.H + BANK)); offX = (innerWidth - 100 * scale) / 2; bottom = innerHeight / scale;
  const top = game.H * scale, d = 21 * scale;
  Object.assign(fireBtn.style, { width: d + 'px', height: d + 'px', left: offX + 100 * scale - d - 3 * scale + 'px', top: top + 10 * scale + 'px' });
  Object.assign($('quit').style, { left: offX + 3 * scale + 'px', top: top + 15 * scale + 'px' });
  Object.assign($('mute').style, { left: offX + 3 * scale + $('quit').offsetWidth + 8 + 'px', top: top + 15 * scale + 'px' });
  return dpr;
}

/* ---------- Partie ---------- */
function begin(m, id, H) {
  lastMode = m.id; rid = id; parts = []; dropInput(); zero = null; pausedFor = 0;
  game = new Game({ me: role === 'h' ? 0 : 1, mode: m, rid, H, send: msg => (solo ? queue.push([1, msg]) : link?.emit('g', msg)) });
  if (solo) { bot = new Bot(); rival = new Game({ me: 1, mode: m, rid, H, send: msg => queue.push([0, msg]) }); }
  $('play').className = 'p' + game.me;
  show('play'); layout(); keepAwake();
}
let queue = [];
// Seul le créateur lance une manche : l'invité lui en fait la demande.
function ask(id) {
  const m = modeById(id); if (!m) return;
  if (role === 'g') { link?.emit('req', { m: id }); $('lobbyText').textContent = $('endText').textContent = 'C’est parti…'; return; }
  if (game && !game.over) return;
  const H = solo ? localH() : Math.min(localH(), clamp(num(link.peerH, 150), 120, 175));
  if (!solo) link.emit('start', { m: id, rid: rid + 1, H });
  queue = []; begin(m, rid + 1, H);
}
function toLobby(text) {
  game = rival = null; if (link) link.state = null;
  $('lobbyText').textContent = text; show('lobby');
}
const lobbyHint = () => (solo ? 'Le robot est prêt.' : 'Vous êtes reliés ! Placez les téléphones tête contre tête. L’un de vous choisit.');
function leave() {
  attempt++;
  if (link) { const l = link; l.emit('bye'); link = null; l.onEvent = l.onPeer = l.onFull = l.onState = () => {}; setTimeout(() => l.close(), 400); }
  game = rival = null; solo = false; awayPeer = false; $('notice').hidden = true; show('home');
}
function onEvent(t, d) {
  if (t === 'g') game?.recv(d);
  else if (t === 'req' && role === 'h') ask(d?.m);
  else if (t === 'start' && role === 'g') { const m = modeById(d?.m); if (m) begin(m, num(d.rid), clamp(num(d.H, 150), 120, 175)); }
  else if (t === 'quit') { if (game) toLobby('L’autre joueur est revenu au choix du mode.'); }
  else if (t === 'away') awayPeer = !!d;
  else if (t === 'bye') {
    link.forget(); awayPeer = false; game = null;
    if (role === 'h') { show('wait'); $('waitText').textContent = 'L’autre joueur est parti. Le code reste valable.'; } else { leave(); show('wait'); $('waitTitle').textContent = 'Partie terminée'; $('waitText').textContent = 'L’autre joueur a quitté la partie.'; }
  }
}
async function connect(r, code) {
  leave(); const mine = attempt; role = r; rid = 0;
  const status = s => { if (mine === attempt) $('waitText').textContent = s; };
  $('waitTitle').textContent = r === 'h' ? 'Donne ce code' : 'Je rejoins la partie';
  $('bigCode').textContent = code; $('qr').replaceChildren(); $('share').hidden = true;
  show('wait'); status('Connexion…');
  let transport;
  for (let tries = 0; !transport; tries++) {
    try { transport = await openTransport(code, r, status); }
    catch (e) {
      if (mine !== attempt) return;
      if (r === 'h' && e.type === 'unavailable-id' && tries < 4) { code = newId(4); $('bigCode').textContent = code; continue; }
      return status(e.message || 'Connexion impossible. Réessaie.');
    }
  }
  if (mine !== attempt) return transport.close();
  const l = link = new Link(transport, r); l.H = localH();
  l.onPeer = () => { awayPeer = false; if (awayMe) l.emit('away', true); toLobby(lobbyHint()); };
  l.onEvent = onEvent;
  l.onState = s => { if (game) game.hints = Array.isArray(s) ? s.slice(0, 9).map(x => clamp(num(x, 50), 4, 96)) : []; };
  l.onFull = () => { leave(); show('wait'); $('waitText').textContent = 'Cette partie est déjà complète.'; };
  l.flush();
  status(r === 'h' ? 'En attente de l’autre téléphone…' : 'Je cherche l’autre téléphone…');
  if (r === 'h' && !onClaude()) invite(code, mine);
}
async function invite(code, mine) {
  const url = location.href.split('#')[0] + '#' + code;
  if (navigator.share) { $('share').hidden = false; $('share').onclick = () => navigator.share({ title: 'Vis-à-Vis', url }).catch(() => {}); }
  try {
    if (!window.qrcode) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = './vendor/qrcode.js'; s.onload = ok; s.onerror = ko; document.head.append(s); });
    if (mine !== attempt) return;
    const q = window.qrcode(0, 'M'); q.addData(url); q.make(); $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 0 });
  } catch { /* le code suffit */ }
}
const clean = s => s.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

$('modes').append(...MODES.map(m => {
  const b = document.createElement('button'), s = document.createElement('small'), d = document.createElement('span');
  b.append(m.name, s, d); s.textContent = m.tag; d.textContent = m.desc; b.className = m.coop ? 'coop' : ''; b.onclick = () => ask(m.id); return b;
}));
$('create').onclick = () => connect('h', newId(4));
$('joinForm').onsubmit = e => { e.preventDefault(); const c = clean($('code').value); if (c.length < 4) return $('code').focus(); $('code').blur(); connect('g', c); };
$('solo').onclick = () => { leave(); solo = true; role = 'h'; toLobby(lobbyHint()); };
for (const b of document.querySelectorAll('[data-home]')) b.onclick = leave;
$('noticeQuit').onclick = leave;
$('quit').onclick = $('other').onclick = () => { link?.emit('quit'); toLobby(lobbyHint()); };
$('again').onclick = () => ask(lastMode);

let lock = null;
async function keepAwake() { try { if (!lock || lock.released) lock = await navigator.wakeLock?.request('screen'); } catch { /* facultatif */ } }
document.addEventListener('visibilitychange', () => {
  awayMe = document.hidden; link?.emit('away', awayMe); dropInput(); if (!awayMe) { wakeAudio(); if (game) keepAwake(); }
});

function finish() {
  const w = game.over.w, me = game.me;
  if (game.mode.coop) {
    const best = Math.max(num(+store.get('best')), game.team.kills); store.set('best', best);
    $('endTitle').textContent = game.team.kills + ' guêpes chassées'; $('endText').textContent = 'Record sur ce téléphone : ' + best;
  } else {
    $('endTitle').textContent = w === me ? 'Gagné !' : 'Perdu…';
    $('endText').textContent = game.mode.id === 'duel' ? (w === me ? 'Il te restait ' + Math.max(1, game.hp) + (game.hp > 1 ? ' cœurs.' : ' cœur.') : 'La revanche est à un bouton d’ici.') : game.sc[me] + ' à ' + game.sc[1 - me];
  }
  beep(w === me || w < 0 ? 440 : 330, w === me || w < 0 ? 880 : 140, 0.5, 'triangle', 0.25);
  show('end');
}

/* ---------- Boucle ---------- */
const STEP = 1 / 60, calm = matchMedia('(prefers-reduced-motion: reduce)');
let last = 0, acc = 0, pausedFor = 0;
function spray(f) {
  SOUND[f.t]?.();
  const n = { spit: 3, bump: 6, pop: 14, bonus: 14, hurt: 18, boom: 40, spitBig: 8 }[f.t] || 4, v = f.t === 'boom' ? 90 : 38;
  for (let i = 0; i < n && parts.length < 160; i++) { const a = Math.random() * 6.283, s = v * Math.random(), L = 0.3 + Math.random() * 0.4; parts.push({ x: f.x, y: f.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 0.7 + Math.random() * 1.6, c: f.t === 'boom' && i % 2 ? '#ff6a3d' : COLORS[f.c] || '#fff', l: L, L }); }
}
function tick() {
  const input = readInput();
  game.step(STEP, input);
  if (control === 'touch' && game.moved) {
    pendX = Math.abs(pendX) < 0.01 ? 0 : clamp(pendX - game.moved.x, -30, 30); pendY = Math.abs(pendY) < 0.01 ? 0 : clamp(pendY - game.moved.y, -30, 30);
  }
  if (solo) {
    rival.hints = game.state || []; rival.step(STEP, bot.input(rival, STEP)); rival.fx.length = 0; game.hints = rival.state || [];
    for (const [to, m] of queue.splice(0)) (to ? rival : game).recv(m);
  } else if (link) link.state = game.state;
  for (const f of game.fx.splice(0)) spray(f);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  const dpr = layout();
  if (view === 'home') { hctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawHero(hctx, hero.clientWidth, hero.clientHeight, calm.matches ? 0.9 : now / 1000); }
  const lost = !!link?.remote && link.silence > 2500, paused = lost || awayPeer || awayMe;
  $('notice').hidden = !(paused && link?.remote && view !== 'home');
  if (paused) $('noticeText').textContent = lost ? 'Connexion perdue, je reconnecte…' : 'L’autre joueur a mis le jeu en pause';
  if (!game) return;
  if (paused) { acc = 0; pausedFor = 1; dropInput(); }
  else {
    if (pausedFor) pausedFor = 0;
    acc += dt;
    while (acc >= STEP) { acc -= STEP; tick(); }
    for (const p of parts) { p.l -= dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    parts = parts.filter(p => p.l > 0);
    if (game.over && view === 'play') finish();
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#083c45'; ctx.fillRect(0, 0, innerWidth, innerHeight);
  ctx.save(); ctx.translate(offX, 0); ctx.scale(scale, scale); ctx.beginPath(); ctx.rect(0, 0, 100, bottom); ctx.clip();
  drawGame(ctx, game, now / 1000, parts, bottom); ctx.restore();
}
requestAnimationFrame(frame);

const invited = clean(location.hash.slice(1));
if (invited.length === 4 && !onClaude()) { history.replaceState(null, '', location.pathname + location.search); $('code').value = invited; connect('g', invited); }
