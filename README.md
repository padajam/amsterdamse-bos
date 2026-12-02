# amsterdamse-bos

Interactieve 3D-kaart van het Amsterdamse Bos voor bezoekers, van landschap tot microscopisch niveau.

- **Landschap**: gloed die laat zien waar de bomen staan
- **Het bos**: elke boom als puntje
- **Bomen**: 3D-bomen met stam en kroon
- **Eén boom**: popup met soort, hoogte en verhaal (bijzondere bomen krijgen een ster)
- **Microscoop**: schuif van blad naar cellen en bladgroenkorrels

Open `index.html` door erop te dubbelklikken (internet is nodig voor de kaartlaag).
- **3D-wereld** (`wereld.js`, three.js): bomen met stam en bladerkroon met schaduw in al het bos binnen het Amsterdamse Bos, wandelpaden, bankjes, water met oever en zwemmende eendjes, live uit OpenStreetMap
- **Hoogteverschillen**: terrein uit open hoogtedata (Terrain Tiles) met een knop "Hoogte" voor de overdrijving (3×, 6×, 1×, uit); bomen, bankjes en eendjes staan op de juiste hoogte
- **Schinkelbos**: hoort bij het Amsterdamse Bos en telt mee voor bos, water, paden en waarnemingen
- **Rondkijken**: wissel tussen Kaart en Rondkijken; in Rondkijken draai en kantel je met slepen en zoom je met scrollen of knijpen. De knop "Wandel in het bos" zet je tussen de bomen.
- **Bos**: 3D-bomen overal waar OpenStreetMap bos kent, binnen de grens van het Amsterdamse Bos
- **Wie zagen we?**: waarnemingen van de afgelopen 30 dagen via de open API van iNaturalist, met filter per soortgroep

Boomdata: OpenStreetMap (ODbL), `bomen.export.geojson` (de zelfde data staat als `bomen-data.js` klaar zodat de pagina zonder webserver werkt). Ontbrekende hoogtes zijn geschat.

## Sneller, mooier en schoner (nieuw)
- De kaart onthoudt de bosgegevens in de browser: de tweede keer laden gaat veel sneller.
- Het bos wordt eerder getoond; de waarnemingen komen daarna.
- Buiten het Amsterdamse Bos en het Schinkelbos is alles afgedekt en staan geen bomen; alleen binnen 100 m van de grens blijven gebouwen staan.
- Speelser: struiken, bloemen, wandelaars, fietsers, een lucht en frissere kleuren.

## Lettertype, mobiel en Hooglanders
- Lettertype: Amsterdam Sans (map `fonts/`).
- Mobiel: de knoppen staan in een scrollbare balk onderaan; "Wie zagen we?" is een knop die een paneel opent, dus niets ligt meer over elkaar.
- Schotse hooglanders grazen in het Schinkelbos; eendjes zijn kleiner.
- "Soorten uit de omgeving": meest gemelde soorten van waarneming.nl (Observation.org) via GBIF, per vak van 5 × 5 km.

- Knop "🐂 Schinkelbos" vliegt direct naar het Schinkelbos (hoort bij het Amsterdamse Bos).

- Soorten uit waarneming.nl: `soorten-data.js` (aangemaakt met `tools/importeer-waarneming.py` uit een opgeslagen waarneming.nl-pagina).
- Hoogte: nauwkeurige AHN-hoogtekaart (Rijkswaterstaat) met grove kaart als reserve; paden per soort (fietspad/wandelpad/onverhard); bosgrond, waterlelies, grastufjes; diverse wandelaars en fietsers.

## Seizoenen, tijd van de dag, De Boswinkel en klein leven

- **🗓️ Seizoen & tijd** (`tijd.js`): kies een datum in de kalender of een seizoen. Bomen krijgen blad, herfstkleuren of worden kaal, het gras en water krijgen een seizoenskleur, in het voorjaar komen bloesem en daslook, in de herfst paddenstoelen, waterlelies alleen in de zomer. Met de tijdbalk (of "Dag afspelen") verschuift de zon: kleur en richting van het licht, schaduwen, de schemering en de nacht. Het zonnekompas toont opkomst en ondergang voor de gekozen dag (zonsstand berekend voor 52,31 N, 4,83 O, zomer- en wintertijd inbegrepen).
- **Textuur**: gras en bosgrond hebben een grassprietjes- en bladerenpatroon, paden zijn gekorreld, bomen en struiken hebben meer bladklompen met kleurvariatie, en kale bomen laten hun takken zien.
- **🏠 De Boswinkel**: 3D-model (afgeknotte kegel met horizontale houten delen, stalen zonwering, ovaal dak met dakunits, twee vlaggen, grasveld met locomotiefje, gebogen paden en fietspad). De plek komt van visitamstelveen.nl (52,327431 N, 4,854973 O). Afmetingen en richting zijn geschat op basis van twee luchtfoto's: pas `BOSWINKEL` en `bouwBoswinkel` in `wereld.js` aan voor exacte maten.
- **🔬 Klein leven** (`microscoop.js`): 12 organismen in 3 vergrotingen (loep en microscoop) met bron. Teksten met een link naar amsterdamsebos.nl komen van die site, "algemene kennis" is aangevuld. Nieuwe organismen toevoegen = één object aan `ORG` toevoegen.
- **🌸 Bloesempark**: raster van zo'n 400 kersenbomen op de plek van het Bloesempark (52,304094 N, 4,834497 O, bron: komoot.com). Ze bloeien roze en wit van half maart tot begin april (kies die datum in 🗓️ Seizoen & tijd). Indeling en afmetingen van het raster zijn een schatting.

