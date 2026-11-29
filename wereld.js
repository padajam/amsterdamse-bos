/* wereld.js: de speelse 3D-wereld van het Amsterdamse Bos.
   Bomen met stam en bladerkroon, paden, bankjes, water met eendjes.
   Gegevens komen live uit OpenStreetMap (Overpass); getekend met three.js bovenop de kaart.
   Gebruikt uit index.html: map, bomen, bosPlaats, bosVlakken, ZOEKVAK, hash, inRingen, inBosGrens,
   ringenVanRelatie, maakVlak, woudStatus. */
(function () {
  'use strict';

  const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  const ORIGIN = { lon: 4.835, lat: 52.319 };
  const M_LAT = 111320, M_LON = 111320 * Math.cos(ORIGIN.lat * Math.PI / 180);
  const naarMeters = (lon, lat) => [(lon - ORIGIN.lon) * M_LON, (lat - ORIGIN.lat) * M_LAT];
  const rnd = (h, k) => (Math.imul(h ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b) >>> 0) % 10000 / 10000;

  const DEM_TEGELS = window.DEM_TEGELS || ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'];
  const OVERDRIJVING = [3, 6, 1, 0];       // 0 = hoogteverschil uit
  let overdrijving = 0;
  let ruw = null;            // alles wat uit OpenStreetMap kwam, nog niet bijgesneden
  let wereld = { paden: [], rijen: [], banken: [], eenden: [], water: [] };
  let sc = null;             // three.js: { THREE, scene, meshes... }

  /* ---------- gegevens ophalen ---------- */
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

  function plak(delen) {            // losse lijnstukken aan elkaar plakken tot gesloten ringen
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

  /* ---------- hoogteverschillen ---------- */
  function hoogte(lon, lat) {         // hoogte in meter (met overdrijving) op deze plek, 0 als er nog geen hoogtedata is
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

  /* ---------- bijsnijden op het Amsterdamse Bos en kaartlagen ---------- */
  function knip(lijn) {              // alleen de stukken van een lijn die binnen het bos liggen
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

  function bouwWereld() {
    if (!ruw) return;
    const w = ruw;
    // water
    const water = w.water.filter(v => v.ringen[0].some(p => inBosGrens(p[0], p[1])));
    // paden
    const paden = [].concat(...w.paden.map(knip));
    const waterlijnen = [].concat(...w.waterlijnen.map(knip));
    zetBron('wereld-water', water.map(v => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: v.ringen } })));
    zetBron('wereld-waterlijn', waterlijnen.map(l => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })));
    zetBron('wereld-paden', paden.map(l => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })));
    maakLagen();

    // paden in meters, voor het richten van bankjes
    const segmenten = [];
    for (const l of paden) for (let i = 1; i < l.length; i++) { const a = naarMeters(...l[i - 1]), b = naarMeters(...l[i]); segmenten.push([a[0], a[1], b[0], b[1]]); }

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

    wereld = { paden, rijen, banken, eenden, water, segmenten };
    vulBankenEnEenden();
    updateWoud();
  }

  /* ---------- three.js ---------- */
  function samenvoegen(THREE, delen) {          // meerdere vormen met eigen kleur tot één vorm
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

  const MAX_BOMEN = 9000, MAX_EENDEN = 200, MAX_BANKEN = 800;
  function bouwScene(THREE) {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdff0ff, 0x7a9a55, 0.7));
    const zon = new THREE.DirectionalLight(0xfff2d6, 0.85); zon.position.set(-0.6, -0.8, 1.1); scene.add(zon);

    const kroonGeo = samenvoegen(THREE, [
      blob(THREE, 0, 0, 0, 1.0, 0x2f6b2c, 1), blob(THREE, 0.62, 0.2, 0.22, 0.72, 0x3a7d30, 2), blob(THREE, -0.55, -0.25, 0.18, 0.76, 0x3a7d30, 3),
      blob(THREE, 0.1, -0.6, -0.08, 0.66, 0x2f6b2c, 4), blob(THREE, -0.18, 0.55, 0.42, 0.62, 0x4a9236, 5), blob(THREE, 0.05, 0.02, 0.78, 0.62, 0x6fb03a, 6), blob(THREE, 0.4, -0.3, 0.6, 0.45, 0x6fb03a, 7)
    ]);
    const stamGeo = (() => { const g = new THREE.CylinderGeometry(0.55, 1, 1, 6); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5); return samenvoegen(THREE, [{ geo: g, kleur: 0x6b3f2a }]); })();
    const schaduwGeo = new THREE.CircleGeometry(1, 14);
    const Mat = THREE.MeshLambertMaterial;
    const kroon = new THREE.InstancedMesh(kroonGeo, new Mat({ vertexColors: true, flatShading: true }), MAX_BOMEN);
    const stam = new THREE.InstancedMesh(stamGeo, new Mat({ vertexColors: true, flatShading: true }), MAX_BOMEN);
    const schaduw = new THREE.InstancedMesh(schaduwGeo, new THREE.MeshBasicMaterial({ color: 0x14230d, transparent: true, opacity: 0.3, depthWrite: false }), MAX_BOMEN);
    for (const m of [kroon, stam, schaduw]) { m.count = 0; m.frustumCulled = false; scene.add(m); }

    const eendGeo = samenvoegen(THREE, [
      { geo: (() => { const g = new THREE.SphereGeometry(0.5, 7, 5); g.scale(1.25, 0.8, 0.7); g.translate(0, 0, 0.35); return g; })(), kleur: 0xf6f1e4 },
      { geo: (() => { const g = new THREE.SphereGeometry(0.27, 7, 5); g.translate(0.55, 0, 0.78); return g; })(), kleur: 0x2f7a3a },
      doos(THREE, 0.3, 0.14, 0.07, 0.88, 0, 0.74, 0xf0a030),
      { geo: (() => { const g = new THREE.ConeGeometry(0.18, 0.4, 5); g.rotateZ(Math.PI / 2); g.translate(-0.75, 0, 0.5); return g; })(), kleur: 0xe8e2d2 }
    ]);
    const eenden = new THREE.InstancedMesh(eendGeo, new Mat({ vertexColors: true, flatShading: true }), MAX_EENDEN);
    eenden.count = 0; eenden.frustumCulled = false; scene.add(eenden);

    const bankGeo = samenvoegen(THREE, [
      doos(THREE, 1.7, 0.5, 0.08, 0, 0, 0.46, 0xa06c3c), doos(THREE, 1.7, 0.07, 0.5, 0, -0.24, 0.78, 0xa06c3c, -0.15),
      doos(THREE, 0.09, 0.45, 0.46, -0.72, 0, 0.22, 0x3a3a3a), doos(THREE, 0.09, 0.45, 0.46, 0.72, 0, 0.22, 0x3a3a3a)
    ]);
    const banken = new THREE.InstancedMesh(bankGeo, new Mat({ vertexColors: true, flatShading: true }), MAX_BANKEN);
    banken.count = 0; banken.frustumCulled = false; scene.add(banken);
    return { THREE, scene, kroon, stam, schaduw, eenden, banken, dummy: new THREE.Object3D(), kleur: new THREE.Color() };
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
  }
  function beweegEenden(t) {
    if (!sc || !sc.eenden.count) return;
    const { eenden, dummy } = sc;
    for (let i = 0; i < eenden.count; i++) {
      const d = wereld.eenden[i], a = d.fase + t * d.tempo;
      const x = d.x + Math.cos(a) * d.straal, y = d.y + Math.sin(a) * d.straal;
      dummy.position.set(x, y, (d.z || 0) + 0.04 * Math.sin(t * 2 + d.fase)); dummy.rotation.set(0, 0, a + Math.PI / 2); dummy.scale.set(3, 3, 3);
      dummy.updateMatrix(); eenden.setMatrixAt(i, dummy.matrix);
    }
    eenden.instanceMatrix.needsUpdate = true;
  }

  /* ---------- bomen: de 922 uit het bestand, bomenrijen en bos in beeld ---------- */
  const TINTEN = [[1, 1, 1], [0.82, 1, 0.78], [1.1, 1.04, 0.78], [0.78, 0.95, 0.9], [0.9, 1.1, 0.85]];
  function bosbomenInBeeld(lijst) {
    if (!bosVlakken.length) return;
    const b = map.getBounds(), w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();
    const breedte = (e - w) * M_LON, hoogte = (n - s) * M_LAT, MAX = 6000;
    const stap = Math.max(11, Math.sqrt(breedte * hoogte / MAX)), dLat = stap / M_LAT, dLon = stap / M_LON;
    const vlakken = bosVlakken.filter(v => v.bbox[0] <= e && v.bbox[2] >= w && v.bbox[1] <= n && v.bbox[3] >= s);
    let aantal = 0;
    for (let iy = Math.floor(s / dLat); iy <= Math.ceil(n / dLat) && aantal < MAX * 1.5; iy++) {
      for (let ix = Math.floor(w / dLon); ix <= Math.ceil(e / dLon); ix++) {
        const h = hash(ix + '_' + iy + '_' + Math.round(stap));
        const lon = (ix + 0.2 + rnd(h, 1) * 0.6) * dLon, lat = (iy + 0.2 + rnd(h, 2) * 0.6) * dLat;
        if (lon < w || lon > e || lat < s || lat > n) continue;
        if (!vlakken.some(v => lon >= v.bbox[0] && lon <= v.bbox[2] && lat >= v.bbox[1] && lat <= v.bbox[3] && inRingen(lon, lat, v.ringen))) continue;
        if (!inBosGrens(lon, lat)) continue;
        const [x, y] = naarMeters(lon, lat);
        lijst.push({ x, y, lon, lat, h: 11 + rnd(h, 3) * 10, r: Math.min(stap * 0.5, 2.4 + rnd(h, 4) * 2), naald: rnd(h, 5) < 0.2, zaad: h });
        aantal++;
      }
    }
  }
  function updateWoud() {
    if (!sc) return;
    const lijst = [];
    if (map.getZoom() >= 15.5) {
      if (typeof bomen !== 'undefined' && bomen) for (const f of bomen.punten.features) {
        const p = f.properties, [x, y] = naarMeters(p.lon, p.lat);
        lijst.push({ x, y, lon: p.lon, lat: p.lat, h: p.hoogte, r: Math.max(2.6, Math.min(6, p.hoogte * 0.2)), naald: p.naald, bijzonder: p.bijzonder, zaad: hash(p.id) });
      }
      for (const r of wereld.rijen) { const h = hash('rij' + Math.round(r.x) + '_' + Math.round(r.y)); lijst.push({ x: r.x, y: r.y, lon: r.lon, lat: r.lat, h: 12 + rnd(h, 1) * 6, r: 2.8 + rnd(h, 2), naald: false, zaad: h }); }
      bosbomenInBeeld(lijst);
    }
    const { kroon, stam, schaduw, dummy, kleur } = sc, n = Math.min(lijst.length, MAX_BOMEN);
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
    map.triggerRepaint();
  }

  /* ---------- aansluiten op de kaart ---------- */
  function maakLaag(THREE) {
    const camera = new THREE.Camera();
    let renderer;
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
        sc.banken.visible = sc.eenden.visible = z >= 17;
        const toon = sc.eenden.visible && sc.eenden.count > 0;
        if (toon) beweegEenden(performance.now() / 1000);
        renderer.resetState();
        renderer.render(sc.scene, camera);
        if (toon) map.triggerRepaint();           // eendjes blijven zwemmen
      }
    };
  }

  async function laadWereld() {
    if (typeof THREE === 'undefined') { woudStatus('De 3D-bibliotheek kon niet geladen worden.'); return; }
    woudStatus('Bos, paden en water worden geladen…');
    const vak = ZOEKVAK;
    const q = `[out:json][timeout:90];(` +
      `way["natural"="wood"](${vak});way["landuse"="forest"](${vak});rel["natural"="wood"](${vak});rel["landuse"="forest"](${vak});` +
      `way["natural"="water"](${vak});rel["natural"="water"](${vak});way["waterway"="riverbank"](${vak});` +
      `way["waterway"~"^(stream|ditch|canal|river|drain)$"](${vak});` +
      `way["highway"~"^(footway|path|cycleway|pedestrian|track|bridleway|service|living_street)$"](${vak});` +
      `way["name"="Schinkelbos"](${vak});rel["name"="Schinkelbos"](${vak});way["natural"="tree_row"](${vak});node["amenity"="bench"](${vak});node["leisure"="picnic_table"](${vak});` +
      `);out geom;`;
    const els = (await overpass(q)).elements || [];
    ruw = verwerk(els);
    bosVlakken = ruw.bos;
    bosExtra = ruw.schinkel; tekenGrens(); haalExtraWaarnemingen().catch(e => console.warn(e));
    map.addLayer(maakLaag(THREE));
    bouwWereld();
    woudStatus(bosVlakken.length ? '' : 'Geen bosgebieden gevonden.');
  }

  // door index.html aangeroepen
  window.updateWoud = updateWoud;
  window.grensKlaar = () => { if (ruw) bouwWereld(); };
  map.on('moveend', (() => { let t; return () => { clearTimeout(t); t = setTimeout(updateWoud, 150); }; })());
  map.on('load', () => { try { startHoogte(); } catch (e) { console.warn(e); } });
  map.on('load', () => laadWereld().catch(e => { woudStatus('De bos-gegevens konden nu niet geladen worden.'); console.warn(e); }));
})();
