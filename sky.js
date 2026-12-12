'use strict';
// Dynamischer Himmel im Hintergrund: Tageszeit (Sonnenauf-/untergang) und, wenn erlaubt, aktuelles Wetter.
(function () {
  const LOC_KEY = 'makros-loc';
  const WX_KEY = 'makros-wx';
  const MODE_KEY = 'makros-sky';
  const SCENE_KEY = 'makros-scene';
  const PLACE_KEY = 'makros-place';
  const DEFAULT_LOC = { lat: 51.2, lon: 10.4 }; // Mitte Deutschlands, solange kein Standort freigegeben ist

  const body = document.body;
  const rad = (d) => d * Math.PI / 180;

  // Grobe Sonnenauf-/untergangsberechnung (auf ±15 Minuten genau), falls keine Wetterdaten da sind
  function solarTimes(date, lat, lon) {
    const start = new Date(date.getFullYear(), 0, 0);
    const n = Math.floor((date - start) / 86400000);
    const decl = 23.44 * Math.sin(rad(360 / 365 * (n - 81)));
    const cosH = -Math.tan(rad(lat)) * Math.tan(rad(decl));
    const H = Math.acos(Math.min(1, Math.max(-1, cosH))) * 180 / Math.PI;
    const B = rad(360 / 365 * (n - 81));
    const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // Minuten
    const noonUtc = 12 - lon / 15 - eot / 60;
    const toDate = (hUtc) => {
      const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
      return new Date(d.getTime() + hUtc * 3600000);
    };
    return { sunrise: toDate(noonUtc - H / 15), sunset: toDate(noonUtc + H / 15) };
  }

  function getLoc() {
    try { return JSON.parse(localStorage.getItem(LOC_KEY)) || null; } catch { return null; }
  }
  function getWx() {
    try { return JSON.parse(localStorage.getItem(WX_KEY)) || null; } catch { return null; }
  }

  function weatherKind(code, cloud) {
    if (code === undefined || code === null) return 'clear';
    if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
    if (code === 45 || code === 48) return 'fog';
    if (code === 3 || cloud >= 75) return 'cloudy';
    if (code === 2 || cloud >= 35) return 'partly';
    return 'clear';
  }

  function phaseFor(nowD, sunriseD, sunsetD) {
    const m = 60000;
    const now = nowD.getTime(), sunrise = sunriseD.getTime(), sunset = sunsetD.getTime();
    if (now < sunrise - 75 * m || now > sunset + 75 * m) return 'night';
    if (now < sunrise + 45 * m) return 'dawn';
    if (now > sunset - 60 * m) return 'dusk';
    return 'day';
  }

  async function refreshWeather(force) {
    const loc = getLoc();
    if (!loc) return;
    const cached = getWx();
    if (!force && cached && Date.now() - cached.at < 30 * 60000) return;
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
        '&current=weather_code,cloud_cover,is_day&daily=sunrise,sunset&timezone=auto&forecast_days=1';
      const res = await fetch(url);
      if (!res.ok) throw new Error('http ' + res.status);
      const d = await res.json();
      localStorage.setItem(WX_KEY, JSON.stringify({
        at: Date.now(),
        code: d.current?.weather_code,
        cloud: d.current?.cloud_cover,
        sunrise: d.daily?.sunrise?.[0],
        sunset: d.daily?.sunset?.[0],
        day: dateStr(new Date()),
      }));
      update();
    } catch (e) {
      console.warn('Wetter nicht abrufbar', e);
    }
  }
  function dateStr(d) { return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }

  function update() {
    const mode = localStorage.getItem(MODE_KEY) || 'dynamic';
    if (mode === 'off') { body.removeAttribute('data-phase'); body.removeAttribute('data-weather'); return; }
    const now = new Date();
    const loc = getLoc() || DEFAULT_LOC;
    const wx = getWx();
    let { sunrise, sunset } = solarTimes(now, loc.lat, loc.lon);
    if (wx && wx.day === dateStr(now) && wx.sunrise && wx.sunset) {
      sunrise = new Date(wx.sunrise); sunset = new Date(wx.sunset);
    }
    const phase = phaseFor(now, sunrise, sunset);
    const fresh = wx && Date.now() - wx.at < 3 * 3600000;
    const weather = fresh ? weatherKind(wx.code, wx.cloud) : 'clear';
    body.dataset.phase = phase;
    body.dataset.weather = weather;
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = getComputedStyle(body).getPropertyValue('--sky-top').trim() || '#08080a';
  }

  function getPlace() {
    try { return JSON.parse(localStorage.getItem(PLACE_KEY)) || null; } catch { return null; }
  }
  // Ortstyp über OpenStreetMap bestimmen: Großstadt, Insel/Küste oder Kleinstadt
  async function detectPlace(loc) {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${loc.lat}&lon=${loc.lon}&zoom=10&extratags=1&accept-language=de`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('http ' + res.status);
      const d = await res.json();
      const a = d.address || {};
      const pop = parseInt(String(d.extratags?.population || '').replace(/\D/g, ''), 10) || 0;
      let type = 'town';
      if (a.island || a.archipelago || d.addresstype === 'island') type = 'beach';
      else if (pop >= 100000 || (d.addresstype === 'city' && !pop)) type = 'city';
      const name = a.city || a.town || a.village || a.municipality || a.island || d.name || '';
      localStorage.setItem(PLACE_KEY, JSON.stringify({ lat: loc.lat, lon: loc.lon, type, name, pop }));
    } catch (e) {
      console.warn('Ort nicht erkannt', e);
    }
    body.dataset.scenePref = (localStorage.getItem(SCENE_KEY) || 'auto') + Date.now();
  }

  // Für die Einstellungen
  window.Sky = {
    scene() {
      const pref = localStorage.getItem(SCENE_KEY) || 'auto';
      if (pref !== 'auto') return pref;
      return getPlace()?.type || 'city'; // Ohne Standort: Stadt als Beispiel
    },
    scenePref: () => localStorage.getItem(SCENE_KEY) || 'auto',
    setScene(p) { localStorage.setItem(SCENE_KEY, p); body.dataset.scenePref = p + Date.now(); },
    place: getPlace,
    update,
    hasLocation: () => !!getLoc(),
    mode: () => localStorage.getItem(MODE_KEY) || 'dynamic',
    setMode(m) { localStorage.setItem(MODE_KEY, m); update(); },
    requestLocation() {
      return new Promise((resolve, reject) => {
        if (!navigator.geolocation) { reject(new Error('Standort wird von diesem Browser nicht unterstützt.')); return; }
        navigator.geolocation.getCurrentPosition((pos) => {
          // Auf ca. 10 km gerundet: reicht fürs Wetter und verrät nicht deine genaue Adresse
          const loc = { lat: Math.round(pos.coords.latitude * 10) / 10, lon: Math.round(pos.coords.longitude * 10) / 10 };
          localStorage.setItem(LOC_KEY, JSON.stringify(loc));
          Promise.all([refreshWeather(true), detectPlace(loc)]).then(() => resolve(loc));
        }, (err) => reject(new Error(err.code === 1
          ? 'Standortzugriff abgelehnt. Du kannst ihn in den iPhone-Einstellungen unter Safari > Standort erlauben.'
          : 'Standort konnte nicht ermittelt werden.')), { maximumAge: 3600000, timeout: 15000 });
      });
    },
    forgetLocation() {
      localStorage.removeItem(LOC_KEY); localStorage.removeItem(WX_KEY); localStorage.removeItem(PLACE_KEY);
      update(); body.dataset.scenePref = 'reset' + Date.now();
    },
  };

  update();
  refreshWeather(false);
  if (getLoc() && !getPlace()) detectPlace(getLoc());
  setInterval(update, 5 * 60000);
  setInterval(() => refreshWeather(false), 30 * 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { update(); refreshWeather(false); }
  });
})();