## Menu, zachte vormen en bosiconen
- Onderin staat een tabbalk (Zoomen, Plekken, Ontdek, Seizoen) met één blad dat omhoog komt; tik op het actieve tabje of ✕ om te sluiten.
- Bomen, struiken en dieren hebben zachte schaduwverloop (gemiddelde normalen) en het gras en bos hebben zachte vlekken als textuur.
- Bosiconen: vos, Schotse hooglander, ringslang en dagpauwoog, met infokaartjes en "Zoek op de kaart". Vlinder en slang zijn groter getekend dan in het echt, anders zie je ze niet.

## Startscherm, donkere modus en feedback
- Bij het openen kies je **Verder als gast** of **Inloggen als editor**. De 🌙/☀️-knop wisselt donkere en lichte modus (onthouden per apparaat).
- De 💬-knop laat je op de kaart of een onderdeel tikken, en dan naam, titel, context en eventueel een bijlage invullen.
- Zonder Supabase werkt feedback in demo-stand (alleen op het eigen apparaat) en kun je nog niet echt inloggen.

### Supabase instellen (eenmalig, gratis)
1. Maak een account en een nieuw project op supabase.com.
2. Open **SQL Editor** > **New query**, plak de inhoud van `supabase/setup.sql`, klik **Run**.
3. Ga naar **Authentication > Users > Add user** en maak jezelf aan met e-mailadres en wachtwoord (inloggen gaat met e-mail, niet met een gebruikersnaam).
4. Voer onderaan `supabase/setup.sql` de regel `insert into public.editors ...` uit met jouw e-mailadres, zodat je editor bent.
5. Ga naar **Project Settings > API** en zet de *Project URL* en de *anon public key* in `supabase-config.js`. Gebruik nooit de service_role-sleutel.

### Editor-pagina en feedback-backlog
- Na inloggen verschijnt bovenin een knop "✏️ Editor-pagina openen". Daar kun je (tab **Teksten**) de teksten van het startscherm, de bosiconen en de kaartlabels van Boswinkel en Bloesempark aanpassen, en per tekst terugzetten naar de standaard.
- Tab **Feedback** is de backlog: feedback staat in mapjes: Inbox, Doorgezonden, Archief en Prullenbak. Per punt kies je Doorzenden, Archiveren of Weggooien (uit de prullenbak kun je definitief verwijderen). In de map Doorgezonden kopieer je alles voor Claude met één knop. Voer daarvoor `supabase/migratie-mappen.sql` uit., open bijlagen en spring naar de aangewezen plek op de kaart.
- Eenmalig: voer ook `supabase/setup-teksten.sql` uit in Supabase (na `setup.sql`).

### Editor-menu en rapportage
- De editor-pagina heeft links een menu: **Rapportage**, **Teksten** (startscherm, bosiconen, kaartlabels), **Feedback** (mappen) en uitloggen. Op een telefoon open je het menu met ☰.
- **Rapportage** toont bezoeken per dag, apparaten, donkere modus en wat bezoekers aanklikken (zoomniveaus, plekken, bosiconen, seizoenen, microscoop enzovoort). Alles is anoniem en wordt standaard zonder editors geteld.
- Eenmalig: voer `supabase/setup-rapport.sql` uit in Supabase. Zonder dat meet de app niets en blijft de rapportage leeg.
- Privacy: er worden geen namen, IP-adressen of cookies bewaard, alleen een willekeurig bezoeknummer. Bezoekers met "Do Not Track" worden niet gemeten. Laat een privacyfunctionaris van de gemeente meekijken voordat dit live gaat.

## Bloesempark, klikbare soorten en nieuwe microscooptekeningen
- Bloesempark: ronde stenen muur (±0,5 m), gras-talud, kersenbomen iets lager (verlaging) en alleen binnen de cirkel. Bomen op water of paden worden overal weggefilterd. Straal en middelpunt zijn schattingen.
- "Soorten in het bos" is klikbaar: een dier aanklikken vliegt naar dat dier op de kaart.
- `micro-tekeningen.js`: alle microscooptekeningen in moderne vectorstijl (verlopen, glans, schaduw).

## Kaartstijl "Speelkaart" (optie B)
Gras met maaistrepen, graspolletjes en bloempjes; bosgrond met bladerbollen; water met golfjes en witte rand; wandel- en zandpaden als kinderkopjes met bruine rand (alles in `wereld.js`, functie `patroon` en `zetKaartKleuren`).

