/* tijd.js: seizoenen, kalender, tijd van de dag en zonnestand.
   Rekent uit hoe het Bos er op een bepaalde datum en tijd uitziet en geeft dat door aan wereld.js (window.zetMoment).
   Bevat ook het paneel "Seizoen & tijd" met een kalender, een klok en een zonnekompas. */
(function () {
  'use strict';
  const LAT = 52.31, LON = 4.83, RAD = Math.PI / 180;
  const klem = (x, a, b) => Math.max(a, Math.min(b, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const mixK = (A, B, t) => [mix(A[0], B[0], t), mix(A[1], B[1], t), mix(A[2], B[2], t)];
  const glad = (x, a, b) => { const t = klem((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const hex = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
  const css = c => '#' + c.map(v => Math.round(klem(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
  const rnd = (h, k) => (Math.imul(h ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b) >>> 0) % 10000 / 10000;

  /* ---------- seizoenen ---------- */
  function lijn(tabel, x) {                 // lineair tussen punten [dag, waarde]
    if (x <= tabel[0][0]) return tabel[0][1];
    for (let i = 1; i < tabel.length; i++) if (x <= tabel[i][0]) { const [x0, y0] = tabel[i - 1], [x1, y1] = tabel[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
    return tabel[tabel.length - 1][1];
  }
  function kleurLijn(tabel, x) {            // idem voor kleuren [dag, 0xRRGGBB]
    for (let i = 1; i < tabel.length; i++) if (x <= tabel[i][0]) { const [x0, c0] = tabel[i - 1], [x1, c1] = tabel[i]; return mixK(hex(c0), hex(c1), klem((x - x0) / (x1 - x0), 0, 1)); }
    return hex(tabel[tabel.length - 1][1]);
  }
  const BLAD = [[0, 0], [96, 0], [112, 0.35], [132, 0.95], [145, 1], [275, 1], [292, 0.8], [312, 0.35], [332, 0.05], [366, 0]];
  const HERFST = [[0, 0], [268, 0], [300, 0.7], [325, 1], [366, 1]];
  const LENTE = [[0, 0], [105, 0], [125, 1], [160, 0.35], [200, 0]];
  const BLOESEM = [[0, 0], [68, 0], [76, 1], [95, 1], [108, 0], [366, 0]];
  const BLOEMEN = [[0, 0], [60, 0.05], [80, 0.6], [110, 1], [200, 1], [250, 0.5], [290, 0.1], [366, 0]];
  const DASLOOK = [[0, 0], [70, 0], [85, 1], [125, 1], [145, 0]];
  const PADDENSTOEL = [[0, 0], [240, 0], [265, 0.6], [290, 1], [330, 0.5], [355, 0.1], [366, 0]];
  const GRAS = [[0, 0xa9b98a], [75, 0xb4cf7e], [110, 0xb9e47a], [170, 0xa9d366], [250, 0xb6c860], [300, 0xc0b564], [340, 0xa9b98a], [366, 0xa9b98a]];
  const HOUT = [[0, 0x8f9c78], [70, 0x97ab6b], [95, 0x7fc060], [150, 0x6fa84a], [250, 0x7a9a45], [290, 0x9a9050], [330, 0x8b7e5a], [366, 0x8f9c78]];
  const WATER = [[0, 0x4e8596], [90, 0x3a9bb0], [170, 0x2f93a3], [260, 0x34869a], [320, 0x42788a], [366, 0x4e8596]];
  const HERFSTKLEUREN = [hex(0xe6b422), hex(0xd9731c), hex(0xc0392b), hex(0xb8860b)];
  const TAKKEN = [0.36, 0.30, 0.26], ZOMERBLAD = [0.42, 0.72, 0.28], LENTEBLAD = [0.62, 0.88, 0.34], BLOESEMROZE = [1, 0.72, 0.82];

  function dagVanJaar(d) { return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5); }
  function seizoenNaam(doy) { return doy >= 79 && doy < 172 ? 'lente' : doy >= 172 && doy < 266 ? 'zomer' : doy >= 266 && doy < 355 ? 'herfst' : 'winter'; }
  function seizoen(datum) {
    const doy = dagVanJaar(datum), blad = lijn(BLAD, doy);
    return {
      doy, naam: seizoenNaam(doy), blad, herfst: lijn(HERFST, doy), lente: lijn(LENTE, doy), bloesem: lijn(BLOESEM, doy),
      bloemen: lijn(BLOEMEN, doy), daslook: lijn(DASLOOK, doy), paddenstoelen: lijn(PADDENSTOEL, doy), lelies: doy >= 140 && doy <= 270,
      gras: css(kleurLijn(GRAS, doy)), hout: css(kleurLijn(HOUT, doy)), water: css(kleurLijn(WATER, doy)),
      bladSchaal: [0.6 + 0.4 * blad, 0.5 + 0.5 * blad]      // [breedte, hoogte] van een loofkroon
    };
  }
  function boomKleur(s, zaad, naald, bijzonder, kers) {    // kleur van een kroon (wordt vermenigvuldigd met de grijstinten van het model)
    const h1 = rnd(zaad, 9), h2 = rnd(zaad, 10), tint = 0.9 + 0.2 * h1;
    if (naald) return [0.12 * tint, 0.4 * tint, 0.18 * tint];
    if (bijzonder) return [0.95, 0.8, 0.25];
    let c = mixK(ZOMERBLAD, LENTEBLAD, s.lente);
    const h = klem(s.herfst * 1.3 - 0.3 * h1, 0, 1);
    c = mixK(c, HERFSTKLEUREN[Math.floor(h2 * 4) % 4], h);
    c = mixK(TAKKEN, c, glad(s.blad, 0.1, 0.7));
    if (kers && s.bloesem > 0) c = mixK(c, h1 < 0.5 ? BLOESEMROZE : [1, 0.93, 0.96], s.bloesem);
    else if (s.bloesem > 0 && h2 < 0.14) c = mixK(c, BLOESEMROZE, s.bloesem);
    return [c[0] * tint, c[1] * tint, c[2] * tint];
  }

  /* ---------- zon ---------- */
  const laatsteZondag = (j, mIdx) => { const d = new Date(Date.UTC(j, mIdx + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.getUTCDate(); };
  function amsterdamVerschil(j, m, d, uur) {          // 1 uur (winter) of 2 uur (zomertijd)
    const t = Date.UTC(j, m - 1, d, Math.floor(uur) - 1), s = Date.UTC(j, 2, laatsteZondag(j, 2), 1), e = Date.UTC(j, 9, laatsteZondag(j, 9), 1);
    return t >= s && t < e ? 2 : 1;
  }
  function zonStand(j, m, d, uur) {
    const utc = uur - amsterdamVerschil(j, m, d, uur);
    const n = Date.UTC(j, m - 1, d) / 864e5 + 2440587.5 - 2451545 + utc / 24;
    const L = (280.46 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * RAD;
    const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, eps = (23.439 - 4e-7 * n) * RAD;
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
    const gmst = (18.697374558 + 24.06570982441908 * n) % 24, ha = ((gmst * 15 + LON) * RAD - ra);
    const alt = Math.asin(Math.sin(LAT * RAD) * Math.sin(dec) + Math.cos(LAT * RAD) * Math.cos(dec) * Math.cos(ha));
    const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(LAT * RAD) - Math.tan(dec) * Math.cos(LAT * RAD)) / RAD + 180;
    return { alt: alt / RAD, az: (az % 360 + 360) % 360 };
  }
  const dagCache = {};
  function zonDag(j, m, d) {                          // opkomst, ondergang en de baan van de zon over de dag
    const sl = j + '-' + m + '-' + d; if (dagCache[sl]) return dagCache[sl];
    let op = null, onder = null, vorige = zonStand(j, m, d, 0).alt;
    const baan = [];
    for (let min = 2; min <= 1440; min += 2) {
      const z = zonStand(j, m, d, min / 60 - 1e-6);
      if (min % 30 === 0) baan.push({ min, alt: z.alt, az: z.az });
      if (vorige < -0.833 && z.alt >= -0.833 && !op) op = { min, az: z.az };
      if (vorige >= -0.833 && z.alt < -0.833) onder = { min, az: z.az };
      vorige = z.alt;
    }
    return (dagCache[sl] = { op, onder, baan });
  }
  function licht(alt) {
    const dag = glad(alt, -4, 12), bump = klem(1 - Math.abs(alt - 1) / 8, 0, 1), nacht = 1 - glad(alt, -12, 0);
    const zonKleur = alt < -3 ? [0.5, 0.6, 0.95] : mixK([1, 0.55, 0.35], [1, 0.96, 0.88], glad(alt, 0, 25));
    const zonSterkte = 0.2 + 0.78 * glad(alt, -3, 14);
    const hemel = mixK(mixK([0.04, 0.07, 0.21], [1, 0.6, 0.42], bump), [0.75, 0.9, 1], dag);
    const horizon = mixK(mixK([0.11, 0.17, 0.36], [1, 0.85, 0.63], bump), [1, 0.97, 0.87], dag);
    const o = mixK([1, 0.43, 0.2], [0.04, 0.08, 0.27], nacht), a = Math.max(0.16 * bump * (1 - nacht), 0.52 * nacht);
    return { zonKleur, zonSterkte, hemi: 0.82, hemiKleur: mixK([0.8, 0.78, 0.92], [0.91, 0.96, 1], dag), hemiGrond: mixK([0.12, 0.15, 0.25], [0.53, 0.66, 0.36], dag),
      schaduw: glad(alt, 0, 8), overlay: `rgba(${Math.round(o[0] * 255)},${Math.round(o[1] * 255)},${Math.round(o[2] * 255)},${a.toFixed(3)})`, hemelBoven: css(hemel), hemelBeneden: css(horizon) };
  }
  window.Tijd = { seizoen, boomKleur, zonStand, zonDag, licht };

  /* ---------- paneel: kalender, klok en zonnekompas ---------- */
  const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const KORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const EMOJI = ['❄️', '🌱', '🌼', '🌸', '🌿', '🌺', '☀️', '🦋', '🍄', '🍂', '🍄', '🌲'];
  const INFO = [
    '❄️ De bomen zijn kaal. De Schotse Hooglanders blijven het hele jaar buiten.',
    '🌱 Het Bos wacht op de lente. Naaldbomen blijven groen.',
    '🌼 De bosbodem wordt groen: de daslook komt op. Half maart begint de bloei in het Bloesempark.',
    '🌸 Het Bloesempark (zo’n 400 Japanse kersenbomen) bloeit tot begin april uit. De bosbodem is vol daslook.',
    '🌿 De bomen krijgen blad, de vogels broeden.',
    '🌺 Zomer: de moeraswespenorchis en de koninginnenpage zijn te zien.',
    '☀️ Warm! De Hooglanders zoeken vaak de schaduw van het Bos op.',
    '🦋 Vlinders vliegen op distels en meidoorn rond de grazers.',
    '🍄 De eerste paddenstoelen duiken op.',
    '🍂 Herfstkleuren en paddenstoelen, zoals de honingzwam.',
    '🍄 Nevelzwam, honingzwam en dikrandtonderzwam zijn recent gemeld op waarneming.nl. De bomen worden kaal.',
    '🌲 Rustig in het Bos. Naaldbomen blijven groen.'
  ];
  const SEIZOEN_ICOON = { lente: '🌸', zomer: '☀️', herfst: '🍂', winter: '❄️' };
  const toestand = { datum: new Date(), min: 13 * 60, speelt: false, weergave: new Date() };
  toestand.datum.setHours(12, 0, 0, 0);
  const el = id => document.getElementById(id);
  const twee = n => String(n).padStart(2, '0'), klok = min => twee(Math.floor(min / 60) % 24) + ':' + twee(Math.round(min % 60));

  function bouwPaneel() {
    const p = document.createElement('div'); p.id = 'tijd'; p.className = 'kaart';
    p.innerHTML = `
      <div class="tijd-kop"><b>🗓️ Seizoen &amp; tijd</b><button id="tijd-sluit" aria-label="Sluiten">✕</button></div>
      <div id="sez-knoppen"><button data-m="3-15">🌸 Lente</button><button data-m="6-15">☀️ Zomer</button><button data-m="9-25">🍂 Herfst</button><button data-m="0-15">❄️ Winter</button></div>
      <div id="maand-strook"></div>
      <div class="cal-kop"><button id="cal-vorig" aria-label="Vorige maand">◀</button><b id="cal-titel"></b><button id="cal-volgend" aria-label="Volgende maand">▶</button></div>
      <div id="cal-raster"></div>
      <div id="maand-info"></div>
      <div class="klok-rij"><span id="klok-tijd">13:00</span><input id="klok" type="range" min="0" max="1430" step="10" value="780" aria-label="Tijd van de dag"></div>
      <div id="klok-knoppen"><button id="t-op">🌅 Opkomst</button><button id="t-middag">☀️ Middag</button><button id="t-onder">🌇 Ondergang</button><button id="t-nacht">🌙 Nacht</button><button id="t-nu">⏱ Nu</button><button id="t-speel">▶ Dag afspelen</button></div>
      <div id="zon-rij"><canvas id="zon-kompas" width="110" height="110"></canvas><div id="zon-tekst"></div></div>`;
    document.body.appendChild(p);
    const nacht = document.createElement('div'); nacht.id = 'nacht'; document.body.insertBefore(nacht, el('map').nextSibling);
    const knop = document.createElement('button'); knop.id = 'tijd-knop'; knop.textContent = '🗓️ Seizoen & tijd';
    el('knoppen').insertBefore(knop, el('wandel'));
    knop.addEventListener('click', () => { p.classList.toggle('open'); el('dieren').classList.remove('open'); });
    el('tijd-sluit').addEventListener('click', () => p.classList.remove('open'));
    const dk = el('dieren-knop'); if (dk) dk.addEventListener('click', () => p.classList.remove('open'));

    document.querySelectorAll('#sez-knoppen button').forEach(b => b.addEventListener('click', () => { const [m, d] = b.dataset.m.split('-').map(Number); kies(new Date(toestand.datum.getFullYear(), m, d, 12)); }));
    el('cal-vorig').addEventListener('click', () => { toestand.weergave = new Date(toestand.weergave.getFullYear(), toestand.weergave.getMonth() - 1, 1); tekenKalender(); });
    el('cal-volgend').addEventListener('click', () => { toestand.weergave = new Date(toestand.weergave.getFullYear(), toestand.weergave.getMonth() + 1, 1); tekenKalender(); });
    el('klok').addEventListener('input', e => { toestand.min = +e.target.value; stop(); toepassen(); });
    const naarMin = f => () => { stop(); toestand.min = Math.round(f() / 10) * 10; toepassen(); };
    const dagInfo = () => { const d = toestand.datum; return zonDag(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
    el('t-op').addEventListener('click', naarMin(() => (dagInfo().op ? dagInfo().op.min : 360) + 10));
    el('t-middag').addEventListener('click', naarMin(() => 13 * 60));
    el('t-onder').addEventListener('click', naarMin(() => (dagInfo().onder ? dagInfo().onder.min : 1080) - 10));
    el('t-nacht').addEventListener('click', naarMin(() => 1410));
    el('t-nu').addEventListener('click', () => { stop(); const n = new Date(); toestand.datum = new Date(n.getFullYear(), n.getMonth(), n.getDate(), 12); toestand.weergave = new Date(toestand.datum); toestand.min = n.getHours() * 60 + Math.round(n.getMinutes() / 10) * 10; tekenKalender(); toepassen(); });
    el('t-speel').addEventListener('click', () => { toestand.speelt ? stop() : start(); });
    map.on('rotate', tekenKompas);
  }
  let timer = null;
  function start() { toestand.speelt = true; el('t-speel').textContent = '⏸ Pauze'; timer = setInterval(() => { toestand.min = (toestand.min + 10) % 1440; toepassen(); }, 250); }
  function stop() { toestand.speelt = false; clearInterval(timer); const b = el('t-speel'); if (b) b.textContent = '▶ Dag afspelen'; }
  function kies(datum) { toestand.datum = datum; toestand.weergave = new Date(datum.getFullYear(), datum.getMonth(), 1); tekenKalender(); toepassen(); }

  function tekenKalender() {
    const w = toestand.weergave, j = w.getFullYear(), m = w.getMonth(), gekozen = toestand.datum, vandaag = new Date();
    el('cal-titel').textContent = MAANDEN[m] + ' ' + j;
    let h = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].map(d => `<i class="wd">${d}</i>`).join('');
    const eerste = (new Date(j, m, 1).getDay() + 6) % 7, aantal = new Date(j, m + 1, 0).getDate();
    for (let i = 0; i < eerste; i++) h += '<i></i>';
    for (let d = 1; d <= aantal; d++) {
      const dt = new Date(j, m, d, 12), s = seizoenNaam(dagVanJaar(dt));
      const cl = ['dag', s, dt.toDateString() === gekozen.toDateString() ? 'gekozen' : '', dt.toDateString() === vandaag.toDateString() ? 'vandaag' : ''].join(' ');
      h += `<button class="${cl}" data-d="${d}">${d}</button>`;
    }
    el('cal-raster').innerHTML = h;
    el('cal-raster').querySelectorAll('.dag').forEach(b => b.addEventListener('click', () => kies(new Date(j, m, +b.dataset.d, 12))));
    el('maand-strook').innerHTML = KORT.map((k, i) => `<button data-i="${i}" class="${seizoenNaam(dagVanJaar(new Date(j, i, 15)))} ${i === gekozen.getMonth() ? 'gekozen' : ''}">${EMOJI[i]}<small>${k}</small></button>`).join('');
    el('maand-strook').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.i, d = Math.min(gekozen.getDate(), new Date(j, i + 1, 0).getDate()); kies(new Date(j, i, d, 12)); }));
    el('maand-info').textContent = INFO[gekozen.getMonth()];
  }
  function tekenKompas() {
    const c = el('zon-kompas'); if (!c || !toestand.zon) return;
    const x = c.getContext('2d'), R = 50, cx = 55, cy = 55, draai = -map.getBearing() * RAD;
    x.clearRect(0, 0, 110, 110);
    x.fillStyle = '#eaf6ff'; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill(); x.strokeStyle = '#8aa'; x.lineWidth = 1.5; x.stroke();
    const punt = (az, alt) => { const r = (90 - Math.max(alt, 0)) / 90 * R, a = az * RAD + draai; return [cx + Math.sin(a) * r, cy - Math.cos(a) * r]; };
    x.strokeStyle = '#f2b400'; x.lineWidth = 2; x.beginPath(); let eerste = true;
    for (const b of toestand.dag.baan) if (b.alt > -0.5) { const [px, py] = punt(b.az, b.alt); eerste ? x.moveTo(px, py) : x.lineTo(px, py); eerste = false; }
    x.stroke();
    x.fillStyle = '#333'; x.font = '10px sans-serif'; x.textAlign = 'center';
    for (const [t, az] of [['N', 0], ['O', 90], ['Z', 180], ['W', 270]]) { const a = az * RAD + draai; x.fillText(t, cx + Math.sin(a) * (R - 7), cy - Math.cos(a) * (R - 7) + 3); }
    const z = toestand.zon, [sx, sy] = punt(z.az, Math.max(z.alt, 0));
    x.fillStyle = z.alt > 0 ? '#ffb000' : '#7a86a8'; x.beginPath(); x.arc(sx, sy, 7, 0, 7); x.fill();
    x.fillStyle = '#000'; x.fillText(z.alt > 0 ? '☀' : '☾', sx, sy + 3.5);
  }
  const RICHTING = az => ['noorden', 'noordoosten', 'oosten', 'zuidoosten', 'zuiden', 'zuidwesten', 'westen', 'noordwesten'][Math.round(az / 45) % 8];
  function toepassen() {
    const d = toestand.datum, j = d.getFullYear(), m = d.getMonth() + 1, dg = d.getDate();
    const s = seizoen(d), z = zonStand(j, m, dg, toestand.min / 60), dag = zonDag(j, m, dg), L = licht(z.alt);
    toestand.zon = z; toestand.dag = dag;
    el('klok').value = toestand.min; el('klok-tijd').textContent = klok(toestand.min);
    el('zon-tekst').innerHTML = `${SEIZOEN_ICOON[s.naam]} <b>${s.naam}</b><br>🌅 opkomst ${dag.op ? klok(dag.op.min) + ' (' + RICHTING(dag.op.az) + ')' : '–'}<br>🌇 ondergang ${dag.onder ? klok(dag.onder.min) + ' (' + RICHTING(dag.onder.az) + ')' : '–'}<br>${z.alt > 0 ? '☀️ zon ' + Math.round(z.alt) + '° boven de horizon' : '🌙 de zon is onder'}`;
    el('nacht').style.background = L.overlay;
    el('map').style.background = `linear-gradient(${L.hemelBoven}, ${L.hemelBeneden} 60%, #fff7df)`;
    document.body.classList.toggle('donker', z.alt < -3);
    tekenKompas();
    if (window.zetMoment) window.zetMoment(s, { alt: z.alt, az: z.az, licht: L });
  }
  function begin() { bouwPaneel(); tekenKalender(); toepassen(); }
  if (!map.loaded()) map.on('load', begin); else begin();
})();
