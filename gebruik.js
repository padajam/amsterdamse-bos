/* Anoniem gebruik meten: welke onderdelen worden aangeklikt. Geen namen, geen IP-adressen, geen cookies.
   Elk bezoek krijgt een willekeurig nummer (alleen bewaard zolang het tabblad openstaat). */
(function () {
  'use strict';
  const CFG = window.BOS_CONFIG || {}, URL_ = (CFG.supabaseUrl || '').replace(/\/$/, ''), KEY = CFG.supabaseKey || '';
  if (!URL_ || !KEY || navigator.doNotTrack === '1') { window.BosApp && (BosApp.log = function () {}); return; }
  const M = () => { try { return typeof map !== 'undefined' && map && typeof map.getZoom === 'function' ? map : null; } catch (e) { return null; } };
  let sid; try { sid = sessionStorage.getItem('bos-sid'); } catch (e) {}
  const nieuw = !sid;
  if (!sid) { sid = Math.random().toString(36).slice(2, 12) + Date.now().toString(36); try { sessionStorage.setItem('bos-sid', sid); } catch (e) {} }
  const apparaat = innerWidth < 600 ? 'mobiel' : innerWidth < 1024 ? 'tablet' : 'desktop';
  const rol = () => { const s = window.BosApp && BosApp.sessie && BosApp.sessie(); return s && s.editor ? 'editor' : 'gast'; };
  let rij = [], maxZoom = 0, verzondenZoom = 0;

  function log(gebeurtenis, detail) {
    rij.push({ sessie: sid, rol: rol(), gebeurtenis: String(gebeurtenis).slice(0, 40), detail: detail == null ? null : String(detail).slice(0, 80), apparaat, donker: document.body.classList.contains('donker') });
    if (rij.length >= 20) flush();
  }
  async function flush() {
    if (!rij.length) return;
    const stuur = rij.splice(0, rij.length);
    try {
      const r = await fetch(URL_ + '/rest/v1/gebruik', { method: 'POST', keepalive: true, headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(stuur) });
      if (!r.ok) throw new Error();
    } catch (e) { rij = stuur.concat(rij).slice(-100); }
  }

  const KLIK = [
    ['[data-tab]', e => ['tab', e.dataset.tab]],
    ['button[data-niveau]', e => ['niveau', e.dataset.niveau]],
    ['#wandel', () => ['plek', 'wandelen']], ['#boswinkel-knop', () => ['plek', 'boswinkel']], ['#bloesem-knop', () => ['plek', 'bloesempark']], ['#schinkel', () => ['plek', 'schinkelbos']],
    ['#leven-knop', () => ['ontdek', 'klein leven']], ['button[data-icoon]', e => ['bosicoon', e.dataset.icoon]],
    ['#sez-knoppen button', e => ['seizoen', (e.textContent || '').trim().replace(/^\S+\s/, '')]],
    ['#stand-kaart', () => ['modus', 'kaart']], ['#stand-kijken', () => ['modus', 'rondkijken']],
    ['#fb-knop', () => ['feedback_open', null]], ['#start-gast', () => ['start', 'gast']], ['#start-editor', () => ['start', 'editor-login']]
  ];
  document.addEventListener('click', ev => {
    const t = ev.target; if (!t.closest || t.closest('#editor')) return;
    if (t.closest('.thema-knop')) { setTimeout(() => log('thema', document.body.classList.contains('donker') ? 'donker' : 'licht'), 0); return; }
    for (const [sel, f] of KLIK) { const el = t.closest(sel); if (el) { const [g, d] = f(el); log(g, d); return; } }
  }, true);

  function bij(naam, fn) { const o = window[naam]; if (typeof o === 'function') window[naam] = function () { try { fn.apply(null, arguments); } catch (e) {} return o.apply(this, arguments); }; }
  bij('openMicroscoop', x => log('microscoop', typeof x === 'string' ? x : 'open'));
  const m = M(); if (m) m.on('zoom', () => { maxZoom = Math.max(maxZoom, m.getZoom()); });

  window.BosApp = window.BosApp || {}; BosApp.log = log;
  if (nieuw) log('sessie_start', rol());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { if (maxZoom && Math.floor(maxZoom) !== verzondenZoom) { verzondenZoom = Math.floor(maxZoom); log('zoom_max', 'z' + verzondenZoom); } flush(); } });
  addEventListener('pagehide', flush);
  setInterval(flush, 15000);
})();