## Sneller laden
- Bos, water, paden, bankjes, de grens van het Bos en de AHN-hoogtes staan klaar in de map `data/`. De kaart hoeft dus niet meer te wachten op de drukke OpenStreetMap-server (Overpass), die vaak vol zit of niet reageert.
- `tools/bak-data.py` maakt die bestanden; een GitHub Action (`.github/workflows/bak-data.yml`) draait het elke maandag en zet nieuwe gegevens vanzelf in de repo. Handmatig starten kan via **Actions > Bos-gegevens klaarzetten > Run workflow**.
- Alleen wat binnen 300 m van het Bos ligt wordt bewaard (± 0,5 MB over het netwerk).
- Ontbreekt `data/`, dan haalt de kaart alles live op, met een time-out van 25 seconden per server.
- Lettertypen als woff2 (kleiner).
- Het paneel "Wie zagen we?" (iNaturalist-waarnemingen, Schotse hooglanders-blokje en soortenlijst) is weggehaald.

## Bruggen en gebouwen in 3D
- **Bruggen** (vanaf zoom 15) staan op de echte plek en lengte uit OpenStreetMap, in de stijl van Piet Kramer: houten bruggen voor voet-, fiets- en ruiterpaden met een licht gebogen dek op stalen liggers, witte houten leuningen en rode kapjes op de hoofdbalusters; over wegen een betonnen brug met bakstenen borstwering, stenen dekplaat en smeedijzeren leuning (functies `bouwBrug` en `zetBruggen` in `wereld.js`).
- **Gebouwen** (vanaf zoom 15) in maquettestijl: in het Bos donker gebeitst hout met een glasstrook, kleine gebouwen met een zadeldak van riet of donkere pannen, grote met een plat dak, witte daklijst en overstek (zoals De Boshalte en de Ridammerhoeve op Street View). Rond het Bos: baksteen met witte raamstroken per verdieping (`bouwHuis`). Van verder weg blijven de eenvoudige blokjes.

## Plekken zoeken, Voedselbos en soepel rondkijken
- **Plekken**: een uitklapmenu waarin je ook kunt typen (pijltjes + Enter werken ook). Erin: De Boswinkel, Bloesempark, Schinkelbos, Boswachterij, Houtwerf, Voedselbos, horeca, ondernemers, sport, bezienswaardigheden en alle 111 bruggen. Kiezen = ernaartoe vliegen met een kaartje.
  - `data/bruggen.json` en `data/plekken.json` komen uit OpenStreetMap (wekelijks bijgewerkt door de Action).
  - `data/eigen-plekken.json` is met de hand: zet hier plekken bij die niet (goed) in OpenStreetMap staan. Dit bestand wordt nooit overschreven.
- **Voedselbos** (naast de geitenboerderij): rand, verhoogde bedden met fruitstruiken en groente en het houten hok voor vrijwilligers op palen, getekend naar een luchtfoto (`VOEDSELBOS` en `zetVoedselbos` in `wereld.js`).
- **Rondkijken** is soepeler: draaien gebeurt één keer per beeldje, de camera loopt na loslaten even uit, en op de telefoon pakt de browser het vegen niet meer over.

## Water onder bruggen, gebouwen per soort, aantikken, je eigen plek en insluiten
- **Bruggen**: onder een brug wordt geen weg of pad meer getekend en het water loopt door (OpenStreetMap laat het water vaak bij een brug stoppen; `maakBrugWater` vult dat aan, alleen als er aan beide kanten water is).
- **Gebouwen**: alle gebouwen in en rond het Bos staan in `data/gebouwen.json` (wekelijks bijgewerkt). Elk gebouw krijgt een stijl die past bij de plek die erin zit: horeca (houten paviljoen met terras en parasols), sport (wit clubhuis met vlaggenmast), manege (rode stal met zadeldak), botenhuis (groen met grote deuren), boerderij (baksteen met rieten dak), overkapping (palen met dak). Staat een plek nergens in een gebouw, dan komt er een klein paviljoen bij (`soortGebouw`, `bouwHuis`, `koppelPlekken` in `wereld.js`).
- **Aantikken**: tik op een brug, gebouw of plek en je ziet wat het is, met een link naar de website als die bekend is.
- **Waar ben ik?**: de 📍-knop rechts, of onder Plekken: *Mijn locatie* (gps, de blauwe stip loopt mee) of *Wijs zelf aan* (tik op de kaart, daarna kun je de oranje stip verslepen). Ben je niet in het Bos, dan zegt de kaart hoe ver weg je bent.
- **Insluiten** (bijv. in Drupal): met `?embed=1`, of vanzelf in een iframe, opent de kaart meteen, zonder startscherm en zonder inlogknop.

### In Drupal zetten
Plak deze code in een blok of veld met tekstformaat *Full HTML* (of gebruik een iframe-veld):
```html
<iframe src="https://padajam.github.io/amsterdamse-bos/?embed=1" title="3D-kaart van het Amsterdamse Bos"
  style="width:100%;height:80vh;min-height:520px;border:0;border-radius:12px" allow="geolocation; fullscreen" allowfullscreen loading="lazy"></iframe>
```
`allow="geolocation"` is nodig voor *Mijn locatie*. Filtert de editor het `<iframe>` weg, vraag de beheerder van de site om iframes van `padajam.github.io` toe te staan.
