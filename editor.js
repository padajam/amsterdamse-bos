/* Editor-pagina: teksten aanpassen en de feedback-backlog beheren. Alleen bereikbaar na inloggen als editor. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const maak = (tag, attrs, tekst) => { const e = document.createElement(tag); Object.assign(e, attrs || {}); if (tekst != null) e.textContent = tekst; return e; };
  const STATUSSEN = ['nieuw', 'in behandeling', 'klaar', 'afgewezen'];
  let feedback = [], filter = 'alle';

  async function api(pad, opties) {
    const A = window.BosApp, s = A.sessie();
    if (!s) throw new Error('Je bent niet ingelogd.');
    const r = await fetch(A.url + pad, Object.assign({}, opties, { headers: A.koppen(s.token, (opties && opties.headers) || {}) }));
    if (r.status === 401 || r.status === 403 && /jwt|expired/i.test(await r.clone().text())) { A.uitloggen(); throw new Error('Je sessie is verlopen. Log opnieuw in.'); }
    return r;
  }

  function bouw() {
    const e = maak('div', { id: 'editor' });
    e.innerHTML = `<header id="ed-kop"><b>✏️ Editor</b>
        <nav id="ed-tabs"><button data-ed="teksten" class="actief">Teksten</button><button data-ed="feedback">Feedback <span id="ed-aantal"></span></button></nav>
        <button class="rond" id="ed-sluit" aria-label="Terug naar de kaart">✕</button></header>
      <main><section id="ed-teksten"></section><section id="ed-feedback" hidden></section></main>`;
    document.body.appendChild(e);
    $('ed-sluit').addEventListener('click', sluit);
    e.querySelectorAll('#ed-tabs button').forEach(b => b.addEventListener('click', () => toon(b.dataset.ed)));
    bouwTeksten();
  }
  function toon(naam) {
    document.querySelectorAll('#ed-tabs button').forEach(b => b.classList.toggle('actief', b.dataset.ed === naam));
    $('ed-teksten').hidden = naam !== 'teksten'; $('ed-feedback').hidden = naam !== 'feedback';
    if (naam === 'feedback') laadFeedback();
  }
  function open() { if (!$('editor')) bouw(); $('editor').classList.add('open'); document.body.style.overflow = 'hidden'; laadFeedback(true); }
  function sluit() { $('editor').classList.remove('open'); document.body.style.overflow = ''; }

  /* ---------- teksten ---------- */
  function bouwTeksten() {
    const T = window.BosTeksten, doel = $('ed-teksten'); doel.textContent = '';
    doel.appendChild(maak('p', { className: 'ed-uitleg' }, 'Pas hier de teksten aan die bezoekers zien. Na “Opslaan” zie je de nieuwe tekst meteen op de kaart. “Standaard” zet de oorspronkelijke tekst terug.'));
    const groepen = [...new Set(T.items.map(i => i.groep))];
    for (const g of groepen) {
      const sec = maak('details', { className: 'ed-groep' }); sec.open = g.startsWith('Startscherm');
      sec.appendChild(maak('summary', {}, g));
      for (const it of T.items.filter(i => i.groep === g)) {
        const rij = maak('div', { className: 'veld' });
        rij.appendChild(maak('span', {}, it.label));
        const inv = it.kort ? maak('input', { type: 'text', maxLength: 200 }) : maak('textarea', { maxLength: 2000 });
        inv.value = T.get(it.key);
        const knoppen = maak('div', { className: 'rij-knoppen' }), opsl = maak('button', { className: 'groot-knop hoofd', type: 'button' }, 'Opslaan'), std = maak('button', { className: 'groot-knop', type: 'button' }, 'Standaard');
        const msg = maak('div', { className: 'melding' }), badge = maak('span', { className: 'ed-badge' }, 'aangepast');
        const ververs = () => { badge.hidden = T.waarden[it.key] == null; };
        ververs(); rij.firstChild.appendChild(badge);
        opsl.addEventListener('click', async () => {
          const w = inv.value.trim(); if (!w) { msg.className = 'melding fout'; msg.textContent = 'Een lege tekst kan niet. Gebruik “Standaard” om terug te gaan.'; return; }
          opsl.disabled = true; msg.className = 'melding'; msg.textContent = 'Opslaan…';
          try {
            const r = await api('/rest/v1/teksten?on_conflict=sleutel', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify([{ sleutel: it.key, waarde: w, door: window.BosApp.sessie().naam, bijgewerkt: new Date().toISOString() }]) });
            if (!r.ok) throw new Error('Opslaan lukte niet. Controleer of setup-teksten.sql is uitgevoerd.');
            T.zet(it.key, w); ververs(); msg.textContent = 'Opgeslagen ✔';
          } catch (e) { msg.className = 'melding fout'; msg.textContent = e.message; }
          opsl.disabled = false;
        });
        std.addEventListener('click', async () => {
          std.disabled = true; msg.className = 'melding'; msg.textContent = 'Terugzetten…';
          try {
            const r = await api('/rest/v1/teksten?sleutel=eq.' + encodeURIComponent(it.key), { method: 'DELETE' });
            if (!r.ok) throw new Error('Terugzetten lukte niet.');
            T.zet(it.key, null); inv.value = T.get(it.key); ververs(); msg.textContent = 'Standaardtekst terug ✔';
          } catch (e) { msg.className = 'melding fout'; msg.textContent = e.message; }
          std.disabled = false;
        });
        knoppen.append(opsl, std); rij.append(inv, knoppen, msg); sec.appendChild(rij);
      }
      doel.appendChild(sec);
    }
  }

  /* ---------- feedback-backlog ---------- */
  async function laadFeedback(stil) {
    const doel = $('ed-feedback');
    if (!stil) doel.textContent = 'Laden…';
    try {
      const r = await api('/rest/v1/feedback?select=*&order=aangemaakt.desc&limit=200');
      if (!r.ok) throw new Error('Feedback ophalen lukte niet. Controleer of setup.sql is uitgevoerd en of je als editor bent toegevoegd.');
      feedback = await r.json(); tekenFeedback();
    } catch (e) { doel.textContent = e.message; }
  }
  function tekenFeedback() {
    const doel = $('ed-feedback'); doel.textContent = '';
    const nieuw = feedback.filter(f => f.status === 'nieuw').length; $('ed-aantal').textContent = nieuw ? '(' + nieuw + ' nieuw)' : '';
    const chips = maak('div', { className: 'ed-chips' });
    for (const f of ['alle', ...STATUSSEN]) {
      const n = f === 'alle' ? feedback.length : feedback.filter(x => x.status === f).length;
      const b = maak('button', { type: 'button', className: f === filter ? 'actief' : '' }, f + ' (' + n + ')');
      b.addEventListener('click', () => { filter = f; tekenFeedback(); }); chips.appendChild(b);
    }
    doel.appendChild(chips);
    const lijst = feedback.filter(f => filter === 'alle' || f.status === filter);
    if (!lijst.length) doel.appendChild(maak('p', { className: 'ed-uitleg' }, 'Geen feedback in deze lijst.'));
    for (const f of lijst) {
      const k = maak('article', { className: 'ed-fb' });
      k.appendChild(maak('h4', {}, f.titel));
      k.appendChild(maak('div', { className: 'meta' }, f.naam + ' · ' + new Date(f.aangemaakt).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }) + ' · ' + ((f.omgeving && f.omgeving.rol) || 'gast')));
      k.appendChild(maak('p', {}, f.context));
      const a = f.aangewezen;
      if (a) {
        const t = maak('div', { className: 'ed-aang' }, '📍 ' + (a.element && a.element.tekst ? '“' + a.element.tekst + '” ' : '') + (a.element ? '(' + a.element.pad + ')' : '') + (a.lon ? ' · ' + a.lat + ', ' + a.lon : ''));
        k.appendChild(t);
        if (a.lon && a.lat) { const b = maak('button', { type: 'button', className: 'groot-knop' }, '🗺️ Toon op de kaart'); b.addEventListener('click', () => { sluit(); const m = (typeof map !== 'undefined') ? map : null; if (m && m.flyTo) m.flyTo({ center: [a.lon, a.lat], zoom: Math.max(17, (f.omgeving && f.omgeving.zoom) || 17), duration: 2000 }); }); k.appendChild(b); }
      }
      const o = f.omgeving; if (o) k.appendChild(maak('div', { className: 'meta' }, ['zoom ' + o.zoom, o.niveau, o.donker ? 'donker' : 'licht', o.scherm].filter(Boolean).join(' · ')));
      if (f.bijlage_pad) {
        const b = maak('button', { type: 'button', className: 'groot-knop' }, '📎 Bijlage openen');
        b.addEventListener('click', async () => {
          try {
            const r = await api('/storage/v1/object/sign/feedback-bijlagen/' + f.bijlage_pad.split('/').map(encodeURIComponent).join('/'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 600 }) });
            const d = await r.json(); if (!r.ok || !d.signedURL) throw new Error();
            window.open(window.BosApp.url + '/storage/v1' + d.signedURL, '_blank', 'noopener');
          } catch (e) { b.textContent = 'Bijlage openen mislukt'; }
        });
        k.appendChild(b);
      }
      const sel = maak('select', { className: 'ed-status', 'aria-label': 'Status' });
      for (const s of STATUSSEN) { const op = maak('option', { value: s }, s); if (s === f.status) op.selected = true; sel.appendChild(op); }
      sel.addEventListener('change', async () => {
        const oud = f.status; f.status = sel.value;
        try { const r = await api('/rest/v1/feedback?id=eq.' + encodeURIComponent(f.id), { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ status: sel.value }) }); if (!r.ok) throw new Error(); tekenFeedback(); }
        catch (e) { f.status = oud; sel.value = oud; }
      });
      k.appendChild(sel); doel.appendChild(k);
    }
  }
  window.BosEditor = { open, sluit };
})();
