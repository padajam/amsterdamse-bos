/* Editor-pagina met menu links: rapportage, teksten en feedback-backlog. Alleen bereikbaar na inloggen als editor. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const maak = (tag, attrs, tekst) => { const e = document.createElement(tag); Object.assign(e, attrs || {}); if (tekst != null) e.textContent = tekst; return e; };
  const MAPPEN = [{ status: 'nieuw', icoon: '📥', naam: 'Inbox' }, { status: 'doorgezonden', icoon: '📤', naam: 'Doorgezonden' }, { status: 'gearchiveerd', icoon: '🗄️', naam: 'Archief' }, { status: 'weggegooid', icoon: '🗑️', naam: 'Prullenbak' }];
  let feedback = [], map_ = 'nieuw', weergave = null, feedbackFout = null, rapportDagen = 7, rapportEditors = false;

  async function api(pad, opties) {
    const A = window.BosApp, s = A.sessie();
    if (!s) throw new Error('Je bent niet ingelogd.');
    const r = await fetch(A.url + pad, Object.assign({}, opties, { headers: A.koppen(s.token, (opties && opties.headers) || {}) }));
    if (r.status === 401 || r.status === 403 && /jwt|expired/i.test(await r.clone().text())) { A.uitloggen(); throw new Error('Je sessie is verlopen. Log opnieuw in.'); }
    return r;
  }

  /* ---------- menu ---------- */
  const kort = g => g.replace(/^(Bosicoon|Plek): /, '').replace(/ \(kaartlabel\)$/, '');
  function menuOpbouw() {
    const T = window.BosTeksten, groepen = [...new Set(T.items.map(i => i.groep))];
    const sub = (titel, pref) => ({ titel, items: groepen.filter(g => g.startsWith(pref)).map(g => ({ id: 'tx:' + g, label: kort(g) })) });
    return [
      { kop: null, items: [{ id: 'rapport', icoon: '📊', label: 'Rapportage' }] },
      { kop: '✏️ Teksten', items: [{ id: 'tx:Startscherm', label: '🏁 Startscherm' }, ...sub('', 'Bosicoon').items.map(i => Object.assign(i, { label: '🦊 ' + i.label })), ...sub('', 'Plek').items.map(i => Object.assign(i, { label: '📍 ' + i.label }))] },
      { kop: '💬 Feedback', items: MAPPEN.map(m => ({ id: 'fb:' + m.status, icoon: m.icoon, label: m.naam, teller: true })) },
      { kop: null, items: [{ id: 'kaart', icoon: '🗺️', label: 'Terug naar de kaart' }, { id: 'uit', icoon: '🚪', label: 'Uitloggen' }] }
    ];
  }
  function bouw() {
    const e = maak('div', { id: 'editor' });
    e.innerHTML = '<header id="ed-kop"><button class="rond" id="ed-hamb" aria-label="Menu">☰</button><b>✏️ Editor</b><span id="ed-titel"></span><button class="rond" id="ed-sluit" aria-label="Terug naar de kaart">✕</button></header><div id="ed-lichaam"><nav id="ed-menu" aria-label="Editor-menu"></nav><div id="ed-sluier"></div><main id="ed-inhoud"></main></div>';
    document.body.appendChild(e);
    const nav = $('ed-menu');
    for (const sec of menuOpbouw()) {
      const blok = maak('div', { className: 'ed-sec' });
      if (sec.kop) blok.appendChild(maak('div', { className: 'ed-seckop' }, sec.kop));
      for (const it of sec.items) {
        const b = maak('button', { type: 'button', className: 'ed-item' }); b.dataset.id = it.id;
        if (it.icoon) b.appendChild(maak('span', { className: 'ed-ico' }, it.icoon));
        b.appendChild(maak('span', { className: 'ed-lbl' }, it.label));
        if (it.teller) b.appendChild(maak('span', { className: 'ed-teller' }));
        b.addEventListener('click', () => kies(it.id)); blok.appendChild(b);
      }
      nav.appendChild(blok);
    }
    $('ed-sluit').addEventListener('click', sluit);
    $('ed-hamb').addEventListener('click', () => e.classList.toggle('menu-open'));
    $('ed-sluier').addEventListener('click', () => e.classList.remove('menu-open'));
  }
  function werkMenuBij() {
    if (!$('editor')) return;
    for (const m of MAPPEN) { const b = document.querySelector('#ed-menu [data-id="fb:' + m.status + '"] .ed-teller'); if (b) { const n = feedback.filter(f => f.status === m.status).length; b.textContent = n || ''; b.classList.toggle('nieuw', m.status === 'nieuw' && n > 0); } }
  }
  function kies(id) {
    if (id === 'kaart') return sluit();
    if (id === 'uit') { sluit(); return window.BosApp.uitloggen(); }
    weergave = id; $('editor').classList.remove('menu-open');
    document.querySelectorAll('#ed-menu .ed-item').forEach(b => b.classList.toggle('actief', b.dataset.id === id));
    const it = document.querySelector('#ed-menu [data-id="' + id + '"] .ed-lbl'); $('ed-titel').textContent = it ? it.textContent : '';
    $('ed-inhoud').scrollTop = 0;
    if (id === 'rapport') tekenRapport();
    else if (id.startsWith('tx:')) tekenTeksten(id.slice(3));
    else if (id.startsWith('fb:')) { feedbackFout ? ($('ed-inhoud').textContent = feedbackFout) : tekenFeedback(); }
  }
  function open() { if (!$('editor')) bouw(); $('editor').classList.add('open'); document.body.style.overflow = 'hidden'; feedbackFout = null; laadFeedback(true); kies(weergave || 'rapport'); }
  function sluit() { $('editor').classList.remove('open'); document.body.style.overflow = ''; }

  /* ---------- teksten ---------- */
  function tekenTeksten(groep) {
    const T = window.BosTeksten, doel = $('ed-inhoud'); doel.textContent = '';
    doel.appendChild(maak('h2', {}, kort(groep)));
    doel.appendChild(maak('p', { className: 'ed-uitleg' }, 'Pas de tekst aan en klik op “Opslaan”: bezoekers zien de nieuwe tekst meteen. “Standaard” zet de oorspronkelijke tekst terug.'));
    for (const it of T.items.filter(i => i.groep === groep)) {
      const kaart = maak('div', { className: 'ed-groep' }), rij = maak('div', { className: 'veld' });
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
      knoppen.append(opsl, std); rij.append(inv, knoppen, msg); kaart.appendChild(rij); doel.appendChild(kaart);
    }
  }

  /* ---------- rapportage ---------- */
  const NAMEN = {
    tab: ['Menu-tabs', d => ({ niveau: '🧭 Zoomen', plekken: '📍 Plekken', ontdek: '🦊 Ontdek', tijd: '🗓️ Seizoen' }[d] || d)],
    niveau: ['Zoomniveau gekozen', d => ({ landschap: '🏞️ Landschap', bos: '🌲 Het Bos', bomen: '🌳 Bomen', detail: '🔍 Eén boom', micro: '🔬 Microscoop' }[d] || d)],
    plek: ['Plekken bezocht', d => ({ wandelen: '🥾 Wandelen in het Bos', boswinkel: '🏠 De Boswinkel', bloesempark: '🌸 Bloesempark', schinkelbos: '🐂 Schinkelbos' }[d] || d)],
    bosicoon: ['Bosiconen opgezocht', d => ({ vos: '🦊 Vos', hooglander: '🐂 Schotse hooglander', ringslang: '🐍 Ringslang', dagpauwoog: '🦋 Dagpauwoog' }[d] || d)],
    ontdek: ['Ontdekken', d => '🔬 ' + d],
    microscoop: ['Microscoop geopend', d => d === 'open' ? 'zonder keuze' : d],
    seizoen: ['Seizoen gekozen', d => d],
    modus: ['Weergave', d => d === 'kaart' ? '🗺️ Kaart' : '👀 Rondkijken'],
    thema: ['Thema', d => d === 'donker' ? '🌙 Donker' : '☀️ Licht'],
    start: ['Startscherm', d => ({ gast: 'Verder als gast', 'editor-login': 'Inloggen als editor' }[d] || d)],
    boom_klik: ['Bomen aangetikt', () => 'boom'],
    feedback_open: ['Feedbackknop gebruikt', () => 'geopend'],
    feedback_verstuurd: ['Feedback verstuurd', () => 'verstuurd'],
    zoom_max: ['Dichtstbij ingezoomd', d => 'zoomniveau ' + String(d).replace('z', '')]
  };
  const fmtDuur = s => s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s';
  const kpi = (waarde, label, sub) => { const k = maak('div', { className: 'kpi' }); k.append(maak('b', {}, waarde), maak('span', {}, label)); if (sub) k.appendChild(maak('small', {}, sub)); return k; };
  function balken(lijst, max) {
    const w = maak('div', { className: 'balken' }); max = max || Math.max(1, ...lijst.map(x => x.n));
    for (const x of lijst) { const r = maak('div', { className: 'balk' }); r.append(maak('span', { className: 'bl' }, x.label), maak('span', { className: 'bb' })); r.lastChild.appendChild(Object.assign(maak('i'), { style: 'width:' + Math.max(2, x.n / max * 100) + '%' })); r.appendChild(maak('span', { className: 'bn' }, String(x.n))); w.appendChild(r); }
    return w;
  }
  async function tekenRapport() {
    const doel = $('ed-inhoud'); doel.textContent = '';
    doel.appendChild(maak('h2', {}, '📊 Rapportage'));
    const keuze = maak('div', { className: 'ed-chips' });
    for (const [d, t] of [[1, 'Vandaag'], [7, '7 dagen'], [30, '30 dagen'], [90, '90 dagen']]) { const b = maak('button', { type: 'button', className: d === rapportDagen ? 'actief' : '' }, t); b.addEventListener('click', () => { rapportDagen = d; tekenRapport(); }); keuze.appendChild(b); }
    const lab = maak('label', { className: 'ed-vink' }), cb = maak('input', { type: 'checkbox', checked: rapportEditors }); cb.addEventListener('change', () => { rapportEditors = cb.checked; tekenRapport(); });
    lab.append(cb, ' Editors meetellen'); doel.append(keuze, lab);
    const inh = maak('div', {}, 'Laden…'); doel.appendChild(inh);
    try {
      const r = await api('/rest/v1/rpc/rapport', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dagen: rapportDagen, ook_editors: rapportEditors }) });
      if (!r.ok) throw new Error('Rapport ophalen lukte niet. Is supabase/setup-rapport.sql uitgevoerd?');
      const d = await r.json(); if (weergave !== 'rapport') return;
      inh.textContent = '';
      if (!d.sessies) { inh.appendChild(maak('p', { className: 'ed-uitleg' }, 'Nog geen gebruik in deze periode. Bezoeken verschijnen hier zodra mensen de app openen.')); return; }
      const ap = d.apparaat || {}, mob = ap.mobiel || 0;
      const kp = maak('div', { className: 'kpis' });
      kp.append(kpi(String(d.sessies), 'bezoeken'), kpi(fmtDuur(d.gem_duur_sec || 0), 'gemiddelde duur', 'bezoeken met meer dan 1 handeling'), kpi(Math.round(mob / d.sessies * 100) + '%', 'op mobiel'), kpi(Math.round((d.donker || 0) / d.sessies * 100) + '%', 'donkere modus'));
      inh.appendChild(kp);
      inh.appendChild(maak('h3', {}, 'Bezoeken per dag'));
      const dagen = (d.per_dag || []).map(x => ({ label: new Date(x.dag + 'T12:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }), n: x.n }));
      inh.appendChild(balken(dagen.slice(-31)));
      inh.appendChild(maak('h3', {}, 'Apparaten'));
      inh.appendChild(balken(Object.entries(ap).map(([k, n]) => ({ label: k, n })).sort((a, b) => b.n - a.n)));
      const per = {};
      for (const g of d.gebeurtenissen || []) (per[g.gebeurtenis] = per[g.gebeurtenis] || []).push(g);
      const volgorde = Object.keys(NAMEN).filter(k => per[k]).concat(Object.keys(per).filter(k => !NAMEN[k]));
      inh.appendChild(maak('h2', {}, 'Wat wordt aangeklikt?'));
      for (const k of volgorde) {
        const [titel, fmt] = NAMEN[k] || [k, x => x];
        const lijst = per[k].map(g => ({ label: fmt(g.detail == null ? '' : g.detail), n: g.n })).sort((a, b) => b.n - a.n).slice(0, 12);
        const sec = maak('div', { className: 'ed-groep' }); sec.appendChild(maak('h3', {}, titel)); sec.appendChild(balken(lijst)); inh.appendChild(sec);
      }
      inh.appendChild(maak('p', { className: 'ed-uitleg' }, 'Alles is anoniem: er worden geen namen, IP-adressen of cookies bewaard. Een “bezoek” is één geopend tabblad.'));
    } catch (e) { inh.textContent = e.message; }
  }

  async function laadFeedback(stil) {
    if (!stil && weergave && weergave.startsWith('fb:')) $('ed-inhoud').textContent = 'Laden…';
    try {
      const r = await api('/rest/v1/feedback?select=*&order=aangemaakt.desc&limit=500');
      if (!r.ok) throw new Error('Feedback ophalen lukte niet. Controleer of setup.sql en migratie-mappen.sql zijn uitgevoerd en of je als editor bent toegevoegd.');
      feedback = await r.json(); werkMenuBij(); if (weergave && weergave.startsWith('fb:')) tekenFeedback();
    } catch (e) { feedbackFout = e.message; if (weergave && weergave.startsWith('fb:')) $('ed-inhoud').textContent = e.message; }
  }
  async function zetStatus(f, status) {
    const oud = { status: f.status, doorgezonden_op: f.doorgezonden_op };
    const wijziging = { status }; if (status === 'doorgezonden') wijziging.doorgezonden_op = new Date().toISOString();
    try {
      const r = await api('/rest/v1/feedback?id=eq.' + encodeURIComponent(f.id), { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(wijziging) });
      if (!r.ok) { let m = ''; try { const j = await r.json(); m = j.message || ''; } catch (x) {} throw new Error(m); }
      Object.assign(f, wijziging); werkMenuBij(); tekenFeedback();
    } catch (e) { Object.assign(f, oud); alert('Verplaatsen lukte niet. Voer supabase/migratie-mappen.sql uit in Supabase (SQL Editor).' + (e.message ? '\n\nMelding van Supabase: ' + e.message : '')); }
  }
  async function verwijder(f) {
    if (!confirm('“' + f.titel + '” definitief verwijderen? Dit kan niet ongedaan worden gemaakt.')) return;
    try { const r = await api('/rest/v1/feedback?id=eq.' + encodeURIComponent(f.id), { method: 'DELETE' }); if (!r.ok) throw new Error(); feedback = feedback.filter(x => x.id !== f.id); werkMenuBij(); tekenFeedback(); }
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
    const doel = $('ed-inhoud'); doel.textContent = '';
    map_ = weergave.slice(3); const mp = MAPPEN.find(m => m.status === map_);
    doel.appendChild(maak('h2', {}, mp.icoon + ' ' + mp.naam));
    werkMenuBij();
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
