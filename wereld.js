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
  const EIGEN = new Set(['heuvelschaduw', 'bosgrens-vlak', 'bosgrens-lijn', 'water-vlak', 'water-lijn', 'water-rand', 'pad-rand', 'pad', 'ring-gebouwen', 'gloed', 'stippen']);

  let ruw = null;                           // alles uit OpenStreetMap, nog niet bijgesneden
  let wereld = { paden: [], rijen: [], banken: [], eenden: [], water: [], mensen: [] };
  let sc = null;                            // three.js
  let grensBekend = false, gebouwdMetGrens = false;
  let masker = { grens: null, buffer: null, hout: null, water: null, pad: null };
  let vecBron = null, gebouwen = new Map();

  const laadEl = () => document.getElementById('laden');
  function voortgang(tekst) { const e = laadEl(); if (e) { e.textContent = '🌱 ' + tekst; e.classList.remove('weg'); } }
  function klaarMelden() { const e = laadEl(); if (e) e.classList.add('weg'); }

  /* ---------- gegevens ophalen (parallel, en bewaard in de browser) ---------- */
  async function overpass(q) {
    let fout;
    for (const url of OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q) });
        if (r.ok) return await r.json();
        fout = new Error('Overpass HTTP ' + r.status);
      } catch (e) { fout = e; }
    }
    throw fout;
  }
  async function laadOsm() {
    const sleutel = 'osm-v4-' + BB_TXT;
    const bewaard = await cache.get(sleutel, 7 * DAG);
    if (bewaard) return bewaard;
    const bb = `(${BB_TXT})`;
    const qA = `[out:json][timeout:60];(` +
      `way["natural"="wood"]${bb};way["landuse"="forest"]${bb};rel["natural"="wood"]${bb};rel["landuse"="forest"]${bb};` +
      `way["natural"="water"]${bb};rel["natural"="water"]${bb};way["waterway"="riverbank"]${bb};` +
      `way["waterway"~"^(stream|canal|river)$"]${bb};way["natural"="tree_row"]${bb};` +
      `way["name"="Schinkelbos"]${bb};rel["name"="Schinkelbos"]${bb};` +
      `node["amenity"="bench"]${bb};node["leisure"="picnic_table"]${bb};);out geom qt;`;
    const qB = `[out:json][timeout:60];way["highway"~"^(footway|path|cycleway|pedestrian|track|bridleway)$"]${bb};out geom qt;`;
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
      else if (t.highway && geo) w.paden.push(geo);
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
  function zetHoogte(stand) {
    overdrijving = OVERDRIJVING[stand];
    if (overdrijving > 0) map.setTerrain({ source: 'dem', exaggeration: overdrijving }); else map.setTerrain(null);
    const knop = document.getElementById('hoogte-knop');
    if (knop) knop.textContent = overdrijving > 0 ? '⛰️ Hoogte: ' + overdrijving + '×' : '⛰️ Hoogte: uit';
    map.once('idle', verversHoogtes);
  }
  function startHoogte() {
    const bron = { type: 'raster-dem', tiles: DEM_TEGELS, tileSize: 256, maxzoom: 15, encoding: 'terrarium', attribution: 'Hoogte: Terrain Tiles (Mapzen, AWS)' };
    map.addSource('dem', bron); map.addSource('dem-schaduw', bron);
    map.addLayer({ id: 'heuvelschaduw', type: 'hillshade', source: 'dem-schaduw', minzoom: 11,
      paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#3b4a2a', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#5d7a3a' } }, map.getLayer('gloed') ? 'gloed' : undefined);
    let stand = 0;
    const knop = document.getElementById('hoogte-knop');
    if (knop) knop.addEventListener('click', () => { stand = (stand + 1) % OVERDRIJVING.length; zetHoogte(stand); });
    zetHoogte(0);
    let t; map.on('sourcedata', e => { if (e.sourceId === 'dem' && e.isSourceLoaded) { clearTimeout(t); t = setTimeout(verversHoogtes, 250); } });
  }
  function verversHoogtes() { vulBankenEnEenden(); updateWoud(); }

  /* ---------- opmaak van de basiskaart: speelgoed-look, geen letters ---------- */
  function opmaak() {
    for (const l of map.getStyle().layers) {
      const id = l.id;
      if (EIGEN.has(id)) continue;
      try {
        if (l.type === 'symbol') { map.setLayoutProperty(id, 'visibility', 'none'); continue; }
        if (/building/.test(id)) { map.setLayoutProperty(id, 'visibility', 'none'); continue; }   // we tekenen zelf gebouwen, alleen vlak bij het bos
        if (l.type === 'background') map.setPaintProperty(id, 'background-color', '#a9d36e');
        else if (l.type === 'fill' && /water/.test(id)) map.setPaintProperty(id, 'fill-color', '#3e9c9a');
        else if (l.type === 'fill' && /(wood|forest)/.test(id)) map.setPaintProperty(id, 'fill-color', '#98c85e');
        else if (l.type === 'fill' && /(park|grass|meadow|garden|pitch|recreation|landcover|landuse)/.test(id)) map.setPaintProperty(id, 'fill-color', '#a9d36e');
      } catch (e) { /* laag heeft een eigen stijl, laat staan */ }
    }
    const vec = Object.entries(map.getStyle().sources).find(([, s]) => s.type === 'vector');
    vecBron = vec ? vec[0] : null;
  }

  /* ---------- alles buiten het bos afdekken, gebouwen blijven binnen 100 m ---------- */
  function eersteEigenLaag() {
    const l = map.getStyle().layers.find(x => EIGEN.has(x.id) || x.id === 'wereld-3d');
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
    map.addLayer({ id: 'ring-gebouwen', type: 'fill-extrusion', source: 'ring-gebouwen', paint: {
      'fill-extrusion-color': ['get', 'kleur'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-opacity': 1 } },
      map.getLayer('gloed') ? 'gloed' : undefined);
  }
  function verzamelGebouwen() {
    if (!masker.buffer || !vecBron || !map.getSource('ring-gebouwen') || map.getZoom() < 13.5) return;
    let nieuw = false;
    for (const f of map.querySourceFeatures(vecBron, { sourceLayer: 'building' })) {
      const g = f.geometry;
      if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) continue;
      const ring = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0][0];
      if (!ring || !ring.length) continue;
      let sx = 0, sy = 0; for (const p of ring) { sx += p[0]; sy += p[1]; }
      if (!masker.buffer.get(sx / ring.length, sy / ring.length)) continue;
      const sleutel = (f.id == null ? '' : f.id) + '|' + ring[0][0].toFixed(6) + ',' + ring[0][1].toFixed(6);
      if (gebouwen.has(sleutel)) continue;
      const hh = Number(f.properties.render_height) || 7 + (hash(sleutel) % 6), b = Number(f.properties.render_min_height) || 0;
      gebouwen.set(sleutel, { type: 'Feature', properties: { h: hh, b, kleur: GEBOUW_KLEUREN[hash(sleutel) % GEBOUW_KLEUREN.length] }, geometry: g });
      nieuw = true;
    }
    if (nieuw) map.getSource('ring-gebouwen').setData({ type: 'FeatureCollection', features: [...gebouwen.values()] });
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
    if (map.getLayer('pad')) return;
    const voor = map.getLayer('gloed') ? 'gloed' : undefined;
    const breed = (z14, z20) => ['interpolate', ['exponential', 2], ['zoom'], 14, z14, 20, z20];
    map.addLayer({ id: 'water-vlak', type: 'fill', source: 'wereld-water', minzoom: 12, paint: { 'fill-color': '#3e9c9a' } }, voor);
    map.addLayer({ id: 'water-lijn', type: 'line', source: 'wereld-waterlijn', minzoom: 13, layout: { 'line-cap': 'round' }, paint: { 'line-color': '#3e9c9a', 'line-width': breed(0.8, 36) } }, voor);
    map.addLayer({ id: 'water-rand', type: 'line', source: 'wereld-water', minzoom: 14, layout: { 'line-join': 'round' }, paint: { 'line-color': '#a8743f', 'line-width': breed(0.3, 9) } }, voor);
    map.addLayer({ id: 'pad-rand', type: 'line', source: 'wereld-paden', minzoom: 14, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#b89c70', 'line-width': breed(1.1, 52) } }, voor);
    map.addLayer({ id: 'pad', type: 'line', source: 'wereld-paden', minzoom: 14, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ecd9b0', 'line-width': breed(0.8, 40) } }, voor);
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
    tekenGrens(); haalExtraWaarnemingen().catch(e => console.warn(e));

    // rasters
    const sets = grensSets();
    masker.grens = grensBekend && sets.length ? maakMasker(sets) : null;
    masker.buffer = grensBekend && sets.length ? maakMasker(sets, { lijnBreedteM: BUFFER_M * 2 }) : null;
    masker.hout = maakMasker(w.bos.map(v => v.ringen));
    masker.water = maakMasker(w.water.map(v => v.ringen));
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
    const paden = [].concat(...w.paden.map(knip));
    const waterlijnen = [].concat(...w.waterlijnen.map(knip));
    zetBron('wereld-water', water.map(v => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: v.ringen } })));
    zetBron('wereld-waterlijn', waterlijnen.map(l => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })));
    zetBron('wereld-paden', paden.map(l => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })));
    maakLagen();
    masker.pad = maakMasker(paden.map(l => [l]), { lijn: true, lijnBreedteM: 6 });

    // paden in meters: voor bankjes en wandelaars
    const segmenten = [], routes = [];
    for (const l of paden) {
      const pts = l.map(p => naarMeters(p[0], p[1])), cum = [0];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i]; segmenten.push([a[0], a[1], b[0], b[1]]);
        cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
      }
      if (cum[cum.length - 1] > 80) routes.push({ pts, cum, len: cum[cum.length - 1] });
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

    // wandelaars en fietsers op de langste paden
    const mensen = routes.sort((a, b) => b.len - a.len).slice(0, 160).filter((_, i) => rnd(i, 21) < 0.45).slice(0, MAX_MENSEN).map((r, i) => {
      const fiets = rnd(i, 23) < 0.35, snelheid = (fiets ? 3.5 + rnd(i, 25) * 1.5 : 1.1 + rnd(i, 25) * 0.5) * (rnd(i, 27) < 0.5 ? -1 : 1);
      return { route: r, pos: rnd(i, 29) * r.len, snelheid, fiets, kleur: Math.floor(rnd(i, 31) * SHIRTS.length) };
    });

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
          koeien.push({ x0: x, y0: y, lon, lat, fase: rnd(k, 59) * 6.28, tempo: 0.03 + rnd(k, 61) * 0.03, straal: 2 + rnd(k, 63) * 4, schaal: 1.2 + rnd(k, 65) * 0.4 });
        }
        if (koeien.length) break;
      }
    }

    wereld = { paden, rijen, banken, eenden, water, segmenten, mensen, koeien };
    vulBankenEnEenden();
    updateWoud();
    gebouwdMetGrens = grensBekend;
    klaarMelden();
    woudStatus(w.bos.length ? '' : 'Geen Bos gevonden.');
  }

  /* ---------- three.js ---------- */
  function samenvoegen(THREE, delen) {      // meerdere vormen met eigen kleur tot één vorm
    const geos = delen.map(d => { const g = d.geo.index ? d.geo.toNonIndexed() : d.geo; g.computeVertexNormals(); return g; });
    const n = geos.reduce((a, g) => a + g.attributes.position.count, 0);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), kl = new Float32Array(n * 3);
    let o = 0;
    geos.forEach((g, i) => {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      const c = new THREE.Color(delen[i].kleur);
      for (let k = 0; k < g.attributes.position.count; k++) { kl[(o + k) * 3] = c.r; kl[(o + k) * 3 + 1] = c.g; kl[(o + k) * 3 + 2] = c.b; }
      o += g.attributes.position.count;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(kl, 3));
    return geo;
  }
  function blob(THREE, x, y, z, r, kleur, zaad) {   // onregelmatige, laagpoly bol
    const g = new THREE.IcosahedronGeometry(r, 0), p = g.attributes.position;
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

  const MAX_BOMEN = 5000, MAX_EENDEN = 200, MAX_BANKEN = 800, MAX_STRUIKEN = 2200, MAX_BLOEMEN = 1400, MAX_MENSEN = 70, MAX_KOEIEN = 12;
  const SHIRTS = [[1, 0.35, 0.3], [0.3, 0.55, 1], [1, 0.85, 0.25], [0.35, 0.85, 0.5], [0.95, 0.5, 0.85], [1, 0.6, 0.2], [0.6, 0.45, 0.95]];
  const BLOEMEN = [[1, 1, 1], [1, 0.85, 0.2], [1, 0.45, 0.65], [0.7, 0.45, 1], [1, 0.55, 0.2]];

  function bouwScene(THREE) {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xe8f4ff, 0x86a85c, 0.75));
    const zon = new THREE.DirectionalLight(0xfff0cf, 0.9); zon.position.set(-0.6, -0.8, 1.1); scene.add(zon);
    const Mat = THREE.MeshLambertMaterial;
    const maak = (geo, max, extra) => { const m = new THREE.InstancedMesh(geo, extra || new Mat({ vertexColors: true, flatShading: true }), max); m.count = 0; m.frustumCulled = false; scene.add(m); return m; };

    const kroonGeo = samenvoegen(THREE, [
      blob(THREE, 0, 0, 0, 1.0, 0x2f6b2c, 1), blob(THREE, 0.62, 0.2, 0.22, 0.72, 0x3a7d30, 2), blob(THREE, -0.55, -0.25, 0.18, 0.76, 0x3a7d30, 3),
      blob(THREE, 0.1, -0.6, -0.08, 0.66, 0x2f6b2c, 4), blob(THREE, -0.18, 0.55, 0.42, 0.62, 0x4a9236, 5), blob(THREE, 0.05, 0.02, 0.78, 0.62, 0x6fb03a, 6), blob(THREE, 0.4, -0.3, 0.6, 0.45, 0x6fb03a, 7)
    ]);
    const stamGeo = (() => { const g = new THREE.CylinderGeometry(0.55, 1, 1, 6); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5); return samenvoegen(THREE, [{ geo: g, kleur: 0x6b3f2a }]); })();
    const kroon = maak(kroonGeo, MAX_BOMEN), stam = maak(stamGeo, MAX_BOMEN);
    const schaduw = maak(new THREE.CircleGeometry(1, 14), MAX_BOMEN, new THREE.MeshBasicMaterial({ color: 0x14230d, transparent: true, opacity: 0.28, depthWrite: false }));

    const struik = maak(samenvoegen(THREE, [blob(THREE, 0, 0, 0.35, 0.6, 0x2c7a34, 11), blob(THREE, 0.45, 0.1, 0.25, 0.45, 0x3a9140, 12), blob(THREE, -0.4, -0.15, 0.22, 0.42, 0x3a9140, 13)]), MAX_STRUIKEN);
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

    // mensen: shirt (kleurt mee) en de rest (vaste kleuren); fiets apart
    const shirt = maak(samenvoegen(THREE, [cyl(THREE, 0.24, 0.2, 0.55, 7, 0, 0, 1.08, 0xffffff), doos(THREE, 0.1, 0.1, 0.4, 0, 0.3, 1.08, 0xffffff), doos(THREE, 0.1, 0.1, 0.4, 0, -0.3, 1.08, 0xffffff)]), MAX_MENSEN);
    const rest = maak(samenvoegen(THREE, [doos(THREE, 0.14, 0.14, 0.8, 0, 0.1, 0.4, 0x3d4a6b), doos(THREE, 0.14, 0.14, 0.8, 0, -0.1, 0.4, 0x3d4a6b), bol(THREE, 0.17, 0, 0, 1.52, 0xf0c8a0), bol(THREE, 0.19, -0.02, 0, 1.58, 0x5a3b28, 1, 1, 0.7)]), MAX_MENSEN);
    const fiets = maak(samenvoegen(THREE, [
      { geo: (() => { const g = new THREE.CylinderGeometry(0.36, 0.36, 0.06, 10); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2); g.translate(0.55, 0, 0.36); return g; })(), kleur: 0x2a2a2a },
      { geo: (() => { const g = new THREE.CylinderGeometry(0.36, 0.36, 0.06, 10); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2); g.translate(-0.55, 0, 0.36); return g; })(), kleur: 0x2a2a2a },
      doos(THREE, 1.1, 0.06, 0.07, 0, 0, 0.62, 0xd94a4a)
    ]), MAX_MENSEN);

    // Schotse hooglander: bruin-oranje, harig, met lange hoorns en een pony
    const koe = maak(samenvoegen(THREE, [
      bol(THREE, 0.5, 0, 0, 0.85, 0xa9501f, 1.7, 0.95, 0.95), bol(THREE, 0.55, 0, 0, 0.62, 0xc2622b, 1.55, 1.0, 0.6),
      bol(THREE, 0.32, 1.0, 0, 0.82, 0x8f4219, 1.0, 0.9, 0.95), bol(THREE, 0.28, 1.1, 0, 1.0, 0xd9863f, 1, 1.2, 0.8),
      doos(THREE, 0.1, 0.6, 0.08, 1.02, 0.42, 1.12, 0xf1e6c8), doos(THREE, 0.1, 0.6, 0.08, 1.02, -0.42, 1.12, 0xf1e6c8),
      doos(THREE, 0.14, 0.14, 0.5, 0.55, 0.28, 0.25, 0x5a2a12), doos(THREE, 0.14, 0.14, 0.5, 0.55, -0.28, 0.25, 0x5a2a12),
      doos(THREE, 0.14, 0.14, 0.5, -0.55, 0.28, 0.25, 0x5a2a12), doos(THREE, 0.14, 0.14, 0.5, -0.55, -0.28, 0.25, 0x5a2a12)
    ]), MAX_KOEIEN);
    return { THREE, scene, koe, kroon, stam, schaduw, struik, bloem, eenden, banken, shirt, rest, fiets, dummy: new THREE.Object3D(), kleur: new THREE.Color() };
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
    for (const k of wereld.koeien || []) k.z = hoogte(k.lon, k.lat);
    sc.koe.count = Math.min((wereld.koeien || []).length, MAX_KOEIEN);
    const m = wereld.mensen;
    sc.shirt.count = sc.rest.count = m.length;
    m.forEach((p, i) => { sc.kleur.setRGB(...SHIRTS[p.kleur]); sc.shirt.setColorAt(i, sc.kleur); });
    if (sc.shirt.instanceColor) sc.shirt.instanceColor.needsUpdate = true;
  }
  function beweeg(t, dt) {                  // eendjes zwemmen, mensen lopen en fietsen
    if (!sc) return;
    const { eenden, dummy } = sc;
    for (let i = 0; i < eenden.count; i++) {
      const d = wereld.eenden[i], a = d.fase + t * d.tempo;
      dummy.position.set(d.x + Math.cos(a) * d.straal, d.y + Math.sin(a) * d.straal, (d.z || 0) + 0.04 * Math.sin(t * 2 + d.fase)); dummy.rotation.set(0, 0, a + Math.PI / 2); dummy.scale.set(1.2, 1.2, 1.2);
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
    const mensen = wereld.mensen; let nf = 0;
    mensen.forEach((p, i) => {
      p.pos += p.snelheid * dt;
      if (p.pos < 0 || p.pos > p.route.len) { p.snelheid = -p.snelheid; p.pos = Math.max(0, Math.min(p.route.len, p.pos)); }
      const { pts, cum } = p.route;
      let k = 1; while (k < cum.length - 1 && cum[k] < p.pos) k++;
      const a = pts[k - 1], b = pts[k], f = (p.pos - cum[k - 1]) / ((cum[k] - cum[k - 1]) || 1);
      const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
      const kop = Math.atan2(b[1] - a[1], b[0] - a[0]) + (p.snelheid < 0 ? Math.PI : 0);
      const z = hoogte(ORIGIN.lon + x / M_LON, ORIGIN.lat + y / M_LAT) + 0.05 * Math.abs(Math.sin(t * (p.fiets ? 6 : 9) + i)) + (p.fiets ? 0.35 : 0);
      dummy.position.set(x, y, z); dummy.rotation.set(0, 0, kop); dummy.scale.set(2.6, 2.6, 2.6); dummy.updateMatrix();
      sc.shirt.setMatrixAt(i, dummy.matrix); sc.rest.setMatrixAt(i, dummy.matrix);
      if (p.fiets) { dummy.position.z = z - 0.35 * 2.6 + 0.0; dummy.updateMatrix(); sc.fiets.setMatrixAt(nf++, dummy.matrix); }
    });
    sc.fiets.count = nf;
    sc.shirt.instanceMatrix.needsUpdate = sc.rest.instanceMatrix.needsUpdate = sc.fiets.instanceMatrix.needsUpdate = true;
  }

  /* ---------- bomen, struiken en bloemen: de 922 uit het bestand, bomenrijen en alles wat in beeld is ---------- */
  const TINTEN = [[1, 1, 1], [0.82, 1, 0.78], [1.1, 1.04, 0.78], [0.78, 0.95, 0.9], [0.9, 1.1, 0.85]];
  function binnenBos(lon, lat) { return !masker.grens || masker.grens.get(lon, lat); }
  function strooi(lijst, struiken, bloemen) {
    if (!masker.hout) return;
    const b = map.getBounds(), w = Math.max(b.getWest(), BB.w), e = Math.min(b.getEast(), BB.o), s = Math.max(b.getSouth(), BB.z), n = Math.min(b.getNorth(), BB.n);
    if (e <= w || n <= s) return;
    const breedte = (e - w) * M_LON, hoogteM = (n - s) * M_LAT;
    const stap = Math.max(12, Math.sqrt(breedte * hoogteM / MAX_BOMEN)), dLat = stap / M_LAT, dLon = stap / M_LON;
    let aantal = 0;
    for (let iy = Math.floor(s / dLat); iy <= Math.ceil(n / dLat) && aantal < MAX_BOMEN * 1.3; iy++) {
      for (let ix = Math.floor(w / dLon); ix <= Math.ceil(e / dLon); ix++) {
        const h = hash(ix + '_' + iy + '_' + Math.round(stap));
        const lon = (ix + 0.2 + rnd(h, 1) * 0.6) * dLon, lat = (iy + 0.2 + rnd(h, 2) * 0.6) * dLat;
        if (lon < w || lon > e || lat < s || lat > n) continue;
        if (!masker.hout.get(lon, lat) || (masker.water && masker.water.get(lon, lat)) || (masker.pad && masker.pad.get(lon, lat)) || !binnenBos(lon, lat)) continue;
        const [x, y] = naarMeters(lon, lat);
        lijst.push({ x, y, lon, lat, h: 11 + rnd(h, 3) * 10, r: Math.min(stap * 0.5, 2.4 + rnd(h, 4) * 2), naald: rnd(h, 5) < 0.2, zaad: h });
        aantal++;
        if (struiken && rnd(h, 12) < 0.3 && struiken.length < MAX_STRUIKEN) struiken.push({ x: x + (rnd(h, 13) - 0.5) * stap, y: y + (rnd(h, 14) - 0.5) * stap, lon, lat, s: 0.9 + rnd(h, 15) * 1.1, zaad: h });
      }
    }
    if (!struiken) return;
    // open grond: bloemen en soms een struik, op een fijner rooster
    const st2 = 7, d2Lat = st2 / M_LAT, d2Lon = st2 / M_LON;
    if ((e - w) * M_LON * (n - s) * M_LAT / (st2 * st2) > 60000) return;     // te ver uitgezoomd, geen details
    for (let iy = Math.floor(s / d2Lat); iy <= Math.ceil(n / d2Lat) && bloemen.length < MAX_BLOEMEN; iy++) {
      for (let ix = Math.floor(w / d2Lon); ix <= Math.ceil(e / d2Lon); ix++) {
        const h = hash('b' + ix + '_' + iy);
        const r = rnd(h, 40); if (r > 0.18) continue;
        const lon = (ix + rnd(h, 41)) * d2Lon, lat = (iy + rnd(h, 42)) * d2Lat;
        if (lon < w || lon > e || lat < s || lat > n) continue;
        if (masker.hout.get(lon, lat) || (masker.water && masker.water.get(lon, lat)) || (masker.pad && masker.pad.get(lon, lat)) || !binnenBos(lon, lat)) continue;
        const [x, y] = naarMeters(lon, lat);
        if (r < 0.04 && struiken.length < MAX_STRUIKEN) struiken.push({ x, y, lon, lat, s: 0.8 + rnd(h, 43) * 0.9, zaad: h });
        else if (bloemen.length < MAX_BLOEMEN) bloemen.push({ x, y, lon, lat, s: 0.9 + rnd(h, 44) * 0.8, kleur: Math.floor(rnd(h, 45) * BLOEMEN.length), zaad: h });
      }
    }
  }
  function updateWoud() {
    if (!sc) return;
    const lijst = [], struiken = [], bloemen = [], z = map.getZoom();
    if (z >= 15.5) {
      if (typeof bomen !== 'undefined' && bomen) for (const f of bomen.punten.features) {
        const p = f.properties, [x, y] = naarMeters(p.lon, p.lat);
        lijst.push({ x, y, lon: p.lon, lat: p.lat, h: p.hoogte, r: Math.max(2.6, Math.min(6, p.hoogte * 0.2)), naald: p.naald, bijzonder: p.bijzonder, zaad: hash(p.id) });
      }
      for (const r of wereld.rijen) { const h = hash('rij' + Math.round(r.x) + '_' + Math.round(r.y)); lijst.push({ x: r.x, y: r.y, lon: r.lon, lat: r.lat, h: 12 + rnd(h, 1) * 6, r: 2.8 + rnd(h, 2), naald: false, zaad: h }); }
      strooi(lijst, z >= 16.8 ? struiken : null, bloemen);
    }
    const { kroon, stam, schaduw, struik, bloem, dummy, kleur } = sc, n = Math.min(lijst.length, MAX_BOMEN);
    for (let i = 0; i < n; i++) {
      const t = lijst[i], z0 = hoogte(t.lon, t.lat), stamH = t.h * 0.42, rot = rnd(t.zaad, 8) * 6.28, r = t.r, hoog = t.naald ? 1.7 : 0.95, smal = t.naald ? 0.72 : 1;
      dummy.position.set(t.x, t.y, z0); dummy.rotation.set(0, 0, rot); dummy.scale.set(0.35 + r * 0.1, 0.35 + r * 0.1, stamH + r * 0.4); dummy.updateMatrix(); stam.setMatrixAt(i, dummy.matrix);
      dummy.position.set(t.x, t.y, z0 + stamH + r * 0.55 * hoog); dummy.scale.set(r * smal, r * smal, r * hoog); dummy.updateMatrix(); kroon.setMatrixAt(i, dummy.matrix);
      dummy.position.set(t.x + r * 0.5, t.y + r * 0.4, z0 + 0.06); dummy.rotation.set(0, 0, 0); dummy.scale.set(r * 1.2, r * 1.2, 1); dummy.updateMatrix(); schaduw.setMatrixAt(i, dummy.matrix);
      const tint = t.bijzonder ? [1.35, 1.2, 0.45] : t.naald ? [0.45, 0.85, 0.75] : TINTEN[Math.floor(rnd(t.zaad, 9) * TINTEN.length)];
      kleur.setRGB(tint[0], tint[1], tint[2]); kroon.setColorAt(i, kleur);
    }
    for (const m of [kroon, stam, schaduw]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    if (kroon.instanceColor) kroon.instanceColor.needsUpdate = true;
    struiken.forEach((t, i) => { dummy.position.set(t.x, t.y, hoogte(t.lon, t.lat)); dummy.rotation.set(0, 0, rnd(t.zaad, 16) * 6.28); dummy.scale.set(t.s, t.s, t.s * 0.85); dummy.updateMatrix(); struik.setMatrixAt(i, dummy.matrix); });
    struik.count = struiken.length; struik.instanceMatrix.needsUpdate = true;
    bloemen.forEach((t, i) => { dummy.position.set(t.x, t.y, hoogte(t.lon, t.lat)); dummy.rotation.set(0, 0, rnd(t.zaad, 17) * 6.28); dummy.scale.set(t.s, t.s, t.s); dummy.updateMatrix(); bloem.setMatrixAt(i, dummy.matrix); kleur.setRGB(...BLOEMEN[t.kleur]); bloem.setColorAt(i, kleur); });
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
        vulBankenEnEenden(); updateWoud();
      },
      render(gl, matrix) {
        const z = map.getZoom(), mc = maplibregl.MercatorCoordinate.fromLngLat([ORIGIN.lon, ORIGIN.lat], 0), s = mc.meterInMercatorCoordinateUnits();
        const l = new THREE.Matrix4().makeTranslation(mc.x, mc.y, mc.z).scale(new THREE.Vector3(s, -s, s));
        camera.projectionMatrix = new THREE.Matrix4().fromArray(matrix).multiply(l);
        sc.kroon.visible = sc.stam.visible = sc.schaduw.visible = z >= 15.5;
        sc.struik.visible = sc.bloem.visible = z >= 16.8;
        const details = z >= 17;
        sc.koe.visible = sc.banken.visible = sc.eenden.visible = sc.shirt.visible = sc.rest.visible = sc.fiets.visible = details;
        const nu = performance.now() / 1000, dt = Math.min(0.1, nu - laatste); laatste = nu;
        const toon = details && (sc.eenden.count > 0 || sc.shirt.count > 0 || sc.koe.count > 0);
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
