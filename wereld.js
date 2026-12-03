/* wereld.js: de speelse 3D-wereld van het Amsterdamse Bos (inclusief het Schinkelbos).
   Bomen, struiken, bloemen, paden, bankjes, water met eendjes, wandelaars en fietsers.
   Buiten het bos is alles weggehaald; alleen binnen 100 m van de grens blijven gebouwen staan.
   Gegevens komen live uit OpenStreetMap (Overpass) en worden in de browser bewaard, zodat een volgend bezoek snel is.
   Getekend met three.js bovenop de kaart.
   Gebruikt uit index.html: map, bomen, bosPlaats, bosExtra, bosVlakken, hash, inRingen, inBosGrens,
   ringenVanRelatie, maakVlak, woudStatus, cache, tekenGrens, haalExtraWaarnemingen. */
(function () {
  'use strict';

  const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  const ORIGIN = { lon: 4.835, lat: 52.319 };
  const M_LAT = 111320, M_LON = 111320 * Math.cos(ORIGIN.lat * Math.PI / 180);
  const BOSWINKEL = { lon: 4.854973, lat: 52.327431, draai: 0.35 };   // plek: visitamstelveen.nl; afmetingen en richting zijn geschat
  const BLOESEMPARK = { lon: 4.835394, lat: 52.303860 };      // plek: komoot.com; indeling (raster van ±400 bomen) is een schatting
  const PARK = { R: 70, rBinnen: 13, stap: 7.5 };
  const VOEDSELBOS = {"rand":[[4.8220005,52.3141615],[4.8220391,52.314303],[4.8221548,52.3143973],[4.8223606,52.314457],[4.8226177,52.3144916],[4.8228234,52.3144916],[4.8230292,52.3144287],[4.8231577,52.314303],[4.8232349,52.3141615],[4.8232734,52.313965],[4.8230292,52.3139099],[4.8226691,52.3138706],[4.8223348,52.3138471],[4.8221548,52.3139099],[4.8220134,52.3140514]],"hut":[[4.8227206,52.3142794],[4.8228749,52.3143155],[4.8229314,52.3142841],[4.8227669,52.3142432]],"rijen":[[4.8220931,52.3142637,4.8220931,52.3139099],[4.8221548,52.3142558,4.82216,52.3139021],[4.8222011,52.3142401,4.822196,52.3139885],[4.82225,52.3142244,4.82225,52.3139178],[4.8223348,52.3142322,4.8223348,52.3139099],[4.8223863,52.3142401,4.8223734,52.3139068],[4.8224583,52.3142401,4.8224634,52.3139257],[4.8225457,52.3142479,4.8225406,52.31413],[4.8226306,52.3142322,4.8226306,52.3141536],[4.8225457,52.314075,4.8225457,52.3139257],[4.8226563,52.314075,4.8226511,52.3139288],[4.8228414,52.314075,4.8228363,52.3139335],[4.8229777,52.3140829,4.8229777,52.3139445],[4.8230369,52.314075,4.8230292,52.3139414],[4.823132,52.314075,4.823132,52.3139885]]};   // getekend door de gebruiker op een luchtfoto (rand, hok voor vrijwilligers, rijen met gewassen)       // cirkel met stenen muur, straal in meters (schatting)
  let kersCache = null;
  function kersBomen() {                    // alleen binnen de cirkel, in ringen om het midden
    if (kersCache) return kersCache;
    kersCache = [];
    for (let ring = 0, r = PARK.rBinnen + 1; r <= PARK.R - 5; r += PARK.stap, ring++) {
      const n = Math.max(6, Math.round(2 * Math.PI * r / PARK.stap));
      for (let i = 0; i < n; i++) {
        const h = hash('kers' + ring + '_' + i), a = (i + (ring % 2 ? 0.5 : 0)) / n * 2 * Math.PI;
        const dx = Math.cos(a) * r + (rnd(h, 5) - 0.5) * 0.9, dy = Math.sin(a) * r + (rnd(h, 6) - 0.5) * 0.9;
        const lon = BLOESEMPARK.lon + dx / M_LON, lat = BLOESEMPARK.lat + dy / M_LAT, [x, y] = naarMeters(lon, lat);
        kersCache.push({ x, y, lon, lat, h: 5.5 + rnd(h, 3) * 2, r: 2.4 + rnd(h, 4) * 0.7, naald: false, kers: true, zaad: h });
      }
    }
    return kersCache;
  }
  const inWater = (lon, lat) => !!((masker.water && masker.water.get(lon, lat)) || (masker.waterlijn && masker.waterlijn.get(lon, lat)));
  function natuurOK(t) {                    // geen boom op een pad en geen boom in of over water
    if (!t.voedsel && inRingen(t.lon, t.lat, [VOEDSELBOS.rand])) return false;
    if (masker.padSmal && masker.padSmal.get(t.lon, t.lat)) return false;
    if (!masker.water && !masker.waterlijn) return true;
    if (inWater(t.lon, t.lat)) return false;
    const rr = t.r * 0.75;
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; if (inWater(t.lon + Math.cos(a) * rr / M_LON, t.lat + Math.sin(a) * rr / M_LAT)) return false; }
    return true;
  }
  let moment = { s: null, zon: null }, bomenLijst = [];
  const KL = () => moment.s ? { gras: moment.s.gras, hout: moment.s.hout, water: moment.s.water } : { gras: '#b6de7a', hout: '#86bb55', water: '#2f93a3' };
  const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const patronen = {};
  function patroon(basis, soort) {       // tegelbare "speelkaart"-textuur (gras met maaistrepen en bosjes, bosgrond, golvend water) in de kleur van het seizoen
    const [r, g, b] = hexRgb(basis).map(v => Math.round(v / 6) * 6), naam = soort + '2-' + r + '-' + g + '-' + b;
    if (patronen[naam] || map.hasImage(naam)) return naam;
    const T = soort === 'water' ? 128 : 256, c = document.createElement('canvas'); c.width = c.height = T; const x = c.getContext('2d');
    const kl = (f, a) => `rgba(${Math.min(255, r * f) | 0},${Math.min(255, g * f) | 0},${Math.min(255, b * f) | 0},${a == null ? 1 : a})`;
    const mix = (k, t, f, a) => `rgba(${(r + (k[0] - r) * t) * f | 0},${(g + (k[1] - g) * t) * f | 0},${(b + (k[2] - b) * t) * f | 0},${a == null ? 1 : a})`;     // basiskleur richting een andere tint
    const OM = [-T, 0, T];
    const rond = (px, py, rad, vul) => { x.fillStyle = vul; for (const ox of OM) for (const oy of OM) { x.beginPath(); x.arc(px + ox, py + oy, rad, 0, 6.283); x.fill(); } };
    const ovaal = (px, py, rx, ry, hoek, vul) => { x.fillStyle = vul; for (const ox of OM) for (const oy of OM) { x.beginPath(); x.ellipse(px + ox, py + oy, rx, ry, hoek, 0, 6.283); x.fill(); } };
    const wolk = (px, py, rad, kleur, a) => { for (const ox of OM) for (const oy of OM) { const gr = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, rad); gr.addColorStop(0, kleur.replace(/[\d.]+\)$/, a + ')')); gr.addColorStop(1, kleur.replace(/[\d.]+\)$/, '0)')); x.fillStyle = gr; x.fillRect(px + ox - rad, py + oy - rad, rad * 2, rad * 2); } };
    const streep = (x1, y1, x2, y2, kleur, br) => { x.strokeStyle = kleur; x.lineWidth = br; x.lineCap = 'round'; for (const ox of OM) for (const oy of OM) { x.beginPath(); x.moveTo(x1 + ox, y1 + oy); x.lineTo(x2 + ox, y2 + oy); x.stroke(); } };
    const korrel = (sterkte) => { const d = x.getImageData(0, 0, T, T), p = d.data; for (let i = 0; i < p.length; i += 4) { const n = (rnd(i, 77) - 0.5) * sterkte; p[i] = Math.max(0, Math.min(255, p[i] + n)); p[i + 1] = Math.max(0, Math.min(255, p[i + 1] + n)); p[i + 2] = Math.max(0, Math.min(255, p[i + 2] + n * 0.8)); } x.putImageData(d, 0, 0); };
    if (soort === 'gras') {
      x.fillStyle = kl(1); x.fillRect(0, 0, T, T);
      x.fillStyle = kl(1.04, 0.5); x.fillRect(0, 0, T, T / 2);                                                                    // heel zachte maaistrepen
      for (let i = 0; i < 14; i++) wolk(rnd(i, 21) * T, rnd(i, 22) * T, 30 + rnd(i, 23) * 40, i % 3 ? kl(0.86, 1) : kl(1.12, 1), 0.35);   // vlekken: vochtiger en droger gras
      for (let i = 0; i < 6; i++) wolk(rnd(i, 24) * T, rnd(i, 25) * T, 18 + rnd(i, 26) * 20, mix([200, 190, 110], 0.5, 1, 1), 0.3);   // gelige, droge plekjes
      for (let i = 0; i < 520; i++) {                                                                                          // grassprietjes in groepjes
        const px = rnd(i, 31) * T, py = rnd(i, 32) * T, h = 2.5 + rnd(i, 33) * 4, f = 0.7 + rnd(i, 34) * 0.55, d = kl(f, 0.55), sch = (rnd(i, 35) - 0.5) * 2;
        streep(px, py, px + sch, py - h, d, 1); if (i % 2) streep(px + 1.2, py, px + 1.2 + sch * 1.4, py - h * 0.8, d, 1);
      }
      for (let i = 0; i < 26; i++) { const px = rnd(i, 47) * T, py = rnd(i, 48) * T; for (let k = 0; k < 3; k++) rond(px + Math.cos(k * 2.1) * 1.6, py + Math.sin(k * 2.1) * 1.6, 1.5, kl(0.82, 0.6)); }   // klavertjes
      for (let i = 0; i < 12; i++) { const px = rnd(i, 41) * T, py = rnd(i, 42) * T; rond(px, py, 1.4, i % 3 ? '#fbfbf2' : '#ffe27a'); }          // madeliefjes en boterbloempjes
      korrel(16);
    } else if (soort === 'bos') {
      x.fillStyle = kl(0.94); x.fillRect(0, 0, T, T);
      for (let i = 0; i < 18; i++) wolk(rnd(i, 61) * T, rnd(i, 62) * T, 28 + rnd(i, 63) * 46, i % 2 ? kl(0.72, 1) : kl(1.14, 1), 0.5);     // licht en schaduw onder het bladerdak
      for (let i = 0; i < 9; i++) wolk(rnd(i, 64) * T, rnd(i, 65) * T, 16 + rnd(i, 66) * 26, mix([92, 128, 52], 0.6, 1, 1), 0.55);       // mosplekken
      const BLAD = [[150, 96, 48], [176, 128, 62], [120, 78, 44], [190, 150, 80], [98, 70, 46]];
      for (let i = 0; i < 900; i++) {                                                                                          // strooisel: blaadjes in allerlei bruintinten
        const k = BLAD[Math.floor(rnd(i, 51) * BLAD.length)], t = 0.35 + rnd(i, 52) * 0.4, s = 1.4 + rnd(i, 53) * 2.2;
        ovaal(rnd(i, 54) * T, rnd(i, 55) * T, s, s * 0.55, rnd(i, 56) * 3.14, mix(k, t, 0.85 + rnd(i, 57) * 0.35, 0.75));
      }
      for (let i = 0; i < 34; i++) { const px = rnd(i, 71) * T, py = rnd(i, 72) * T, a = rnd(i, 73) * 6.28, l = 6 + rnd(i, 74) * 14;      // takjes
        streep(px, py, px + Math.cos(a) * l, py + Math.sin(a) * l, 'rgba(70,50,34,0.55)', 1 + rnd(i, 75));
        streep(px + Math.cos(a) * l * 0.5, py + Math.sin(a) * l * 0.5, px + Math.cos(a + 0.6) * l * 0.85, py + Math.sin(a + 0.6) * l * 0.85, 'rgba(70,50,34,0.45)', 0.8); }
      korrel(22);
    } else {
      x.fillStyle = kl(1); x.fillRect(0, 0, 128, 128);
      for (let rij = 0; rij < 8; rij++) { const y0 = 8 + rij * 16, o = rij % 2 ? 32 : 0; x.strokeStyle = 'rgba(255,255,255,0.5)'; x.lineWidth = 1.8; x.lineCap = 'round';
        for (const ox of [-128, 0, 128]) for (let k = 0; k < 2; k++) { const x0 = ox + o + k * 64; x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(x0 + 8, y0 - 6, x0 + 16, y0); x.quadraticCurveTo(x0 + 24, y0 + 6, x0 + 32, y0); x.stroke(); } }
    }
    map.addImage(naam, x.getImageData(0, 0, T, T), { pixelRatio: 2 }); patronen[naam] = 1; return naam;
  }
  function zetKaartKleuren() {            // seizoenskleuren op de platte kaart
    try { opmaak(); } catch (e) { /* stijl nog niet klaar */ }
    const K = KL();
    if (map.getLayer('hout-grond')) { map.setPaintProperty('hout-grond', 'fill-pattern', patroon(K.hout, 'bos')); }
    if (map.getLayer('water-vlak')) map.setPaintProperty('water-vlak', 'fill-color', K.water);
    if (map.getLayer('water-lijn')) map.setPaintProperty('water-lijn', 'line-color', K.water);
  }
  const naarMeters = (lon, lat) => [(lon - ORIGIN.lon) * M_LON, (lat - ORIGIN.lat) * M_LAT];
  const rnd = (h, k) => (Math.imul(h ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b) >>> 0) % 10000 / 10000;

  // zoekvak rond het hele bos (ook Schinkelbos), zo klein mogelijk zodat het snel laadt
  const BB = { z: 52.275, w: 4.775, n: 52.350, o: 4.885 };
  const BB_TXT = `${BB.z},${BB.w},${BB.n},${BB.o}`;
  const BUFFER_M = 100;                     // gebouwen blijven staan tot zoveel meter buiten het bos
  const SCHINKEL = { lon: 4.8082, lat: 52.2996, dlon: 0.0085, dlat: 0.0036 };   // middelpunt volgens Google Maps; alleen als reserve, als geen enkele bron de grens kent
  const DAG = 864e5;

  const DEM_TEGELS = window.DEM_TEGELS || ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'];
  const OVERDRIJVING = [3, 6, 1, 0];        // 0 = hoogteverschil uit
  const eigenLaag = id => EIGEN.has(id) || /^(pad|water|hout)-/.test(id);
  const EIGEN = new Set(['heuvelschaduw', 'bosgrens-vlak', 'bosgrens-lijn', 'water-vlak', 'water-lijn', 'water-rand', 'ring-gebouwen', 'gloed', 'stippen']);

  let ruw = null;                           // alles uit OpenStreetMap, nog niet bijgesneden
  let wereld = { paden: [], rijen: [], banken: [], eenden: [], water: [], mensen: [], lelies: [] };
  let sc = null;                            // three.js
  let grensBekend = false, gebouwdMetGrens = false;
  let masker = { grens: null, buffer: null, hout: null, water: null, pad: null, padSmal: null, waterlijn: null };
  let vecBron = null, gebouwen = new Map();

  const laadEl = () => document.getElementById('laden');
  function voortgang(tekst) { const e = laadEl(); if (e) { e.textContent = '🌱 ' + tekst; e.classList.remove('weg'); } }
  function klaarMelden() { const e = laadEl(); if (e) e.classList.add('weg'); }

  /* ---------- gegevens ophalen (parallel, en bewaard in de browser) ---------- */
  async function overpass(q) {
    let fout;
    for (const url of OVERPASS) {
      try {
        const stop = new AbortController(), klok = setTimeout(() => stop.abort(), 25000);     // nooit eindeloos wachten op een drukke server
        const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), signal: stop.signal }).finally(() => clearTimeout(klok));
        if (r.ok) return await r.json();
        fout = new Error('Overpass HTTP ' + r.status);
      } catch (e) { fout = e; }
    }
    throw fout;
  }
  function uitpakken(els) {                 // data/osm.json bewaart lijnen kort als [lon, lat]; terug naar de vorm van Overpass
    const geo = g => g.map(p => ({ lon: p[0], lat: p[1] }));
    for (const el of els) {
      if (el.g) { el.geometry = geo(el.g); delete el.g; }
      if (el.members) for (const m of el.members) if (m.g) { m.geometry = geo(m.g); delete m.g; }
    }
    return els;
  }
  async function laadOsm() {
    try {                                   // 1. vooraf klaargezet in data/osm.json (snel, elke week bijgewerkt door tools/bak-data.py)
      const r = await fetch('data/osm.json');
      if (r.ok) { const d = await r.json(); if (d.bb === BB_TXT && d.elementen && d.elementen.length) return uitpakken(d.elementen); }
    } catch (e) { console.warn('data/osm.json niet bruikbaar, dan live ophalen:', e); }
    const sleutel = 'osm-v5-' + BB_TXT;     // 2. eerder bewaard in deze browser, 3. live bij OpenStreetMap
    const bewaard = await cache.get(sleutel, 7 * DAG);
    if (bewaard) return bewaard;
    const bb = `(${BB_TXT})`;
    const qA = `[out:json][timeout:60];(` +
      `way["natural"="wood"]${bb};way["landuse"="forest"]${bb};rel["natural"="wood"]${bb};rel["landuse"="forest"]${bb};` +
      `way["natural"="water"]${bb};rel["natural"="water"]${bb};way["waterway"="riverbank"]${bb};` +
      `way["waterway"~"^(stream|canal|river)$"]${bb};way["natural"="tree_row"]${bb};` +
      `way["name"="Schinkelbos"]${bb};rel["name"="Schinkelbos"]${bb};` +
      `node["amenity"="bench"]${bb};node["leisure"="picnic_table"]${bb};);out geom qt;`;
    const qB = `[out:json][timeout:60];way["highway"~"^(footway|path|cycleway|pedestrian|track|bridleway|motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street)(_link)?$"]["access"!~"^(private|no)$"]${bb};out geom qt;`;
    const [a, b] = await Promise.all([overpass(qA), overpass(qB).catch(() => ({ elements: [] }))]);
    const els = (a.elements || []).concat(b.elements || []);
    cache.set(sleutel, els);
    return els;
  }

  function plak(delen) {                    // losse lijnstukken aan elkaar plakken tot gesloten ringen
    delen = delen.filter(d => d.length > 1).map(d => d.slice());
    const sl = p => p[0].toFixed(7) + ',' + p[1].toFixed(7), ringen = [];
    while (delen.length) {
      let ring = delen.pop(), gevonden = true;
      while (gevonden && sl(ring[0]) !== sl(ring[ring.length - 1])) {
        gevonden = false;
        for (let i = 0; i < delen.length; i++) {
          const d = delen[i], k0 = sl(ring[0]), k1 = sl(ring[ring.length - 1]);
          if (sl(d[0]) === k1) ring = ring.concat(d.slice(1));
          else if (sl(d[d.length - 1]) === k1) ring = ring.concat(d.slice(0, -1).reverse());
          else if (sl(d[d.length - 1]) === k0) ring = d.slice(0, -1).concat(ring);
          else if (sl(d[0]) === k0) ring = d.slice(1).reverse().concat(ring);
          else continue;
          delen.splice(i, 1); gevonden = true; break;
        }
      }
      if (ring.length > 3 && sl(ring[0]) === sl(ring[ring.length - 1])) ringen.push(ring);
    }
    return ringen;
  }

  function verwerk(elementen) {
    const w = { bos: [], water: [], waterlijnen: [], paden: [], rijen: [], banken: [], schinkel: [] };
    for (const el of elementen) {
      const t = el.tags || {};
      if (el.type === 'node') {
        if (t.amenity === 'bench' || t.leisure === 'picnic_table') w.banken.push({ lon: el.lon, lat: el.lat, richting: parseFloat(t.direction) });
        continue;
      }
      const geo = el.geometry ? el.geometry.map(p => [p.lon, p.lat]) : null;
      if (t.name === 'Schinkelbos') {                  // hoort bij het Amsterdamse Bos
        if (el.type === 'way' && geo && geo.length > 3) w.schinkel.push([geo]);
        else if (el.type === 'relation') { const r = ringenVanRelatie(el); if (r.length) w.schinkel.push(r); }
      }
      const isBos = t.natural === 'wood' || t.landuse === 'forest';
      const isWater = t.natural === 'water' || t.waterway === 'riverbank';
      if (isBos) {
        if (el.type === 'way' && geo && geo.length > 3) w.bos.push(maakVlak([geo]));
        else if (el.type === 'relation') { const r = ringenVanRelatie(el); if (r.length) w.bos.push(maakVlak(r)); }
      } else if (isWater) {
        if (el.type === 'way' && geo && geo.length > 3) w.water.push(maakVlak([geo]));
        else if (el.type === 'relation') {
          const leden = el.members || [], pak = rol => plak(leden.filter(m => m.type === 'way' && m.role === rol && m.geometry).map(m => m.geometry.map(p => [p.lon, p.lat])));
          const buiten = pak('outer'), binnen = pak('inner');
          for (const b of buiten) w.water.push(maakVlak([b, ...binnen.filter(h => inRingen(h[0][0], h[0][1], [b]))]));
        }
      } else if (t.waterway && geo) w.waterlijnen.push(geo);
      else if (t.highway && geo) w.paden.push({ geo, brug: !!t.bridge && t.bridge !== 'no', soort: t.highway === 'cycleway' ? 'fiets' : /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential)(_link)?$/.test(t.highway) ? 'weg' : /^(service|living_street)$/.test(t.highway) ? 'straat' : /^(track|bridleway)$/.test(t.highway) ? 'zand' : 'pad' });
      else if (t.natural === 'tree_row' && geo) w.rijen.push(geo);
    }
    return w;
  }

  /* ---------- rasters: razendsnel controleren of een punt binnen een gebied valt ---------- */
  const MB = Math.round(2048 * (BB.n - BB.z) * M_LAT / ((BB.o - BB.w) * M_LON * 1));   // hoogte in pixels zodat pixels vierkant zijn
  const MW = 2048, MH = MB, M_PER_PX = (BB.o - BB.w) * M_LON / MW;
  function maakMasker(sets, opties) {       // sets: lijst van ringen-sets (lon/lat); even-odd per set
    if (!sets.length) return null;
    const c = document.createElement('canvas'); c.width = MW; c.height = MH;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const px = lon => (lon - BB.w) / (BB.o - BB.w) * MW, py = lat => (BB.n - lat) / (BB.n - BB.z) * MH;
    ctx.fillStyle = '#000'; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, (opties && opties.lijnBreedteM ? opties.lijnBreedteM : 0) / M_PER_PX);
    for (const ringen of sets) {
      ctx.beginPath();
      for (const r of ringen) { r.forEach((p, i) => i ? ctx.lineTo(px(p[0]), py(p[1])) : ctx.moveTo(px(p[0]), py(p[1]))); if (!(opties && opties.lijn)) ctx.closePath(); }
      if (!(opties && opties.lijn)) ctx.fill('evenodd');
      if (opties && opties.lijnBreedteM) ctx.stroke();
    }
    const d = ctx.getImageData(0, 0, MW, MH).data, m = new Uint8Array(MW * MH);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
    return { get(lon, lat) { const x = ((lon - BB.w) / (BB.o - BB.w) * MW) | 0, y = ((BB.n - lat) / (BB.n - BB.z) * MH) | 0; return x >= 0 && x < MW && y >= 0 && y < MH && m[y * MW + x] === 1; } };
  }
  function grensSets() {                    // alle stukken van het bos: Amsterdamse Bos + Schinkelbos
    const sets = [];
    for (const g of (bosPlaats && bosPlaats.geometrieen) || []) {
      if (g.type === 'Polygon') sets.push(g.coordinates);
      else if (g.type === 'MultiPolygon') for (const p of g.coordinates) sets.push(p);
    }
    for (const r of bosExtra) sets.push(r);
    return sets;
  }

  /* ---------- hoogteverschillen ---------- */
  let overdrijving = 0;
  function hoogte(lon, lat) {               // hoogte in meter (met overdrijving) op deze plek, 0 als er nog geen hoogtedata is
    if (!map.getTerrain()) return 0;
    const h = map.queryTerrainElevation([lon, lat]);
    return h == null || !isFinite(h) ? 0 : h;
  }
  let hoogteStand = 0;
  function zetHoogte(stand) {
    hoogteStand = stand;
    overdrijving = OVERDRIJVING[stand];
    if (overdrijving > 0) map.setTerrain({ source: 'dem', exaggeration: overdrijving }); else map.setTerrain(null);
    const knop = document.getElementById('hoogte-knop');
    if (knop) knop.textContent = overdrijving > 0 ? '⛰️ Hoogte: ' + overdrijving + '×' : '⛰️ Hoogte: uit';
    map.once('idle', verversHoogtes);
  }
  function voegDemToe(tegels, bronTekst) {
    const bron = { type: 'raster-dem', tiles: tegels, tileSize: 256, maxzoom: 15, encoding: 'terrarium', attribution: bronTekst };
    map.addSource('dem', bron); map.addSource('dem-schaduw', bron);
    map.addLayer({ id: 'heuvelschaduw', type: 'hillshade', source: 'dem-schaduw', minzoom: 11,
      paint: { 'hillshade-exaggeration': 0.45, 'hillshade-shadow-color': '#3b4a2a', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#5d7a3a' } }, map.getLayer('gloed') ? 'gloed' : undefined);
  }
  function startHoogte() {
    voegDemToe(DEM_TEGELS, 'Hoogte: Terrain Tiles (Mapzen, AWS)');
    const knop = document.getElementById('hoogte-knop');
    if (knop) knop.addEventListener('click', () => zetHoogte((hoogteStand + 1) % OVERDRIJVING.length));
    zetHoogte(0);
    let t; map.on('sourcedata', e => { if (e.sourceId === 'dem' && e.isSourceLoaded) { clearTimeout(t); t = setTimeout(verversHoogtes, 250); } });
    laadAhn().then(ok => { if (ok) wisselNaarAhn(); }).catch(e => console.warn('AHN niet beschikbaar, grove hoogtekaart blijft:', e));
  }

  /* ---------- AHN: de nauwkeurige hoogtemetingen van Nederland (Rijkswaterstaat, CC0) ----------
     De grove wereldkaart ziet kleine heuvels niet. Hier halen we de hoogtes van het Bos op (rond 7 m per punt)
     en maken er zelf kaarttegels van. Lukt dat niet, dan blijft de grove kaart gewoon werken. */
  const AHN_RES = 7;
  let ahn = null;                           // { minX, maxY, b, h, data: Float32Array }
  function naarRD(lon, lat) {               // lengte/breedte naar Rijksdriehoek-coördinaten (benadering, < 1 m afwijking)
    const dp = 0.36 * (lat - 52.15517440), dl = 0.36 * (lon - 5.38720621);
    const x = 155000 + 190094.945 * dl - 11832.228 * dp * dl - 114.221 * dp * dp * dl - 32.391 * dl ** 3 - 0.705 * dp - 2.340 * dp ** 3 * dl - 0.608 * dp * dl ** 3 + 0.148 * dp * dp * dl ** 3;
    const y = 463000 + 309056.544 * dp + 3638.893 * dl * dl + 73.077 * dp * dp - 157.984 * dp * dl * dl + 59.788 * dp ** 3 + 0.433 * dl - 6.439 * dp * dp * dl * dl - 0.032 * dp * dl + 0.092 * dl ** 4 - 0.054 * dp * dl ** 4;
    return [x, y];
  }
  function leesTiff(buf) {                  // een gewone (niet-gecomprimeerde) GeoTIFF met kommagetallen
    const dv = new DataView(buf), le = dv.getUint16(0) === 0x4949;
    if (!le || dv.getUint16(2, le) !== 42) throw new Error('geen bruikbare TIFF');
    let pos = dv.getUint32(4, le); const n = dv.getUint16(pos, le), tags = {};
    for (let i = 0; i < n; i++) {
      const e = pos + 2 + i * 12, tag = dv.getUint16(e, le), type = dv.getUint16(e + 2, le), cnt = dv.getUint32(e + 4, le);
      const size = { 1: 1, 3: 2, 4: 4 }[type] || 8, off = size * cnt <= 4 ? e + 8 : dv.getUint32(e + 8, le), v = [];
      for (let k = 0; k < Math.min(cnt, 100000); k++) v.push(type === 3 ? dv.getUint16(off + k * 2, le) : type === 4 ? dv.getUint32(off + k * 4, le) : type === 1 ? dv.getUint8(off + k) : 0);
      tags[tag] = v;
    }
    const b = tags[256][0], h = tags[257][0];
    if ((tags[259] || [1])[0] !== 1 || tags[322] || (tags[258] || [32])[0] !== 32 || (tags[339] || [3])[0] !== 3) throw new Error('TIFF-soort niet ondersteund');
    const data = new Float32Array(b * h), rijenPerStrook = (tags[278] || [h])[0];
    tags[273].forEach((o, i) => { const rij0 = i * rijenPerStrook, aantal = Math.min(rijenPerStrook, h - rij0) * b; data.set(new Float32Array(buf.slice(o, o + aantal * 4)), rij0 * b); });
    // gaten (geen meting) opvullen met de dichtstbijzijnde waarde in dezelfde rij
    for (let r = 0; r < h; r++) { let laatste = NaN; for (let c = 0; c < b; c++) { const i = r * b + c, v = data[i]; if (!(v > -100 && v < 1000)) data[i] = laatste; else laatste = v; } laatste = NaN; for (let c = b - 1; c >= 0; c--) { const i = r * b + c; if (isNaN(data[i])) data[i] = laatste; else laatste = data[i]; } }
    for (let i = 0; i < data.length; i++) if (isNaN(data[i])) data[i] = 0;
    return { b, h, data };
  }
  async function laadAhnKlaar() {           // vooraf klaargezet als 'terrarium'-plaatje (data/ahn.png), veel kleiner dan de TIFF
    const [meta, beeld] = await Promise.all([fetch('data/ahn.json').then(r => r.ok ? r.json() : null),
      fetch('data/ahn.png').then(r => r.ok ? r.blob() : null).then(b => b && createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))]);
    if (!meta || !beeld || beeld.width !== meta.b || beeld.height !== meta.h) return false;
    const c = document.createElement('canvas'); c.width = meta.b; c.height = meta.h;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(beeld, 0, 0);
    const px = ctx.getImageData(0, 0, meta.b, meta.h).data, data = new Float32Array(meta.b * meta.h);
    for (let i = 0; i < data.length; i++) data[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
    ahn = { minX: meta.minX, maxY: meta.maxY, b: meta.b, h: meta.h, data, res: meta.res };
    return true;
  }
  async function laadAhn() {
    try { if (await laadAhnKlaar()) return true; } catch (e) { console.warn('data/ahn.png niet bruikbaar, dan live ophalen:', e); }
    const hoeken = [[BB.w, BB.z], [BB.o, BB.z], [BB.w, BB.n], [BB.o, BB.n]].map(p => naarRD(p[0], p[1]));
    const minX = Math.floor(Math.min(...hoeken.map(p => p[0]))), maxX = Math.ceil(Math.max(...hoeken.map(p => p[0])));
    const minY = Math.floor(Math.min(...hoeken.map(p => p[1]))), maxY = Math.ceil(Math.max(...hoeken.map(p => p[1])));
    const b = Math.round((maxX - minX) / AHN_RES), h = Math.round((maxY - minY) / AHN_RES);
    const sleutel = 'ahn-v1-' + b + 'x' + h;
    let buf = await cache.get(sleutel, 90 * DAG);
    if (!buf) {
      const url = 'https://service.pdok.nl/rws/ahn/wcs/v1_0?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=dtm_05m&FORMAT=image/tiff' +
        `&SUBSET=x(${minX},${maxX})&SUBSET=y(${minY},${maxY})&SCALESIZE=x(${b}),y(${h})`;
      const r = await fetch(url);
      if (!r.ok) throw new Error('AHN: HTTP ' + r.status);
      buf = await r.arrayBuffer();
    }
    const t = leesTiff(buf);                // klopt het bestand niet, dan gooit dit een fout en blijft de grove kaart
    cache.set(sleutel, buf);
    ahn = { minX, maxY, b: t.b, h: t.h, data: t.data, res: (maxX - minX) / t.b };
    return true;
  }
  function ahnHoogte(lon, lat) {            // bilineair tussen vier punten
    const [x, y] = naarRD(lon, lat);
    const fx = Math.max(0, Math.min(ahn.b - 1.001, (x - ahn.minX) / ahn.res - 0.5)), fy = Math.max(0, Math.min(ahn.h - 1.001, (ahn.maxY - y) / ahn.res - 0.5));
    const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, d = ahn.data, i = y0 * ahn.b + x0;
    return (d[i] * (1 - tx) + d[i + 1] * tx) * (1 - ty) + (d[i + ahn.b] * (1 - tx) + d[i + ahn.b + 1] * tx) * ty;
  }
  function wisselNaarAhn() {
    maplibregl.addProtocol('ahn', async (params) => {     // maakt een tegel in hetzelfde formaat als de grove kaart
      const [z, tx, ty] = params.url.replace('ahn://', '').split('/').map(Number), n = 2 ** z, S = 256;
      const lons = new Float64Array(S), lats = new Float64Array(S);
      for (let i = 0; i < S; i++) { lons[i] = (tx + (i + 0.5) / S) / n * 360 - 180; lats[i] = Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + (i + 0.5) / S) / n))) * 180 / Math.PI; }
      const c = document.createElement('canvas'); c.width = c.height = S;
      const ctx = c.getContext('2d'), im = ctx.createImageData(S, S);
      for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
        const v = ahnHoogte(lons[px], lats[py]) + 32768, i = (py * S + px) * 4;
        im.data[i] = Math.floor(v / 256); im.data[i + 1] = Math.floor(v % 256); im.data[i + 2] = Math.floor((v - Math.floor(v)) * 256); im.data[i + 3] = 255;
      }
      ctx.putImageData(im, 0, 0);
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      return { data: await blob.arrayBuffer() };
    });
    const stand = hoogteStand;
    map.setTerrain(null);
    if (map.getLayer('heuvelschaduw')) map.removeLayer('heuvelschaduw');
    map.removeSource('dem'); map.removeSource('dem-schaduw');
    voegDemToe(['ahn://{z}/{x}/{y}'], 'Hoogte: AHN (Rijkswaterstaat)');
    zetHoogte(stand);
    document.body.classList.add('ahn');
  }
  function verversHoogtes() { vulBankenEnEenden(); updateWoud(); }

  /* ---------- opmaak van de basiskaart: speelgoed-look, geen letters ---------- */
  function opmaak() {
    for (const l of map.getStyle().layers) {
      const id = l.id, K = KL();
      if (eigenLaag(id)) continue;
      try {
        if (l.type === 'symbol') { map.setLayoutProperty(id, 'visibility', 'none'); continue; }
        if (/building/.test(id)) { map.setLayoutProperty(id, 'visibility', 'none'); continue; }   // we tekenen zelf gebouwen, alleen vlak bij het bos
        if (l.type === 'background') map.setPaintProperty(id, 'background-pattern', patroon(K.gras, 'gras'));
        else if (l.type === 'fill' && /water/.test(id)) map.setPaintProperty(id, 'fill-color', K.water);
        else if (l.type === 'fill' && /(wood|forest)/.test(id)) map.setPaintProperty(id, 'fill-pattern', patroon(K.hout, 'bos'));
        else if (l.type === 'fill' && /(park|grass|meadow|garden|recreation|landcover)/.test(id)) map.setPaintProperty(id, 'fill-pattern', patroon(K.gras, 'gras'));
        else if (l.type === 'fill' && /(pitch|landuse)/.test(id)) map.setPaintProperty(id, 'fill-color', K.gras);
      } catch (e) { /* laag heeft een eigen stijl, laat staan */ }
    }
    const vec = Object.entries(map.getStyle().sources).find(([, s]) => s.type === 'vector');
    vecBron = vec ? vec[0] : null;
  }

  /* ---------- alles buiten het bos afdekken, gebouwen blijven binnen 100 m ---------- */
  function eersteEigenLaag() {
    const l = map.getStyle().layers.find(x => eigenLaag(x.id) || EIGEN.has(x.id) || x.id === 'wereld-3d');
    return l ? l.id : undefined;
  }
  function maakBuitenMasker(sets) {
    if (map.getLayer('buiten-masker')) map.removeLayer('buiten-masker');
    if (map.getSource('buiten-masker')) map.removeSource('buiten-masker');
    if (!sets.length) return;
    const wereldRing = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
    map.addSource('buiten-masker', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [wereldRing, ...sets.map(s => s[0])] } } });
    map.addLayer({ id: 'buiten-masker', type: 'fill', source: 'buiten-masker', paint: { 'fill-color': '#f2e9d2', 'fill-antialias': true } }, eersteEigenLaag());
  }
  const GEBOUW_KLEUREN = ['#d9674c', '#c8553d', '#e08a5b', '#e9b872', '#b5483a', '#d3a07a', '#ef9f7f'];
  function maakGebouwenLaag() {
    if (map.getSource('ring-gebouwen')) return;
    map.addSource('ring-gebouwen', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'ring-gebouwen', type: 'fill-extrusion', source: 'ring-gebouwen', maxzoom: 15, paint: {
      'fill-extrusion-color': ['get', 'kleur'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-opacity': 1 } },
      map.getLayer('gloed') ? 'gloed' : undefined);
  }
  function verzamelGebouwen() {
    if (gebouwenUitData) { if (map.getSource('ring-gebouwen') && !verzamelGebouwen.klaar) { verzamelGebouwen.klaar = true; koppelPlekken(); } return; }
    if (!masker.buffer || !vecBron || !map.getSource('ring-gebouwen') || map.getZoom() < 13.5) return;
    let nieuw = false;
    for (const f of map.querySourceFeatures(vecBron, { sourceLayer: 'building' })) {
      const g = f.geometry;
      if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) continue;
      const ring = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0][0];
      if (!ring || !ring.length) continue;
      let sx = 0, sy = 0; for (const p of ring) { sx += p[0]; sy += p[1]; }
      if (!masker.buffer.get(sx / ring.length, sy / ring.length)) continue;
      if (Math.hypot((sx / ring.length - BOSWINKEL.lon) * M_LON, (sy / ring.length - BOSWINKEL.lat) * M_LAT) < 80) continue;       // eigen Boswinkel-model
      const sleutel = (f.id == null ? '' : f.id) + '|' + ring[0][0].toFixed(6) + ',' + ring[0][1].toFixed(6);
      if (gebouwen.has(sleutel)) continue;
      const hh = Number(f.properties.render_height) || 7 + (hash(sleutel) % 6), b = Number(f.properties.render_min_height) || 0;
      gebouwen.set(sleutel, { type: 'Feature', properties: { h: hh, b, kleur: GEBOUW_KLEUREN[hash(sleutel) % GEBOUW_KLEUREN.length], t: { name: f.properties.name } }, geometry: g });
      nieuw = true;
    }
    if (nieuw) { map.getSource('ring-gebouwen').setData({ type: 'FeatureCollection', features: [...gebouwen.values()].filter(f => !f.properties.nep) }); koppelPlekken(); zetHuizen(); }
  }

  /* ---------- bijsnijden op het bos en kaartlagen ---------- */
  function knip(lijn) {                     // alleen de stukken van een lijn die binnen het bos liggen
    const runs = []; let huidig = [];
    for (const p of lijn) {
      if (inBosGrens(p[0], p[1])) huidig.push(p);
      else { if (huidig.length > 1) runs.push(huidig); huidig = []; }
    }
    if (huidig.length > 1) runs.push(huidig);
    return runs;
  }
  const oppervlak = ring => { let a = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [x1, y1] = naarMeters(...ring[j]), [x2, y2] = naarMeters(...ring[i]); a += x1 * y2 - x2 * y1; } return Math.abs(a / 2); };

  function zetBron(id, features) {
    const data = { type: 'FeatureCollection', features };
    if (map.getSource(id)) map.getSource(id).setData(data); else map.addSource(id, { type: 'geojson', data });
  }
  function maakLagen() {
    if (map.getLayer('pad-pad')) return;
    const voor = map.getLayer('gloed') ? 'gloed' : undefined;
    zetBron('voedselbos', [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [VOEDSELBOS.rand.concat([VOEDSELBOS.rand[0]])] } }]);
    map.addLayer({ id: 'voedselbos-grond', type: 'fill', source: 'voedselbos', minzoom: 14, paint: { 'fill-color': '#d9d59a', 'fill-opacity': 0.45 } }, voor);
    map.addLayer({ id: 'voedselbos-rand', type: 'line', source: 'voedselbos', minzoom: 15, paint: { 'line-color': '#8a6a48', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 15, 0.6, 20, 9], 'line-dasharray': [1, 1.2] } }, voor);
    const breed = (z14, z20) => ['interpolate', ['exponential', 2], ['zoom'], 14, z14, 20, z20];
    // bosgrond: iets donkerder, mosgroen, onder de bomen
    map.addLayer({ id: 'hout-grond', type: 'fill', source: 'wereld-hout', minzoom: 12, paint: { 'fill-pattern': patroon(KL().hout, 'bos'), 'fill-opacity': 0.92 } }, voor);
    map.addLayer({ id: 'hout-zoom', type: 'line', source: 'wereld-hout', minzoom: 13, layout: { 'line-join': 'round' }, paint: { 'line-color': '#6f9a44', 'line-opacity': 0.45, 'line-width': breed(2, 90), 'line-blur': breed(2, 80) } }, voor);       // grasrand die zacht overloopt in de bosgrond
    // water: diep midden, lichte ondiepe rand, zandkant
    map.addLayer({ id: 'water-vlak', type: 'fill', source: 'wereld-water', minzoom: 12, paint: { 'fill-pattern': patroon(KL().water, 'water') } }, voor);
    map.addLayer({ id: 'water-lijn', type: 'line', source: 'wereld-waterlijn', minzoom: 13, layout: { 'line-cap': 'round' }, paint: { 'line-color': '#2f93a3', 'line-width': breed(0.8, 36) } }, voor);
    map.addLayer({ id: 'water-ondiep', type: 'line', source: 'wereld-water', minzoom: 14, layout: { 'line-join': 'round' }, paint: { 'line-color': '#8fe0d0', 'line-opacity': 0.75, 'line-width': breed(1.5, 70), 'line-blur': breed(1, 40) } }, voor);
    map.addLayer({ id: 'water-rand', type: 'line', source: 'wereld-water', minzoom: 14, layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-opacity': 0.95, 'line-width': breed(0.8, 22) } }, voor);
    // paden per soort: fietspad (rood asfalt met stippellijn), wandelpad (zand), onverhard (grind)
    const SOORTEN = { weg: ['#33373d', '#666b74', 1.5], straat: ['#41454c', '#767b84', 1.05], fiets: ['#8a5f55', '#c98276', 0.75], pad: ['#a8793f', '#d9bf88', 0.8], zand: ['#9a7c4c', '#dcc592', 1.0] };
    for (const [s, f] of [['pad', 0.8], ['zand', 1.0]]) map.addLayer({ id: 'pad-gras-' + s, type: 'line', source: 'wereld-paden', filter: ['==', ['get', 'soort'], s], minzoom: 15, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#5fae3c', 'line-opacity': 0.5, 'line-width': breed(2.8 * f, 120 * f), 'line-blur': breed(1, 26) } }, voor);      // zachte grasrand langs het pad
    for (const [s, [rand, vul, f]] of Object.entries(SOORTEN)) {
      const filter = ['==', ['get', 'soort'], s];
      map.addLayer({ id: 'pad-rand-' + s, type: 'line', source: 'wereld-paden', filter, minzoom: 14, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': rand, 'line-width': breed(1.9 * f, 80 * f) } }, voor);
      map.addLayer({ id: 'pad-' + s, type: 'line', source: 'wereld-paden', filter, minzoom: 14, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': vul, 'line-width': breed(1.4 * f, 62 * f) } }, voor);
    }
    for (const [s, f] of [['pad', 0.8], ['zand', 1.0]]) {         // randstenen, gevallen blaadjes en voegen
      const filter = ['==', ['get', 'soort'], s], p = (id, kleur, dash, br, off, tr, op) => map.addLayer({ id: id + s, type: 'line', source: 'wereld-paden', filter, minzoom: 16, layout: { 'line-cap': 'round' }, paint: { 'line-color': kleur, 'line-opacity': op, 'line-dasharray': dash, 'line-width': br, 'line-offset': off, 'line-translate': tr } }, voor);
      [-1, 1].forEach(z => p('pad-randsteen' + (z < 0 ? 'a-' : 'b-'), z < 0 ? '#cfc8b8' : '#bdb5a2', [1.2, 0.3], breed(0.55 * f, 24 * f), breed(0.62 * z * f, 29 * z * f), [0, 0], 0.95));
      [-1, 1].forEach(z => p('pad-randrand' + (z < 0 ? 'a-' : 'b-'), '#8d8472', [1.2, 0.3], breed(0.12, 4), breed(0.62 * z * f, 29 * z * f + 6 * z), [0, 0], 0.5));
      p('pad-blad1-', '#e0902f', [0.05, 9], breed(0.35, 13), 0, [10, 2], 0.9);
      p('pad-blad2-', '#a8c94a', [0.05, 13], breed(0.3, 11), 0, [-12, -3], 0.9);
    }
    for (const [s, f, streep] of [['weg', 1.5, true], ['straat', 1.05, false]]) {      // autowegen: asfalt met kantstrepen en stippellijn (straatjes: alleen asfalt)
      const filter = ['==', ['get', 'soort'], s], l = (id, br, off, dash, op) => map.addLayer({ id: id + s, type: 'line', source: 'wereld-paden', filter, minzoom: 16, layout: { 'line-cap': 'butt' }, paint: Object.assign({ 'line-color': '#f4f1e8', 'line-opacity': op, 'line-width': br, 'line-offset': off }, dash ? { 'line-dasharray': dash } : {}) }, voor);
      if (streep) { [-1, 1].forEach(z => l('weg-kant' + (z < 0 ? 'a-' : 'b-'), breed(0.1, 2.4), breed(0.5 * z * f, 25 * z * f), null, 0.9)); l('weg-midden-', breed(0.12, 3), 0, [3.5, 3], 0.95); }
      map.addLayer({ id: 'weg-korrel-' + s, type: 'line', source: 'wereld-paden', filter, minzoom: 16, layout: { 'line-cap': 'round' }, paint: { 'line-color': '#1e2024', 'line-opacity': 0.35, 'line-dasharray': [0.05, 1.3], 'line-width': breed(0.2 * f, 9 * f), 'line-translate': [2, -1] } }, voor);
    }
    for (const [s, kl] of [['fiets', ['#6e2218', '#f08a7a']]]) {
      const filter = ['==', ['get', 'soort'], s];
      map.addLayer({ id: 'pad-korrel-' + s, type: 'line', source: 'wereld-paden', filter, minzoom: 16, layout: { 'line-cap': 'round' }, paint: { 'line-color': kl[0], 'line-opacity': 0.5, 'line-dasharray': [0.05, 1.4], 'line-width': breed(0.3, 11), 'line-translate': [1, -1] } }, voor);
      map.addLayer({ id: 'pad-glans-' + s, type: 'line', source: 'wereld-paden', filter, minzoom: 16, layout: { 'line-cap': 'round' }, paint: { 'line-color': kl[1], 'line-opacity': 0.55, 'line-dasharray': [0.05, 2.1], 'line-width': breed(0.25, 9), 'line-translate': [-2, 1] } }, voor);
    }
    for (const z of [-1, 1]) map.addLayer({ id: 'brug-leuning-' + (z < 0 ? 'a' : 'b'), type: 'line', source: 'wereld-paden', filter: ['==', ['get', 'brug'], true], minzoom: 13, maxzoom: 15, layout: { 'line-cap': 'butt' }, paint: { 'line-color': '#e8e2d2', 'line-width': breed(0.25, 10), 'line-offset': breed(0.9 * z, 38 * z) } }, voor);
    map.addLayer({ id: 'pad-midden', type: 'line', source: 'wereld-paden', filter: ['==', ['get', 'soort'], 'fiets'], minzoom: 15.5, paint: { 'line-color': '#fff6e8', 'line-opacity': 0.5, 'line-dasharray': [3, 3], 'line-width': breed(0.1, 3.5) } }, voor);
    // geen weg of pad óp het water onder een brug (de 3D-brug ligt erboven); van verre blijft het pad wel doorlopen
    const padLagen = map.getStyle().layers.filter(l => l.source === 'wereld-paden' && !/^brug-leuning/.test(l.id));
    for (const l of padLagen) map.setFilter(l.id, l.filter ? ['all', l.filter, ['!=', ['get', 'brug'], true]] : ['!=', ['get', 'brug'], true]);
    map.addLayer({ id: 'brug-pad', type: 'line', source: 'wereld-paden', filter: ['==', ['get', 'brug'], true], minzoom: 13, maxzoom: 15, layout: { 'line-cap': 'butt' }, paint: { 'line-color': '#d9bf88', 'line-width': breed(1.4 * 0.8, 62 * 0.8) } }, 'brug-leuning-a');
    map.addLayer({ id: 'brug-water', type: 'fill', source: 'brug-water', minzoom: 12, paint: { 'fill-pattern': patroon(KL().water, 'water') } }, padLagen.length ? padLagen[0].id : voor);
  }

  function schinkelRingen() {               // de stukken van het Schinkelbos (lijst van ringen-sets)
    if (bosExtra.length) return bosExtra;
    if (bosPlaats && bosPlaats.heeftSchinkel) {
      const g = (bosPlaats.geometrieen || [])[bosPlaats.geometrieen.length - 1];
      if (g && g.type === 'Polygon') return [g.coordinates];
      if (g && g.type === 'MultiPolygon') return g.coordinates;
    }
    return [];
  }

  function bouwWereld() {
    if (!ruw) return;
    const w = ruw;
    // Schinkelbos: grens uit OpenStreetMap, anders een grove schatting
    if (!bosPlaats || !bosPlaats.heeftSchinkel) {
      if (w.schinkel.length) bosExtra = w.schinkel;
      else if (grensBekend && bosPlaats) {
        const { lon, lat, dlon, dlat } = SCHINKEL;
        const ring = []; for (let i = 0; i < 16; i++) { const h = i / 16 * 2 * Math.PI; ring.push([lon + Math.cos(h) * dlon, lat + Math.sin(h) * dlat]); } ring.push(ring[0]);
        bosExtra = [[ring]];                    // een ovaal rond het middelpunt
      }
    }
    tekenGrens();

    // rasters
    const sets = grensSets();
    masker.grens = grensBekend && sets.length ? maakMasker(sets) : null;
    masker.buffer = grensBekend && sets.length ? maakMasker(sets, { lijnBreedteM: BUFFER_M * 2 }) : null;
    masker.hout = maakMasker(w.bos.map(v => v.ringen));
    masker.water = maakMasker(w.water.map(v => v.ringen));
    brugWater = maakBrugWater(w.paden.filter(pd => pd.brug));
    if (brugWater.length) masker.water = maakMasker(w.water.map(v => v.ringen).concat(brugWater.map(r => [r])));
    window.grensMasker = masker.grens;          // index.html gebruikt deze voor inBosGrens

    // alles buiten het bos afdekken
    if (grensBekend && sets.length) { maakBuitenMasker(sets); maakGebouwenLaag(); verzamelGebouwen(); }

    // bomen uit het bestand: alleen die in het bos
    if (typeof bomen !== 'undefined' && bomen && grensBekend) {
      const f = bomen.punten.features.filter(x => inBosGrens(x.properties.lon, x.properties.lat));
      bomen.punten = { type: 'FeatureCollection', features: f };
      if (map.getSource('punten')) map.getSource('punten').setData(bomen.punten);
    }

    const water = w.water.filter(v => v.ringen[0].some(p => inBosGrens(p[0], p[1])));
    const waterlijnen = [].concat(...w.waterlijnen.map(knip));
    masker.waterlijn = waterlijnen.length ? maakMasker(waterlijnen.map(l => [l]), { lijn: true, lijnBreedteM: 5 }) : null;
    const zonderWater = lijn => {            // wegen en paden lopen niet door water: alleen stukken op het droge (bruggen blijven heel)
      const uit = []; let cur = [];
      const klaar = () => { if (cur.length > 1) uit.push(cur); cur = []; };
      cur.push(lijn[0]);
      for (let i = 0; i < lijn.length - 1; i++) {
        const a = lijn[i], b = lijn[i + 1], n = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * M_LON, (b[1] - a[1]) * M_LAT) / 3));
        for (let k = (i === 0 ? 0 : 1); k <= n; k++) {
          const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n];
          if (inWater(p[0], p[1])) klaar(); else cur.push(p);
        }
      }
      klaar(); return uit;
    };
    const padenSoort = [];
    for (const pd of w.paden) for (const l of knip(pd.geo)) {
      if (pd.brug) padenSoort.push({ l, soort: pd.soort, brug: true });
      else for (const stuk of zonderWater(l)) padenSoort.push({ l: stuk, soort: pd.soort, brug: false });
    }
    const paden = padenSoort.map(pd => pd.l);
    zetBron('brug-water', brugWater.map(r => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [r] } })));
    zetBron('wereld-water', water.map(v => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: v.ringen } })));
    zetBron('wereld-waterlijn', waterlijnen.map(l => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })));
    zetBron('wereld-paden', padenSoort.map(pd => ({ type: 'Feature', properties: { soort: pd.soort, brug: pd.brug }, geometry: { type: 'LineString', coordinates: pd.l } })));
    const hout = w.bos.filter(v => v.ringen[0].some(pt => inBosGrens(pt[0], pt[1])));
    zetBron('wereld-hout', hout.map(v => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: v.ringen } })));
    maakLagen();
    masker.pad = maakMasker(paden.map(l => [l]), { lijn: true, lijnBreedteM: 6 });
    masker.padSmal = maakMasker(paden.map(l => [l]), { lijn: true, lijnBreedteM: 2.5 });

    // paden in meters: voor bankjes en wandelaars
    const segmenten = [], routes = [];
    for (const { l, soort } of padenSoort) {
      if (soort === 'weg' || soort === 'straat') continue;
      const pts = l.map(p => naarMeters(p[0], p[1])), cum = [0];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i]; segmenten.push([a[0], a[1], b[0], b[1]]);
        cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
      }
      if (cum[cum.length - 1] > 80) routes.push({ pts, cum, len: cum[cum.length - 1], soort });
    }

    // bankjes: kijk naar het dichtstbijzijnde pad
    const banken = [];
    for (const b of w.banken) {
      if (!inBosGrens(b.lon, b.lat)) continue;
      const [x, y] = naarMeters(b.lon, b.lat);
      let hoek = isFinite(b.richting) ? (90 - b.richting) * Math.PI / 180 : null;
      if (hoek === null) {
        let best = 1e9, bx = 0, by = 1;
        for (const [x1, y1, x2, y2] of segmenten) {
          const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
          const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l2));
          const px = x1 + t * dx, py = y1 + t * dy, d = (px - x) ** 2 + (py - y) ** 2;
          if (d < best) { best = d; bx = px - x; by = py - y; }
        }
        hoek = best < 40 * 40 ? Math.atan2(by, bx) : rnd(hash('b' + x), 1) * Math.PI * 2;
      }
      banken.push({ x, y, hoek, lon: b.lon, lat: b.lat });
    }

    // eendjes: op open water
    const eenden = [];
    water.forEach((v, i) => {
      const opp = oppervlak(v.ringen[0]);
      if (opp < 1500 || eenden.length > 160) return;
      const n = Math.min(12, Math.floor(opp / 3500) + 1), [w0, s0, e0, n0] = v.bbox;
      for (let k = 0, gelukt = 0; k < 80 && gelukt < n; k++) {
        const lon = w0 + rnd(i * 97 + k, 3) * (e0 - w0), lat = s0 + rnd(i * 97 + k, 5) * (n0 - s0);
        const m = 6 / M_LAT, mm = 6 / M_LON;
        if (![[0, 0], [mm, 0], [-mm, 0], [0, m], [0, -m]].every(([dx, dy]) => inRingen(lon + dx, lat + dy, v.ringen))) continue;
        if (!inBosGrens(lon, lat)) continue;
        const [x, y] = naarMeters(lon, lat);
        eenden.push({ x, y, lon, lat, straal: 2 + rnd(i * 97 + k, 7) * 3, fase: rnd(i * 97 + k, 9) * 6.28, tempo: 0.15 + rnd(i * 97 + k, 11) * 0.2, kleur: rnd(i * 97 + k, 13) });
        gelukt++;
      }
    });

    // waterlelies op rustig water
    const lelies = [];
    water.forEach((v, i) => {
      const opp = oppervlak(v.ringen[0]);
      if (opp < 700 || lelies.length >= MAX_LELIES) return;
      const aantal = Math.min(26, Math.floor(opp / 900) + 2), [w0, s0, e0, n0] = v.bbox;
      for (let k = 0, gelukt = 0; k < 120 && gelukt < aantal; k++) {
        const lon = w0 + rnd(i * 131 + k, 93) * (e0 - w0), lat = s0 + rnd(i * 131 + k, 95) * (n0 - s0), m = 4 / M_LAT, mm = 4 / M_LON;
        if (![[0, 0], [mm, 0], [-mm, 0], [0, m], [0, -m]].every(([dx, dy]) => inRingen(lon + dx, lat + dy, v.ringen))) continue;
        if (!inBosGrens(lon, lat)) continue;
        const [x, y] = naarMeters(lon, lat);
        lelies.push({ x, y, lon, lat, s: 1.1 + rnd(i * 131 + k, 97) * 1.4, rot: rnd(i * 131 + k, 99) * 6.28, bloem: rnd(i * 131 + k, 101) < 0.45 });
        gelukt++;
      }
    });

    // bomenrijen langs lanen
    const rijen = [];
    for (const l of w.rijen.map(knip).flat()) {
      let rest = 0;
      for (let i = 1; i < l.length; i++) {
        const a = naarMeters(...l[i - 1]), b = naarMeters(...l[i]), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (rest >= len) { rest -= len; continue; }
        for (let d = rest; d < len; d += 8) { const t = d / len; rijen.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, lon: l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, lat: l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t }); rest = d + 8 - len; }
      }
    }

    // wandelaars en fietsers: iedereen anders (leeftijd, lengte, huid, haar, kleding, hoed, rugzak), soms samen op pad
    const mensen = [];
    const maakMens = (r, pos, snelheid, fiets, kind, h) => {
      const oud = !kind && rnd(h, 71) < 0.14, bouw = 0.9 + rnd(h, 72) * 0.25;
      const schaal = kind ? 0.6 + rnd(h, 73) * 0.12 : oud ? 0.92 + rnd(h, 73) * 0.08 : 0.94 + rnd(h, 73) * 0.14;
      return {
        route: r, pos, snelheid, fiets, kind, oud, tempo: 0.8 + rnd(h, 74) * 0.5,
        sx: schaal * (fiets ? 1 : bouw), sz: schaal,
        huid: kies(HUID, h, 75), haar: oud ? (rnd(h, 76) < 0.8 ? kies([0x9a9a9a, 0xe9e9e9], h, 77) : kies(HAAR, h, 77)) : kies(HAAR, h, 77),
        shirt: kies(SHIRT, h, 78), broek: kies(BROEK, h, 79), frame: kies(FRAME, h, 80),
        hoed: rnd(h, 81) < (fiets ? 0.7 : 0.3) ? kies(HOED, h, 82) : null,
        rugzak: !kind && rnd(h, 83) < 0.3 ? kies(HOED.concat(BROEK), h, 84) : null
      };
    };
    let nw = 0, nr = 0, teller = 0;
    for (const r of routes.sort((a, b) => b.len - a.len).slice(0, 300)) {
      const kans = r.soort === 'fiets' ? 0.75 : r.soort === 'zand' ? 0.35 : 0.12;
      const aantal = Math.min(3, 1 + Math.floor(r.len / 250) + (rnd(teller, 85) < 0.4 ? 1 : 0));
      for (let k = 0; k < aantal; k++, teller++) {
        const h = hash('mens' + teller), fiets = r.soort !== 'pad' && rnd(h, 86) < kans;
        if ((fiets ? nr : nw) >= MAX_MENSEN - 1) continue;
        const richting = rnd(h, 87) < 0.5 ? -1 : 1, pos = rnd(h, 88) * r.len;
        const kind = !fiets && rnd(h, 89) < 0.15;
        const snelheid = richting * (fiets ? 3.5 + rnd(h, 90) * 2 : (kind ? 1.4 : 1.1) * (1 + rnd(h, 90) * 0.5)) * 1.4;
        mensen.push(maakMens(r, pos, snelheid, fiets, kind, h)); fiets ? nr++ : nw++;
        if (!fiets && rnd(h, 91) < 0.25 && nw < MAX_MENSEN - 1) {         // een wandelmaatje (soms een kind)
          const h2 = h + 7919;
          mensen.push(maakMens(r, Math.max(0, Math.min(r.len, pos - richting * 2)), snelheid, false, rnd(h2, 89) < 0.5, h2)); nw++;
        }
      }
    }

    // Schotse hooglanders in het Schinkelbos: een kudde op open grond
    const koeien = [], sk = schinkelRingen();
    if (sk.length) {
      let [w0, s0, e0, n0] = [1e9, 1e9, -1e9, -1e9];
      for (const r of sk) for (const p of r[0]) { w0 = Math.min(w0, p[0]); e0 = Math.max(e0, p[0]); s0 = Math.min(s0, p[1]); n0 = Math.max(n0, p[1]); }
      const vrij = (lon, lat, strikt) => sk.some(r => inRingen(lon, lat, r)) && !(masker.water && masker.water.get(lon, lat)) && !(strikt && masker.hout && masker.hout.get(lon, lat));
      for (const strikt of [true, false]) {
        let midden = null;
        for (let k = 0; k < 400 && !midden; k++) { const lon = w0 + rnd(k, 51) * (e0 - w0), lat = s0 + rnd(k, 53) * (n0 - s0); if (vrij(lon, lat, strikt)) midden = [lon, lat]; }
        if (!midden) continue;
        for (let k = 0; k < 300 && koeien.length < 7; k++) {
          const lon = midden[0] + (rnd(k, 55) - 0.5) * 60 / M_LON, lat = midden[1] + (rnd(k, 57) - 0.5) * 60 / M_LAT;
          if (!vrij(lon, lat, strikt)) continue;
          const [x, y] = naarMeters(lon, lat);
          koeien.push({ x0: x, y0: y, lon, lat, fase: rnd(k, 59) * 6.28, tempo: 0.03 + rnd(k, 61) * 0.03, straal: 2 + rnd(k, 63) * 4, schaal: 0.85 + rnd(k, 65) * 0.2 });
        }
        if (koeien.length) break;
      }
    }

    // vossen, ringslangen en dagpauwogen: op ware grootte, op plekken waar ze passen
    const vossen = [], slangen = [], vlinders = [], vindt = (n, seed, test, rond, straal) => {
      const uit = [];
      for (let k = 0; k < 600 && uit.length < n; k++) {
        const lon = rond.lon + (rnd(k, seed) - 0.5) * 2 * straal / M_LON, lat = rond.lat + (rnd(k, seed + 2) - 0.5) * 2 * straal / M_LAT;
        if (test(lon, lat)) uit.push({ lon, lat, k });
      }
      return uit;
    };
    const bosOK = (lon, lat) => masker.hout && masker.hout.get(lon, lat) && !(masker.water && masker.water.get(lon, lat)) && !(masker.pad && masker.pad.get(lon, lat)) && binnenBos(lon, lat);
    let vp = vindt(4, 301, bosOK, BOSWINKEL, 700); if (!vp.length) vp = vindt(4, 301, bosOK, BOSWINKEL, 3000);
    for (const p of vp) { const [x, y] = naarMeters(p.lon, p.lat); vossen.push({ x0: x, y0: y, lon: p.lon, lat: p.lat, fase: rnd(p.k, 311) * 6.28, tempo: 0.05 + rnd(p.k, 313) * 0.04, straal: 6 + rnd(p.k, 315) * 8 }); }
    eenden.slice(0, 40).filter((e, i) => i % 5 === 0).slice(0, 4).forEach((e, i) => slangen.push({ x0: e.x, y0: e.y, lon: e.lon, lat: e.lat, fase: i * 1.7, tempo: 0.12 + i * 0.02, straal: e.straal + 1.5 }));
    const open = (lon, lat) => !(masker.water && masker.water.get(lon, lat)) && binnenBos(lon, lat);
    [BOSWINKEL, BLOESEMPARK].forEach((c, ci) => { for (const p of vindt(ci ? 6 : 8, 331 + ci, open, c, 70)) { const [x, y] = naarMeters(p.lon, p.lat); vlinders.push({ x0: x, y0: y, lon: p.lon, lat: p.lat, fase: rnd(p.k, 341) * 6.28, tempo: 0.4 + rnd(p.k, 343) * 0.3, straal: 3 + rnd(p.k, 345) * 5 }); } });
    window.bosIconen = { vos: vossen[0], hooglander: koeien[0], ringslang: slangen[0], dagpauwoog: vlinders[0], eend: eenden[0] };
    const bruggen = padenSoort.filter(pd => pd.brug).map(pd => ({ l: pd.l, soort: pd.soort, m: pd.l.map(p => naarMeters(p[0], p[1])) }))
      .filter(b => { let L = 0; for (let i = 1; i < b.m.length; i++) L += Math.hypot(b.m[i][0] - b.m[i - 1][0], b.m[i][1] - b.m[i - 1][1]); b.L = L; return L >= 2 && L <= 120; });
    wereld = { paden, rijen, banken, eenden, water, segmenten, mensen, koeien, lelies, vossen, slangen, vlinders, bruggen };
    setTimeout(koppelPlekken, 0);                // plekken aan gebouwen koppelen nu de grens en het water bekend zijn
    vulBankenEnEenden();
    updateWoud();
    gebouwdMetGrens = grensBekend;
    klaarMelden();
    woudStatus(w.bos.length ? '' : 'Geen Bos gevonden.');
  }

  /* ---------- three.js ---------- */
  function samenvoegen(THREE, delen, ruis, zacht) {      // meerdere vormen met eigen kleur tot één vorm
    const geos = delen.map(d => {
      const g = d.geo.index ? d.geo.toNonIndexed() : d.geo; g.computeVertexNormals();
      if (zacht) {                           // gemiddelde normaal per hoekpunt: zachte, organische vormen in plaats van facetten
        const p = g.attributes.position, nr = g.attributes.normal, som = new Map(), sl = i => Math.round(p.getX(i) * 400) + '_' + Math.round(p.getY(i) * 400) + '_' + Math.round(p.getZ(i) * 400);
        for (let i = 0; i < p.count; i++) { const k = sl(i), v = som.get(k) || [0, 0, 0]; v[0] += nr.getX(i); v[1] += nr.getY(i); v[2] += nr.getZ(i); som.set(k, v); }
        for (let i = 0; i < p.count; i++) { const v = som.get(sl(i)), l = Math.hypot(v[0], v[1], v[2]) || 1; nr.setXYZ(i, v[0] / l, v[1] / l, v[2] / l); }
      }
      return g;
    });
    const n = geos.reduce((a, g) => a + g.attributes.position.count, 0);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), kl = new Float32Array(n * 3);
    let o = 0;
    geos.forEach((g, i) => {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      const c = new THREE.Color(delen[i].kleur);
      for (let k = 0; k < g.attributes.position.count; k++) { const f = ruis ? 1 + (rnd(i * 131 + (k / 3 | 0), 7) - 0.5) * 2 * ruis : 1; kl[(o + k) * 3] = c.r * f; kl[(o + k) * 3 + 1] = c.g * f; kl[(o + k) * 3 + 2] = c.b * f; }
      o += g.attributes.position.count;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(kl, 3));
    return geo;
  }
  function blob(THREE, x, y, z, r, kleur, zaad, det) {   // onregelmatige bol
    const g = new THREE.IcosahedronGeometry(r, det || 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + (rnd(zaad, Math.round((p.getX(i) + 5) * 7 + (p.getY(i) + 5) * 13 + (p.getZ(i) + 5) * 17)) - 0.5) * 0.28; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
    g.translate(x, y, z);
    return { geo: g, kleur };
  }
  function doos(THREE, b, d, h, x, y, z, kleur, rx) {
    const g = new THREE.BoxGeometry(b, d, h); if (rx) g.rotateX(rx); g.translate(x, y, z); return { geo: g, kleur };
  }
  function cyl(THREE, r1, r2, h, seg, x, y, z, kleur, rotY) {
    const g = new THREE.CylinderGeometry(r1, r2, h, seg); g.rotateX(Math.PI / 2); if (rotY) g.rotateX(rotY); g.translate(x, y, z); return { geo: g, kleur };
  }
  function bol(THREE, r, x, y, z, kleur, sx, sy, sz) {
    const g = new THREE.SphereGeometry(r, 7, 5); g.scale(sx || 1, sy || 1, sz || 1); g.translate(x, y, z); return { geo: g, kleur };
  }

  const BOOM_BASIS = 12;
  const OVERGANG_TOT = 16.6;
  const KROON_MAX = 6;                    // grootste kroonstraal (m) van ver, zo groot als de grootste echte bomen               // tot deze zoom krimpen de boomgroepen geleidelijk naar losse bomen                  // fijnste boomrooster in meters
  const BOMEN_VANAF = 12.8;                // vanaf deze zoom staan er bomen; verder uitgezoomd groter en verder uit elkaar (maquette)
  const MAX_ZWAM = 700, MAX_BOMEN = 6500, MAX_EENDEN = 200, MAX_BANKEN = 800, MAX_STRUIKEN = 2200, MAX_BLOEMEN = 2800, MAX_MENSEN = 170, MAX_KOEIEN = 12, MAX_LELIES = 320, MAX_GRAS = 3200;
  const HUID = [0xf6d3b5, 0xe9b88f, 0xcf9467, 0xa86c42, 0x7c4c2d, 0x51301d];
  const HAAR = [0x1d1510, 0x3b2a1e, 0x6b4426, 0xb98a4b, 0xdcb85e, 0xa13c1f, 0x9a9a9a, 0xe9e9e9, 0x111111, 0x7a5230];
  const SHIRT = [0xe8483e, 0x3f7de8, 0xf2c230, 0x3fb86a, 0xe66bb7, 0xf28a2a, 0x8a62e0, 0x2fb5b5, 0xffffff, 0x2c3e50, 0xc0392b, 0x9bd14a];
  const BROEK = [0x2c3e5c, 0x3a3a3a, 0x6b5a3c, 0x1f6b6b, 0x7a2f3a, 0x8a8f99, 0xcdb98a, 0x4a6fa5];
  const HOED = [0xe8483e, 0x2c3e50, 0xf2c230, 0xffffff, 0x3a7d30, 0x8a62e0, 0xf28a2a];
  const FRAME = [0xd94a4a, 0x3f7de8, 0x2c2c2c, 0xf2c230, 0x3fb86a, 0xe6e6e6, 0xe66bb7, 0x8a62e0];
  const kies = (lijst, h, k) => lijst[Math.floor(rnd(h, k) * lijst.length)];
  const SHIRTS = [[1, 0.35, 0.3], [0.3, 0.55, 1], [1, 0.85, 0.25], [0.35, 0.85, 0.5], [0.95, 0.5, 0.85], [1, 0.6, 0.2], [0.6, 0.45, 0.95]];
  const BLOEMEN = [[1, 1, 1], [1, 0.85, 0.2], [1, 0.45, 0.65], [0.7, 0.45, 1], [1, 0.55, 0.2]];

  function bouwScene(THREE) {
    const scene = new THREE.Scene();
    const hemi = new THREE.HemisphereLight(0xe8f4ff, 0x86a85c, 0.75); scene.add(hemi);
    const zon = new THREE.DirectionalLight(0xfff0cf, 0.9); zon.position.set(-0.6, -0.8, 1.1); scene.add(zon);
    const Mat = THREE.MeshLambertMaterial, MatZacht = () => new Mat({ vertexColors: true, emissive: 0x1d3d14 });
    const maak = (geo, max, extra) => { const m = new THREE.InstancedMesh(geo, extra || new Mat({ vertexColors: true, flatShading: true }), max); m.count = 0; m.frustumCulled = false; if (!extra || extra.vertexColors) { m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceColor.array.fill(1); } scene.add(m); return m; };    // instanceColor meteen aanmaken, anders blijft de shader zonder kleur

    const kroonGeo = samenvoegen(THREE, [
      blob(THREE, 0, 0, 0, 1.0, 0xc4c4c4, 1, 1), blob(THREE, 0.62, 0.2, 0.22, 0.72, 0xd6d6d6, 2, 1), blob(THREE, -0.55, -0.25, 0.18, 0.76, 0xd0d0d0, 3, 1),
      blob(THREE, 0.1, -0.6, -0.08, 0.66, 0xb8b8b8, 4), blob(THREE, -0.18, 0.55, 0.42, 0.62, 0xe0e0e0, 5), blob(THREE, 0.05, 0.02, 0.78, 0.62, 0xf2f2f2, 6), blob(THREE, 0.4, -0.3, 0.6, 0.45, 0xf8f8f8, 7),
      blob(THREE, -0.7, 0.35, 0.5, 0.38, 0xe6e6e6, 8), blob(THREE, 0.75, -0.2, -0.2, 0.34, 0xbdbdbd, 9), blob(THREE, 0.2, 0.75, -0.05, 0.36, 0xcdcdcd, 10), blob(THREE, -0.35, -0.7, 0.35, 0.33, 0xdcdcdc, 14)
    ], 0.1, true);
    const stamGeo = (() => { const g = new THREE.CylinderGeometry(0.55, 1, 1, 6); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5); return samenvoegen(THREE, [{ geo: g, kleur: 0x6b3f2a }]); })();
    const kroonMat = MatZacht();
    kroonMat.onBeforeCompile = sh => {            // bladtextuur: ruis op de plek in de kroon, geen UV's nodig
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBlad;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlad = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vBlad;
float hb(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hb(i), hb(i + vec3(1,0,0)), f.x), mix(hb(i + vec3(0,1,0)), hb(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hb(i + vec3(0,0,1)), hb(i + vec3(1,0,1)), f.x), mix(hb(i + vec3(0,1,1)), hb(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{ float a = vn(vBlad * 5.0), b = vn(vBlad * 13.0), c = vn(vBlad * 28.0);
  float d = vn(vBlad * 48.0);
  float blad = smoothstep(0.3, 0.72, b * 0.55 + c * 0.45);
  diffuseColor.rgb *= 0.58 + 0.78 * blad + 0.25 * (a - 0.5) - 0.18 * smoothstep(0.7, 0.9, d);
  diffuseColor.rgb += vec3(0.06, 0.1, 0.0) * smoothstep(0.78, 0.95, c); }`);
    };
    const kroon = maak(kroonGeo, MAX_BOMEN, kroonMat), stam = maak(stamGeo, MAX_BOMEN);
    const takkenGeo = (() => { const dl = []; for (let k = 0; k < 7; k++) for (const [len, z0, tilt] of [[1.25, -0.5, 0.5], [0.65, 0.2, 0.75]]) {
      const g = new THREE.CylinderGeometry(0.025, 0.075, len, 4); g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2); g.rotateY(tilt); g.rotateZ(k * 0.9 + z0); g.translate(0, 0, z0); dl.push({ geo: g, kleur: k % 2 ? 0x6e5a44 : 0x5a4936 }); } return samenvoegen(THREE, dl, 0.1); })();
    const takken = maak(takkenGeo, MAX_BOMEN);
    const schaduw = maak(new THREE.CircleGeometry(1, 14), MAX_BOMEN, new THREE.MeshBasicMaterial({ color: 0x14230d, transparent: true, opacity: 0.28, depthWrite: false }));

    const struik = maak(samenvoegen(THREE, [blob(THREE, 0, 0, 0.35, 0.6, 0xc8c8c8, 11, 1), blob(THREE, 0.45, 0.1, 0.25, 0.45, 0xe2e2e2, 12, 1), blob(THREE, -0.4, -0.15, 0.22, 0.42, 0xdadada, 13, 1), blob(THREE, 0.1, -0.3, 0.55, 0.3, 0xf0f0f0, 15, 1)], 0.1, true), MAX_STRUIKEN, MatZacht());
    const bloem = maak(samenvoegen(THREE, [bol(THREE, 0.13, 0, 0, 0.22, 0xffffff), bol(THREE, 0.11, 0.3, 0.1, 0.18, 0xffffff), bol(THREE, 0.11, -0.25, 0.2, 0.2, 0xffffff), bol(THREE, 0.1, 0.1, -0.3, 0.17, 0xffffff)]), MAX_BLOEMEN);

    const eenden = maak(samenvoegen(THREE, [
      bol(THREE, 0.5, 0, 0, 0.35, 0xf6f1e4, 1.25, 0.8, 0.7), bol(THREE, 0.27, 0.55, 0, 0.78, 0x2f7a3a),
      doos(THREE, 0.3, 0.14, 0.07, 0.88, 0, 0.74, 0xf0a030),
      { geo: (() => { const g = new THREE.ConeGeometry(0.18, 0.4, 5); g.rotateZ(Math.PI / 2); g.translate(-0.75, 0, 0.5); return g; })(), kleur: 0xe8e2d2 }
    ]), MAX_EENDEN);

    const banken = maak(samenvoegen(THREE, [
      doos(THREE, 1.7, 0.5, 0.08, 0, 0, 0.46, 0xa06c3c), doos(THREE, 1.7, 0.07, 0.5, 0, -0.24, 0.78, 0xa06c3c, -0.15),
      doos(THREE, 0.09, 0.45, 0.46, -0.72, 0, 0.22, 0x3a3a3a), doos(THREE, 0.09, 0.45, 0.46, 0.72, 0, 0.22, 0x3a3a3a)
    ]), MAX_BANKEN);

    // mensen: elk onderdeel heeft een eigen kleur per persoon (huid, haar, shirt, broek, hoed, rugzak)
    const W = 0xffffff, Y = (b, d, h, x, y, z, kl, ry) => { const g = new THREE.BoxGeometry(b, d, h); if (ry) g.rotateY(ry); g.translate(x, y, z); return { geo: g, kleur: kl }; };
    const mens = {
      shirt: maak(samenvoegen(THREE, [cyl(THREE, 0.25, 0.21, 0.55, 7, 0, 0, 1.08, W), doos(THREE, 0.1, 0.1, 0.42, 0, 0.31, 1.08, W), doos(THREE, 0.1, 0.1, 0.42, 0, -0.31, 1.08, W)]), MAX_MENSEN),
      broek: maak(samenvoegen(THREE, [doos(THREE, 0.14, 0.14, 0.8, 0, 0.1, 0.4, W), doos(THREE, 0.14, 0.14, 0.8, 0, -0.1, 0.4, W)]), MAX_MENSEN),
      huid: maak(samenvoegen(THREE, [bol(THREE, 0.17, 0, 0, 1.5, W), bol(THREE, 0.06, 0, 0.31, 0.86, W), bol(THREE, 0.06, 0, -0.31, 0.86, W)]), MAX_MENSEN),
      haar: maak(samenvoegen(THREE, [bol(THREE, 0.185, -0.02, 0, 1.55, W, 1, 1, 0.8)]), MAX_MENSEN),
      hoed: maak(samenvoegen(THREE, [bol(THREE, 0.2, 0, 0, 1.6, W, 1, 1, 0.55), doos(THREE, 0.3, 0.26, 0.03, 0.13, 0, 1.58, W)]), MAX_MENSEN),
      rugzak: maak(samenvoegen(THREE, [doos(THREE, 0.16, 0.26, 0.4, -0.2, 0, 1.12, W)]), MAX_MENSEN)
    };
    const rijder = {
      shirt: maak(samenvoegen(THREE, [Y(0.2, 0.34, 0.62, 0.09, 0, 1.23, W, 0.75), Y(0.09, 0.09, 0.41, 0.41, 0.21, 1.22, W, 2.57), Y(0.09, 0.09, 0.41, 0.41, -0.21, 1.22, W, 2.57)]), MAX_MENSEN),
      broek: maak(samenvoegen(THREE, [Y(0.45, 0.13, 0.13, 0.03, 0.11, 0.86, W, 0.71), Y(0.45, 0.13, 0.13, 0.03, -0.11, 0.86, W, 0.71), Y(0.12, 0.12, 0.34, 0.1, 0.11, 0.57, W, 0.49), Y(0.12, 0.12, 0.34, 0.1, -0.11, 0.57, W, 0.49)]), MAX_MENSEN),
      huid: maak(samenvoegen(THREE, [bol(THREE, 0.17, 0.38, 0, 1.58, W), bol(THREE, 0.06, 0.52, 0.22, 1.05, W), bol(THREE, 0.06, 0.52, -0.22, 1.05, W)]), MAX_MENSEN),
      haar: maak(samenvoegen(THREE, [bol(THREE, 0.185, 0.36, 0, 1.63, W, 1, 1, 0.8)]), MAX_MENSEN),
      hoed: maak(samenvoegen(THREE, [bol(THREE, 0.2, 0.37, 0, 1.64, W, 1, 1, 0.65)]), MAX_MENSEN),
      frame: maak(samenvoegen(THREE, [doos(THREE, 1.1, 0.06, 0.07, 0, 0, 0.62, W), Y(0.07, 0.06, 0.55, 0.18, 0, 0.72, W, 0.4)]), MAX_MENSEN),
      wielen: maak(samenvoegen(THREE, [
        { geo: (() => { const g = new THREE.CylinderGeometry(0.36, 0.36, 0.06, 10); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2); g.translate(0.55, 0, 0.36); return g; })(), kleur: 0x2a2a2a },
        { geo: (() => { const g = new THREE.CylinderGeometry(0.36, 0.36, 0.06, 10); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2); g.translate(-0.55, 0, 0.36); return g; })(), kleur: 0x2a2a2a },
        doos(THREE, 0.05, 0.5, 0.05, 0.52, 0, 1.03, 0x303030), doos(THREE, 0.2, 0.1, 0.05, -0.12, 0, 0.98, 0x303030)
      ]), MAX_MENSEN)
    };
    const mensDelen = [...Object.values(mens), ...Object.values(rijder)];

    const lelie = maak(samenvoegen(THREE, [cyl(THREE, 0.9, 0.9, 0.05, 9, 0, 0, 0.04, 0x3f9a4a), cyl(THREE, 0.55, 0.55, 0.06, 9, 0.1, 0, 0.07, 0x58b85a), bol(THREE, 0.2, 0.2, 0.1, 0.2, 0xf59ac0, 1, 1, 0.8), bol(THREE, 0.13, 0.2, 0.1, 0.3, 0xfff0f6)]), MAX_LELIES);
    const gras = maak(samenvoegen(THREE, [0, 1, 2].map(k => { const g = new THREE.ConeGeometry(0.1, 0.75, 4); g.rotateX(Math.PI / 2); g.rotateY((k - 1) * 0.35); g.translate((k - 1) * 0.12, 0, 0.35); return { geo: g, kleur: k === 1 ? 0xf0f0f0 : 0xc8c8c8 }; }), 0.1), MAX_GRAS);


    // ---- Bosiconen, op ware grootte (in meters) ----
    const bolZ = (r, x, y, z, kl, sx, sy, sz) => { const g = new THREE.SphereGeometry(r, 10, 7); g.scale(sx || 1, sy || 1, sz || 1); g.translate(x, y, z); return { geo: g, kleur: kl }; };
    const OR = 0xc65a1c, WIT = 0xf4ede0, DONKER = 0x2a2118;
    const oor = (x, y) => { const g = new THREE.ConeGeometry(0.045, 0.13, 4); g.rotateX(Math.PI / 2); g.translate(x, y, 0.7); return { geo: g, kleur: DONKER }; };
    const vos = maak(samenvoegen(THREE, [
      bolZ(0.3, 0, 0, 0.42, OR, 1.35, 0.72, 0.82), bolZ(0.17, 0.26, 0, 0.36, WIT, 0.9, 0.85, 0.8), bolZ(0.13, 0.5, 0, 0.54, OR, 1.1, 0.95, 0.95),
      bolZ(0.07, 0.64, 0, 0.5, 0xe9c9a0, 1.7, 0.8, 0.7), bolZ(0.028, 0.73, 0, 0.51, 0x151515), oor(0.45, 0.07), oor(0.45, -0.07),
      cyl(THREE, 0.034, 0.026, 0.34, 6, 0.22, 0.09, 0.17, DONKER), cyl(THREE, 0.034, 0.026, 0.34, 6, 0.22, -0.09, 0.17, DONKER),
      cyl(THREE, 0.034, 0.026, 0.34, 6, -0.2, 0.09, 0.17, DONKER), cyl(THREE, 0.034, 0.026, 0.34, 6, -0.2, -0.09, 0.17, DONKER),
      bolZ(0.11, -0.5, 0, 0.38, OR, 2, 0.7, 0.7), bolZ(0.1, -0.7, 0, 0.35, OR, 1.5, 0.75, 0.75), bolZ(0.07, -0.86, 0, 0.33, WIT, 1.4, 0.8, 0.8)
    ], 0.04, true), 8, MatZacht());
    const slangDelen = [];
    for (let i = 0; i < 28; i++) {            // ringslang: ± 1 m lang, olijfgroen met gele kraag
      const f = i / 27, x = 0.5 - f, y = 0.07 * Math.sin(i * 0.55), r = i === 0 ? 0.03 : 0.024 * (1 - Math.max(0, f - 0.55) * 1.6) + 0.006;
      const kl = i === 0 ? 0x5a6a30 : i === 2 || i === 3 ? 0xe6d14a : i === 4 || i === 5 ? 0x1c1c1c : i % 3 === 0 ? 0x34421d : 0x6b7a3a;
      slangDelen.push(bolZ(r, x, y, r, kl, 1.4, 1, 0.9));
    }
    slangDelen.push(bolZ(0.005, 0.55, 0.012, 0.03, 0x151515));
    const slang = maak(samenvoegen(THREE, slangDelen, 0.04, true), 8, MatZacht());
    const vlWingL = (() => { const sh = new THREE.Shape(); sh.moveTo(0.05, 0); sh.bezierCurveTo(0.35, 0.35, 0.7, 0.75, 0.55, 1.0); sh.bezierCurveTo(0.25, 1.05, -0.05, 0.85, -0.15, 0.7); sh.bezierCurveTo(-0.45, 0.85, -0.7, 0.6, -0.55, 0.25); sh.bezierCurveTo(-0.45, 0.05, -0.2, 0, 0.05, 0);
      const dl = [{ geo: new THREE.ShapeGeometry(sh, 8), kleur: 0x8a2517 }];
      for (const [x, y, r] of [[0.38, 0.78, 0.15], [-0.35, 0.42, 0.12]]) for (const [rr, kl, dz] of [[1, 0xf0d050, 0.002], [0.7, 0x2c47b0, 0.004], [0.35, 0x111111, 0.006]]) { const c = new THREE.CircleGeometry(r * rr, 10); c.translate(x, y, dz); dl.push({ geo: c, kleur: kl }); }
      return dl; })();
    const vlGeo = (spiegel) => samenvoegen(THREE, vlWingL.map(d => { const g = d.geo.clone(); if (spiegel) g.scale(1, -1, 1); return { geo: g, kleur: d.kleur }; }), 0.03, false);
    const wingMat = () => new Mat({ vertexColors: true, side: THREE.DoubleSide });
    const vlinderL = maak(vlGeo(false), 24, wingMat()), vlinderR = maak(vlGeo(true), 24, wingMat());
    const vlinderB = maak(samenvoegen(THREE, [bolZ(0.08, 0, 0, 0, 0x3a2a1a, 2.2, 0.55, 0.55), bolZ(0.07, 0.2, 0, 0, 0x2a1d12)], 0, true), 24, MatZacht());

    // Schotse hooglander: bruin-oranje, harig, met lange hoorns en een pony
    const koe = maak(samenvoegen(THREE, [
      bol(THREE, 0.5, 0, 0, 0.85, 0xa9501f, 1.7, 0.95, 0.95), bol(THREE, 0.55, 0, 0, 0.62, 0xc2622b, 1.55, 1.0, 0.6),
      bol(THREE, 0.32, 1.0, 0, 0.82, 0x8f4219, 1.0, 0.9, 0.95), bol(THREE, 0.28, 1.1, 0, 1.0, 0xd9863f, 1, 1.2, 0.8),
      doos(THREE, 0.1, 0.6, 0.08, 1.02, 0.42, 1.12, 0xf1e6c8), doos(THREE, 0.1, 0.6, 0.08, 1.02, -0.42, 1.12, 0xf1e6c8),
      doos(THREE, 0.14, 0.14, 0.5, 0.55, 0.28, 0.25, 0x5a2a12), doos(THREE, 0.14, 0.14, 0.5, 0.55, -0.28, 0.25, 0x5a2a12),
      doos(THREE, 0.14, 0.14, 0.5, -0.55, 0.28, 0.25, 0x5a2a12), doos(THREE, 0.14, 0.14, 0.5, -0.55, -0.28, 0.25, 0x5a2a12)
    ], 0.05, true), MAX_KOEIEN, MatZacht());
    // paddenstoelen (herfst): steeltje en hoedje apart, zodat alleen de hoed een kleur krijgt
    const zwamSteel = maak(samenvoegen(THREE, [cyl(THREE, 0.1, 0.14, 0.45, 6, 0, 0, 0.22, 0xf1e8d4)], 0.05), MAX_ZWAM);
    const zwamHoed = maak(samenvoegen(THREE, [bol(THREE, 0.42, 0, 0, 0.45, 0xffffff, 1, 1, 0.55), bol(THREE, 0.07, 0.15, 0.1, 0.72, 0xfdfdfd), bol(THREE, 0.06, -0.12, 0.2, 0.7, 0xf4f4f4)], 0.05), MAX_ZWAM);
    const boswinkel = bouwBoswinkel(THREE); scene.add(boswinkel);
    const park = new THREE.Group(); park.visible = false; scene.add(park);
    const bruggen = new THREE.Group(); bruggen.visible = false; scene.add(bruggen);
    const huizen = new THREE.Group(); huizen.visible = false; scene.add(huizen);
    const voedsel = new THREE.Group(); voedsel.visible = false; scene.add(voedsel);
    return { THREE, park, bruggen, huizen, voedsel, vos, slang, vlinderL, vlinderR, vlinderB, hemi, zon, takken, zwamSteel, zwamHoed, boswinkel, scene, mens, rijder, mensDelen, lelie, gras, koe, kroon, stam, schaduw, struik, bloem, eenden, banken, dummy: new THREE.Object3D(), kleur: new THREE.Color() };
  }


  /* ---------- De Boswinkel: afgeknotte kegel van donker hout, stalen zonwering, ovaal dak, vlaggen, grasveld met locomotiefje ---------- */
  function bouwBoswinkel(THREE) {
    const groep = new THREE.Group(), delen = [], SX = 1.2, SY = 0.95, R0 = 12, R1 = 9, H = 7.5;
    const schaal = g => { g.scale(SX, SY, 1); return g; };
    const bandKleuren = [0x4d5030, 0x5a5d38, 0x44472a, 0x575a36];
    // gevel: horizontale houten delen
    const banden = 10, bh = H / banden;
    for (let i = 0; i < banden; i++) {
      const rb = R0 - (R0 - R1) * (i / banden), rt = R0 - (R0 - R1) * ((i + 1) / banden);
      const g = new THREE.CylinderGeometry(rt, rb, bh * 0.94, 30); g.rotateX(Math.PI / 2); g.translate(0, 0, bh * (i + 0.5)); delen.push({ geo: schaal(g), kleur: bandKleuren[i % 4] });
    }
    // plat ovaal dak met stalen ring en dakunits
    const dak = new THREE.CylinderGeometry(R1 - 0.2, R1 - 0.2, 0.25, 30); dak.rotateX(Math.PI / 2); dak.translate(0, 0, H + 0.1); delen.push({ geo: schaal(dak), kleur: 0x6b7064 });
    const ring = new THREE.TorusGeometry(R1, 0.25, 5, 40); ring.translate(0, 0, H + 0.25); delen.push({ geo: schaal(ring), kleur: 0x9aa0a4 });
    [[-3, 1, 1.1, 2.4, 1.6], [1.5, -1.2, 0.9, 2, 1.4], [4.2, 1.8, 0.8, 1.6, 1.2], [-5.5, -1.5, 0.7, 1.4, 1.1]].forEach(([x, y, h, b, d]) => delen.push(doos(THREE, b, d, h, x, y, H + 0.2 + h / 2, 0xaeb3b6)));
    delen.push(cyl(THREE, 0.45, 0.45, 1.3, 8, 2, -3, H + 0.85, 0x7e8488), cyl(THREE, 0.3, 0.3, 1.8, 8, -1, 3, H + 1.1, 0x7e8488));
    // zonwering: drie terrassen van stalen lamellen, op de zuidkant
    for (let L = 0; L < 3; L++) {
      const z = 2.6 + L * 1.9, rb = R0 - (R0 - R1) * (z / H) + 1.5 + L * 0.4;
      for (let k = 0; k <= 15; k++) {
        const th = (-150 + k * 8) * Math.PI / 180, x = Math.cos(th) * rb * SX, y = Math.sin(th) * rb * SY;
        const g = new THREE.BoxGeometry(1.5, 1.0, 0.1); g.rotateX(-0.45); g.rotateZ(th + Math.PI / 2); g.translate(x, y, z); delen.push({ geo: g, kleur: 0xc3c8cb });
        if (k % 3 === 0) { const p = new THREE.CylinderGeometry(0.07, 0.07, z + 0.4, 5); p.rotateX(Math.PI / 2); p.translate(x, y, (z - 0.4) / 2 + 0.2); delen.push({ geo: p, kleur: 0x3a3f43 }); }
      }
    }
    delen.push(doos(THREE, 3.2, 0.3, 2.3, 0, -R0 * SY + 0.4, 1.2, 0x1d2b35));          // ingang (donker glas)
    // grasveld, paden en fietspad rond het gebouw
    const gazon = new THREE.CylinderGeometry(25, 25, 8, 40); gazon.rotateX(Math.PI / 2); gazon.translate(0, 0, -3.95); delen.push({ geo: schaal(gazon), kleur: 0x86bd52 });
    const boog = (a, b, t0, t1, z, kleur) => { const g = new THREE.RingGeometry(a, b, 40, 1, t0 * Math.PI / 180, (t1 - t0) * Math.PI / 180); g.translate(0, 0, z); delen.push({ geo: schaal(g), kleur }); };
    boog(15.5, 17.5, -200, -10, 0.12, 0xd7bd8e);               // gebogen wandelpad
    boog(24.5, 27, -230, 30, 0.1, 0xc7714f);                    // fietspad (rood asfalt)
    boog(24.5, 24.8, -230, 30, 0.14, 0xf6f0e4);
    // twee vlaggen (geel, groen, rood)
    [[-15, -15], [-11, -17]].forEach(([x, y]) => {
      delen.push(cyl(THREE, 0.1, 0.12, 9, 6, x, y, 4.5, 0xb8bcc0));
      [0xf2c230, 0x3fa34d, 0xd8362b].forEach((c, i) => delen.push(doos(THREE, 3, 0.05, 0.6, x + 1.6, y, 8.4 - i * 0.6, c)));
    });
    // het oude locomotiefje op het gras
    const bx = 14, by = -15, spoor = doos(THREE, 6, 1.5, 0.08, bx, by, 0.12, 0x6b5a45);
    const ketel = new THREE.CylinderGeometry(0.55, 0.55, 2.4, 10); ketel.rotateZ(Math.PI / 2); ketel.translate(bx + 0.5, by, 1.0);
    delen.push(spoor, { geo: ketel, kleur: 0x232323 }, doos(THREE, 1.2, 1.2, 1.5, bx - 1.2, by, 1.3, 0x2f5d3a), cyl(THREE, 0.15, 0.2, 0.7, 6, bx + 1.5, by, 1.7, 0x111111), doos(THREE, 1.5, 1.3, 0.1, bx - 1.2, by, 2.1, 0x8b1e17));
    for (const wx of [-0.5, 0.7, 1.7]) for (const sy of [-0.62, 0.62]) { const w = new THREE.CylinderGeometry(0.36, 0.36, 0.1, 10); w.translate(bx + wx, by + sy, 0.45); delen.push({ geo: w, kleur: 0xb3261e }); }
    const mesh = new THREE.Mesh(samenvoegen(THREE, delen, 0.04), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    groep.add(mesh); groep.visible = false;
    return groep;
  }

  function vulBankenEnEenden() {
    if (!sc) return;
    const { banken, dummy } = sc, lijst = wereld.banken.slice(0, MAX_BANKEN);
    lijst.forEach((b, i) => { dummy.position.set(b.x, b.y, hoogte(b.lon, b.lat)); dummy.rotation.set(0, 0, b.hoek - Math.PI / 2); dummy.scale.set(1.7, 1.7, 1.7); dummy.updateMatrix(); banken.setMatrixAt(i, dummy.matrix); });
    banken.count = lijst.length; banken.instanceMatrix.needsUpdate = true;
    const e = sc.eenden;
    e.count = Math.min(wereld.eenden.length, MAX_EENDEN);
    wereld.eenden.forEach(d => { d.z = hoogte(d.lon, d.lat); });
    wereld.eenden.slice(0, MAX_EENDEN).forEach((d, i) => { sc.kleur.setRGB(...(d.kleur < 0.3 ? [0.75, 0.6, 0.45] : [1, 1, 1])); e.setColorAt(i, sc.kleur); });
    if (e.instanceColor) e.instanceColor.needsUpdate = true;
    for (const k of [...(wereld.koeien || []), ...(wereld.vossen || []), ...(wereld.slangen || []), ...(wereld.vlinders || [])]) k.z = hoogte(k.lon, k.lat);
    sc.vos.count = Math.min((wereld.vossen || []).length, 8); sc.slang.count = Math.min((wereld.slangen || []).length, 8);
    sc.koe.count = Math.min((wereld.koeien || []).length, MAX_KOEIEN);
    // mensen: aantallen en kleuren (eenmalig per persoon)
    const walkers = wereld.mensen.filter(p => !p.fiets), riders = wereld.mensen.filter(p => p.fiets), K = sc.kleur;
    for (const m of Object.values(sc.mens)) m.count = walkers.length;
    for (const m of Object.values(sc.rijder)) m.count = riders.length;
    const zet = (mesh, i, hex) => { K.setHex(hex); mesh.setColorAt(i, K); };
    walkers.forEach((p, i) => { const m = sc.mens; zet(m.shirt, i, p.shirt); zet(m.broek, i, p.broek); zet(m.huid, i, p.huid); zet(m.haar, i, p.haar); zet(m.hoed, i, p.hoed || 0xffffff); zet(m.rugzak, i, p.rugzak || 0xffffff); });
    riders.forEach((p, i) => { const m = sc.rijder; zet(m.shirt, i, p.shirt); zet(m.broek, i, p.broek); zet(m.huid, i, p.huid); zet(m.haar, i, p.haar); zet(m.hoed, i, p.hoed || 0xffffff); zet(m.frame, i, p.frame); });
    for (const m of sc.mensDelen) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    // waterlelies
    const lel = (wereld.lelies || []).slice(0, MAX_LELIES), d = sc.dummy;
    lel.forEach((l, i) => { d.position.set(l.x, l.y, hoogte(l.lon, l.lat) + 0.02); d.rotation.set(0, 0, l.rot); d.scale.set(l.s, l.s, l.bloem ? l.s : l.s * 0.5); d.updateMatrix(); sc.lelie.setMatrixAt(i, d.matrix); });
    sc.lelie.count = lel.length; sc.lelie.instanceMatrix.needsUpdate = true;
  }
  function beweeg(t, dt) {                  // eendjes zwemmen, mensen lopen en fietsen
    if (!sc) return;
    const { eenden, dummy } = sc;
    for (let i = 0; i < eenden.count; i++) {
      const d = wereld.eenden[i], a = d.fase + t * d.tempo;
      dummy.position.set(d.x + Math.cos(a) * d.straal, d.y + Math.sin(a) * d.straal, (d.z || 0) + 0.04 * Math.sin(t * 2 + d.fase)); dummy.rotation.set(0, 0, a + Math.PI / 2); dummy.scale.set(0.5, 0.5, 0.5);
      dummy.updateMatrix(); eenden.setMatrixAt(i, dummy.matrix);
    }
    eenden.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < sc.koe.count; i++) {      // de kudde grazt rustig rond
      const k = wereld.koeien[i], a = k.fase + t * k.tempo;
      dummy.position.set(k.x0 + Math.cos(a) * k.straal, k.y0 + Math.sin(a * 1.3) * k.straal, k.z || 0);
      dummy.rotation.set(0, 0, Math.atan2(Math.cos(a * 1.3) * 1.3, -Math.sin(a)) + Math.sin(t * 0.3 + i) * 0.4);
      dummy.scale.set(k.schaal, k.schaal, k.schaal); dummy.updateMatrix(); sc.koe.setMatrixAt(i, dummy.matrix);
    }
    sc.koe.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < sc.vos.count; i++) {      // vos: sluipt rustig in kleine rondjes, kop vooruit
      const v = wereld.vossen[i], a = v.fase + t * v.tempo, dx = -Math.sin(a) * v.straal, dy = Math.cos(a * 1.2) * 1.2 * v.straal;
      dummy.position.set(v.x0 + Math.cos(a) * v.straal, v.y0 + Math.sin(a * 1.2) * v.straal, v.z || 0);
      dummy.rotation.set(0, 0, Math.atan2(dy, dx)); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); sc.vos.setMatrixAt(i, dummy.matrix);
    }
    sc.vos.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < sc.slang.count; i++) {    // ringslang: zwemt met kronkelende lijn langs de oever
      const v = wereld.slangen[i], a = v.fase + t * v.tempo;
      dummy.position.set(v.x0 + Math.cos(a) * v.straal, v.y0 + Math.sin(a) * v.straal, (v.z || 0) + 0.06);
      dummy.rotation.set(0, 0, a + Math.PI / 2 + Math.sin(t * 3 + i) * 0.25); dummy.scale.set(2.2, 2.6, 3); dummy.updateMatrix(); sc.slang.setMatrixAt(i, dummy.matrix);
    }
    sc.slang.instanceMatrix.needsUpdate = true;
    const vl = wereld.vlinders || [], vdag = !moment.zon || moment.zon.alt > 5, vseiz = !moment.s || (moment.s.doy > 60 && moment.s.doy < 300), nvl = vdag && vseiz ? Math.min(vl.length, 24) : 0;
    sc.vlinderB.count = sc.vlinderL.count = sc.vlinderR.count = nvl;
    for (let i = 0; i < nvl; i++) {               // dagpauwoog: fladdert in achtjes boven bloemen (uitvergroot tot ± 35 cm, anders onzichtbaar)
      const v = vl[i], a = v.fase + t * v.tempo, hoek = Math.atan2(Math.cos(2 * a) * 2, -Math.sin(a)), flap = 0.15 + 0.9 * Math.abs(Math.sin(t * 14 + i * 2));
      dummy.position.set(v.x0 + Math.sin(a) * v.straal, v.y0 + Math.sin(2 * a) * v.straal * 0.5, (v.z || 0) + 0.8 + 0.3 * Math.sin(a * 3 + i));
      dummy.rotation.set(0, 0, hoek); dummy.scale.set(0.35, 0.35, 0.35); dummy.updateMatrix(); sc.vlinderB.setMatrixAt(i, dummy.matrix);
      for (const [m, teken] of [[sc.vlinderL, 1], [sc.vlinderR, -1]]) { dummy.rotation.set(teken * flap, 0, hoek, 'ZXY'); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); }
    }
    sc.vlinderB.instanceMatrix.needsUpdate = sc.vlinderL.instanceMatrix.needsUpdate = sc.vlinderR.instanceMatrix.needsUpdate = true;
    const mensen = wereld.mensen; let iw = 0, ir = 0;
    const SCH = 1.0, delen = (set, i, m) => { for (const k of Object.keys(set)) if (k !== 'hoed' && k !== 'rugzak' && k !== 'frame' && k !== 'wielen') set[k].setMatrixAt(i, m); };
    const nul = new sc.THREE.Matrix4().makeScale(0, 0, 0);
    mensen.forEach((p, i) => {
      p.pos += p.snelheid * dt;
      if (p.pos < 0 || p.pos > p.route.len) { p.snelheid = -p.snelheid; p.pos = Math.max(0, Math.min(p.route.len, p.pos)); }
      const { pts, cum } = p.route;
      let k = 1; while (k < cum.length - 1 && cum[k] < p.pos) k++;
      const a = pts[k - 1], b = pts[k], f = (p.pos - cum[k - 1]) / ((cum[k] - cum[k - 1]) || 1);
      const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
      const kop = Math.atan2(b[1] - a[1], b[0] - a[0]) + (p.snelheid < 0 ? Math.PI : 0);
      const z = hoogte(ORIGIN.lon + x / M_LON, ORIGIN.lat + y / M_LAT) + (p.fiets ? 0.03 : 0.07 * p.sz * Math.abs(Math.sin(t * 9 * p.tempo + i)));
      dummy.position.set(x, y, z); dummy.rotation.set(0, 0, kop); dummy.scale.set(p.sx * SCH, p.sx * SCH, p.sz * SCH); dummy.updateMatrix();
      if (p.fiets) {
        delen(sc.rijder, ir, dummy.matrix); sc.rijder.frame.setMatrixAt(ir, dummy.matrix); sc.rijder.wielen.setMatrixAt(ir, dummy.matrix);
        sc.rijder.hoed.setMatrixAt(ir, p.hoed ? dummy.matrix : nul); ir++;
      } else {
        delen(sc.mens, iw, dummy.matrix);
        sc.mens.hoed.setMatrixAt(iw, p.hoed ? dummy.matrix : nul); sc.mens.rugzak.setMatrixAt(iw, p.rugzak ? dummy.matrix : nul); iw++;
      }
    });
    for (const m of sc.mensDelen) m.instanceMatrix.needsUpdate = true;
  }

  let hoogteHandtekening = null;
  function hoogteVerschoven() {             // true zodra de hoogtedata is bijgewerkt (tegels geladen of scherper geworden)
    const b = map.getBounds(), c = map.getCenter(), punten = [[c.lng, c.lat], [b.getWest() * 0.7 + b.getEast() * 0.3, c.lat], [b.getEast() * 0.7 + b.getWest() * 0.3, c.lat], [c.lng, b.getSouth() * 0.7 + b.getNorth() * 0.3], [c.lng, b.getNorth() * 0.7 + b.getSouth() * 0.3], [BOSWINKEL.lon, BOSWINKEL.lat]];
    const sig = punten.map(p => Math.round(hoogte(p[0], p[1]) * 20)).join(',');
    const anders = sig !== hoogteHandtekening; hoogteHandtekening = sig; return anders;
  }
  map.on('idle', () => { if (sc && map.getTerrain() && hoogteVerschoven()) { vulBankenEnEenden(); updateWoud(); } });

  /* ---------- bomen, struiken en bloemen: de 922 uit het bestand, bomenrijen en alles wat in beeld is ---------- */
  const TINTEN = [[1, 1, 1], [0.82, 1, 0.78], [1.1, 1.04, 0.78], [0.78, 0.95, 0.9], [0.9, 1.1, 0.85]];
  function binnenBos(lon, lat) { return !masker.grens || masker.grens.get(lon, lat); }
  function strooi(lijst, struiken, bloemen, gras) {
    if (!masker.hout) return;
    const b = map.getBounds(), w = Math.max(b.getWest(), BB.w), e = Math.min(b.getEast(), BB.o), s = Math.max(b.getSouth(), BB.z), n = Math.min(b.getNorth(), BB.n);
    if (e <= w || n <= s) return;
    const breedte = (e - w) * M_LON, hoogteM = (n - s) * M_LAT;
    const zm = map.getZoom(), ver = zm < 15.5;          // van verre: ongeveer de helft is bos, dus dichter strooien
    const v = ver ? 1 : Math.max(0, Math.min(1, (OVERGANG_TOT - zm) / (OVERGANG_TOT - 15.5)));     // 1 = boomgroepen van ver, 0 = losse bomen; daartussen geleidelijk
    // Vaste roosters van 12, 24, 48 ... m die in elkaar passen: elke boom van een grof rooster is ook een boom van het fijnere.
    // Zo blijven bomen bij schuiven en zoomen op hun plek staan; inzoomen voegt alleen bomen toe.
    const gewenst = Math.sqrt(breedte * hoogteM / MAX_BOMEN * (ver ? 0.5 : 1));
    const L = Math.max(0, Math.ceil(Math.log2(gewenst / BOOM_BASIS) - 0.25)), stap = BOOM_BASIS * Math.pow(2, L);
    const dLat = stap / M_LAT, dLon = stap / M_LON, bLat = BOOM_BASIS / M_LAT, bLon = BOOM_BASIS / M_LON;
    const zoomStap = Math.round(map.getZoom() * 2) / 2;      // grootte verandert in stapjes, niet bij elke beweging
    const groot = Math.max(1, Math.min(3, Math.pow(2, (15.5 - zoomStap) * 0.62)));     // uitgezoomd: grotere bomen (boomgroepen), zodat het Bos een Bos blijft
    const ruimte = Math.max(0, MAX_BOMEN - lijst.length), kandidaten = [];
    for (let iy = Math.floor(s / dLat); iy <= Math.ceil(n / dLat) && kandidaten.length < ruimte * 3; iy++) {
      for (let ix = Math.floor(w / dLon); ix <= Math.ceil(e / dLon); ix++) {
        let bx = ix, by = iy;                   // daal af naar één basisvak: steeds een vast gekozen kwart
        for (let l = L; l > 0; l--) { const k = Math.floor(rnd(hash('n' + l + '_' + bx + '_' + by), 1) * 4); bx = bx * 2 + (k & 1); by = by * 2 + (k >> 1); }
        const h = hash(bx + '_' + by + '_' + BOOM_BASIS);
        const lon = (bx + 0.2 + rnd(h, 1) * 0.6) * bLon, lat = (by + 0.2 + rnd(h, 2) * 0.6) * bLat;
        if (lon < w || lon > e || lat < s || lat > n) continue;
        if (!masker.hout.get(lon, lat) || (masker.water && masker.water.get(lon, lat)) || (masker.pad && masker.pad.get(lon, lat)) || !binnenBos(lon, lat)) continue;
        const [x, y] = naarMeters(lon, lat);
        const rLos = Math.min(stap * 0.55, 2.4 + rnd(h, 4) * 2), rVer = Math.min(KROON_MAX, Math.max(rLos * groot, stap * (0.4 + rnd(h, 4) * 0.12)));
        const r = rLos + (rVer - rLos) * v, hoog = (11 + rnd(h, 3) * 10) * (1 - v) + Math.max(11, rVer * (2.4 + rnd(h, 3) * 1.2)) * v;
        kandidaten.push({ x, y, lon, lat, h: hoog, r, naald: rnd(h, 5) < 0.2, zaad: h, ver: v, orde: rnd(h, 20) });
      }
    }
    // te veel? dan vallen steeds dezelfde bomen af (op vaste volgorde), in plaats van een strook aan de rand
    if (kandidaten.length > ruimte) { kandidaten.sort((a, b) => a.orde - b.orde); kandidaten.length = ruimte; }
    for (const t of kandidaten) {
      lijst.push(t);
      const h = t.zaad;
      if (struiken && rnd(h, 12) < 0.3 && struiken.length < MAX_STRUIKEN) struiken.push({ x: t.x + (rnd(h, 13) - 0.5) * stap, y: t.y + (rnd(h, 14) - 0.5) * stap, lon: t.lon, lat: t.lat, s: 0.9 + rnd(h, 15) * 1.1, zaad: h });
    }
    if (!struiken) return;
    // open grond: bloemen en soms een struik, op een fijner rooster
    const st2 = 7, d2Lat = st2 / M_LAT, d2Lon = st2 / M_LON;
    if ((e - w) * M_LON * (n - s) * M_LAT / (st2 * st2) > 60000) return;     // te ver uitgezoomd, geen details
    for (let iy = Math.floor(s / d2Lat); iy <= Math.ceil(n / d2Lat) && (bloemen.length < MAX_BLOEMEN || gras.length < MAX_GRAS); iy++) {
      for (let ix = Math.floor(w / d2Lon); ix <= Math.ceil(e / d2Lon); ix++) {
        const h = hash('b' + ix + '_' + iy);
        const r = rnd(h, 40); if (r > 0.6) continue;
        const lon = (ix + rnd(h, 41)) * d2Lon, lat = (iy + rnd(h, 42)) * d2Lat;
        if (lon < w || lon > e || lat < s || lat > n) continue;
        if (masker.hout.get(lon, lat) || (masker.water && masker.water.get(lon, lat)) || (masker.pad && masker.pad.get(lon, lat)) || !binnenBos(lon, lat)) continue;
        const [x, y] = naarMeters(lon, lat);
        if (r < 0.04 && struiken.length < MAX_STRUIKEN) struiken.push({ x, y, lon, lat, s: 0.8 + rnd(h, 43) * 0.9, zaad: h });
        else if (r > 0.18) { if (gras.length < MAX_GRAS) gras.push({ x, y, lon, lat, s: 0.8 + rnd(h, 46) * 1.1, zaad: h }); }
        else if (bloemen.length < MAX_BLOEMEN) bloemen.push({ x, y, lon, lat, s: 0.9 + rnd(h, 44) * 0.8, kleur: Math.floor(rnd(h, 45) * BLOEMEN.length), zaad: h });
      }
    }
  }
  function zetSchaduw() {
    if (!sc) return;
    const d = sc.dummy, zn = moment.zon, alt = zn ? Math.max(zn.alt, 6) : 40, az = zn ? zn.az * Math.PI / 180 : 3.5;
    const lengte = Math.min(2.2, 0.55 / Math.tan(alt * Math.PI / 180)), dx = -Math.sin(az) * lengte, dy = -Math.cos(az) * lengte;   // schaduw valt van de zon af
    const n = bomenLijst.length;
    for (let i = 0; i < n; i++) { const t = bomenLijst[i]; d.position.set(t.x + dx * t.r, t.y + dy * t.r, hoogte(t.lon, t.lat) + 0.06); d.rotation.set(0, 0, 0); d.scale.set(t.r * 1.2, t.r * (1.2 - Math.min(0.3, lengte * 0.1)), 1); d.updateMatrix(); sc.schaduw.setMatrixAt(i, d.matrix); }
    sc.schaduw.count = n; sc.schaduw.instanceMatrix.needsUpdate = true;
  }
  window.zetMoment = function (seizoen, zon) {          // aangeroepen door tijd.js bij elke wijziging van datum of tijd
    const nieuwSeizoen = !moment.s || moment.s.doy !== seizoen.doy;
    moment = { s: seizoen, zon };
    if (nieuwSeizoen && map.isStyleLoaded()) zetKaartKleuren();
    if (!sc) return;
    const L = zon.licht, alt = zon.alt, a = zon.az * Math.PI / 180, e = Math.max(alt, 0) * Math.PI / 180;
    sc.hemi.intensity = L.hemi; sc.hemi.color.setRGB(...L.hemiKleur); sc.hemi.groundColor.setRGB(...L.hemiGrond);
    sc.zon.color.setRGB(...L.zonKleur); sc.zon.intensity = L.zonSterkte;
    if (alt > 0) sc.zon.position.set(Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.max(0.12, Math.sin(e))); else sc.zon.position.set(-0.3, -0.5, 0.8);
    sc.schaduw.material.opacity = 0.28 * L.schaduw;
    try {
      const rgb = (k, f) => `rgb(${Math.min(255, k[0] * 255 * f) | 0},${Math.min(255, k[1] * 255 * f) | 0},${Math.min(255, k[2] * 255 * f) | 0})`;
      map.setSky({ 'sky-color': rgb(L.hemiKleur, 0.85), 'horizon-color': rgb(L.hemiKleur, 1), 'fog-color': rgb(L.hemiKleur, 0.95), 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.75, 'atmosphere-blend': 0 });
    } catch (e) { /* oudere kaartversie zonder nevel */ }
    if (nieuwSeizoen) updateWoud(); else zetSchaduw();
    map.triggerRepaint();
  };
  function zetPark() {                      // lage stenen muur (± 0,5 m) om de cirkel, met een glooiende rand: de bomen staan eronder in een verlaging
    if (!sc) return;
    const THREE = sc.THREE, [px, py] = naarMeters(BLOESEMPARK.lon, BLOESEMPARK.lat);
    let hm = hoogte(BLOESEMPARK.lon, BLOESEMPARK.lat);
    for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, r = k % 2 ? 30 : PARK.R; hm = Math.max(hm, hoogte(BLOESEMPARK.lon + Math.cos(a) * r / M_LON, BLOESEMPARK.lat + Math.sin(a) * r / M_LAT)); }
    const sleutel = [!!masker.padSmal, !!masker.water, !!masker.waterlijn, (wereld.paden || []).length].join('_');
    if (sc.parkSleutel !== sleutel) {
      sc.parkSleutel = sleutel;
      while (sc.park.children.length) { const m = sc.park.children.pop(); m.geometry.dispose(); m.material.dispose(); }
      const N = 110, L = 2 * Math.PI * PARK.R / N, Rm = PARK.R - 0.2, delen = [], STEEN = [0xa9a39a, 0xb8b1a6, 0x9c968d, 0xb0aaa0], GRAS = 0x7fb84e;
      for (let i = 0; i < N; i++) {
        const a = (i + 0.5) / N * 2 * Math.PI, wl = BLOESEMPARK.lon + Math.cos(a) * PARK.R / M_LON, wb = BLOESEMPARK.lat + Math.sin(a) * PARK.R / M_LAT;
        if ((masker.padSmal && masker.padSmal.get(wl, wb)) || inWater(wl, wb)) continue;       // opening voor het pad
        const h = hash('muur' + i), kl = STEEN[Math.floor(rnd(h, 1) * STEEN.length)];
        const blok = new THREE.BoxGeometry(0.5, L + 0.12, 1.15); blok.translate(Rm, 0, -0.025); blok.rotateZ(a);
        const dek = new THREE.BoxGeometry(0.64, L + 0.12, 0.09); dek.translate(Rm, 0, 0.595); dek.rotateZ(a);
        const talud = new THREE.BoxGeometry(3.6, L + 0.12, 0.1); talud.rotateY(Math.atan(0.5 / 3.6)); talud.translate(Rm + 0.35 + 1.8, 0, 0.27); talud.rotateZ(a);
        delen.push({ geo: blok, kleur: kl }, { geo: dek, kleur: 0xcfc9be }, { geo: talud, kleur: GRAS });
      }
      const mesh = new THREE.Mesh(samenvoegen(THREE, delen, 0.06, false), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
      sc.park.add(mesh);
    }
    sc.park.position.set(px, py, hm + 0.05);
  }

  /* ---------- water onder bruggen: in OpenStreetMap stopt het water vaak bij een brug; hier lopen we het door ---------- */
  let brugWater = [];
  function omhulsel(pts) {                  // convex omhulsel (monotone chain)
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const kruis = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), onder = [], boven = [];
    for (const p of pts) { while (onder.length > 1 && kruis(onder[onder.length - 2], onder[onder.length - 1], p) <= 0) onder.pop(); onder.push(p); }
    for (const p of pts.reverse()) { while (boven.length > 1 && kruis(boven[boven.length - 2], boven[boven.length - 1], p) <= 0) boven.pop(); boven.push(p); }
    return onder.slice(0, -1).concat(boven.slice(0, -1));
  }
  function maakBrugWater(bruggen) {
    const naarLL = (x, y) => [ORIGIN.lon + x / M_LON, ORIGIN.lat + y / M_LAT], groepen = [];
    for (const pd of bruggen) {
      const m = pd.geo.map(p => naarMeters(p[0], p[1])); if (m.length < 2) continue;
      const a = m[0], b = m[m.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 3 || L > 120) continue;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], g = groepen.find(g => Math.hypot(g.mid[0] - mid[0], g.mid[1] - mid[1]) < 30);
      const br = { a, b, L, W: BRUG_BREED[pd.soort] || 3.2 };
      if (g) g.delen.push(br); else groepen.push({ mid, delen: [br] });
    }
    const uit = [];
    for (const g of groepen) {
      const pts = []; let dx = 0, dy = 0;
      for (const br of g.delen) {
        const ux = (br.b[0] - br.a[0]) / br.L, uy = (br.b[1] - br.a[1]) / br.L, nx = -uy, ny = ux, h = br.W / 2 + 1.5;
        if (ux * dx + uy * dy < 0) { dx -= ux; dy -= uy; } else { dx += ux; dy += uy; }
        for (const t of [0.14, 0.86]) { const x = br.a[0] + (br.b[0] - br.a[0]) * t, y = br.a[1] + (br.b[1] - br.a[1]) * t; pts.push([x + nx * h, y + ny * h], [x - nx * h, y - ny * h]); }
      }
      const l = Math.hypot(dx, dy) || 1, fx = -dy / l, fy = dx / l;            // stroomrichting: haaks op de brug
      const breedte = Math.max(...pts.map(p => Math.abs((p[0] - g.mid[0]) * fx + (p[1] - g.mid[1]) * fy)));
      const water = kant => { for (let k = 2; k <= 22; k += 2) { const d = (breedte + k) * kant, [lo, la] = naarLL(g.mid[0] + fx * d, g.mid[1] + fy * d); if (inWater(lo, la)) return true; } return false; };
      if (!water(1) || !water(-1)) continue;                                   // alleen waar aan beide kanten water is
      const ring = omhulsel(pts).map(p => naarLL(p[0], p[1])); ring.push(ring[0]);
      uit.push(ring);
    }
    return uit;
  }

  /* ---------- bruggen: op schaal, op de plek uit OpenStreetMap, in de stijl van Piet Kramer ----------
     Hout (voet-, fiets- en ruiterpaden): licht gebogen dek op stalen liggers, witte houten leuningen met rode kapjes
     op de hoofdbalusters en houten landhoofden. Wegen: betonnen plaatbrug met bakstenen borstwering, natuurstenen
     dekplaat en een smeedijzeren leuning. Bron stijl: Wikipedia (bruggen 517, 525, 556, 562) en Street View (brug 565). */
  const BRUG_BREED = { pad: 3, zand: 3.4, fiets: 4.2, straat: 7, weg: 9.5 };
  function balk(THREE, a, b, w, h, kleur, delen) {       // balk van punt a naar punt b (x, y, z), breedte w, hoogte h
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], vlak = Math.hypot(dx, dy), L = Math.hypot(vlak, dz);
    if (L < 0.01) return;
    const g = new THREE.BoxGeometry(L, w, h);
    g.rotateY(-Math.atan2(dz, vlak)); g.rotateZ(Math.atan2(dy, dx));          // eerst helling, dan richting: de balk blijft rechtop
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    delen.push({ geo: g, kleur });
  }
  function paal(THREE, x, y, z, w, h, kleur, delen) { const g = new THREE.BoxGeometry(w, w, h); g.translate(x, y, z + h / 2); delen.push({ geo: g, kleur }); }
  function bouwBrug(THREE, br) {
    const hout = !(br.soort === 'weg' || br.soort === 'straat'), W = BRUG_BREED[br.soort] || 3.2, delen = [];
    const h0 = hoogte(br.l[0][0], br.l[0][1]), h1 = hoogte(br.l[br.l.length - 1][0], br.l[br.l.length - 1][1]), basis = Math.max(h0, h1);
    const boog = hout ? Math.max(0.2, Math.min(1.1, br.L * 0.045)) : Math.min(0.5, br.L * 0.02);
    // punten om de ± 1,6 m langs de lijn, met de boog erin
    const pts = [], stap = 1.6; let gelopen = 0;
    for (let i = 0; i < br.m.length - 1; i++) {
      const a = br.m[i], b = br.m[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / stap));
      for (let k = (i === 0 ? 0 : 1); k <= n; k++) { const t = k / n, d = gelopen + l * t; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, basis + 0.25 + boog * Math.sin(Math.PI * d / br.L)]); }
      gelopen += l;
    }
    const nrm = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; });
    const zij = (i, s, dz) => [pts[i][0] + nrm[i][0] * s, pts[i][1] + nrm[i][1] * s, pts[i][2] + dz];
    const DEK = { pad: 0x9c7b54, zand: 0xa98a5c, fiets: 0x9a6457, straat: 0xbdb8ad, weg: 0xb3aea4 }[br.soort] || 0x9c7b54;
    const WIT = 0xf3f0e6, ROOD = 0xb8322a, STAAL = 0x3b4046, TIMBER = 0x5b4636, BAKSTEEN = 0x9c4a33, STEEN = 0xd9d2c3, IJZER = 0x2b2e33;
    for (let i = 0; i < pts.length - 1; i++) {
      balk(THREE, pts[i], pts[i + 1], W, hout ? 0.22 : 0.5, DEK, delen);                             // brugdek
      for (const s of [-1, 1]) {
        if (hout) {
          balk(THREE, zij(i, s * (W / 2 - 0.35), -0.3), zij(i + 1, s * (W / 2 - 0.35), -0.3), 0.22, 0.36, STAAL, delen);        // stalen ligger
          balk(THREE, zij(i, s * W / 2, 1.0), zij(i + 1, s * W / 2, 1.0), 0.13, 0.1, WIT, delen);                               // bovenleuning
          balk(THREE, zij(i, s * W / 2, 0.55), zij(i + 1, s * W / 2, 0.55), 0.07, 0.09, WIT, delen);                            // tussenregel
          balk(THREE, zij(i, s * W / 2, 0.16), zij(i + 1, s * W / 2, 0.16), 0.08, 0.12, WIT, delen);                            // regel langs het dek
        } else {
          balk(THREE, zij(i, s * (W / 2 - 0.13), 0.4), zij(i + 1, s * (W / 2 - 0.13), 0.4), 0.26, 0.6, BAKSTEEN, delen);        // bakstenen borstwering
          balk(THREE, zij(i, s * (W / 2 - 0.13), 0.74), zij(i + 1, s * (W / 2 - 0.13), 0.74), 0.36, 0.08, STEEN, delen);         // natuurstenen dekplaat
          balk(THREE, zij(i, s * (W / 2 - 0.13), 1.12), zij(i + 1, s * (W / 2 - 0.13), 1.12), 0.05, 0.05, IJZER, delen);        // smeedijzeren leuning
        }
      }
    }
    const om = hout ? 1 : 1;                 // balusters op elk punt (± 1,6 m)
    for (let i = 0; i < pts.length; i += om) for (const s of [-1, 1]) {
      const eind = i === 0 || i === pts.length - 1, [x, y, z] = zij(i, s * W / 2, 0);
      if (hout) {
        const w = eind ? 0.24 : 0.13, h = eind ? 1.2 : 1.05;
        paal(THREE, x, y, z - (eind ? 0.3 : 0), w, h + (eind ? 0.3 : 0), WIT, delen);
        if (eind || i === Math.round((pts.length - 1) / 2)) paal(THREE, x, y, z + h, w + 0.05, 0.1, ROOD, delen);            // rode kapjes op de hoofdbalusters
      } else if (i % 2 === 0 || eind) { const [xi, yi, zi] = zij(i, s * (W / 2 - 0.13), 0.78); paal(THREE, xi, yi, zi, 0.05, 0.4, IJZER, delen); }
    }
    for (const i of [0, pts.length - 1]) {   // landhoofden aan beide kanten
      const j = i === 0 ? 1 : pts.length - 2, dx = pts[j][0] - pts[i][0], dy = pts[j][1] - pts[i][1], l = Math.hypot(dx, dy) || 1;
      const a = [pts[i][0] - dx / l * 0.6, pts[i][1] - dy / l * 0.6, pts[i][2] - 0.9], b = [pts[i][0] + dx / l * 0.9, pts[i][1] + dy / l * 0.9, pts[i][2] - 0.9];
      balk(THREE, a, b, W + 0.7, 1.5, hout ? TIMBER : BAKSTEEN, delen);
    }
    return delen;
  }
  function zetBruggen() {
    if (!sc || !wereld.bruggen) return;
    const lijst = wereld.bruggen, sleutel = lijst.length + '|' + lijst.reduce((a, b) => a + Math.round(hoogte(b.l[0][0], b.l[0][1]) * 10), 0);
    if (sc.brugSleutel === sleutel) return;
    sc.brugSleutel = sleutel;
    const THREE = sc.THREE, mat = sc.brugMat || (sc.brugMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    while (sc.bruggen.children.length) sc.bruggen.children.pop().geometry.dispose();
    for (const br of lijst) {                // één vorm per brug: wat buiten beeld is, wordt niet getekend
      const delen = bouwBrug(THREE, br);
      if (delen.length) { const m = new THREE.Mesh(samenvoegen(THREE, delen, 0.03), mat); m.geometry.computeBoundingSphere(); sc.bruggen.add(m); }
    }
    map.triggerRepaint();
  }

  /* ---------- gebouwen: maquettestijl ----------
     In het Bos (Street View: De Boshalte, Ridammerhoeve): donker gebeitst hout met een glasstrook; kleine gebouwen een
     zadeldak van riet of donkere pannen, grote een plat dak met overstek. Rond het Bos: baksteen met witte raamstroken per verdieping. */
  const HOUT = [0x4e3b2c, 0x5c4532, 0x3f3229, 0x66503b], RIET = [0x6f5b3e, 0x7a6644], PANNEN = [0x3d3f42, 0x4a3b36];
  const BAKSTENEN = [0xa8573e, 0x9a5240, 0xc07a5a, 0xb86a4c, 0xd7c9b4];
  function rechthoek(pts) {                 // kleinste omsluitende rechthoek (voor het zadeldak)
    let best = null;
    for (let i = 0; i < pts.length - 1; i++) {
      const th = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]), c = Math.cos(th), s = Math.sin(th);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of pts) { const u = p[0] * c + p[1] * s, v = -p[0] * s + p[1] * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
      const opp = (x1 - x0) * (y1 - y0);
      if (!best || opp < best.opp) { const um = (x0 + x1) / 2, vm = (y0 + y1) / 2; best = { opp, th, cx: um * c - vm * s, cy: um * s + vm * c, a: (x1 - x0) / 2, b: (y1 - y0) / 2 }; }
    }
    if (best && best.b > best.a) { const t = best.a; best.a = best.b; best.b = t; best.th += Math.PI / 2; }
    return best;
  }
  function vormLaag(THREE, pts, z0, h, schaal, kleur, delen) {     // voetafdruk optrekken van z0 tot z0 + h (schaal > 1: iets naar buiten)
    if (pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts = pts.slice(0, -1);
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const vorm = new THREE.Shape(pts.map(p => new THREE.Vector2(cx + (p[0] - cx) * schaal, cy + (p[1] - cy) * schaal)));
    const g = new THREE.ExtrudeGeometry(vorm, { depth: h, bevelEnabled: false }); g.translate(0, 0, z0); delen.push({ geo: g, kleur });
  }
  /* soort gebouw: uit OpenStreetMap-labels en de plek die erbij hoort (zie data/plekken.json) */
  function soortGebouw(t, plek, inBos) {
    const b = t.building || '', naam = (t.name || (plek && plek.naam) || '').toLowerCase(), sub = (plek && plek.sub || '').toLowerCase(), ico = plek && plek.ico || '';
    if (/^(stable|riding_hall)$/.test(b) || /manege|paard/.test(sub + naam) || t.leisure === 'horse_riding') return 'manege';
    if (b === 'boathouse' || /roei|kano|jachthaven|boten|sup/.test(sub + ' ' + naam) || /^(rowing|canoe)/.test(t.sport || '') || /[🚣🛶⛵]/u.test(ico)) return 'botenhuis';
    if (/^(farm|barn|farm_auxiliary|cowshed|sty)$/.test(b) || /boerderij|hoeve/.test(naam)) return 'boerderij';
    if ((plek && plek.groep === 'Eten en drinken') || /^(cafe|restaurant|bar|pub|ice_cream|fast_food)$/.test(t.amenity || '')) return 'horeca';
    if ((plek && plek.groep === 'Sport') || /^(sports_hall|sports_centre|pavilion|grandstand|clubhouse)$/.test(b) || t.leisure === 'sports_centre' || t.club === 'sport') return 'sport';
    return inBos ? 'bos' : 'stad';
  }
  const STIJL = {      // wand, glas/raam, dakvorm ('zadel' of 'plat'), dakkleur, dakhelling (graden)
    bos:       { wand: HOUT, glas: 0x6f8f99, dak: null, helling: 38 },
    horeca:    { wand: [0x8b6a4a, 0x7d5d40], glas: 0xf2d9a0, dak: null, helling: 32 },
    sport:     { wand: [0xece6da, 0xe2dccd], glas: 0x3d4a52, dak: 'plat', helling: 0 },
    manege:    { wand: [0x7a3b2a, 0x6b3426], glas: 0xe9e4d8, dak: 'zadel', helling: 30, dakKleur: [0x3d3f42] },
    botenhuis: { wand: [0x2f5d4a, 0x35624f], glas: 0xe9e4d8, dak: 'zadel', helling: 34, dakKleur: [0x4a4641] },
    boerderij: { wand: [0x8e4b36, 0x7f4532], glas: 0xe9e4d8, dak: 'zadel', helling: 45, dakKleur: RIET }
  };
  function parasol(THREE, x, y, z, kleur, delen) {
    const paal = new THREE.CylinderGeometry(0.05, 0.05, 2.3, 5); paal.rotateX(Math.PI / 2); paal.translate(x, y, z + 1.15); delen.push({ geo: paal, kleur: 0x9a9a96 });
    const doek = new THREE.ConeGeometry(1.4, 0.55, 8); doek.rotateX(Math.PI / 2); doek.translate(x, y, z + 2.35); delen.push({ geo: doek, kleur });
    const tafel = new THREE.CylinderGeometry(0.45, 0.45, 0.06, 8); tafel.rotateX(Math.PI / 2); tafel.translate(x, y, z + 0.75); delen.push({ geo: tafel, kleur: 0xe9e4d8 });
  }
  function bouwHuis(THREE, f, delen) {
    const g = f.geometry, ring = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0][0];
    if (!ring || ring.length < 4) return;
    let sx = 0, sy = 0; for (const p of ring) { sx += p[0]; sy += p[1]; }
    const lon = sx / ring.length, lat = sy / ring.length, pr = f.properties, inBos = pr.inBos != null ? pr.inBos : binnenBos(lon, lat), zaad = hash(lon.toFixed(6) + lat.toFixed(6));
    let z0 = 1e9; for (const p of ring) z0 = Math.min(z0, hoogte(p[0], p[1])); z0 = Math.min(z0, hoogte(lon, lat)) - 0.2;
    const pts = ring.map(p => naarMeters(p[0], p[1])), H = Math.max(3, pr.h - (pr.b || 0));
    const opp = Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
    const kies = (lijst, k) => lijst[Math.floor(rnd(zaad, k) * lijst.length)];
    const soort = soortGebouw(pr.t || {}, pr.plek, inBos);
    if ((pr.t || {}).building === 'roof') {     // open overkapping: palen met een dak
      const r = rechthoek(pts); if (!r) return;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = r.cx + Math.cos(r.th) * u * (r.a - 0.3) - Math.sin(r.th) * v * (r.b - 0.3), y = r.cy + Math.sin(r.th) * u * (r.a - 0.3) + Math.cos(r.th) * v * (r.b - 0.3); paal(THREE, x, y, z0, 0.25, 3, 0x5b4636, delen); }
      vormLaag(THREE, pts, z0 + 3, 0.3, 1.05, 0x45413c, delen); return;
    }
    if (soort === 'stad') {
      vormLaag(THREE, pts, z0, H + 0.2, 1, kies(BAKSTENEN, 1), delen);
      for (let v = 1; v * 3 < H - 0.5 && v < 12; v++) vormLaag(THREE, pts, z0 + 0.2 + v * 3 - 1.9, 1.2, 1 + 0.1 / Math.sqrt(opp), 0xe7ecee, delen);   // raamstrook per verdieping
      vormLaag(THREE, pts, z0 + 0.2 + H, 0.3, 1 + 0.3 / Math.sqrt(opp), 0xb9b5ad, delen);                                         // plat dak
      return;
    }
    const st = STIJL[soort], r = rechthoek(pts), rechthoekig = r && opp / (4 * r.a * r.b) > 0.75;
    const zadel = rechthoekig && (st.dak === 'zadel' ? opp < 2500 : st.dak === 'plat' ? false : opp < 900);
    const muur = zadel ? Math.min(H, soort === 'manege' || soort === 'boerderij' ? 4.2 : 3.4) : Math.min(H, soort === 'sport' ? 6 : 4.2), wand = kies(st.wand, 1);
    vormLaag(THREE, pts, z0, muur + 0.2, 1, wand, delen);
    vormLaag(THREE, pts, z0 + 0.2 + muur * 0.32, Math.min(1.1, muur * 0.35), 1 + 0.12 / Math.sqrt(opp), st.glas, delen);       // glas- of raamstrook
    if (soort === 'botenhuis' || soort === 'manege') vormLaag(THREE, pts, z0, Math.min(2.4, muur * 0.6), 1 + 0.06 / Math.sqrt(opp), soort === 'botenhuis' ? 0xe9e4d8 : 0x5b2e22, delen);   // grote deuren / plint
    if (zadel) {
      const B = r.b + 0.5, A = r.a + 0.5, rh = B * Math.tan(st.helling * Math.PI / 180);
      const vorm = new THREE.Shape([new THREE.Vector2(-B, 0), new THREE.Vector2(B, 0), new THREE.Vector2(0, rh)]);
      const dak = new THREE.ExtrudeGeometry(vorm, { depth: 2 * A, bevelEnabled: false });
      dak.translate(0, 0, -A); dak.rotateX(Math.PI / 2); dak.rotateZ(r.th - Math.PI / 2); dak.translate(r.cx, r.cy, z0 + 0.2 + muur);
      delen.push({ geo: dak, kleur: st.dakKleur ? kies(st.dakKleur, 3) : rnd(zaad, 2) < 0.6 ? kies(RIET, 3) : kies(PANNEN, 4) });
    } else {
      vormLaag(THREE, pts, z0 + 0.2 + muur, 0.22, 1 + 1.0 / Math.sqrt(opp), 0xe9e4d8, delen);                                  // witte daklijst (rand)
      vormLaag(THREE, pts, z0 + 0.2 + muur + 0.05, 0.3, 1 + 0.85 / Math.sqrt(opp), 0x45413c, delen);                           // plat dak met overstek
    }
    if (r && soort === 'horeca') {             // terras met parasols aan de zonkant (zuid)
      const ver = Math.abs(Math.sin(r.th)) > 0.7 ? r.a : r.b, kleuren = [0xffffff, 0x3f8f5a, 0xd9534f, 0xf2c230];
      for (let k = -1; k <= 1; k++) { const x = r.cx + k * Math.min(4, r.a * 0.6), y = r.cy - ver - 3.2; if (!inWater(ORIGIN.lon + x / M_LON, ORIGIN.lat + y / M_LAT)) parasol(THREE, x, y, hoogte(ORIGIN.lon + x / M_LON, ORIGIN.lat + y / M_LAT), kies(kleuren, 20 + k), delen); }
    }
    if (r && soort === 'sport') {              // vlaggenmast met clubvlag
      const x = r.cx + Math.cos(r.th) * (r.a + 2), y = r.cy + Math.sin(r.th) * (r.a + 2), zz = hoogte(ORIGIN.lon + x / M_LON, ORIGIN.lat + y / M_LAT);
      const mast = new THREE.CylinderGeometry(0.06, 0.08, 7, 6); mast.rotateX(Math.PI / 2); mast.translate(x, y, zz + 3.5); delen.push({ geo: mast, kleur: 0xf2f2f2 });
      const vlag = new THREE.BoxGeometry(1.6, 0.04, 1.0); vlag.translate(x + 0.85, y, zz + 6.3); delen.push({ geo: vlag, kleur: kies([0xd9534f, 0x2e6fd8, 0xf2c230, 0x3f8f5a, 0x8e44ad], 30) });
    }
  }

  /* ---------- gebouwen uit data/gebouwen.json (alle gebouwen in en rond het Bos, wekelijks bijgewerkt) ---------- */
  let gebouwenUitData = false, plekData = [], brugNamen = [];
  const hoogteVan = (t, inBos) => { const h = parseFloat(t.height); if (h > 1 && h < 200) return h; const v = parseFloat(t['building:levels']); if (v > 0) return v * 3 + 1; return inBos ? 4 : 9; };
  fetch('data/gebouwen.json').then(r => r.ok ? r.json() : null).then(d => {
    if (!d || !d.length) return;
    gebouwenUitData = true; gebouwen.clear();
    d.forEach((g, i) => {
      const c = g.r.reduce((a, p) => [a[0] + p[0] / g.r.length, a[1] + p[1] / g.r.length], [0, 0]);
      if (Math.hypot((c[0] - BOSWINKEL.lon) * M_LON, (c[1] - BOSWINKEL.lat) * M_LAT) < 80) return;       // eigen Boswinkel-model
      gebouwen.set('d' + i, { type: 'Feature', properties: { h: hoogteVan(g.t, g.b), b: 0, kleur: GEBOUW_KLEUREN[hash('d' + i) % GEBOUW_KLEUREN.length], t: g.t, inBos: g.b }, geometry: { type: 'Polygon', coordinates: [g.r] } });
    });
    koppelPlekken();
  }).catch(e => console.warn('data/gebouwen.json niet bruikbaar, dan uit de kaarttegels:', e));
  Promise.all(['data/eigen-plekken.json', 'data/plekken.json', 'data/bruggen.json'].map(u => fetch(u).then(r => r.ok ? r.json() : []).catch(() => [])))
    .then(([eigen, osm, br]) => { plekData = eigen.map(p => Object.assign({ groep: 'Plekken' }, p)).concat(osm); brugNamen = br; koppelPlekken(); });

  function inRing(x, y, ring) { let ok = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ok = !ok; } return ok; }
  function koppelPlekken() {               // elke plek aan het gebouw waar hij in (of vlakbij) staat; geen gebouw = een klein paviljoen erbij
    if (!plekData.length) return;
    for (const [k, f] of gebouwen) if (k.startsWith('nep')) gebouwen.delete(k);
    const lijst = [...gebouwen.values()].map(f => { const r = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0], c = r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length], [0, 0]); f.properties.plek = null; return { f, r, c }; });
    for (const p of plekData) {
      let best = lijst.find(g => inRing(p.lon, p.lat, g.r)), afstand = 0;
      if (!best) for (const g of lijst) { const d = Math.hypot((g.c[0] - p.lon) * M_LON, (g.c[1] - p.lat) * M_LAT); if (d < 25 && (!best || d < afstand)) { best = g; afstand = d; } }
      if (best) { if (!best.f.properties.plek || best.f.properties.plek.groep === 'Gebouwen') best.f.properties.plek = p; continue; }
      if (!/^(Eten en drinken|Ondernemers|Sport)$/.test(p.groep) || !masker.grens || !binnenBos(p.lon, p.lat) || inWater(p.lon, p.lat)) continue;
      if (/^Sport: (hockey|voetbal|tennis|cricket|hardlopen|padel)$/.test(p.sub || '') || /jachthaven/i.test(p.sub || '')) continue;    // velden en havens: geen huisje
      const dl = 4.5 / M_LON, db = 3 / M_LAT, ring = [[p.lon - dl, p.lat - db], [p.lon + dl, p.lat - db], [p.lon + dl, p.lat + db], [p.lon - dl, p.lat + db], [p.lon - dl, p.lat - db]];
      gebouwen.set('nep' + p.naam, { type: 'Feature', properties: { h: 4, b: 0, kleur: '#8b6a4a', t: {}, inBos: true, plek: p, nep: true }, geometry: { type: 'Polygon', coordinates: [ring] } });
    }
    if (map.getSource('ring-gebouwen')) map.getSource('ring-gebouwen').setData({ type: 'FeatureCollection', features: [...gebouwen.values()].filter(f => !f.properties.nep) });
    if (sc) sc.huisSleutel = null;
    zetHuizen(); zetKlik();
  }

  /* ---------- aantikken: bruggen, gebouwen en plekken laten zien wat ze zijn ---------- */
  function zetKlik() {
    if (!map.getSource('wereld-paden')) return;            // de wereld is nog niet gebouwd
    const f = [];
    for (const g of gebouwen.values()) {
      const p = g.properties.plek, naam = p ? p.naam : g.properties.t && g.properties.t.name;
      if (naam) f.push({ type: 'Feature', properties: { naam, ico: p ? p.ico : '🏠', sub: p ? p.sub : 'Gebouw', web: p && p.web || '' }, geometry: g.geometry });
    }
    for (const p of plekData) f.push({ type: 'Feature', properties: { naam: p.naam, ico: p.ico || '📍', sub: p.sub || '', web: p.web || '' }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } });
    for (const br of wereld.bruggen || []) {
      const m = br.l[Math.floor(br.l.length / 2)];
      let naam = 'Brug', best = 60, info = null;
      for (const b of brugNamen) { const d = Math.hypot((b.lon - m[0]) * M_LON, (b.lat - m[1]) * M_LAT); if (d < best) { best = d; info = b; } }
      if (info) naam = info.naam;
      f.push({ type: 'Feature', properties: { naam, ico: '🌉', sub: (info ? info.soort.join(' + ') + ' · ' : '') + '± ' + Math.round(br.L) + ' m lang', web: '' }, geometry: { type: 'LineString', coordinates: br.l } });
    }
    zetBron('klik', f);
    if (map.getLayer('klik-vlak')) return;
    map.addLayer({ id: 'klik-vlak', type: 'fill', source: 'klik', filter: ['==', ['geometry-type'], 'Polygon'], minzoom: 14.5, paint: { 'fill-color': '#000', 'fill-opacity': 0 } });
    map.addLayer({ id: 'klik-lijn', type: 'line', source: 'klik', filter: ['==', ['geometry-type'], 'LineString'], minzoom: 14.5, paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 15, 8, 20, 70] } });
    map.addLayer({ id: 'klik-punt', type: 'circle', source: 'klik', filter: ['==', ['geometry-type'], 'Point'], minzoom: 14.5, paint: { 'circle-color': '#000', 'circle-opacity': 0, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 10, 20, 30] } });
    let popup = null;
    map.on('click', e => {
      if (Date.now() - (window.BosIkGezet || 0) < 400) return;            // die tik zette net je eigen plek
      const hit = map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ['klik-punt', 'klik-lijn', 'klik-vlak'] })[0];
      if (!hit) return;
      const p = hit.properties;
      if (popup) popup.remove();
      popup = new maplibregl.Popup({ offset: 10, maxWidth: '260px' }).setLngLat(e.lngLat)
        .setHTML('<b>' + esc(p.ico) + ' ' + esc(p.naam) + '</b>' + (p.sub ? '<br>' + esc(p.sub) : '') + (/^https?:\/\//.test(p.web || '') ? '<br><a href="' + esc(p.web) + '" target="_blank" rel="noopener">Website</a>' : '')).addTo(map);
      if (window.BosApp && BosApp.log) BosApp.log('aangetikt', p.naam);
    });
    for (const id of ['klik-punt', 'klik-lijn', 'klik-vlak']) { map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; }); map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; }); }
  }
  let huizenTimer;
  function zetHuizen() {
    if (!sc) return;
    clearTimeout(huizenTimer);
    huizenTimer = setTimeout(() => {
      const lijst = [...gebouwen.values()], sleutel = lijst.length + '|' + plekData.length + '|' + lijst.slice(0, 40).reduce((a, f) => { const r = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0]; return a + Math.round(hoogte(r[0][0], r[0][1]) * 10); }, 0);
      if (sc.huisSleutel === sleutel) return;
      sc.huisSleutel = sleutel;
      const THREE = sc.THREE, delen = [];
      for (const f of lijst) { try { bouwHuis(THREE, f, delen); } catch (e) { /* vreemde vorm: overslaan */ } }
      while (sc.huizen.children.length) { const m = sc.huizen.children.pop(); m.geometry.dispose(); m.material.dispose(); }
      if (delen.length) sc.huizen.add(new THREE.Mesh(samenvoegen(THREE, delen, 0.04), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
      map.triggerRepaint();
    }, 120);
  }
  /* ---------- Voedselbos naast de geitenboerderij: rand, verhoogde bedden met fruitstruiken en groente, houten hok op palen ---------- */
  function zetVoedselbos() {
    if (!sc) return;
    const THREE = sc.THREE, S = moment.s, bl = S ? 0.35 + 0.65 * S.blad : 1;
    const [cx, cy] = VOEDSELBOS.rand.reduce((a, p) => [a[0] + p[0] / VOEDSELBOS.rand.length, a[1] + p[1] / VOEDSELBOS.rand.length], [0, 0]);
    const z0 = hoogte(cx, cy), sleutel = Math.round(z0 * 10) + '|' + Math.round(bl * 10);
    if (sc.voedselSleutel === sleutel) return;
    sc.voedselSleutel = sleutel;
    while (sc.voedsel.children.length) { const m = sc.voedsel.children.pop(); m.geometry.dispose(); m.material.dispose(); }
    const delen = [], M = p => { const [x, y] = naarMeters(p[0], p[1]); return [x, y]; };
    // rijen: verhoogde bedden met donkere aarde; links fruitstruiken, rechts groente
    VOEDSELBOS.rijen.forEach((r, i) => {
      const a = M([r[0], r[1]]), b = M([r[2], r[3]]), L = Math.hypot(b[0] - a[0], b[1] - a[1]), fruit = i < 9;
      const za = hoogte(r[0], r[1]), zb = hoogte(r[2], r[3]), zOp = t => za + (zb - za) * t;          // bedden volgen de helling
      balk(THREE, [a[0], a[1], za + 0.05], [b[0], b[1], zb + 0.05], fruit ? 0.9 : 1.3, 0.4, 0x5b3f2a, delen);
      const stap = fruit ? 1.6 : 0.7;
      for (let d = stap / 2, k = 0; d < L; d += stap, k++) {
        const t = d / L, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, zaad = hash('vb' + i + '_' + k), z0 = zOp(t);
        if (fruit) {
          const r0 = (0.45 + rnd(zaad, 1) * 0.25) * bl;
          delen.push({ geo: blob(THREE, x, y, z0 + 0.26 + r0 * 0.9, r0, 0, zaad, 1).geo, kleur: [0x4f8f3a, 0x5c9a3f, 0x467f35][zaad % 3] });
          if (S ? S.blad > 0.6 : true) for (let q = 0; q < 3; q++) delen.push({ geo: bol(THREE, 0.07, x + (rnd(zaad, 3 + q) - 0.5) * r0 * 1.4, y + (rnd(zaad, 6 + q) - 0.5) * r0 * 1.4, z0 + 0.3 + r0 * (0.9 + rnd(zaad, 9 + q) * 0.7), 0xc0392b).geo, kleur: [0xc0392b, 0x7b2d8e, 0xe67e22][(zaad + q) % 3] });
        } else {
          const r0 = (0.18 + rnd(zaad, 1) * 0.1) * bl;
          delen.push({ geo: bol(THREE, r0, x, y, z0 + 0.26 + r0 * 0.6, 0x6fae45, 1, 1, 0.7).geo, kleur: [0x6fae45, 0x8cc152, 0x3f7f3a][zaad % 3] });
        }
      }
    });
    // houten hok voor vrijwilligers: op palen (± 0,6 m), alleen begane grond, licht schuin dak
    const h = VOEDSELBOS.hut.map(M), ux = h[1][0] - h[0][0], uy = h[1][1] - h[0][1], L = Math.hypot(ux, uy), vx = h[3][0] - h[0][0], vy = h[3][1] - h[0][1], B = Math.hypot(vx, vy);
    const hx = (h[0][0] + h[2][0]) / 2, hy = (h[0][1] + h[2][1]) / 2, hoek = Math.atan2(uy, ux), VL = 0.6;
    const hz = Math.min(...VOEDSELBOS.hut.map(p => hoogte(p[0], p[1])));
    const blok = (l, b, hh, x, y, z, kleur, kantel) => { const g = new THREE.BoxGeometry(l, b, hh); if (kantel) g.rotateX(kantel); g.translate(x, y, z); g.rotateZ(hoek); g.translate(hx, hy, hz); delen.push({ geo: g, kleur }); };
    for (const px of [-L / 2 + 0.3, 0, L / 2 - 0.3]) for (const py of [-B / 2 + 0.3, B / 2 - 0.3]) blok(0.2, 0.2, VL, px, py, VL / 2, 0x4a3a2c);    // palen
    blok(L + 0.4, B + 0.4, 0.15, 0, 0, VL + 0.07, 0x8a6a48);                                                                            // vloer
    blok(L, B, 2.5, 0, 0, VL + 0.15 + 1.25, 0x7a5a3c);                                                                                   // houten wanden
    blok(L * 0.9, 0.05, 0.7, 0, -B / 2 - 0.02, VL + 1.45, 0x9fbcc0);                                                                     // raamstrook
    blok(0.9, 0.06, 1.9, L / 4, -B / 2 - 0.03, VL + 0.15 + 0.95, 0x5b4636);                                                              // deur
    blok(L + 0.8, B + 0.9, 0.18, 0, 0, VL + 0.15 + 2.6, 0x3d3f42, 0.08);                                                                 // dak, licht schuin
    for (let k = 0; k < 3; k++) blok(1.1, 0.35, 0.12, L / 4, -B / 2 - 0.35 - k * 0.32, VL - k * 0.2, 0x8a6a48);                        // trapje
    sc.voedsel.add(new THREE.Mesh(samenvoegen(THREE, delen, 0.05), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    map.triggerRepaint();
  }

  function updateWoud() {
    if (!sc) return;
    const lijst = [], struiken = [], bloemen = [], gras = [], z = map.getZoom(), S = moment.s, T = window.Tijd;
    if (z >= BOMEN_VANAF && z < 15.5) strooi(lijst, null, bloemen, gras);      // van verder weg: alleen het bos als geheel
    if (z >= 15.5) {
      if (typeof bomen !== 'undefined' && bomen) for (const f of bomen.punten.features) {
        const p = f.properties, [x, y] = naarMeters(p.lon, p.lat);
        lijst.push({ x, y, lon: p.lon, lat: p.lat, h: p.hoogte, r: Math.max(2.6, Math.min(6, p.hoogte * 0.2)), naald: p.naald, bijzonder: p.bijzonder, zaad: hash(p.id) });
      }
      for (const r of wereld.rijen) { const h = hash('rij' + Math.round(r.x) + '_' + Math.round(r.y)); lijst.push({ x: r.x, y: r.y, lon: r.lon, lat: r.lat, h: 12 + rnd(h, 1) * 6, r: 2.8 + rnd(h, 2), naald: false, zaad: h }); }
      for (const k of kersBomen()) lijst.push(k);
      { const ok = lijst.filter(natuurOK); lijst.length = 0; for (const t of ok) lijst.push(t); }
      strooi(lijst, z >= 16.8 ? struiken : null, bloemen, gras);
    }
    const { kroon, stam, takken, struik, bloem, dummy, kleur } = sc, n = Math.min(lijst.length, MAX_BOMEN);
    const kaalKroon = 0.6 * Math.max(0, Math.min(1, (17.4 - z) / 1.9));      // in de winter: van ver een takkenkroon, van dichtbij geleidelijk kaal
    let nt = 0;
    for (let i = 0; i < n; i++) {
      const t = lijst[i], z0 = hoogte(t.lon, t.lat) - (t.kers ? 0.3 : 0), stamH = t.h * 0.42, rot = rnd(t.zaad, 8) * 6.28, r = t.r, hoog = t.naald ? 1.7 : 0.95, smal = t.naald ? 0.72 : 1;
      let bl = S && !t.naald ? 0.06 + 0.94 * Math.max(0, Math.min(1, (S.blad - 0.05) / 0.85)) : 1;
      if (t.kers && S) bl = Math.max(bl, 0.35 + 0.65 * S.bloesem);
      bl = Math.max(bl, kaalKroon);          // van verre ook in de winter een kroon (kale takken zie je niet)       // bloesem vult de kroon       // bladerdek: kaal in de winter
      dummy.position.set(t.x, t.y, z0 - 0.8); dummy.rotation.set(0, 0, rot); dummy.scale.set(0.35 + r * 0.1, 0.35 + r * 0.1, stamH + r * 0.4 + 0.8); dummy.updateMatrix(); stam.setMatrixAt(i, dummy.matrix);
      dummy.position.set(t.x, t.y, z0 + stamH + r * 0.55 * hoog); dummy.scale.set(r * smal * bl, r * smal * bl, r * hoog * (0.55 + 0.45 * bl)); dummy.updateMatrix(); kroon.setMatrixAt(i, dummy.matrix);
      if (!t.naald) { dummy.scale.set(r * 0.9, r * 0.9, r * hoog * 0.95); dummy.updateMatrix(); takken.setMatrixAt(nt++, dummy.matrix); }
      const tint = S && T ? T.boomKleur(S, t.zaad, t.naald, t.bijzonder, t.kers) : (t.bijzonder ? [1.35, 1.2, 0.45] : t.naald ? [0.3, 0.6, 0.4] : [0.42, 0.72, 0.28]);
      kleur.setRGB(tint[0], tint[1], tint[2]); kroon.setColorAt(i, kleur);
      // paddenstoelen in de herfst, daslook in het voorjaar
      if (z >= 16.8 && S) {
        if (t.kers && S.bloesem > 0.4 && bloemen.length < MAX_BLOEMEN - 3) for (let q = 0; q < 2; q++) bloemen.push({ x: t.x + (rnd(t.zaad, 110 + q) - 0.5) * t.r * 2.4, y: t.y + (rnd(t.zaad, 115 + q) - 0.5) * t.r * 2.4, lon: t.lon, lat: t.lat, s: 0.5, kleur: 2, dasl: true, zaad: t.zaad + q });       // bloembladeren op het gras
        if (S.daslook > 0.2 && rnd(t.zaad, 61) < S.daslook * 0.7 && bloemen.length < MAX_BLOEMEN - 4) for (let q = 0; q < 3; q++) bloemen.push({ x: t.x + (rnd(t.zaad, 70 + q) - 0.5) * r * 2.2, y: t.y + (rnd(t.zaad, 80 + q) - 0.5) * r * 2.2, lon: t.lon, lat: t.lat, s: 0.65, kleur: 0, dasl: true, zaad: t.zaad + q });
      }
    }
    bomenLijst = lijst.slice(0, n);
    takken.count = nt; takken.instanceMatrix.needsUpdate = true;
    // paddenstoelen
    let nz = 0; const zwHoed = sc.zwamHoed, zwSteel = sc.zwamSteel, ZW = [[0.85, 0.15, 0.12], [0.55, 0.38, 0.22], [0.92, 0.88, 0.78], [0.95, 0.55, 0.15], [0.7, 0.7, 0.72]];
    if (S && S.paddenstoelen > 0.05 && z >= 17.2) for (let i = 0; i < n && nz < MAX_ZWAM - 3; i++) {
      const t = lijst[i]; if (rnd(t.zaad, 62) > S.paddenstoelen * 0.7) continue;
      const aantal = 1 + Math.floor(rnd(t.zaad, 63) * 3), soort = t.naald ? 0 : Math.floor(rnd(t.zaad, 64) * ZW.length);
      for (let q = 0; q < aantal; q++) {
        const px = t.x + (rnd(t.zaad, 90 + q) - 0.5) * t.r * 2, py = t.y + (rnd(t.zaad, 95 + q) - 0.5) * t.r * 2, sc2 = 0.7 + rnd(t.zaad, 99 + q) * 0.9;
        dummy.position.set(px, py, hoogte(t.lon, t.lat)); dummy.rotation.set(0, 0, rnd(t.zaad, 88 + q) * 6.28); dummy.scale.set(sc2, sc2, sc2); dummy.updateMatrix();
        zwHoed.setMatrixAt(nz, dummy.matrix); zwSteel.setMatrixAt(nz, dummy.matrix); kleur.setRGB(...ZW[soort]); zwHoed.setColorAt(nz, kleur); nz++;
      }
    }
    zwHoed.count = zwSteel.count = nz; zwHoed.instanceMatrix.needsUpdate = zwSteel.instanceMatrix.needsUpdate = true; if (zwHoed.instanceColor) zwHoed.instanceColor.needsUpdate = true;
    // Boswinkel op de juiste hoogte
    { const [bx, by] = naarMeters(BOSWINKEL.lon, BOSWINKEL.lat); let hm = -1e9; for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283, r = k % 2 ? 14 : 28; hm = Math.max(hm, hoogte(BOSWINKEL.lon + Math.cos(a) * r / M_LON, BOSWINKEL.lat + Math.sin(a) * r / M_LAT)); } sc.boswinkel.position.set(bx, by, Math.max(hm, hoogte(BOSWINKEL.lon, BOSWINKEL.lat)) + 0.05); sc.boswinkel.rotation.z = BOSWINKEL.draai; }
    zetPark(); zetBruggen(); zetHuizen(); zetVoedselbos();
    zetSchaduw();
    for (const m of [kroon, stam]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    if (kroon.instanceColor) kroon.instanceColor.needsUpdate = true;
    struiken.forEach((t, i) => { const bl = S ? 0.45 + 0.55 * S.blad : 1; dummy.position.set(t.x, t.y, hoogte(t.lon, t.lat)); dummy.rotation.set(0, 0, rnd(t.zaad, 16) * 6.28); dummy.scale.set(t.s * (0.7 + 0.3 * bl), t.s * (0.7 + 0.3 * bl), t.s * 0.85 * bl); dummy.updateMatrix(); struik.setMatrixAt(i, dummy.matrix);
      const c = S && T ? T.boomKleur(S, t.zaad, false, false) : [0.35, 0.7, 0.3]; kleur.setRGB(c[0] * 0.95, c[1] * 0.95, c[2] * 0.95); struik.setColorAt(i, kleur); });
    if (struik.instanceColor) struik.instanceColor.needsUpdate = true;
    struik.count = struiken.length; struik.instanceMatrix.needsUpdate = true;
    const BL = S ? S.bloemen : 1, zichtbaar = bloemen.filter(t => t.dasl || rnd(t.zaad, 52) <= BL);
    bloemen.length = 0; zichtbaar.forEach(t => bloemen.push(t));
    bloemen.forEach((t, i) => { dummy.position.set(t.x, t.y, hoogte(t.lon, t.lat)); dummy.rotation.set(0, 0, rnd(t.zaad, 17) * 6.28); dummy.scale.set(t.s, t.s, t.s); dummy.updateMatrix(); bloem.setMatrixAt(i, dummy.matrix); kleur.setRGB(...BLOEMEN[t.kleur]); bloem.setColorAt(i, kleur); });
    gras.forEach((t, i) => { dummy.position.set(t.x, t.y, hoogte(t.lon, t.lat)); dummy.rotation.set(0, 0, rnd(t.zaad, 18) * 6.28); dummy.scale.set(t.s, t.s, t.s); dummy.updateMatrix(); sc.gras.setMatrixAt(i, dummy.matrix); const gc = S ? hexRgb(S.gras) : [160, 210, 100]; const v = 0.85 + rnd(t.zaad, 19) * 0.3; kleur.setRGB(gc[0] / 255 * v * 0.95, gc[1] / 255 * v * 0.95, gc[2] / 255 * v * 0.95); sc.gras.setColorAt(i, kleur); });
    if (sc.gras.instanceColor) sc.gras.instanceColor.needsUpdate = true;
    sc.gras.count = gras.length; sc.gras.instanceMatrix.needsUpdate = true;
    bloem.count = bloemen.length; bloem.instanceMatrix.needsUpdate = true; if (bloem.instanceColor) bloem.instanceColor.needsUpdate = true;
    map.triggerRepaint();
  }

  /* ---------- aansluiten op de kaart ---------- */
  function maakLaag(THREE) {
    const camera = new THREE.Camera();
    let renderer, laatste = performance.now() / 1000;
    return {
      id: 'wereld-3d', type: 'custom', renderingMode: '3d',
      onAdd(kaart, gl) {
        sc = bouwScene(THREE);
        renderer = new THREE.WebGLRenderer({ canvas: kaart.getCanvas(), context: gl, antialias: true });
        renderer.autoClear = false;
        vulBankenEnEenden();
        if (moment.s && window.zetMoment) { const m = moment; moment = { s: null, zon: null }; window.zetMoment(m.s, m.zon); } else updateWoud();
      },
      render(gl, matrix) {
        const z = map.getZoom(), mc = maplibregl.MercatorCoordinate.fromLngLat([ORIGIN.lon, ORIGIN.lat], 0), s = mc.meterInMercatorCoordinateUnits();
        const l = new THREE.Matrix4().makeTranslation(mc.x, mc.y, mc.z).scale(new THREE.Vector3(s, -s, s));
        camera.projectionMatrix = new THREE.Matrix4().fromArray(matrix).multiply(l);
        sc.kroon.visible = sc.stam.visible = sc.schaduw.visible = sc.takken.visible = z >= BOMEN_VANAF;
        sc.boswinkel.visible = z >= 15; sc.park.visible = z >= 15; sc.bruggen.visible = sc.huizen.visible = z >= 15; sc.voedsel.visible = z >= 15.5;
        sc.zwamHoed.visible = sc.zwamSteel.visible = z >= 17.2;
        sc.struik.visible = sc.bloem.visible = z >= 16.8;
        const details = z >= 17;
        sc.koe.visible = sc.banken.visible = sc.eenden.visible = details;
        sc.vos.visible = sc.slang.visible = sc.vlinderB.visible = sc.vlinderL.visible = sc.vlinderR.visible = z >= 17.2;
        sc.lelie.visible = details && (!moment.s || moment.s.lelies);
        sc.gras.visible = z >= 17.2;
        const mensZ = z >= 16.4;
        for (const m of sc.mensDelen) m.visible = mensZ;
        const nu = performance.now() / 1000, dt = Math.min(0.1, nu - laatste); laatste = nu;
        const toon = (details && (sc.eenden.count > 0 || sc.koe.count > 0 || sc.vos.count > 0 || sc.vlinderB.count > 0)) || (mensZ && wereld.mensen.length > 0);
        if (toon) beweeg(nu, dt);
        renderer.resetState();
        renderer.render(sc.scene, camera);
        if (toon) map.triggerRepaint();           // eendjes zwemmen, mensen lopen
      }
    };
  }

  /* ---------- opstarten ---------- */
  let doorTimer;
  function probeer(geforceerd) {
    if (!ruw) return;
    if (!grensBekend && !geforceerd) return;
    voortgang('Bos, paden en water bouwen…');
    setTimeout(() => { try { bouwWereld(); } catch (e) { console.warn(e); woudStatus('Het bouwen van het Bos is niet gelukt.'); } }, 30);
  }
  async function laadWereld() {
    if (typeof THREE === 'undefined') { woudStatus('De 3D-bibliotheek kon niet geladen worden.'); return; }
    voortgang('Bos, paden en water ophalen…');
    const els = await laadOsm();
    ruw = verwerk(els);
    bosVlakken = ruw.bos;
    map.addLayer(maakLaag(THREE));
    voortgang('Grens van het Bos zoeken…');
    doorTimer = setTimeout(() => probeer(true), 8000);       // duurt het zoeken te lang, bouw dan alvast zonder grens
    probeer();
  }

  // door index.html aangeroepen
  window.updateWoud = updateWoud;
  window.grensKlaar = () => { grensBekend = true; clearTimeout(doorTimer); if (ruw && !gebouwdMetGrens) probeer(); };
  map.on('moveend', (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => { updateWoud(); verzamelGebouwen(); }, 150); }; })());
  map.on('sourcedata', (() => { let t; return e => { if (vecBron && e.sourceId === vecBron && e.isSourceLoaded) { clearTimeout(t); t = setTimeout(verzamelGebouwen, 300); } }; })());
  map.on('load', () => {
    try { opmaak(); } catch (e) { console.warn(e); }
    try { startHoogte(); } catch (e) { console.warn(e); }
    laadWereld().catch(e => { woudStatus('De Bos-gegevens konden nu niet geladen worden.'); klaarMelden(); console.warn(e); });
  });
})();
