#!/usr/bin/env python3
"""Zet een opgeslagen waarneming.nl-pagina (Waarnemingen of Waargenomen soorten van een locatie) om naar soorten-data.js.
Gebruik: python3 tools/importeer-waarneming.py <opgeslagen-pagina.html>   (voegt toe aan wat er al in soorten-data.js staat)
Er worden geen namen van waarnemers bewaard."""
import re, json, html, sys, os, datetime
pad = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'soorten-data.js')
bestaand = {}
if os.path.exists(pad):
    t = open(pad, encoding='utf-8').read(); m = re.search(r'=\s*(\{.*\});?\s*$', t, re.S)
    if m: bestaand = {s['id']: s for s in json.loads(m.group(1)).get('soorten', [])}
for bestand in sys.argv[1:]:
    s = open(bestand, encoding='utf-8').read()
    for r in re.findall(r'<tr class="(?:even|odd)">(.*?)</tr>', s, re.S):
        sp = re.search(r'species/(\d+)/(?:observations/)?".*?species-common-name">(.*?)</span>(?: - <i class="species-scientific-name">(.*?)</i>)?', r, re.S)
        if not sp: continue
        d = re.search(r'observation/\d+/">(\d{4}-\d\d-\d\d)', r); loc = re.search(r'locations/\d+/">\s*(.*?)</a>', r)
        e = bestaand.setdefault(sp.group(1), dict(id=sp.group(1), naam=html.unescape(sp.group(2)).strip(), latijn=html.unescape(sp.group(3) or '').strip(), aantal=0, laatst='', plekken=[]))
        e['aantal'] += 1
        if d and d.group(1) > e['laatst']: e['laatst'] = d.group(1)
        if loc:
            p = html.unescape(loc.group(1)).strip()
            if p and p not in e['plekken']: e['plekken'].append(p)
lijst = sorted(bestaand.values(), key=lambda x: (-x['aantal'], x['naam']))
data = dict(bron='waarneming.nl (Observation.org), locatie Amsterdamse Bos', gemaakt=datetime.date.today().isoformat(), soorten=lijst)
open(pad, 'w', encoding='utf-8').write('window.SOORTEN_WAARNEMING = ' + json.dumps(data, ensure_ascii=False, indent=1) + ';\n')
print(len(lijst), 'soorten opgeslagen')
