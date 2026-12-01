/* Startscherm (gast of editor), donkere modus en feedback-knop. Praat met Supabase via gewone fetch-aanroepen. */
(function () {
  'use strict';
  const CFG = window.BOS_CONFIG || {}, URL_ = (CFG.supabaseUrl || '').replace(/\/$/, ''), KEY = CFG.supabaseKey || '';
  const INGESTELD = !!(URL_ && KEY);
  const M = () => { try { return typeof map !== 'undefined' && map && typeof map.unproject === 'function' ? map : null; } catch (e) { return null; } };
  const $ = id => document.getElementById(id);
  const maak = (tag, attrs, tekst) => { const e = document.createElement(tag); Object.assign(e, attrs || {}); if (tekst != null) e.textContent = tekst; return e; };
  const bewaar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const lees = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };

  /* ---------- donkere modus ---------- */
  function zetDonker(aan, bewaren) {
    document.body.classList.toggle('donker', aan);
    document.querySelectorAll('.thema-knop').forEach(b => { b.textContent = aan ? '☀️' : '🌙'; b.setAttribute('aria-label', aan ? 'Lichte modus' : 'Donkere modus'); });
    if (bewaren) bewaar('bos-donker', aan);
  }
  const voorkeur = lees('bos-donker');
  zetDonker(voorkeur == null ? window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches : voorkeur);

  /* ---------- sessie (editor) ---------- */
  let sessie = lees('bos-sessie');           // { token, email, editor }
  const koppen = (token, extra) => Object.assign({ apikey: KEY, Authorization: 'Bearer ' + (token || KEY) }, extra || {});
  async function inloggen(email, wachtwoord) {
    if (!INGESTELD) throw new Error('Inloggen is nog niet ingesteld (Supabase-gegevens ontbreken).');
    const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: koppen(null, { 'Content-Type': 'application/json' }), body: JSON.stringify({ email, password: wachtwoord }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.access_token) throw new Error('E-mailadres of wachtwoord klopt niet.');
    const e = await fetch(URL_ + '/rest/v1/editors?select=user_id,naam', { headers: koppen(d.access_token) });
    const rijen = e.ok ? await e.json() : [];
    if (!rijen.length) throw new Error('Dit account is geen editor. Vraag een admin om je toe te voegen.');
    sessie = { token: d.access_token, email, naam: rijen[0].naam || email, editor: true, tot: Date.now() + (d.expires_in || 3600) * 1000 };
    bewaar('bos-sessie', sessie);
  }
  function uitloggen() { sessie = null; bewaar('bos-sessie', null); sessionStorage.removeItem('bos-start'); location.reload(); }
  if (sessie && sessie.tot < Date.now()) { sessie = null; bewaar('bos-sessie', null); }

  // ingesloten op een andere site (Drupal-iframe) of met ?embed=1: meteen de kaart, zonder startscherm en inlogknop
  const INSLUITEN = /[?&]embed(=1|=true)?(&|$)/.test(location.search) || (() => { try { return window.self !== window.top; } catch (e) { return true; } })();

  /* ---------- startscherm ---------- */
  function bouwStart() {
    const s = maak('div', { id: 'start' });
    s.innerHTML = `<button class="rond thema-knop" id="start-thema">🌙</button>
      <div id="start-kaart">
        <div class="logo">🌲</div><h1 id="start-titel"></h1>
        <p id="start-tekst"></p>
        <p class="privacy">We tellen anoniem welke onderdelen worden gebruikt. Zonder namen, IP-adressen of cookies.</p>
        <div id="start-keuze">
          <button class="groot-knop hoofd" id="start-gast">🥾 Verder als gast</button>
          <button class="groot-knop" id="start-editor">🔑 Inloggen als editor</button>
        </div>
        <form id="start-inlog" autocomplete="on">
          <label class="veld">E-mailadres<input id="in-email" type="email" autocomplete="username" required></label>
          <label class="veld">Wachtwoord<input id="in-wachtwoord" type="password" autocomplete="current-password" required></label>
          <div class="melding" id="in-melding" role="alert"></div>
          <button class="groot-knop hoofd" type="submit">Inloggen</button>
          <button class="klein-link" type="button" id="in-terug">← Terug</button>
        </form>
      </div>`;
    document.body.appendChild(s);
    const vul = () => { const T = window.BosTeksten; if (!T) return; $('start-titel').textContent = T.get('start.titel'); $('start-tekst').textContent = T.get('start.tekst'); };
    vul(); if (window.BosTeksten) BosTeksten.bijWijziging(vul);
    $('start-thema').addEventListener('click', () => zetDonker(!document.body.classList.contains('donker'), true));
    $('start-gast').addEventListener('click', () => ga('gast'));
    $('start-editor').addEventListener('click', () => { $('start-keuze').style.display = 'none'; $('start-inlog').classList.add('open'); $('in-email').focus(); if (!INGESTELD) { $('in-melding').textContent = 'Let op: inloggen is nog niet ingesteld (zie README, Supabase).'; $('in-melding').className = 'melding fout'; } });
    $('in-terug').addEventListener('click', () => { $('start-inlog').classList.remove('open'); $('start-keuze').style.display = ''; });
    $('start-inlog').addEventListener('submit', async ev => {
      ev.preventDefault(); const m = $('in-melding'); m.className = 'melding'; m.textContent = 'Even kijken…';
      try { await inloggen($('in-email').value.trim(), $('in-wachtwoord').value); $('in-wachtwoord').value = ''; ga('editor'); }
      catch (e) { m.className = 'melding fout'; m.textContent = e.message; }
    });
  }
  function ga(rol) {
    sessionStorage.setItem('bos-start', rol);
    $('start').classList.add('weg');
    zetRol();
  }
  function zetRol() {
    const chip = $('editor-chip'), b = $('rol-knop');
    const isEditor = !!(sessie && sessie.editor);
    chip.classList.toggle('open', isEditor); if (isEditor) chip.textContent = '✏️ Editor-pagina openen (' + sessie.naam + ')';
    b.textContent = isEditor ? '🚪' : '👤'; b.setAttribute('aria-label', isEditor ? 'Uitloggen' : 'Inloggen als editor');
  }

  /* ---------- knoppen op de kaart ---------- */
  function bouwExtra() {
    const x = maak('div', { id: 'extra' });
    const fb = maak('button', { className: 'rond', id: 'fb-knop', title: 'Feedback geven' }, '💬'); fb.setAttribute('aria-label', 'Feedback geven');
    const th = maak('button', { className: 'rond thema-knop', title: 'Donkere modus' }, '🌙');
    const rol = maak('button', { className: 'rond', id: 'rol-knop', title: 'Account' }, '👤');
    const ik = maak('button', { className: 'rond', id: 'ik-knop', title: 'Waar ben ik?' }, '📍'); ik.setAttribute('aria-label', 'Waar ben ik? Toon mijn locatie');
    ik.addEventListener('click', () => window.BosIk && BosIk.gps());
    x.append(ik, fb, th, rol); document.body.appendChild(x);
    if (INSLUITEN) rol.style.display = 'none';            // ingesloten (bijv. in Drupal): geen inlogknop
    const chip = maak('button', { id: 'editor-chip' }); chip.addEventListener('click', () => window.BosEditor && BosEditor.open()); document.body.appendChild(chip);
    th.addEventListener('click', () => zetDonker(!document.body.classList.contains('donker'), true));
    rol.addEventListener('click', () => { if (sessie && sessie.editor) uitloggen(); else { sessionStorage.removeItem('bos-start'); $('start').classList.remove('weg'); $('start-editor').click(); } });
    fb.addEventListener('click', startWijzen);
    zetDonker(document.body.classList.contains('donker'));
  }

  /* ---------- feedback ---------- */
  let wijs = null, pin = null, bijlage = null;
  function beschrijf(el) {
    const delen = []; let n = el, i = 0;
    while (n && n.nodeType === 1 && i < 4 && n !== document.body) {
      let t = n.tagName.toLowerCase(); if (n.id) t += '#' + n.id; else if (n.classList.length) t += '.' + [...n.classList].slice(0, 2).join('.');
      delen.unshift(t); n = n.parentElement; i++;
    }
    return { pad: delen.join(' > '), tekst: (el.textContent || '').trim().slice(0, 80) };
  }
  function startWijzen() {
    let banner = $('wijs-banner');
    if (!banner) {
      banner = maak('div', { id: 'wijs-banner' }); banner.append(maak('span', {}, '👆 Tik op de plek of het onderdeel waar je feedback over hebt'));
      const overslaan = maak('button', {}, 'Zonder aanwijzen'), stop = maak('button', {}, '✕');
      overslaan.addEventListener('click', () => { stopWijzen(); openFormulier(null); }); stop.addEventListener('click', stopWijzen);
      banner.append(overslaan, stop); document.body.appendChild(banner);
    }
    banner.classList.add('open'); document.body.classList.add('wijzen');
    wijs = ev => {
      if (ev.target.closest('#wijs-banner')) return;
      ev.preventDefault(); ev.stopPropagation();
      const rect = $('map').getBoundingClientRect(), opKaart = ev.target.closest('#map') && !ev.target.closest('.kaart, .maplibregl-ctrl, #tabbalk, #extra');
      const aang = { x: Math.round(ev.clientX), y: Math.round(ev.clientY), venster: innerWidth + 'x' + innerHeight, element: beschrijf(ev.target) };
      if (opKaart && M()) { const ll = M().unproject([ev.clientX - rect.left, ev.clientY - rect.top]); aang.lon = +ll.lng.toFixed(6); aang.lat = +ll.lat.toFixed(6); zetPin(ll); }
      stopWijzen(); openFormulier(aang);
    };
    document.addEventListener('click', wijs, true);
  }
  function stopWijzen() { $('wijs-banner').classList.remove('open'); document.body.classList.remove('wijzen'); if (wijs) document.removeEventListener('click', wijs, true); wijs = null; }
  function zetPin(ll) { if (!window.maplibregl || !M()) return; wisPin(); pin = new maplibregl.Marker({ element: maak('div', { className: 'wijs-pin' }), anchor: 'bottom-left' }).setLngLat(ll).addTo(M()); }
  function wisPin() { if (pin) { pin.remove(); pin = null; } }
  function omgeving() {
    const o = { url: location.href.split('#')[0], donker: document.body.classList.contains('donker'), scherm: screen.width + 'x' + screen.height, browser: navigator.userAgent.slice(0, 160), rol: sessie && sessie.editor ? 'editor' : 'gast' };
    if (M()) { const c = M().getCenter(); o.zoom = +M().getZoom().toFixed(2); o.midden = [+c.lng.toFixed(5), +c.lat.toFixed(5)]; o.pitch = Math.round(M().getPitch()); }
    const nv = $('niveau-naam'); if (nv) o.niveau = nv.textContent;
    return o;
  }
  function openFormulier(aang) {
    let f = $('fb');
    if (!f) {
      f = maak('div', { id: 'fb' });
      f.innerHTML = `<form id="fb-kaart"><h2>💬 Feedback</h2><div id="fb-aangewezen"></div>
        <label class="veld">Je naam<input id="fb-naam" maxlength="80" required></label>
        <label class="veld">Titel<input id="fb-titel" maxlength="120" required placeholder="Waar gaat het over?"></label>
        <label class="veld">Wat is er aan de hand?<textarea id="fb-context" maxlength="4000" required placeholder="Beschrijf wat je zag of wat je mist"></textarea></label>
        <label class="veld">Bijlage (optioneel, afbeelding of pdf, max 5 MB)<input id="fb-bijlage" type="file" accept="image/*,application/pdf"></label>
        <div class="melding" id="fb-melding" role="alert"></div>
        <div class="rij-knoppen"><button class="groot-knop" type="button" id="fb-annuleer">Annuleren</button><button class="groot-knop hoofd" type="submit" id="fb-stuur">Versturen</button></div></form>`;
      document.body.appendChild(f);
      $('fb-annuleer').addEventListener('click', sluitFormulier);
      f.addEventListener('click', e => { if (e.target === f) sluitFormulier(); });
      $('fb-kaart').addEventListener('submit', verstuur);
    }
    f._aang = aang;
    const t = $('fb-aangewezen');
    t.textContent = aang ? '📍 Aangewezen: ' + (aang.element.tekst ? '“' + aang.element.tekst + '” ' : '') + '(' + aang.element.pad + ')' + (aang.lon ? ' · ' + aang.lat + ', ' + aang.lon : '') : 'Niets aangewezen. Je kunt ook de hele pagina bedoelen.';
    $('fb-naam').value = (sessie && sessie.naam) || lees('bos-fb-naam') || '';
    $('fb-melding').textContent = ''; $('fb-melding').className = 'melding'; $('fb-stuur').disabled = false;
    f.classList.add('open'); ($('fb-naam').value ? $('fb-titel') : $('fb-naam')).focus();
  }
  function sluitFormulier() { $('fb').classList.remove('open'); wisPin(); }
  async function verstuur(ev) {
    ev.preventDefault();
    const m = $('fb-melding'), knop = $('fb-stuur'), bestand = $('fb-bijlage').files[0];
    if (bestand && bestand.size > 5 * 1024 * 1024) { m.className = 'melding fout'; m.textContent = 'De bijlage is groter dan 5 MB.'; return; }
    const rij = { naam: $('fb-naam').value.trim(), titel: $('fb-titel').value.trim(), context: $('fb-context').value.trim(), aangewezen: $('fb')._aang || null, omgeving: omgeving() };
    bewaar('bos-fb-naam', rij.naam);
    knop.disabled = true; m.className = 'melding'; m.textContent = 'Versturen…';
    try {
      if (!INGESTELD) {                                   // demo-stand: alleen op dit apparaat bewaard
        const lijst = lees('bos-fb-demo') || []; lijst.push(Object.assign({ aangemaakt: new Date().toISOString(), bijlage: bestand ? bestand.name : null }, rij)); bewaar('bos-fb-demo', lijst);
        m.textContent = 'Demo: opgeslagen op dit apparaat. Admins ontvangen het pas als Supabase is ingesteld.';
      } else {
        if (bestand) {
          const pad = Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '-' + bestand.name.replace(/[^\w.\-]/g, '_').slice(0, 60);
          const u = await fetch(URL_ + '/storage/v1/object/feedback-bijlagen/' + pad, { method: 'POST', headers: koppen(sessie && sessie.token, { 'Content-Type': bestand.type || 'application/octet-stream' }), body: bestand });
          if (!u.ok) throw new Error('De bijlage kon niet worden geüpload.');
          rij.bijlage_pad = pad;
        }
        const r = await fetch(URL_ + '/rest/v1/feedback', { method: 'POST', headers: koppen(sessie && sessie.token, { 'Content-Type': 'application/json', Prefer: 'return=minimal' }), body: JSON.stringify(rij) });
        if (!r.ok) throw new Error('Versturen is niet gelukt. Probeer het later nog eens.');
        m.textContent = 'Bedankt! Je feedback is verstuurd. 🌱'; if (window.BosApp && BosApp.log) BosApp.log('feedback_verstuurd', null);
      }
      $('fb-kaart').reset(); setTimeout(sluitFormulier, 1800);
    } catch (e) { m.className = 'melding fout'; m.textContent = e.message; knop.disabled = false; }
  }

  /* ---------- opstarten ---------- */
  function start() {
    bouwStart(); bouwExtra();
    if (INSLUITEN) document.body.classList.add('ingesloten');
    if (INSLUITEN || sessionStorage.getItem('bos-start') || (sessie && sessie.editor)) { $('start').classList.add('weg'); }
    zetRol();
  }
  window.BosApp = { omgeving, zetDonker, sessie: () => sessie, koppen, url: URL_, uitloggen, ingesteld: INGESTELD };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
