# Desktop-Versorgungskarte

Die Host-Anwendung öffnet die Karte im gleichursprünglichen Frame unter `versorgungskarte/index.html?embed=1&channel=contacts`. Der Host übermittelt die für den angemeldeten Kontext freigegebenen Kontakte. Die geografischen Quelldateien enthalten Gelände, Verwaltungsgebiete, Verkehrswege, Landbedeckung und Gebäude.

## Build

Vom Repository aus:

```sh
npm ci
node scripts/build_care_map.mjs dist/versorgungskarte
```

Die eingecheckten Datenstände, Schriftdateien und die im Lockfile festgelegten Bibliotheken reichen für den Build aus. Während des Builds erfolgen keine Geodatenabrufe. `public-assets.json` führt die eigenen Ausgabedateien einzeln auf. `geo-tiles/archive/source.json` führt die zusätzlichen statischen Vektorkacheln auf.

## Daten und Quellen

Die Dateien unter `data/` enthalten gzip-komprimiertes UTF-8-JSON sowie zwei WebP-Bilder. Der Renderer lädt das Deutschlandgelände und das Gemeindeverzeichnis beim Einstieg. Die 16 Länderpakete und 42 Stadtpakete werden beim Öffnen des jeweiligen Orts geladen. `city-pack.json` beschreibt Kennung, Lage und Ausdehnung der vorbereiteten Stadtpakete. Das Potsdamer Stadtzentrum ergänzt sie um ein detaillierteres Modell. Der sichtbare Bereich bestimmt die Auswahl weiterer Straßen- und Gebäudekacheln.

Quellen, Lizenzbedingungen und Datenstände stehen in `sources/`. Der Quellenbereich in der Karte macht sie zusammen mit den Lizenztexten von Three.js und Inter zugänglich. Die sieben ausführlichen Flaggenzeichnungen verwenden die bestehenden Dateien unter `frontend/map/state-flags/` und deren Quellennachweis.
