# Vis-à-Vis

Jeu à deux téléphones, dans le navigateur (iPhone et Android), sans installation ni étape de build.

## Mettre en ligne
Le dossier est un site statique : dépose-le sur n'importe quel hébergeur **https** (Netlify Drop, Cloudflare Pages, GitHub Pages…).
Le https est obligatoire pour l'inclinaison. Les deux téléphones ont besoin d'internet pour se trouver, puis se parlent en direct
(WebRTC, mise en relation par le serveur public gratuit de PeerJS).
Sur claude.ai, le jeu passe automatiquement par le salon temps réel de la plateforme.

En local : `npx serve .`, puis `?local` dans l'adresse pour jouer entre deux onglets. Au clavier : flèches + espace.

## Ajouter un mode
Ajoute un objet à la liste `MODES` de `modes.js`, le bouton du menu apparaît tout seul :

```js
{
  id: 'eclair', name: 'Mort subite', tag: 'Versus', desc: 'Une seule touche suffit.',
  start(g) {},                                 // préparer la manche
  step(g, dt) {                                // 60 fois par seconde, sur chaque écran
    for (const s of g.seeds)
      if (s.o !== g.me && hitFrog(g, s)) { s.dead = true; g.effect('hurt', g.frog.x, g.frog.y, g.me); g.tell('mort'); }
  },
  judge(g, who, type) { if (type === 'mort') g.finish(1 - who); },   // arbitre : créateur seulement
}
```
- `g.toPeer(type, data)` arrive dans `peer(g, type, data)` de l'autre écran.
- `g.tell()` prévient l'arbitre, `g.announce()` informe les deux écrans (`news`), `g.finish(gagnant)` termine.
- Un objet qui voyage n'existe que sur un écran à la fois. Un x reçu se lit `100 - x` : les écrans sont face à face.
- Dessins propres au mode : `drawGame` dans `render.js`.

## Fichiers
`modes.js` règles, `engine.js` grenouilles et graines, `net.js` réseau, `render.js` dessin, `app.js` écrans et commandes.

## Tests
`npm test` (robots sur un réseau qui perd 30 % des paquets) et `node tests/browser.test.cjs [--duel] [--peer | --room]` (Playwright).
