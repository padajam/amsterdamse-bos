/* Alle teksten die een editor mag aanpassen, met hun standaardwaarde. Aanpassingen komen uit Supabase (tabel "teksten"). */
(function () {
  'use strict';
  const CFG = window.BOS_CONFIG || {}, URL_ = (CFG.supabaseUrl || '').replace(/\/$/, ''), KEY = CFG.supabaseKey || '';
  const items = [
    { key: 'start.titel', groep: 'Startscherm', label: 'Titel', standaard: 'Amsterdamse Bos', kort: true },
    { key: 'start.tekst', groep: 'Startscherm', label: 'Ondertitel', standaard: 'Ontdek het Bos in 3D, van het hele landschap tot onder de microscoop.' },
    { key: 'icoon.vos.naam', groep: 'Bosicoon: Vos', label: 'Naam', standaard: 'Vos', kort: true },
    { key: 'icoon.vos.meta', groep: 'Bosicoon: Vos', label: 'Korte kenmerken', standaard: 'Rode vos · ± 1,1 m inclusief staart', kort: true },
    { key: 'icoon.vos.tekst', groep: 'Bosicoon: Vos', label: 'Uitleg', standaard: 'De vos is familie van de hond. Je herkent hem aan zijn roodbruine vacht, witte buik en pluimstaart met een wit puntje. In het Bos hoor je hem vaker dan je hem ziet: hij sluipt vooral in de schemering rond.' },
    { key: 'icoon.hooglander.naam', groep: 'Bosicoon: Schotse hooglander', label: 'Naam', standaard: 'Schotse hooglander', kort: true },
    { key: 'icoon.hooglander.meta', groep: 'Bosicoon: Schotse hooglander', label: 'Korte kenmerken', standaard: 'Schouderhoogte ± 1,1 m · lengte ± 2 m', kort: true },
    { key: 'icoon.hooglander.tekst', groep: 'Bosicoon: Schotse hooglander', label: 'Uitleg', standaard: 'Deze harige runderen grazen in het zuidelijke deel van het Bos en het Schinkelbos. Zo blijft het gras kort en maken hun hoeven kuiltjes waar insecten in wonen. Ze blijven het hele jaar buiten. Honden zijn in hun gebied niet toegestaan.' },
    { key: 'icoon.ringslang.naam', groep: 'Bosicoon: Ringslang', label: 'Naam', standaard: 'Ringslang', kort: true },
    { key: 'icoon.ringslang.meta', groep: 'Bosicoon: Ringslang', label: 'Korte kenmerken', standaard: '± 1 m lang · beschermd', kort: true },
    { key: 'icoon.ringslang.tekst', groep: 'Bosicoon: Ringslang', label: 'Uitleg', standaard: 'De ringslang is ongevaarlijk en een goede zwemmer. Hij is beschermd en staat op de Rode Lijst. Je ziet hem bij sloten en poelen, bijvoorbeeld bij de Oeverlanden van de Amstelveense Poel. In de ochtendzon warmt hij op langs de oever. Voor zijn eieren gebruikt hij broeihopen.' },
    { key: 'icoon.dagpauwoog.naam', groep: 'Bosicoon: Dagpauwoog', label: 'Naam', standaard: 'Dagpauwoog', kort: true },
    { key: 'icoon.dagpauwoog.meta', groep: 'Bosicoon: Dagpauwoog', label: 'Korte kenmerken', standaard: 'Spanwijdte ± 6 cm (op de kaart groter getekend)', kort: true },
    { key: 'icoon.dagpauwoog.tekst', groep: 'Bosicoon: Dagpauwoog', label: 'Uitleg', standaard: 'Een opvallende vlinder met vier oogvlekken op de vleugels. Je ziet hem op bloemen, distels en struiken, van het voorjaar tot in de herfst. Op de kaart fladderen er een paar rond de Boswinkel en het Bloesempark, alleen overdag en in het warme seizoen. (Algemene kennis; geen eigen pagina op amsterdamsebos.nl gevonden.)' },
    { key: 'plek.boswinkel.tekst', groep: 'Plek: De Boswinkel (kaartlabel)', label: 'Tekst in het kaartje', standaard: 'Het bezoekerscentrum bij de hoofdingang (Bosbaanweg 5). Een houten gebouw dat lijkt op een molshoop. Hier vind je kaarten, wandelroutes en tentoonstellingen. Kijk voor de openingstijden op' },
    { key: 'plek.bloesempark.tekst', groep: 'Plek: Bloesempark (kaartlabel)', label: 'Tekst in het kaartje', standaard: 'Zo’n 400 Japanse kersenbomen, in 2000 geschonken door de Japanese Women’s Club. Elke boom heeft een vrouwennaam. De bloei is half maart tot begin april: kies in 🗓️ Seizoen & tijd een datum in die tijd. Meer op' }
  ];
  const opgeslagen = (() => { try { return JSON.parse(localStorage.getItem('bos-teksten')) || {}; } catch (e) { return {}; } })();
  const T = { items, waarden: Object.assign({}, opgeslagen), luisteraars: [] };
  T.standaard = k => (items.find(i => i.key === k) || {}).standaard;
  T.get = k => (T.waarden[k] != null && T.waarden[k] !== '') ? T.waarden[k] : T.standaard(k);
  T.bijWijziging = fn => { T.luisteraars.push(fn); };
  T.zet = (k, v) => { if (v == null) delete T.waarden[k]; else T.waarden[k] = v; try { localStorage.setItem('bos-teksten', JSON.stringify(T.waarden)); } catch (e) {} T.luisteraars.forEach(f => { try { f(); } catch (e) {} }); };
  T.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  T.laad = async function () {
    if (!URL_ || !KEY) return;
    try {
      const r = await fetch(URL_ + '/rest/v1/teksten?select=sleutel,waarde', { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
      if (!r.ok) return;
      const rijen = await r.json(), nieuw = {};
      rijen.forEach(x => { if (items.some(i => i.key === x.sleutel)) nieuw[x.sleutel] = x.waarde; });
      T.waarden = nieuw; try { localStorage.setItem('bos-teksten', JSON.stringify(nieuw)); } catch (e) {}
      T.luisteraars.forEach(f => { try { f(); } catch (e) {} });
    } catch (e) { /* offline: standaardteksten of de laatst bewaarde teksten blijven staan */ }
  };
  window.BosTeksten = T;
  setTimeout(T.laad, 0);
})();
