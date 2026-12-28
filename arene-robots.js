/* Les robots, dessinés : les six de l'arène, puis Panique, Fougue et Trading. Aucune décision ici. */
(function (root) {
  'use strict';
  const eyes = (x1, x2, y, h = 7) => `<g class="eyes"><rect x="${x1}" y="${y}" width="4" height="${h}" rx="2"/><rect x="${x2}" y="${y}" width="4" height="${h}" rx="2"/></g>`;
  const visor = '<rect x="13" y="20" width="22" height="13" rx="6.5" class="dark"/>';
  const DRAW = {
    radar: `<g class="dish"><path d="M13 5a11.5 11.5 0 0 0 22 0z" class="body"/><path d="M24 5V1.5" class="wire"/><circle cx="24" cy="1.6" r="1.6" class="lamp"/></g><path d="M24 12v4" class="wire"/><rect x="9" y="15" width="30" height="26" rx="10" class="body"/>${visor}${eyes(18, 26, 23)}`,
    fusee: `<g class="flame"><path d="M16 40h5.4L18.7 47z"/><path d="M26.6 40H32l-2.7 7z"/><path d="M20.6 40h6.8L24 47.6z"/></g><path d="M4.5 40 10 26v14zM43.5 40 38 26v14z" class="deep"/><path d="M24 1.5c8 4.6 14.6 12 14.6 22V34a7 7 0 0 1-7 7H16.4a7 7 0 0 1-7-7V23.5c0-10 6.6-17.4 14.6-22z" class="body"/>${visor}${eyes(18, 26, 23)}`,
    plongeur: `<path d="M37 27h2.5a3.5 3.5 0 0 0 3.5-3.5V6" class="tube"/><rect x="9" y="11" width="29" height="30" rx="11" class="body"/><rect x="11" y="17" width="25" height="17" rx="8.5" class="rim"/><rect x="14" y="20" width="19" height="11" rx="5.5" class="dark"/>${eyes(17.5, 25.5, 22.5, 6)}<path d="M14 45.5q2.5-2.6 5 0t5 0 5 0 5 0" class="wave"/>`,
    surfeur: `<g class="board"><path d="M3 43.5c6-3.4 36-3.4 42 0-6 4.4-36 4.4-42 0z" class="deep"/></g><path d="M13 16C12 7 20 3 30 5c-2 2-2 4 1 6z" class="deep"/><rect x="9" y="12" width="30" height="27" rx="11" class="body"/><path d="M11 20h26v4.5a7 7 0 0 1-7 7h-1a5 5 0 0 1-5-4 5 5 0 0 1-5 4h-1a7 7 0 0 1-7-7z" class="dark"/>${eyes(16, 28, 21.5, 6)}`,
    de: `<rect x="7" y="9" width="34" height="33" rx="8" class="body"/><g class="pips"><circle cx="24" cy="25.5" r="2.7"/><circle cx="15" cy="34.5" r="2.7"/><circle cx="33" cy="34.5" r="2.7"/></g>${eyes(13, 31, 13, 8)}`,
    eleve: `<path d="M10 23c0-6 6-9 14-9s14 3 14 9v9.5a8.5 8.5 0 0 1-8.5 8.5h-11a8.5 8.5 0 0 1-8.5-8.5z" class="body"/><path d="M22 27.5h4" class="glass"/><circle cx="17.8" cy="28" r="5.6" class="lens"/><circle cx="30.2" cy="28" r="5.6" class="lens"/>${eyes(15.8, 28.2, 25.3, 5.5)}<path d="M24 4 45 12.5 24 21 3 12.5z" class="deep"/><g class="tassel"><path d="M40 14.5v8"/><circle cx="40" cy="24" r="2.2"/></g>`,
    panique: `<path d="M24 12V7" class="wire"/><circle cx="24" cy="4.8" r="3" class="bulb"/><rect x="8" y="12" width="32" height="29" rx="10" class="body"/><rect x="12.5" y="16.5" width="23" height="13.5" rx="6" class="dark"/>${eyes(17.5, 26.5, 19.8, 7)}<path d="M15 35.5h5l2-3.2 3.2 5.2 2-2h5.8" class="pulse"/>`,
    fougue: `<path d="M12 29c-8 1-10.5-8-5-10 4-1.2 5.5 4 2.2 5M36 29c8 1 10.5-8 5-10-4-1.2-5.5 4-2.2 5M24 14c-1-7 6-12.5 10-8 2.2 3.2-2 6.6-4.6 4" class="curl"/><path d="M10 39V26a14 14 0 0 1 28 0v13q-4 4-14 4t-14-4z" class="body"/><circle cx="18.5" cy="25.5" r="4.6" class="white"/><circle cx="29.5" cy="25.5" r="4.6" class="white"/><g class="eyes"><rect x="17" y="23.5" width="4" height="5" rx="2"/><rect x="28" y="23.5" width="4" height="5" rx="2"/></g><path d="M20.5 34q3.5 2.6 7 0" class="smile"/>`,
    trading: `<rect x="8" y="9" width="32" height="31" rx="9" class="body"/><rect x="12" y="14" width="24" height="16" rx="5" class="dark"/><g class="candle up"><path d="M19 16v12"/><rect x="16.8" y="18" width="4.4" height="7" rx="1"/></g><g class="candle down"><path d="M29 16v12"/><rect x="26.8" y="20" width="4.4" height="6" rx="1"/></g><path d="M24 35l-5-2.6v5.2zM24 35l5-2.6v5.2z" class="white"/>`,
  };
  /** Le dessin d'un robot. `state` : cherche, tient, dort. */
  const svg = (id, state = 'cherche') => `<svg viewBox="0 0 48 48" class="bot ${id} ${state}" aria-hidden="true">${DRAW[id]}</svg>`;
  /** Couleurs : [sur le terrain sombre, sur une carte claire, foncée]. Cinq couleurs que les daltoniens distinguent ; le Dé, qui sert de témoin, est neutre. */
  const COLORS = { radar: ['#ffd23f', '#d9a400', '#a87b00'], fusee: ['#f0532d', '#d9431f', '#9c2d11'], plongeur: ['#5a8dff', '#2f6fe0', '#2450a8'], surfeur: ['#1fc9a4', '#00a89d', '#0b7f6c'], eleve: ['#e29bff', '#b5179e', '#7b2a8c'], de: ['#e6efe9', '#5b6962', '#9fb0a6'],
    panique: ['#f4ead3', '#cdbb8a', '#8a7a4a'], fougue: ['#43a57a', '#1f6b4a', '#1f6b4a'], trading: ['#6f7bff', '#3a49ff', '#2230b8'] };
  root.Robots = { svg, COLORS };
})(window);
