'use strict';
// Pixel-Art-Szenen für den Hintergrund: Großstadt, Strand, Kleinstadt.
// Alles wird prozedural auf eine kleine Leinwand (128 × 100 Pixel) gezeichnet und hochskaliert.
(function () {
  const W = 128, H = 100, HORIZON = 70;

  // ---------- Farben ----------
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const toHex = (c) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));

  // Himmelsbänder von oben nach unten
  const SKIES = {
    night: ['#05071a', '#0a0f2e', '#111a45', '#1b2558', '#26306a'],
    dawn: ['#1f1d4a', '#4a3470', '#8a4a78', '#d4706a', '#f3a76b'],
    day: ['#2f7fe0', '#4b95ea', '#69abf0', '#8cc2f5', '#b4d9f8'],
    dusk: ['#2a1a4a', '#6a2f5e', '#b44a5a', '#ec7a4f', '#f8b25c'],
  };
  const OVERCAST = {
    night: ['#0a0c14', '#10131e', '#161a28', '#1d2232', '#242a3c'],
    dawn: ['#2c2a3e', '#463e56', '#6a5a6c', '#8e7478', '#a88a80'],
    day: ['#5c6878', '#6c7888', '#7e8a9a', '#909cab', '#a4aebc'],
    dusk: ['#2c2236', '#4a3446', '#6e4a54', '#8e5e5a', '#a8735e'],
  };
  // Tönung der Landschaft je Tageszeit
  const TINT = {
    night: ['#0b1030', 0.72],
    dawn: ['#3a2850', 0.42],
    day: ['#ffffff', 0],
    dusk: ['#3a1838', 0.5],
  };

  function palette(phase, weather) {
    const overcast = ['cloudy', 'rain', 'snow', 'fog'].includes(weather);
    const sky = overcast ? OVERCAST[phase] : SKIES[phase];
    let [tint, amt] = TINT[phase];
    if (overcast && phase === 'day') { tint = '#55606e'; amt = 0.3; }
    const t = (c) => amt ? mix(c, tint, amt) : c;
    return {
      phase, weather, overcast, sky, t,
      cloudLight: overcast ? mix(sky[2], '#ffffff', phase === 'night' ? 0.08 : 0.25) : (phase === 'day' ? '#ffffff' : mix(sky[3], '#ffe0d0', 0.4)),
      cloudDark: overcast ? mix(sky[1], '#000000', 0.15) : (phase === 'day' ? '#d6e6f7' : mix(sky[2], '#ffb090', 0.3)),
      litWindow: phase === 'day' ? null : '#f6c25a',
      lit: phase === 'night' ? 0.45 : phase === 'day' ? 0 : 0.25,
    };
  }

  // ---------- Zeichnen ----------
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function draw(canvas, scene, phase, weather) {
    const ctx = canvas.getContext('2d');
    canvas.width = W; canvas.height = H;
    ctx.imageSmoothingEnabled = false;
    const P = palette(phase, weather);
    const R = rng(scene.length * 7919 + 13);
    const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
    const px = (x, y, c) => rect(x, y, 1, 1, c);

    // Himmel in Bändern mit Schachbrett-Übergängen (klassischer Pixel-Look)
    const bandH = HORIZON / P.sky.length;
    P.sky.forEach((c, i) => rect(0, i * bandH, W, bandH + 1, c));
    for (let i = 1; i < P.sky.length; i++) {
      const y = Math.round(i * bandH);
      for (let x = 0; x < W; x++) {
        if (x % 2 === 0) px(x, y - 1, P.sky[i]);
        if (x % 2 === 1) px(x, y, P.sky[i - 1]);
        if (x % 4 === 0) px(x, y - 2, P.sky[i]);
      }
    }

    // Sterne
    if (phase === 'night' && !P.overcast) {
      for (let i = 0; i < 40; i++) {
        const x = Math.floor(R() * W), y = Math.floor(R() * 45);
        px(x, y, R() > 0.8 ? '#ffffff' : '#9aa8d8');
      }
    }

    // Sonne oder Mond
    const disc = (cx, cy, r, c) => {
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) px(cx + x, cy + y, c);
    };
    if (!P.overcast || weather === 'fog') {
      if (phase === 'day') { disc(100, 15, 7, '#fff3c4'); disc(100, 15, 5, '#fffbe6'); }
      if (phase === 'dawn') { disc(32, 62, 11, '#ffd27a'); disc(32, 62, 8, '#ffe6a8'); }
      if (phase === 'dusk') { disc(92, 60, 12, '#ffb35a'); disc(92, 60, 9, '#ffd08a'); }
      if (phase === 'night') { disc(102, 14, 5, '#e8ecff'); disc(104, 13, 4, P.sky[0]); }
    }

    // Wolken (gestapelte Pixelrechtecke)
    const cloud = (x, y, w) => {
      rect(x + 3, y, w - 6, 2, P.cloudLight);
      rect(x + 1, y + 2, w - 2, 2, P.cloudLight);
      rect(x, y + 4, w, 2, P.cloudDark);
      rect(x + 2, y + 6, w - 4, 1, P.cloudDark);
    };
    const nClouds = { clear: 2, partly: 4, cloudy: 9, rain: 10, snow: 9, fog: 8 }[weather] ?? 2;
    for (let i = 0; i < nClouds; i++) {
      const w = 14 + Math.floor(R() * 22);
      cloud(Math.floor(R() * (W + 10)) - 10, 3 + Math.floor(R() * (P.overcast ? 30 : 34)), w);
    }

    ({ city: drawCity, beach: drawBeach, town: drawTown }[scene] || drawTown)(ctx, P, R, rect, px);

    // Nebel: helle Schleier über der Szene
    if (weather === 'fog') {
      ctx.globalAlpha = 0.35;
      for (let y = 40; y < H; y += 3) rect(0, y, W, 2, P.cloudLight);
      ctx.globalAlpha = 1;
    }
  }

  function windows(rect, px, P, R, x, y, w, h, lit, dayColor) {
    for (let wy = y + 3; wy < y + h - 2; wy += 3) {
      for (let wx = x + 2; wx < x + w - 2; wx += 3) {
        if (P.litWindow && R() < lit) px(wx, wy, P.litWindow);
        else if (P.phase === 'day' && R() < 0.6) px(wx, wy, dayColor);
      }
    }
  }

  // Großstadt: zwei Ebenen Hochhäuser mit Fenstern
  function drawCity(ctx, P, R, rect, px) {
    const far = P.t('#5b6c8a'), mid = P.t('#2e3a52'), near = P.t('#1c2436');
    // Hintere Silhouette
    for (let x = 0; x < 128;) {
      const w = 6 + Math.floor(R() * 8), h = 12 + Math.floor(R() * 18);
      rect(x, 72 - h, w, h + 30, far);
      x += w;
    }
    // Mittlere Reihe
    for (let x = -2; x < 128;) {
      const w = 9 + Math.floor(R() * 10), h = R() < 0.25 ? 40 + Math.floor(R() * 14) : 18 + Math.floor(R() * 20);
      const top = 78 - h;
      rect(x, top, w, h + 30, mid);
      if (R() < 0.3) rect(x + Math.floor(w / 2), top - 6, 1, 6, mid); // Antenne
      if (R() < 0.3) rect(x + 2, top - 2, w - 4, 2, mid); // Stufe
      windows(rect, px, P, R, x, top, w, h, P.lit, P.t('#8fb3d9'));
      x += w + (R() < 0.3 ? 1 : 0);
    }
    // Vordere Gebäude, niedriger
    for (let x = 0; x < 128;) {
      const w = 12 + Math.floor(R() * 14), h = 10 + Math.floor(R() * 12);
      rect(x, 86 - h, w, h + 20, near);
      windows(rect, px, P, R, x, 86 - h, w, h, P.lit * 0.8, P.t('#6f8db3'));
      x += w + 2;
    }
    rect(0, 92, 128, 8, P.t('#141a26'));
  }

  // Strand: Meer, Hügel, Palmen, Boot
  function drawBeach(ctx, P, R, rect, px) {
    const hill = P.t('#3f7a7a'), water = P.t('#1f6f8b'), waterLight = P.t('#4fa3b8'), sand = P.t('#e3c48a'), sandDark = P.t('#c9a46a');
    const palm = P.phase === 'day' ? '#1f5a3a' : P.t('#16343a'), trunk = P.phase === 'day' ? '#6b4a2a' : P.t('#2a2a30');
    // Hügel am Horizont
    for (let x = 0; x < 128; x++) {
      const h = Math.max(0, 10 - Math.abs(x - 14) * 0.45) + Math.max(0, 8 - Math.abs(x - 112) * 0.5);
      if (h > 0) rect(x, 66 - h, 1, h, hill);
    }
    // Wasser
    rect(0, 66, 128, 18, water);
    for (let y = 67; y < 84; y += 2) {
      for (let i = 0; i < 6; i++) rect(Math.floor(R() * 120), y, 3 + Math.floor(R() * 6), 1, waterLight);
    }
    // Spiegelung von Sonne/Mond
    const refl = P.phase === 'day' ? null : P.phase === 'night' ? '#c8d0f0' : '#ffd08a';
    const rx = P.phase === 'dawn' ? 32 : P.phase === 'dusk' ? 92 : 102;
    if (refl && !P.overcast) for (let y = 67; y < 84; y += 2) rect(rx - 6 + Math.floor(R() * 4), y, 6 + Math.floor(R() * 4), 1, refl);
    // Boot
    const boat = P.t('#2b2b38');
    rect(70, 76, 9, 2, boat); rect(71, 78, 7, 1, boat); rect(74, 68, 1, 8, boat);
    for (let i = 0; i < 6; i++) rect(75, 69 + i, Math.max(1, 5 - i), 1, P.phase === 'day' ? '#f4f1e8' : boat);
    // Sand
    rect(0, 84, 128, 16, sand);
    for (let i = 0; i < 40; i++) px(Math.floor(R() * 128), 85 + Math.floor(R() * 14), sandDark);
    // Vögel
    const bird = P.t('#20202a');
    [[50, 22], [58, 18], [64, 24]].forEach(([x, y]) => { px(x, y, bird); px(x + 1, y + 1, bird); px(x + 2, y, bird); px(x - 1, y - 1, bird); px(x + 3, y - 1, bird); });
    // Palmen
    const drawPalm = (bx, by, lean, height, flip) => {
      let tx = bx, ty = by;
      for (let i = 0; i < height; i++) {
        const x = bx + lean * Math.pow(i / height, 2) * 8;
        rect(x, by - i, 3, 1, trunk);
        if (i % 3 === 0) px(x + (flip ? 0 : 2), by - i, P.t('#4a3420'));
        tx = x; ty = by - i;
      }
      tx = Math.round(tx) + 1;
      const angles = [-170, -140, -110, -75, -40, -10, 15, 160, 195];
      for (const deg of angles) {
        const ang = deg * Math.PI / 180, L = 15 + Math.floor(R() * 4);
        for (let t = 0; t < L; t++) {
          const x = tx + Math.cos(ang) * t * 1.1;
          const y = ty - Math.sin(ang) * t * 0.7 + 0.045 * t * t;
          rect(x, y, 2, t < L * 0.5 ? 2 : 1, palm);
          if (t > 3 && t % 2 === 0) rect(x, y + 1, 1, 2 + (t > L * 0.6 ? 1 : 0), palm); // Fiederblätter
        }
      }
      rect(tx - 2, ty - 1, 5, 3, palm);
      px(tx - 1, ty + 2, P.t('#5a3a1a')); px(tx + 1, ty + 2, P.t('#5a3a1a'));
    };
    drawPalm(10, 94, 2, 46, false);
    drawPalm(116, 96, -2, 40, true);
    // Felsen
    const rock = P.t('#4a3a3a');
    rect(2, 88, 12, 5, rock); rect(4, 86, 7, 2, rock); rect(106, 90, 14, 4, rock); rect(109, 88, 8, 2, rock);
  }

  // Kleinstadt: Haus mit Garten, Bäume, Zaun
  function drawTown(ctx, P, R, rect, px) {
    const farTree = P.t('#4f8a5a'), tree = P.t('#2f6b3a'), treeLight = P.t('#4c9a4e'), trunk = P.t('#5a3e28');
    const grass = P.t('#4f9a3c'), grassDark = P.t('#3d7f2e'), path = P.t('#d6b77c');
    const wall = P.t('#c9b48a'), wallDark = P.t('#a8926a'), roof = P.t('#b5463a'), roofDark = P.t('#8e3329');
    const fence = P.t('#7a5536'), windowDay = P.t('#9cc8e8');
    // Hintere Baumreihe
    for (let x = -4; x < 132; x += 7) {
      const h = 10 + Math.floor(R() * 8);
      for (let y = 0; y < h; y++) {
        const w = Math.round(7 * Math.sin(Math.PI * (y + 1) / (h + 1))) + 2;
        rect(x - w / 2 + 3, 70 - h + y, w, 1, farTree);
      }
    }
    // Wiese
    rect(0, 70, 128, 30, grass);
    for (let i = 0; i < 60; i++) px(Math.floor(R() * 128), 71 + Math.floor(R() * 28), grassDark);
    // Großer Baum links
    const bigTree = (cx, base, r) => {
      rect(cx - 1, base - 14, 3, 14, trunk);
      for (let y = -r; y <= r; y++) {
        const w = Math.round(Math.sqrt(r * r - y * y) * 1.25);
        rect(cx - w, base - 14 - r + y, w * 2, 1, tree);
      }
      for (let i = 0; i < 18; i++) px(cx - r + Math.floor(R() * r * 2), base - 14 - r * 2 + Math.floor(R() * r * 1.4), treeLight);
    };
    bigTree(18, 82, 10);
    bigTree(118, 80, 8);
    // Haus
    const hx = 58, hy = 58, hw = 34, hh = 22;
    rect(hx, hy, hw, hh, wall);
    for (let y = hy + 2; y < hy + hh; y += 3) rect(hx, y, hw, 1, wallDark); // Holzbretter
    // Dach (Giebel)
    for (let i = 0; i < 14; i++) rect(hx - 3 + i, hy - 1 - i, hw + 6 - i * 2, 1, i % 3 === 0 ? roofDark : roof);
    rect(hx + 24, hy - 16, 4, 8, P.t('#7a4a3a')); // Schornstein
    if (P.phase !== 'day' || P.weather === 'clear') { // Rauch
      const smoke = P.phase === 'night' ? '#3a4260' : '#e8ecf0';
      [[26, -19], [27, -22], [25, -25], [28, -27]].forEach(([dx, dy]) => rect(hx + dx, hy + dy, 2, 2, smoke));
    }
    // Fenster und Tür
    const win = P.litWindow || windowDay;
    const frame = P.t('#f2eee2');
    [[hx + 4, hy + 6], [hx + 24, hy + 6]].forEach(([x, y]) => { rect(x - 1, y - 1, 8, 7, frame); rect(x, y, 6, 5, win); rect(x + 3, y, 1, 5, frame); });
    rect(hx + 14, hy + 9, 6, 13, P.t('#6a4a32'));
    px(hx + 18, hy + 15, P.t('#e0c070'));
    rect(hx + 11, hy + 3, 12, 2, roofDark); // Vordach
    // Weg
    for (let y = 80; y < 100; y++) {
      const w = 6 + (y - 80) * 0.6;
      rect(hx + 17 - w / 2, y, w, 1, path);
    }
    // Beete mit Blumen
    const flowers = [P.t('#e2483d'), P.t('#f2c94c'), P.t('#e86fa6'), P.t('#ffffff')];
    for (let i = 0; i < 30; i++) {
      const x = 4 + Math.floor(R() * 120), y = 84 + Math.floor(R() * 8);
      if (Math.abs(x - (hx + 17)) < 8) continue;
      rect(x, y, 1, 2, grassDark);
      px(x, y - 1, flowers[i % flowers.length]);
    }
    // Zaun
    rect(0, 88, 128, 1, fence); rect(0, 92, 128, 1, fence);
    for (let x = 2; x < 128; x += 6) if (Math.abs(x - (hx + 17)) > 6) rect(x, 86, 2, 10, fence);
  }

  // ---------- Steuerung ----------
  const canvas = document.getElementById('scene');
  let last = '';
  function render() {
    const scene = window.Sky ? window.Sky.scene() : 'none';
    const phase = document.body.dataset.phase;
    const weather = document.body.dataset.weather || 'clear';
    if (!canvas || !phase || scene === 'none') {
      document.body.removeAttribute('data-scene');
      last = '';
      return;
    }
    const key = `${scene}|${phase}|${weather}`;
    document.body.dataset.scene = scene;
    if (key === last) return;
    last = key;
    draw(canvas, scene, phase, weather);
  }
  window.Scene = { render };
  // Neu zeichnen, wenn sich Tageszeit, Wetter oder Szene ändert
  new MutationObserver(render).observe(document.body, { attributes: true, attributeFilter: ['data-phase', 'data-weather', 'data-scene-pref'] });
  render();
})();
