// RÉSEAU. Link rend n'importe quel transport fiable et ordonné : chaque paquet répète
// ce qui n'a pas encore été confirmé, donc un paquet perdu ne casse jamais la partie.
export const newId = n => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ', b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map(v => abc[v % abc.length]).join('');
};

export class Link {
  constructor(transport, role, now = () => performance.now()) {
    Object.assign(this, { transport, role, now, sid: newId(10), remote: null, n: 0, H: 150, peerH: 150, state: null, banned: new Set() });
    this.onPeer = this.onEvent = this.onState = this.onFull = () => {};
    this.#reset();
    transport.onPacket = p => this.receive(p);
    this.timer = setInterval(() => this.flush(), 200);
  }
  #reset() { this.seq = 0; this.out = []; this.inSeq = 0; this.lastN = -1; this.seen = this.now(); }
  get silence() { return this.remote ? this.now() - this.seen : 0; }
  emit(t, d) { if (!this.remote) return; this.out.push([++this.seq, t, d ?? null]); this.flush(); }
  flush() {
    this.transport.send({ r: this.role, sid: this.sid, to: this.remote || '', n: ++this.n, ack: this.inSeq, h: this.H, st: this.state, out: this.out.slice(0, 20) });
  }
  receive(p) {
    if (!p || typeof p !== 'object' || p.r === this.role || typeof p.sid !== 'string' || this.banned.has(p.sid)) return;
    if (p.to && p.to !== this.sid) { if (this.role === 'g' && (!this.remote || this.remote === p.sid)) this.onFull(); return; }
    let fresh = false;
    if (p.sid !== this.remote) {
      if (this.remote && this.silence < 6000) return;
      if (p.to && this.remote) return;
      this.#reset(); this.remote = p.sid; fresh = true;
    }
    if (!(p.n > this.lastN)) return;
    this.lastN = p.n; this.seen = this.now();
    if (Number.isFinite(p.h)) this.peerH = p.h;
    if (fresh) { this.onPeer(); this.flush(); }
    if (p.to !== this.sid) return;
    this.out = this.out.filter(e => e[0] > p.ack);
    this.onState(p.st);
    const before = this.inSeq;
    for (const e of Array.isArray(p.out) ? p.out : []) if (e?.[0] === this.inSeq + 1) {
      this.inSeq++;
      this.onEvent(e[1], e[2]);
      if (this.remote !== p.sid) return;
    }
    if (this.inSeq !== before) this.flush();
  }
  forget() { if (this.remote) this.banned.add(this.remote); this.remote = null; this.#reset(); }
  close() { clearInterval(this.timer); this.transport.close(); }
}

// --- Transports : { send(packet), close(), onPacket }. open*(code, role, status) ---

// Deux onglets du même navigateur (?local), pour les essais.
async function openLocal(code) {
  const ch = new BroadcastChannel('vis-a-vis-' + code);
  const t = { onPacket() {}, send: p => ch.postMessage(p), close: () => ch.close() };
  ch.onmessage = e => t.onPacket(e.data);
  return t;
}

// Page hébergée sur claude.ai : salon temps réel de la plateforme.
async function openRoom(code) {
  const room = await Promise.race([window.claude.use('room'), new Promise(r => setTimeout(r, 25000, null))]);
  if (!room) throw new Error('Le salon temps réel est indisponible. Connecte-toi à claude.ai sur les deux téléphones, puis recharge la page.');
  const r = await room.join('vav-' + code.toLowerCase());
  const t = { onPacket() {}, send: p => { r.presence({ p }).catch(() => {}); }, close: () => { r.leave().catch(() => {}); } };
  r.onPeers(c => { for (const x of [...c.joined, ...c.updated]) if (!x.sameTab && x.presence?.p) t.onPacket(x.presence.p); });
  return t;
}

// Partout ailleurs : liaison directe WebRTC, PeerJS ne sert qu'à la mise en relation.
const script = src => new Promise((ok, ko) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Impossible de charger ' + src)); document.head.append(s);
});
async function openPeer(code, role, status) {
  if (!window.Peer) await script('./vendor/peerjs.min.js');
  const hostId = 'vis-a-vis-grenouilles-' + code.toLowerCase();
  const conns = new Set(); let closed = false, retry;
  const t = {
    onPacket() {},
    send(p) { for (const c of conns) if (c.open) try { c.send(p); } catch { /* le paquet suivant répètera */ } },
    close() { closed = true; clearTimeout(retry); peer.destroy(); },
  };
  const adopt = c => {
    conns.add(c);
    c.on('data', p => t.onPacket(p));
    const lost = () => { if (conns.delete(c) && role === 'g') again(); };
    c.on('close', lost); c.on('error', lost);
  };
  const dial = () => {
    if (closed) return;
    if (peer.disconnected && !peer.destroyed) peer.reconnect();
    for (const c of conns) c.close();
    conns.clear();
    adopt(peer.connect(hostId, { reliable: true, serialization: 'json' }));
    clearTimeout(retry);
    retry = setTimeout(() => { if (![...conns].some(c => c.open)) dial(); }, 9000);
  };
  const again = () => { clearTimeout(retry); if (!closed) retry = setTimeout(dial, 2000); };
  const peer = role === 'h' ? new window.Peer(hostId) : new window.Peer();
  await new Promise((ok, ko) => {
    const late = setTimeout(() => ko(new Error('Le service de mise en relation ne répond pas. Vérifie ta connexion internet.')), 15000);
    peer.on('open', () => { clearTimeout(late); ok(); });
    peer.on('error', e => {
      if (e.type === 'peer-unavailable') { status('Pas encore de partie avec ce code. Je réessaie…'); again(); }
      else { clearTimeout(late); const err = new Error('Connexion impossible (' + e.type + ').'); err.type = e.type; ko(err); }
    });
  }).catch(e => { t.close(); throw e; });
  peer.on('disconnected', () => { if (!closed) setTimeout(() => { if (!closed && peer.disconnected && !peer.destroyed) peer.reconnect(); }, 1500); });
  if (role === 'h') peer.on('connection', adopt); else dial();
  return t;
}

export const onClaude = () => typeof window.claude?.use === 'function';
export function openTransport(code, role, status) {
  if (new URLSearchParams(location.search).has('local')) return openLocal(code);
  return onClaude() ? openRoom(code) : openPeer(code, role, status);
}
