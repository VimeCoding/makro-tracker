'use strict';
// Pixel-Art-Szenen für den Hintergrund: Großstadt, Strand, Kleinstadt.
// Prozedural auf eine kleine Leinwand (128 Pixel breit) gezeichnet und hochskaliert.
// Ruhende Teile liegen in einem Zwischenbild, bewegte Teile (Wolken, Autos, Wellen, Rauch,
// Regen, Feuerwerk …) werden ca. 10-mal pro Sekunde darüber gezeichnet.
(function () {
  const W = 128, BASE_H = 100, HORIZON = 70;

  // ---------- Einstellungen ----------
  const PREF_KEY = 'makros-bg';
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DEFAULTS = { style: 'parallax', anim: !reduceMotion, season: 'auto', progress: true, bright: 85 };
  let prefs = loadPrefs();
  function loadPrefs() {
    try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(PREF_KEY)) || {}); } catch { return Object.assign({}, DEFAULTS); }
  }
  function savePrefs() { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); }

  function seasonNow() {
    if (prefs.season !== 'auto') return prefs.season;
    let m = new Date().getMonth(); // 0 = Januar
    try { const loc = JSON.parse(localStorage.getItem('makros-loc')); if (loc && loc.lat < 0) m = (m + 6) % 12; } catch { /* egal */ }
    return ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][m];
  }

  // ---------- Farben ----------
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const toHex = (c) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));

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
  const TINT = { night: ['#0b1030', 0.72], dawn: ['#3a2850', 0.42], day: ['#ffffff', 0], dusk: ['#3a1838', 0.5] };

  function palette(phase, weather, season) {
    const overcast = ['cloudy', 'rain', 'snow', 'fog'].includes(weather);
    const sky = overcast ? OVERCAST[phase] : SKIES[phase];
    let [tint, amt] = TINT[phase];
    if (overcast && phase === 'day') { tint = '#55606e'; amt = 0.3; }
    const t = (c) => amt ? mix(c, tint, amt) : c;
    return {
      phase, weather, season, overcast, sky, t,
      cloudLight: overcast ? mix(sky[2], '#ffffff', phase === 'night' ? 0.08 : 0.25) : (phase === 'day' ? '#ffffff' : mix(sky[3], '#ffe0d0', 0.4)),
      cloudDark: overcast ? mix(sky[1], '#000000', 0.15) : (phase === 'day' ? '#d6e6f7' : mix(sky[2], '#ffb090', 0.3)),
      litWindow: phase === 'day' ? null : '#f6c25a',
      lit: phase === 'night' ? 0.45 : phase === 'day' ? 0 : 0.25,
      snow: t(phase === 'day' ? '#eef3f8' : '#dfe6f0'),
      snowShade: t('#bccad8'),
    };
  }

  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function painter(ctx, dy) {
    const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y) + dy, Math.round(w), Math.round(h)); };
    const px = (x, y, c) => rect(x, y, 1, 1, c);
    return { rect, px };
  }

  // ---------- Ruhendes Grundbild ----------
  // o = { scene, phase, weather, season, progress (0…1,3 oder null), H }
  function drawBase(cv, o) {
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const H = o.H, OFF = H - BASE_H;
    const P = palette(o.phase, o.weather, o.season);
    const R = rng(o.scene.length * 7919 + 13);
    const sky = painter(ctx, 0);
    const meta = { OFF, H, P, clouds: [], stars: [], antennas: [], boats: [], chimney: null, road: null };

    // Himmel: Bänder mit Schachbrett-Übergängen. Bei hoher Leinwand mehr Bänder, oben dunkler.
    const skyH = OFF + HORIZON;
    const cols = OFF > 20 ? [mix(P.sky[0], '#000000', o.phase === 'day' ? 0.25 : 0.35), ...P.sky] : P.sky;
    const n = Math.max(cols.length, Math.round(skyH / 14));
    const bands = [];
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1) * (cols.length - 1), k = Math.min(cols.length - 2, Math.floor(f));
      bands.push(mix(cols[k], cols[k + 1], f - k));
    }
    const bandH = skyH / n;
    bands.forEach((c, i) => sky.rect(0, i * bandH, W, bandH + 1, c));
    for (let i = 1; i < n; i++) {
      const y = Math.round(i * bandH);
      for (let x = 0; x < W; x++) {
        if (x % 2 === 0) sky.px(x, y - 1, bands[i]);
        else sky.px(x, y, bands[i - 1]);
        if (x % 4 === 0) sky.px(x, y - 2, bands[i]);
      }
    }

    // Sterne (funkeln später in der Bewegungsebene)
    if (o.phase === 'night' && !P.overcast) {
      const count = 40 + Math.round(OFF / 3);
      for (let i = 0; i < count; i++) {
        const s = { x: Math.floor(R() * W), y: Math.floor(R() * (OFF + 45)), c: R() > 0.8 ? '#ffffff' : '#9aa8d8', k: R() * 6.28 };
        sky.px(s.x, s.y, s.c);
        if (R() < 0.25) meta.stars.push(s);
      }
    }

    // Sonne oder Mond
    const disc = (cx, cy, r, c) => {
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) sky.px(cx + x, cy + y, c);
    };
    const high = Math.round(OFF * 0.45);
    if (!P.overcast || o.weather === 'fog') {
      if (o.phase === 'day') { disc(100, 15 + high, 7, '#fff3c4'); disc(100, 15 + high, 5, '#fffbe6'); }
      if (o.phase === 'dawn') { disc(32, 62 + OFF, 11, '#ffd27a'); disc(32, 62 + OFF, 8, '#ffe6a8'); }
      if (o.phase === 'dusk') { disc(92, 60 + OFF, 12, '#ffb35a'); disc(92, 60 + OFF, 9, '#ffd08a'); }
      if (o.phase === 'night') { disc(102, 14 + high, 5, '#e8ecff'); disc(104, 13 + high, 4, bands[Math.floor((13 + high) / bandH)] || P.sky[0]); }
    }

    // Wolken: nur Positionen merken, gezeichnet werden sie (ziehend) in der Bewegungsebene
    const nClouds = Math.round(({ clear: 2, partly: 4, cloudy: 9, rain: 10, snow: 9, fog: 8 }[o.weather] ?? 2) * (1 + OFF / 200));
    for (let i = 0; i < nClouds; i++) {
      meta.clouds.push({ x: R() * (W + 40) - 20, y: 3 + Math.floor(R() * (OFF + (P.overcast ? 30 : 34))), w: 14 + Math.floor(R() * 22), v: 0.6 + R() * 0.8 });
    }

    const land = painter(ctx, OFF);
    ({ city: drawCity, beach: drawBeach, town: drawTown }[o.scene] || drawTown)(land, P, R, o.progress, meta);
    return meta;
  }

  function windows(g, P, R, x, y, w, h, lit, dayColor) {
    for (let wy = y + 3; wy < y + h - 2; wy += 3) {
      for (let wx = x + 2; wx < x + w - 2; wx += 3) {
        if (P.litWindow && R() < lit) g.px(wx, wy, P.litWindow);
        else if (P.phase === 'day' && R() < 0.6) g.px(wx, wy, dayColor);
      }
    }
  }

  // Laubfarben je Jahreszeit
  function foliage(P) {
    return {
      spring: { leaf: P.t('#4f9a4a'), light: P.t('#7cc45e'), bloom: P.t('#f6b3d0') },
      summer: { leaf: P.t('#2f6b3a'), light: P.t('#4c9a4e'), bloom: null },
      autumn: { leaf: P.t('#b8562a'), light: P.t('#e8a03a'), bloom: null },
      winter: { leaf: null, light: null, bloom: null },
    }[P.season];
  }

  // Kleiner Straßenbaum
  function smallTree(g, P, R, cx, base, size) {
    const f = foliage(P), trunk = P.t('#4a3424');
    g.rect(cx, base - size - 2, 1, size + 2, trunk);
    if (!f.leaf) { // Winter: kahle Äste mit Schnee
      g.px(cx - 1, base - size, trunk); g.px(cx - 2, base - size - 1, trunk); g.px(cx + 1, base - size - 1, trunk); g.px(cx + 2, base - size - 2, trunk);
      g.px(cx - 2, base - size - 2, P.snow); g.px(cx + 2, base - size - 3, P.snow);
      return;
    }
    for (let y = -size; y <= 0; y++) {
      const w = Math.round(Math.sqrt(Math.max(0, size * size - (y + size / 2) ** 2 * 3)) * 0.8) + 1;
      g.rect(cx - w + 1, base - size - 3 + y + size / 2, w * 2 - 1, 1, f.leaf);
    }
    for (let i = 0; i < size; i++) g.px(cx - size / 2 + Math.floor(R() * size), base - size * 1.4 + Math.floor(R() * size * 0.7), f.bloom || f.light);
  }

  // Großstadt: zwei Ebenen Hochhäuser, ein Hochhaus im Bau (wächst mit dem Tagesfortschritt)
  function drawCity(g, P, R, prog, meta) {
    const far = P.t('#5b6c8a'), mid = P.t('#2e3a52'), near = P.t('#1c2436');
    const winter = P.season === 'winter';
    const p = prog == null ? 1 : prog;
    for (let x = 0; x < W;) {
      const w = 6 + Math.floor(R() * 8), h = 12 + Math.floor(R() * 18);
      g.rect(x, 72 - h, w, h + 30, far);
      if (winter) g.rect(x, 72 - h, w, 1, mix(far, '#ffffff', 0.5));
      x += w;
    }
    // Baustelle mitten in der Skyline
    const bx = 56, bw = 13, maxH = 60;
    const built = Math.round(6 + Math.min(1, p) * (maxH - 6));
    for (let x = -2; x < W;) {
      const w = 9 + Math.floor(R() * 10), h = R() < 0.25 ? 40 + Math.floor(R() * 14) : 18 + Math.floor(R() * 20);
      const top = 78 - h;
      if (x + w > bx - 1 && x < bx + bw + 1) { x += w; continue; } // Platz für die Baustelle
      g.rect(x, top, w, h + 30, mid);
      if (R() < 0.3) { g.rect(x + Math.floor(w / 2), top - 6, 1, 6, mid); meta.antennas.push([x + Math.floor(w / 2), top - 7]); }
      if (R() < 0.3) g.rect(x + 2, top - 2, w - 4, 2, mid);
      if (winter) g.rect(x, top, w, 1, P.snow);
      const lit = P.lit * (prog == null ? 1 : 0.35 + Math.min(1.2, p) * 0.8);
      windows(g, P, R, x, top, w, h, lit, P.t('#8fb3d9'));
      x += w + (R() < 0.3 ? 1 : 0);
    }
    // Das wachsende Hochhaus
    const top = 78 - built, tower = P.t('#34425e');
    g.rect(bx, top, bw, built + 30, tower);
    for (let wy = top + 3; wy < 76; wy += 3) for (let wx = bx + 2; wx < bx + bw - 1; wx += 3) {
      if (P.litWindow) { if (R() < 0.7) g.px(wx, wy, P.litWindow); } else g.px(wx, wy, P.t('#a8c8ea'));
    }
    if (p < 0.9) { // Kran und Gerüst
      const crane = P.t('#f2b233');
      g.rect(bx, top - 1, bw, 1, P.t('#6a6a6a'));
      g.rect(bx + 2, top - 16, 1, 16, crane);
      g.rect(bx - 8, top - 16, 26, 1, crane);
      g.rect(bx + 15, top - 15, 1, 5, P.t('#5a5a5a'));
      g.rect(bx - 8, top - 15, 3, 2, P.t('#5a5a5a'));
      meta.antennas.push([bx + 2, top - 17]);
    } else { // fertig: Spitze mit Licht
      g.rect(bx + 3, top - 3, bw - 6, 3, tower);
      g.rect(bx + 6, top - 12, 1, 9, tower);
      if (winter) g.rect(bx, top, bw, 1, P.snow);
      meta.antennas.push([bx + 6, top - 13]);
    }
    // Vordere Häuser
    for (let x = 0; x < W;) {
      const w = 12 + Math.floor(R() * 14), h = 10 + Math.floor(R() * 12);
      g.rect(x, 86 - h, w, h + 20, near);
      if (winter) g.rect(x, 86 - h, w, 1, P.snow);
      windows(g, P, R, x, 86 - h, w, h, P.lit * 0.8, P.t('#6f8db3'));
      x += w + 2;
    }
    // Gehweg mit Bäumen, Straße
    g.rect(0, 89, W, 3, winter ? P.snowShade : P.t('#3a4252'));
    for (let x = 8; x < W; x += 24) smallTree(g, P, R, x, 90, 5);
    g.rect(0, 92, W, 8, winter ? P.t('#5a6272') : P.t('#141a26'));
    for (let x = 2; x < W; x += 8) g.rect(x, 95, 4, 1, P.t('#8a8a70'));
    meta.road = { y1: 93, y2: 97 };
  }

  // Strand: Meer, Hügel, Palmen, Sandburg (wächst mit dem Tagesfortschritt)
  function drawBeach(g, P, R, prog, meta) {
    const s = P.season;
    const hill = P.t({ spring: '#4a8a6a', summer: '#3f7a7a', autumn: '#6a7a52', winter: '#4a6a78' }[s]);
    const water = P.t(s === 'winter' ? '#225e7a' : '#1f6f8b');
    const sand = P.t(s === 'winter' ? '#d6c89e' : '#e3c48a'), sandDark = P.t(s === 'winter' ? '#b8aa86' : '#c9a46a');
    const palm = P.phase === 'day' ? '#1f5a3a' : P.t('#16343a'), trunk = P.phase === 'day' ? '#6b4a2a' : P.t('#2a2a30');
    for (let x = 0; x < W; x++) {
      const h = Math.max(0, 10 - Math.abs(x - 14) * 0.45) + Math.max(0, 8 - Math.abs(x - 112) * 0.5);
      if (h > 0) g.rect(x, 66 - h, 1, h, hill);
      if (h > 0 && s === 'winter' && h > 7) g.px(x, 66 - h, P.snow);
    }
    g.rect(0, 66, W, 18, water);
    meta.water = { y1: 67, y2: 84, light: P.t('#4fa3b8') };
    meta.refl = P.overcast || P.phase === 'day' ? null : { c: P.phase === 'night' ? '#c8d0f0' : '#ffd08a', x: P.phase === 'dawn' ? 32 : P.phase === 'dusk' ? 92 : 102 };
    const p = prog == null ? 0.6 : prog;
    meta.boats = [{ x: 70, y: 76, v: 0.4 }];
    if (p >= 0.5) meta.boats.push({ x: 24, y: 72, v: 0.25, small: true });
    if (p >= 1) meta.boats.push({ x: 100, y: 79, v: 0.5 });
    meta.boatColor = P.t('#2b2b38'); meta.sail = P.phase === 'day' ? '#f4f1e8' : P.t('#cfcabc');
    g.rect(0, 84, W, 16, sand);
    for (let i = 0; i < 40; i++) g.px(Math.floor(R() * W), 85 + Math.floor(R() * 14), sandDark);
    meta.bird = P.t('#20202a');
    // Sandburg in Stufen
    const cx = 64, base = 96, wall = P.t('#c8955a'), wallDark = P.t('#8e6236');
    const stage = prog == null ? 5 : Math.min(5, Math.floor(p * 5 + 0.0001));
    g.rect(cx - 12, base, 24, 1, sandDark);
    if (stage === 0) { g.rect(cx - 2, base - 3, 4, 3, P.t('#c0392b')); g.rect(cx - 3, base - 4, 6, 1, P.t('#e74c3c')); } // nur der Eimer
    if (stage >= 1) { g.rect(cx - 10, base - 4, 20, 4, wall); g.rect(cx - 10, base - 1, 20, 1, wallDark); }
    if (stage >= 2) { g.rect(cx - 6, base - 9, 12, 5, wall); g.rect(cx - 1, base - 3, 2, 3, wallDark); }
    if (stage >= 3) { g.rect(cx - 10, base - 10, 4, 6, wall); g.rect(cx + 6, base - 10, 4, 6, wall); }
    if (stage >= 4) {
      for (const tx of [cx - 10, cx + 6]) { g.px(tx, base - 11, wall); g.px(tx + 2, base - 11, wall); g.px(tx + 3, base - 11, wall); }
      g.rect(cx - 2, base - 13, 4, 4, wall);
    }
    if (stage >= 5) { g.rect(cx, base - 19, 1, 6, P.t('#5a4030')); g.rect(cx + 1, base - 19, 4, 2, P.t('#ff5a5a')); }
    // Palmen
    const drawPalm = (bx, by, lean, height, flip) => {
      let tx = bx, ty = by;
      for (let i = 0; i < height; i++) {
        const x = bx + lean * Math.pow(i / height, 2) * 8;
        g.rect(x, by - i, 3, 1, trunk);
        if (i % 3 === 0) g.px(x + (flip ? 0 : 2), by - i, P.t('#4a3420'));
        tx = x; ty = by - i;
      }
      tx = Math.round(tx) + 1;
      // Wedel: gebogene Mittelrippe mit kurzen Fiederblättern nach unten
      const palmLight = P.phase === 'day' ? '#2f7a4a' : P.t('#1e4a48');
      const fronds = [[-1, 1.0, 0.75, 15], [1, 1.0, 0.75, 15], [-1, 1.1, 0.25, 16], [1, 1.1, 0.25, 16],
        [-1, 0.45, 1.0, 11], [1, 0.45, 1.0, 11], [-1, 0.9, -0.15, 12], [1, 0.9, -0.15, 12]];
      for (const [dir, sx, lift, len] of fronds) {
        let px0 = tx, py0 = ty;
        for (let t = 1; t <= len; t++) {
          const x = Math.round(tx + dir * sx * t), y = Math.round(ty - lift * t + 0.035 * t * t);
          // Lücken in der Rippe schließen
          const steps = Math.max(Math.abs(x - px0), Math.abs(y - py0));
          for (let k = 1; k <= steps; k++) g.px(Math.round(px0 + (x - px0) * k / steps), Math.round(py0 + (y - py0) * k / steps), palm);
          px0 = x; py0 = y;
          if (t < len * 0.4) g.px(x, y - 1, palmLight);
          if (t > 1 && t < len - 1) {
            const fl = t < len * 0.7 ? 3 : 2;
            for (let k = 1; k <= fl; k++) g.px(x - dir * Math.floor(k / 2), y + k, t % 2 ? palm : palmLight);
          }
        }
      }
      g.rect(tx - 2, ty - 1, 5, 3, palm);
      g.px(tx - 1, ty + 2, P.t('#6a4420')); g.px(tx + 1, ty + 2, P.t('#6a4420')); g.px(tx, ty + 3, P.t('#5a3a1a'));
    };
    drawPalm(10, 94, 2, 46, false);
    drawPalm(116, 96, -2, 40, true);
    const rock = P.t('#4a3a3a');
    g.rect(2, 88, 12, 5, rock); g.rect(4, 86, 7, 2, rock); g.rect(106, 90, 14, 4, rock); g.rect(109, 88, 8, 2, rock);
  }

  // Kleinstadt: Haus mit Garten. Fortschritt: mehr Blumen (Frühling/Sommer), Kürbisse (Herbst), Schneemann (Winter)
  function drawTown(g, P, R, prog, meta) {
    const s = P.season, winter = s === 'winter';
    const f = foliage(P), trunk = P.t('#5a3e28');
    const farTree = P.t({ spring: '#6aa86a', summer: '#4f8a5a', autumn: '#a0703a', winter: '#3e5a50' }[s]);
    const grass = winter ? P.snow : P.t({ spring: '#5aa83e', summer: '#4f9a3c', autumn: '#8a963a' }[s]);
    const grassDark = winter ? P.snowShade : P.t({ spring: '#469030', summer: '#3d7f2e', autumn: '#6f7a2c' }[s]);
    const path = winter ? P.t('#c8d2dc') : P.t('#d6b77c');
    const wall = P.t('#c9b48a'), wallDark = P.t('#a8926a'), roof = P.t('#b5463a'), roofDark = P.t('#8e3329');
    const fence = P.t('#7a5536'), windowDay = P.t('#9cc8e8');
    // Bei trübem Tag brennt drinnen Licht, das wirkt gemütlicher
    const warm = P.litWindow || (P.overcast ? P.t('#f3c463') : null);
    // Sanfte Hügel in der Ferne
    const hillC = winter ? P.t('#c6d2de') : P.t({ spring: '#86b878', summer: '#77a86e', autumn: '#b09060' }[s]);
    for (let x = 0; x < W; x++) {
      const h = 6 + Math.sin(x / 13) * 3 + Math.sin(x / 5.3 + 1) * 1.2;
      g.rect(x, 66 - h, 1, h + 4, hillC);
    }
    // Kirche mit Turm in der Ferne
    const church = P.t(winter ? '#9aa4b4' : '#a89a8a'), churchRoof = P.t('#6a4a4a');
    g.rect(96, 50, 6, 16, church);
    for (let i = 0; i < 9; i++) g.rect(99 - Math.floor(i / 3), 41 + i, 1 + Math.floor(i / 3) * 2, 1, churchRoof);
    g.rect(99, 37, 1, 4, churchRoof); g.rect(98, 38, 3, 1, churchRoof);
    g.rect(102, 56, 12, 10, church);
    for (let i = 0; i < 4; i++) g.rect(102 + i, 55 - i, 12 - i * 2 + 2, 1, churchRoof);
    g.px(98, 53, warm || P.t('#5a5a6a')); g.px(100, 53, warm || P.t('#5a5a6a'));
    if (winter) { g.rect(102, 52, 10, 1, P.snow); g.px(99, 40, P.snow); }
    for (let x = -4; x < 132; x += 7) {
      const h = 10 + Math.floor(R() * 8);
      for (let y = 0; y < h; y++) {
        const w = Math.round(7 * Math.sin(Math.PI * (y + 1) / (h + 1))) + 2;
        g.rect(x - w / 2 + 3, 70 - h + y, w, 1, farTree);
      }
      if (winter) g.rect(x + 1, 70 - h + 1, 4, 1, P.snow);
    }
    g.rect(0, 70, W, 30, grass);
    for (let i = 0; i < 60; i++) g.px(Math.floor(R() * W), 71 + Math.floor(R() * 28), grassDark);
    // Kleines Nachbarhaus mit blauem Dach
    {
      const nx = 34, ny = 68, nw = 16, nh = 12, nwall = P.t('#e2d6c0'), nroof = P.t('#3d5f8a'), nroofD = P.t('#2c4568');
      g.rect(nx, ny, nw, nh, nwall);
      for (let i = 0; i < 8; i++) g.rect(nx - 2 + i, ny - 1 - i, nw + 4 - i * 2, 1, i % 3 === 0 ? nroofD : nroof);
      if (winter) for (let i = 4; i < 8; i++) g.rect(nx - 2 + i, ny - 1 - i, nw + 4 - i * 2, 1, P.snow);
      g.rect(nx + 3, ny + 3, 4, 3, warm || windowDay); g.rect(nx + 10, ny + 5, 3, 7, P.t('#5a4030'));
      g.rect(nx + 2, ny + 6, 6, 1, P.t('#c0392b'));
      if (!winter) { g.px(nx + 3, ny + 5, P.t('#e86fa6')); g.px(nx + 6, ny + 5, P.t('#f2c94c')); }
    }
    const bigTree = (cx, base, r) => {
      g.rect(cx - 1, base - 14, 3, 14, trunk);
      if (!f.leaf) { // kahl mit Schnee
        const top = base - 14;
        for (let i = 0; i < r + 4; i++) { g.px(cx - 1 - i * 0.7, top - i, trunk); g.px(cx + 1 + i * 0.7, top - i, trunk); }
        g.rect(cx, top - r - 6, 1, r + 6, trunk);
        for (let i = 0; i < 4; i++) { g.px(cx - 4 - i * 1.4, top - 5 - i * 2, trunk); g.px(cx + 4 + i * 1.4, top - 6 - i * 2, trunk); }
        for (let i = 0; i < 10; i++) g.px(cx - r + Math.floor(R() * r * 2), top - Math.floor(R() * r * 1.6), P.snow);
        return;
      }
      for (let y = -r; y <= r; y++) {
        const w = Math.round(Math.sqrt(r * r - y * y) * 1.25);
        g.rect(cx - w, base - 14 - r + y, w * 2, 1, f.leaf);
      }
      for (let i = 0; i < 18; i++) g.px(cx - r + Math.floor(R() * r * 2), base - 14 - r * 2 + Math.floor(R() * r * 1.4), f.light);
      if (f.bloom) for (let i = 0; i < 26; i++) g.px(cx - r + Math.floor(R() * r * 2), base - 14 - r * 2 + Math.floor(R() * r * 2), f.bloom);
    };
    bigTree(18, 82, 10);
    bigTree(118, 80, 8);
    // Haus
    const hx = 58, hy = 58, hw = 34, hh = 22;
    g.rect(hx, hy, hw, hh, wall);
    for (let y = hy + 2; y < hy + hh; y += 3) g.rect(hx, y, hw, 1, wallDark);
    for (let i = 0; i < 14; i++) {
      g.rect(hx - 3 + i, hy - 1 - i, hw + 6 - i * 2, 1, i % 3 === 0 ? roofDark : roof);
      if (winter) { g.rect(hx - 3 + i, hy - 1 - i, 2, 1, P.snow); g.rect(hx + hw + 1 - i, hy - 1 - i, 2, 1, P.snow); if (i > 9) g.rect(hx - 3 + i, hy - 1 - i, hw + 6 - i * 2, 1, P.snow); }
    }
    g.rect(hx + 24, hy - 16, 4, 8, P.t('#7a4a3a'));
    if (winter) g.rect(hx + 24, hy - 17, 4, 1, P.snow);
    meta.chimney = { x: hx + 25, y: hy - 17, c: P.phase === 'night' ? '#4a5272' : P.overcast ? '#c8ccd2' : '#eef1f4' };
    const win = warm || windowDay, frame = P.t('#f2eee2');
    [[hx + 4, hy + 6], [hx + 24, hy + 6]].forEach(([x, y]) => { g.rect(x - 1, y - 1, 8, 7, frame); g.rect(x, y, 6, 5, win); g.rect(x + 3, y, 1, 5, frame); });
    g.rect(hx + 14, hy + 9, 6, 13, P.t('#6a4a32'));
    g.px(hx + 18, hy + 15, P.t('#e0c070'));
    g.rect(hx + 11, hy + 3, 12, 2, winter ? P.snow : roofDark);
    for (let y = 80; y < 100; y++) { const w = 6 + (y - 80) * 0.6; g.rect(hx + 17 - w / 2, y, w, 1, path); }
    // Garten: wächst mit dem Fortschritt
    const p = prog == null ? 0.7 : Math.min(1.2, prog);
    const spots = [];
    const RR = rng(4242);
    for (let i = 0; i < 70; i++) {
      const x = 3 + Math.floor(RR() * 122), y = 82 + Math.floor(RR() * 11);
      if (Math.abs(x - (hx + 17)) < 9) continue;
      spots.push([x, y]);
    }
    if (s === 'spring' || s === 'summer') {
      const flowers = [P.t('#e2483d'), P.t('#f2c94c'), P.t('#e86fa6'), P.t('#ffffff'), P.t('#8a6ff0')];
      const n = Math.round(3 + p * 34);
      spots.slice(0, n).forEach(([x, y], i) => { const c = flowers[i % flowers.length]; g.rect(x, y, 1, 3, grassDark); g.px(x - 1, y - 1, c); g.px(x + 1, y - 1, c); g.px(x, y - 2, c); g.px(x, y, c); g.px(x, y - 1, P.t('#f8e08a')); });
      if (s === 'summer' && p >= 0.5) { // Sonnenblumen
        [[8, 92], [104, 92], [124, 93]].slice(0, p >= 1 ? 3 : p >= 0.75 ? 2 : 1).forEach(([x, y]) => {
          g.rect(x, y - 12, 1, 12, P.t('#3d7f2e')); g.px(x + 1, y - 6, P.t('#3d7f2e'));
          g.rect(x - 1, y - 15, 3, 3, P.t('#f2c94c')); g.px(x, y - 14, P.t('#6a4020'));
        });
      }
    } else if (s === 'autumn') {
      const n = Math.round(1 + p * 7);
      const spotsA = [[10, 90], [30, 92], [44, 88], [96, 90], [108, 93], [122, 89], [4, 94], [84, 94]];
      spotsA.slice(0, n).forEach(([x, y]) => { g.rect(x, y, 4, 3, P.t('#e07a1f')); g.rect(x + 1, y, 1, 3, P.t('#c25e12')); g.px(x + 2, y - 1, P.t('#3d6a2a')); });
      for (let i = 0; i < 30; i++) { const [x, y] = spots[i]; g.px(x, y + 2, [P.t('#c8642a'), P.t('#e0a030'), P.t('#a8402a')][i % 3]); }
    } else { // Winter: Schneemann in Stufen
      const sx = 27, sy = 92;
      const st = prog == null ? 4 : Math.min(4, Math.floor(p * 4 + 0.0001));
      const outline = P.t('#8a9cb4'), white = P.t('#ffffff');
      const ball = (cx, cy, r) => {
        for (let y = -r - 1; y <= r + 1; y++) { const w = Math.round(Math.sqrt(Math.max(0, (r + 1) * (r + 1) - y * y))); g.rect(cx - w, cy + y, w * 2 + 1, 1, outline); }
        for (let y = -r; y <= r; y++) { const w = Math.round(Math.sqrt(r * r - y * y)); g.rect(cx - w, cy + y, w * 2 + 1, 1, white); }
        g.rect(cx + 1, cy + r - 1, r, 1, P.snowShade); g.rect(cx + r - 1, cy, 1, r - 1, P.snowShade);
      };
      if (st >= 1) ball(sx, sy - 4, 5);
      if (st >= 2) ball(sx, sy - 12, 4);
      if (st >= 3) { ball(sx, sy - 18, 3); g.px(sx - 1, sy - 19, P.t('#202020')); g.px(sx + 1, sy - 19, P.t('#202020')); g.rect(sx + 1, sy - 18, 2, 1, P.t('#f07a1f')); }
      if (st >= 4) { g.rect(sx - 3, sy - 22, 7, 1, P.t('#202020')); g.rect(sx - 2, sy - 26, 5, 4, P.t('#202020')); g.rect(sx - 4, sy - 15, 9, 1, P.t('#c0392b')); g.px(sx - 7, sy - 13, P.t('#5a3e28')); g.px(sx - 6, sy - 12, P.t('#5a3e28')); g.px(sx + 6, sy - 12, P.t('#5a3e28')); g.px(sx + 7, sy - 13, P.t('#5a3e28')); }
      if (st === 0) { g.rect(sx - 2, sy - 1, 5, 2, P.snowShade); } // erst ein Schneehaufen
    }
    g.rect(0, 88, W, 1, fence); g.rect(0, 92, W, 1, fence);
    for (let x = 2; x < W; x += 6) if (Math.abs(x - (hx + 17)) > 6) { g.rect(x, 86, 2, 10, fence); if (winter) g.rect(x, 85, 2, 1, P.snow); }
    // Briefkasten am Weg
    g.rect(86, 82, 1, 6, P.t('#4a3424')); g.rect(84, 79, 5, 3, P.t('#d8a530')); g.px(88, 79, P.t('#c0392b'));
    if (winter) g.rect(84, 78, 5, 1, P.snow);
    // Gartenlaterne, nachts und bei trübem Wetter an
    g.rect(52, 76, 1, 11, P.t('#2a2a30')); g.rect(51, 74, 3, 2, P.t('#2a2a30'));
    meta.lamp = { x: 52, y: 75, on: P.phase !== 'day' || P.overcast };
    g.px(52, 75, meta.lamp.on ? '#ffe7a0' : P.t('#cfd6dc'));
    // Bank rechts
    const bench = P.t('#8a5a36');
    g.rect(96, 82, 10, 1, bench); g.rect(96, 80, 10, 1, bench); g.rect(97, 83, 1, 2, bench); g.rect(104, 83, 1, 2, bench);
    if (winter) g.rect(96, 79, 10, 1, P.snow);
    // Wäscheleine zwischen Haus und Baum (nicht im Winter und nicht bei Regen)
    meta.laundry = null;
    if (!winter && P.weather !== 'rain') {
      g.rect(98, 66, 1, 13, P.t('#6a4a32')); g.rect(113, 66, 1, 13, P.t('#6a4a32'));
      g.rect(98, 67, 16, 1, P.t('#e6e6e6'));
      meta.laundry = [[100, P.t('#e2483d')], [104, P.t('#ffffff')], [108, P.t('#4a90e2')]];
    }
    // Vogelhaus am linken Baum
    g.rect(12, 70, 1, 4, P.t('#4a3424')); g.rect(10, 66, 5, 4, P.t('#c08040')); g.rect(9, 65, 7, 1, P.t('#8e3329')); g.px(12, 67, P.t('#2a1a10'));
    if (winter) g.rect(9, 64, 7, 1, P.snow);
    meta.cat = { x: 110, y: 85, c: P.t(winter ? '#3a3a40' : '#2a2a30'), eye: P.phase === 'day' ? null : '#c8f060' };
    meta.bird = P.t('#20202a');
    meta.garden = { y1: 60, y2: 90 };
  }

  // ---------- Bewegte Ebene ----------
  const FW_COLORS = ['#ff5a5a', '#ffd24a', '#5ae0ff', '#b8f53c', '#ff7ad9', '#ffffff'];
  function frame(ctx, base, o, meta, t) {
    const { OFF, H, P } = meta;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, 0, 0);
    const sky = painter(ctx, 0), land = painter(ctx, OFF);

    // funkelnde Sterne
    meta.stars.forEach((s) => { if (Math.sin(t * 2.2 + s.k * 3) > 0.55) sky.px(s.x, s.y, '#5a6898'); else if (Math.sin(t * 1.7 + s.k) > 0.8) { sky.px(s.x - 1, s.y, '#6a78b0'); sky.px(s.x + 1, s.y, '#6a78b0'); } });

    // Wolken ziehen langsam nach rechts
    meta.clouds.forEach((c) => {
      const span = W + c.w + 20;
      const x = ((c.x + t * c.v + span * 10) % span) - c.w - 10;
      sky.rect(x + 3, c.y, c.w - 6, 2, P.cloudLight);
      sky.rect(x + 1, c.y + 2, c.w - 2, 2, P.cloudLight);
      sky.rect(x, c.y + 4, c.w, 2, P.cloudDark);
      sky.rect(x + 2, c.y + 6, c.w - 4, 1, P.cloudDark);
    });

    if (o.scene === 'city') animateCity(land, meta, t);
    if (o.scene === 'beach') animateBeach(land, meta, t);
    if (o.scene === 'town') animateTown(land, meta, t, o);

    // Feuerwerk, wenn das Tagesziel erreicht ist (90–115 %)
    if (o.progress != null && o.progress >= 0.9 && o.progress <= 1.15) {
      for (let k = 0; k < 3; k++) {
        const cycle = 2.6, tt = t + k * 0.9, n = Math.floor(tt / cycle), age = (tt % cycle) / cycle;
        const Rb = rng(n * 31 + k * 7 + 1);
        const cx = 18 + Rb() * (W - 36), cy = 10 + Rb() * (OFF + 30);
        const col = FW_COLORS[Math.floor(Rb() * FW_COLORS.length)], col2 = FW_COLORS[Math.floor(Rb() * FW_COLORS.length)];
        if (age < 0.25) { // Rakete steigt
          const y = cy + (1 - age / 0.25) * 40;
          sky.px(cx, y, '#ffe6a0'); sky.px(cx, y + 1, '#c08040');
          continue;
        }
        const a = (age - 0.25) / 0.75, r = 3 + a * 15;
        ctx.globalAlpha = Math.max(0, 1 - a * 0.9);
        for (let i = 0; i < 18; i++) {
          const ang = i / 18 * Math.PI * 2;
          const x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r + a * a * 5;
          sky.rect(x, y, 2, 2, i % 2 ? col : col2);
          if (a < 0.6) sky.px(cx + Math.cos(ang) * r * 0.7, cy + Math.sin(ang) * r * 0.7 + a * a * 4, col);
        }
        ctx.globalAlpha = 1;
      }
    }

    // Jahreszeiten-Teilchen: Blätter im Herbst, Blüten im Frühling (nicht am Strand)
    if (o.scene !== 'beach' && (o.season === 'autumn' || o.season === 'spring') && o.weather !== 'rain' && o.weather !== 'snow') {
      const cols = o.season === 'autumn' ? [P.t('#d8662a'), P.t('#e8a83a'), P.t('#b8402a')] : [P.t('#f6b3d0'), P.t('#ffffff'), P.t('#f08cb8')];
      for (let i = 0; i < 12; i++) {
        const Rp = rng(i * 97 + 5), x0 = Rp() * W, sp = 4 + Rp() * 4, ph = Rp() * 10;
        const y = ((Rp() * H + t * sp) % (H + 10)) - 5;
        const x = (x0 + t * 3 + Math.sin(t * 1.3 + ph) * 4 + W) % W;
        sky.px(x, y, cols[i % 3]);
        if (o.season === 'autumn' && Math.sin(t * 3 + ph) > 0) sky.px(x + 1, y, cols[i % 3]);
      }
    }

    // Regen und Schnee in Pixeln
    if (o.weather === 'rain') {
      ctx.globalAlpha = 0.55;
      for (let i = 0; i < 70; i++) {
        const Rp = rng(i * 13 + 3), x = (Rp() * (W + 20) - t * 10 + W * 10) % (W + 20) - 10, y = (Rp() * H + t * 110) % H;
        sky.rect(x, y, 1, 3, P.phase === 'night' ? '#7f8fb8' : '#c8d6e8');
      }
      ctx.globalAlpha = 1;
    }
    if (o.weather === 'snow') {
      for (let i = 0; i < 60; i++) {
        const Rp = rng(i * 17 + 9), x = (Rp() * W + Math.sin(t * 0.8 + i) * 3 + W) % W, y = (Rp() * H + t * (8 + Rp() * 8)) % H;
        sky.px(x, y, '#f4f8ff');
        if (i % 4 === 0) sky.px(x + 1, y, '#f4f8ff');
      }
    }
    if (o.weather === 'fog') {
      ctx.globalAlpha = 0.35;
      for (let y = OFF * 0.5 + 40; y < H; y += 3) sky.rect(Math.sin(t * 0.3 + y) * 4 - 4, y, W + 8, 2, P.cloudLight);
      ctx.globalAlpha = 1;
    }
  }

  function animateCity(g, meta, t) {
    const P = meta.P, night = P.phase !== 'day';
    // blinkende Warnlichter
    meta.antennas.forEach(([x, y], i) => { if (Math.floor(t * 1.4 + i * 0.5) % 2 === 0) g.px(x, y, '#ff3b30'); });
    // Autos auf zwei Spuren
    const carCols = ['#e74c3c', '#f1c40f', '#3498db', '#ecf0f1', '#2ecc71'];
    for (let i = 0; i < 6; i++) {
      const dir = i % 2 ? -1 : 1, lane = dir > 0 ? 96 : 93, sp = 9 + (i * 3.7) % 7;
      const x = dir > 0 ? ((i * 37 + t * sp) % (W + 20)) - 10 : W + 10 - ((i * 53 + t * sp) % (W + 20));
      const body = P.t(carCols[i % carCols.length]);
      g.rect(x, lane, 6, 2, body); g.rect(x + 1, lane - 1, 4, 1, P.t('#9ab0c8'));
      if (night) { g.px(dir > 0 ? x + 6 : x - 1, lane, '#fff2b0'); g.px(dir > 0 ? x - 1 : x + 6, lane + 1, '#ff3b30'); }
    }
  }

  function animateBeach(g, meta, t) {
    const P = meta.P, w = meta.water;
    // Wellenglitzern
    for (let y = w.y1; y < w.y2; y += 2) {
      const Rw = rng(y * 11);
      for (let i = 0; i < 6; i++) {
        const x = (Rw() * 120 + Math.sin(t * 0.9 + y * 0.7 + i) * 3 + (y % 4 ? t * 2 : -t * 2) + W * 4) % W;
        g.rect(x, y, 3 + Math.floor(Rw() * 6), 1, w.light);
      }
    }
    if (meta.refl) for (let y = w.y1; y < w.y2; y += 2) g.rect(meta.refl.x - 6 + Math.round(Math.sin(t * 2 + y) * 2), y, 6 + (y % 3), 1, meta.refl.c);
    // Brandung am Strand
    const surf = Math.round(Math.sin(t * 1.1) * 1.5);
    g.rect(0, 83 + surf, W, 1, mix(w.light, '#ffffff', 0.5));
    // Boote schaukeln und treiben
    meta.boats.forEach((b, i) => {
      const x = Math.round(((b.x + t * b.v) % (W + 30)) - (b.x + t * b.v > W + 10 ? W + 30 : 0));
      const y = b.y + Math.round(Math.sin(t * 1.6 + i * 2));
      const s = b.small ? 0.7 : 1;
      g.rect(x, y, Math.round(9 * s), 2, meta.boatColor); g.rect(x + 1, y + 2, Math.round(7 * s), 1, meta.boatColor);
      g.rect(x + Math.round(4 * s), y - Math.round(8 * s), 1, Math.round(8 * s), meta.boatColor);
      for (let k = 0; k < Math.round(6 * s); k++) g.rect(x + Math.round(4 * s) + 1, y - Math.round(7 * s) + k, Math.max(1, Math.round(5 * s) - k), 1, meta.sail);
    });
    // Vögel fliegen vorbei
    for (let i = 0; i < 3; i++) {
      const x = ((50 + i * 9 + t * 5) % (W + 30)) - 15, y = 20 + i * 3 + Math.sin(t + i) * 2 - meta.OFF * 0.3;
      const up = Math.floor(t * 4 + i) % 2;
      g.px(x, y, meta.bird); g.px(x + 1, y + 1, meta.bird); g.px(x + 2, y, meta.bird);
      g.px(x - 1, y - (up ? 1 : 0), meta.bird); g.px(x + 3, y - (up ? 1 : 0), meta.bird);
    }
  }

  function animateTown(g, meta, t, o) {
    const P = meta.P, c = meta.chimney;
    // Wäsche flattert im Wind
    if (meta.laundry) meta.laundry.forEach(([x, col], i) => {
      const sway = Math.round(Math.sin(t * 3 + i * 1.3));
      g.rect(x + sway * 0.5, 68, 3, 4 + (Math.sin(t * 2.4 + i) > 0 ? 1 : 0), col);
      g.px(x + 3 + sway, 70, col);
    });
    // Katze auf dem Zaun, Schwanz wippt
    if (meta.cat) {
      const k = meta.cat, tail = Math.sin(t * 1.5) > 0.3 ? 1 : 0;
      g.rect(k.x, k.y, 5, 2, k.c); g.rect(k.x + 4, k.y - 2, 3, 2, k.c); g.px(k.x + 4, k.y - 3, k.c); g.px(k.x + 6, k.y - 3, k.c);
      g.px(k.x - 1, k.y + 1 - tail, k.c); g.px(k.x - 2, k.y - tail * 2, k.c); g.px(k.x - 2, k.y - 1 - tail, k.c);
      if (k.eye && Math.sin(t * 0.7) > -0.8) g.px(k.x + 5, k.y - 2, k.eye);
    }
    // Laternenschein flackert leicht
    if (meta.lamp && meta.lamp.on) {
      const a = 0.25 + Math.sin(t * 5) * 0.03;
      g.px(51, 75, `rgba(255,220,140,${a})`); g.px(53, 75, `rgba(255,220,140,${a})`); g.px(52, 77, `rgba(255,220,140,${a})`);
      g.rect(49, 87, 7, 1, `rgba(255,220,140,${a})`);
    }
    // Vögel ziehen vorbei (tagsüber, kein Regen)
    if (P.phase !== 'night' && o.weather !== 'rain') for (let i = 0; i < 3; i++) {
      const x = ((10 + i * 8 + t * 4) % (W + 40)) - 20, y = 30 + i * 3 + Math.sin(t * 0.8 + i) * 2 - meta.OFF * 0.25;
      const up = Math.floor(t * 4 + i) % 2;
      g.px(x, y, meta.bird); g.px(x + 1, y + 1, meta.bird); g.px(x + 2, y, meta.bird);
      g.px(x - 1, y - (up ? 1 : 0), meta.bird); g.px(x + 3, y - (up ? 1 : 0), meta.bird);
    }
    // Rauch aus dem Schornstein
    if (c) for (let i = 0; i < 5; i++) {
      const age = (t * 0.35 + i / 5) % 1;
      const x = c.x + age * 6 + Math.sin(t + i) * 1, y = c.y - age * 16;
      const s = age < 0.4 ? 2 : 3;
      if (age < 0.9) g.rect(x, y, s, s, c.c);
    }
    // Schmetterlinge am Tag, Glühwürmchen in Sommernächten
    if (P.phase === 'day' && !P.overcast && (o.season === 'spring' || o.season === 'summer')) {
      const cols = ['#ffffff', '#f2c94c', '#e86fa6'];
      for (let i = 0; i < 3; i++) {
        const x = (20 + i * 40 + Math.sin(t * 0.5 + i * 2) * 14 + t * 2) % W, y = 80 + Math.sin(t * 0.9 + i) * 5;
        const open = Math.floor(t * 6 + i) % 2;
        g.px(x, y, cols[i]); if (open) { g.px(x - 1, y - 1, cols[i]); g.px(x + 1, y - 1, cols[i]); }
      }
    }
    if (P.phase === 'night' && (o.season === 'summer' || o.season === 'spring') && o.weather !== 'rain') {
      for (let i = 0; i < 10; i++) {
        const Rf = rng(i * 41 + 2);
        const x = (Rf() * W + Math.sin(t * 0.4 + i) * 6 + W) % W, y = 72 + Rf() * 20 + Math.sin(t * 0.6 + i * 3) * 3;
        if (Math.sin(t * 2 + i * 1.7) > 0.2) g.px(x, y, '#d8ff6a');
      }
    }
  }

  // ---------- Steuerung ----------
  const canvas = document.getElementById('scene');
  const base = document.createElement('canvas');
  let opts = null, meta = null, lastKey = '', progress = null, raf = 0, lastTick = 0;
  const t0 = performance.now();
  const STATIC_T = 4.2; // Standbild, wenn Animationen aus sind

  function canvasHeight() {
    if (prefs.style === 'banner') return BASE_H;
    const vw = Math.max(1, window.innerWidth), vh = Math.max(1, window.innerHeight);
    const h = Math.round(W * vh / vw);
    return Math.max(BASE_H, prefs.style === 'parallax' ? Math.round(h * 1.35) : h);
  }

  function applyBody() {
    document.body.dataset.cardstyle = prefs.style;
    document.body.dataset.anim = prefs.anim ? 'on' : 'off';
    document.body.style.setProperty('--scene-bright', String(prefs.bright / 100));
  }

  function render() {
    applyBody();
    const scene = window.Sky ? window.Sky.scene() : 'none';
    const phase = document.body.dataset.phase;
    const weather = document.body.dataset.weather || 'clear';
    if (!canvas || !phase || scene === 'none') {
      document.body.removeAttribute('data-scene');
      lastKey = ''; stop();
      return;
    }
    document.body.dataset.scene = scene;
    const H = canvasHeight();
    const prog = prefs.progress && progress != null ? Math.round(Math.min(1.3, progress) * 20) / 20 : null;
    opts = { scene, phase, weather, season: seasonNow(), progress: prog, H };
    const key = JSON.stringify(opts);
    if (key !== lastKey) {
      lastKey = key;
      base.width = W; base.height = H;
      canvas.width = W; canvas.height = H;
      meta = drawBase(base, opts);
    }
    parallax();
    tick(true);
    if (prefs.anim && !document.hidden) start(); else stop();
  }

  function tick(force) {
    if (!meta) return;
    const now = performance.now();
    if (!force && now - lastTick < 100) return;
    lastTick = now;
    const t = prefs.anim ? (now - t0) / 1000 : STATIC_T;
    frame(canvas.getContext('2d'), base, opts, meta, t);
  }
  function loop() { raf = requestAnimationFrame(loop); tick(false); }
  function start() { if (!raf) raf = requestAnimationFrame(loop); }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  // Parallax: Scrollposition (0 = oben, 1 = ganz unten) als CSS-Variable; ganz unten ist der Boden der Szene zu sehen
  // Moderne Browser (Safari 26+) erledigen das komplett in CSS (scroll-gesteuerte Animation, ruckelfrei).
  // Ältere bekommen die Verschiebung direkt beim Scroll-Ereignis gesetzt.
  const cssParallax = window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()');
  function parallax() {
    if (!canvas || cssParallax) return;
    if (prefs.style !== 'parallax') { canvas.style.transform = ''; return; }
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const p = Math.min(1, Math.max(0, window.scrollY / max));
    canvas.style.transform = `translate3d(0, ${(-25.93 * p).toFixed(3)}%, 0)`;
  }
  window.addEventListener('scroll', parallax, { passive: true });
  let resizeTimer = 0;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 200); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else render(); });

  window.Scene = {
    render,
    setProgress(p) {
      const v = Number.isFinite(p) ? Math.max(0, p) : null;
      if (v === progress) return;
      progress = v; render();
    },
    prefs: () => Object.assign({}, prefs),
    setPref(k, v) { prefs[k] = v; savePrefs(); render(); },
    season: seasonNow,
    // nur für Vorschaubilder/Tests
    _draw(c, o, t) { const b = document.createElement('canvas'); b.width = W; b.height = o.H; const m = drawBase(b, o); c.width = W; c.height = o.H; frame(c.getContext('2d'), b, o, m, t); },
  };
  new MutationObserver(render).observe(document.body, { attributes: true, attributeFilter: ['data-phase', 'data-weather', 'data-scene-pref'] });
  render();
})();
