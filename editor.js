/* Editor-pagina: teksten aanpassen en de feedback-backlog beheren. Alleen bereikbaar na inloggen als editor. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const maak = (tag, attrs, tekst) => { const e = document.createElement(tag); Object.assign(e, attrs || {}); if (tekst != null) e.textContent = tekst; return e; };
  const MAPPEN = [{ status: 'nieuw', icoon: '📥', naam: 'Inbox' }, { status: 'doorgezonden', icoon: '📤', naam: 'Doorgezonden' }, { status: 'gearchiveerd', icoon: '🗄️', naam: 'Archief' }, { status: 'weggegooid', icoon: '🗑️', naam: 'Prullenbak' }];
  let feedback = [], map_ = 'nieuw';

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

  /* ---------- feedback-backlog (mappen) ---------- */
  async function laadFeedback(stil) {
    const doel = $('ed-feedback');
    if (!stil) doel.textContent = 'Laden…';
    try {
      const r = await api('/rest/v1/feedback?select=*&order=aangemaakt.desc&limit=500');
      if (!r.ok) throw new Error('Feedback ophalen lukte niet. Controleer of setup.sql en migratie-mappen.sql zijn uitgevoerd en of je als editor bent toegevoegd.');
      feedback = await r.json(); tekenFeedback();
    } catch (e) { doel.textContent = e.message; }
  }
  async function zetStatus(f, status) {
    const oud = { status: f.status, doorgezonden_op: f.doorgezonden_op };
    const wijziging = { status }; if (status === 'doorgezonden') wijziging.doorgezonden_op = new Date().toISOString();
    try {
      const r = await api('/rest/v1/feedback?id=eq.' + encodeURIComponent(f.id), { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(wijziging) });
      if (!r.ok) throw new Error();
      Object.assign(f, wijziging); tekenFeedback();
    } catch (e) { Object.assign(f, oud); alert('Verplaatsen lukte niet. Is migratie-mappen.sql uitgevoerd?'); }
  }
  async function verwijder(f) {
    if (!confirm('“' + f.titel + '” definitief verwijderen? Dit kan niet ongedaan worden gemaakt.')) return;
    try { const r = await api('/rest/v1/feedback?id=eq.' + encodeURIComponent(f.id), { method: 'DELETE' }); if (!r.ok) throw new Error(); feedback = feedback.filter(x => x.id !== f.id); tekenFeedback(); }
    catch (e) { alert('Verwijderen lukte niet.'); }
  }
  function voorClaude(lijst) {
    const d = x => new Date(x).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' });
    return '# Doorgezonden feedback Amsterdamse Bos (' + lijst.length + ')\n\n' + lijst.map((f, i) => {
      const a = f.aangewezen, o = f.omgeving, r = ['## ' + (i + 1) + '. ' + f.titel, 'Van: ' + f.naam + ' · ' + d(f.aangemaakt) + (o && o.rol ? ' · ' + o.rol : ''), '', f.context];
      if (a) r.push('', 'Aangewezen: ' + (a.element ? (a.element.tekst ? '“' + a.element.tekst + '” ' : '') + '(' + a.element.pad + ')' : '') + (a.lon ? ' · plek ' + a.lat + ', ' + a.lon : ''));
      if (o) r.push('Omgeving: ' + ['zoom ' + o.zoom, o.niveau, o.donker ? 'donker' : 'licht', o.scherm, o.browser].filter(Boolean).join(' · '));
      if (f.bijlage_pad) r.push('Bijlage: ja (open die in de editor)');
      return r.join('\n');
    }).join('\n\n---\n\n');
  }
  async function kopieer(tekst, knop) {
    try { await navigator.clipboard.writeText(tekst); }
    catch (e) { const t = maak('textarea', { value: tekst }); t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    const oud = knop.textContent; knop.textContent = 'Gekopieerd ✔ plak het in het gesprek met Claude'; setTimeout(() => { knop.textContent = oud; }, 3500);
  }
  function tekenFeedback() {
    const doel = $('ed-feedback'); doel.textContent = '';
    const aantal = m => feedback.filter(x => x.status === m.status).length;
    const nieuw = feedback.filter(f => f.status === 'nieuw').length; $('ed-aantal').textContent = nieuw ? '(' + nieuw + ' nieuw)' : '';
    const chips = maak('div', { className: 'ed-chips' });
    for (const m of MAPPEN) {
      const b = maak('button', { type: 'button', className: m.status === map_ ? 'actief' : '' }, m.icoon + ' ' + m.naam + ' (' + aantal(m) + ')');
      b.addEventListener('click', () => { map_ = m.status; tekenFeedback(); }); chips.appendChild(b);
    }
    doel.appendChild(chips);
    const lijst = feedback.filter(f => f.status === map_);
    if (map_ === 'doorgezonden' && lijst.length) {
      const kb = maak('button', { type: 'button', className: 'groot-knop hoofd' }, '📋 Kopieer alle doorgezonden punten voor Claude');
      kb.addEventListener('click', () => kopieer(voorClaude(lijst), kb)); doel.appendChild(kb);
    }
    if (!lijst.length) doel.appendChild(maak('p', { className: 'ed-uitleg' }, 'Deze map is leeg.'));
    for (const f of lijst) {
      const k = maak('article', { className: 'ed-fb' });
      k.appendChild(maak('h4', {}, f.titel));
      k.appendChild(maak('div', { className: 'meta' }, f.naam + ' · ' + new Date(f.aangemaakt).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }) + ' · ' + ((f.omgeving && f.omgeving.rol) || 'gast')));
      k.appendChild(maak('p', {}, f.context));
      const a = f.aangewezen;
      if (a) {
        k.appendChild(maak('div', { className: 'ed-aang' }, '📍 ' + (a.element && a.element.tekst ? '“' + a.element.tekst + '” ' : '') + (a.element ? '(' + a.element.pad + ')' : '') + (a.lon ? ' · ' + a.lat + ', ' + a.lon : '')));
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
      const acties = maak('div', { className: 'ed-acties' });
      const knop = (tekst, fn, cls) => { const b = maak('button', { type: 'button', className: 'groot-knop ' + (cls || '') }, tekst); b.addEventListener('click', fn); acties.appendChild(b); };
      if (f.status !== 'doorgezonden') knop('📤 Doorzenden', () => zetStatus(f, 'doorgezonden'), 'hoofd');
      if (f.status !== 'gearchiveerd') knop('🗄️ Archiveren', () => zetStatus(f, 'gearchiveerd'));
      if (f.status !== 'weggegooid') knop('🗑️ Weggooien', () => zetStatus(f, 'weggegooid'));
      if (f.status !== 'nieuw') knop('↩️ Terug naar inbox', () => zetStatus(f, 'nieuw'));
      if (f.status === 'weggegooid') knop('❌ Definitief verwijderen', () => verwijder(f));
      k.appendChild(acties); doel.appendChild(k);
    }
  }
  window.BosEditor = { open, sluit };
})();
