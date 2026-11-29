# Versorgungskarte am Desktop

Die Versorgungskarte öffnet ab 761 Pixel Fensterbreite mit ganz Deutschland im Blick. Norden liegt oben. Die leichte Schrägansicht macht das Relief sichtbar. Die Kontaktliste ist beim Einstieg eingeklappt. Oben links lässt sie sich über „Kontakte anzeigen“ öffnen und über „Kontakte ausblenden“ wieder schließen. [Kartenoberfläche](../../frontend/map/atlas/index.html) · [Einbindung in den Kompass](../../frontend/app/versorgungs-kompass.js)

## Zwei Kartenansichten

**Sektoren.** Auf der blauen Deutschlandkarte erhält jeder sichtbare Kontakt mit Standort einen eigenen Punkt. Die Farbe steht für den Sektor. Beim Überfahren eines Listeneintrags hebt die Karte den zugehörigen Punkt hervor. Ein Klick auf einen Punkt öffnet die Kontaktliste und zeigt die ausgewählte Person. Kontakte am selben Standort bleiben einzeln auswählbar. [Kontaktpunkte und Auswahl](../../frontend/map/atlas/workspace-layer.js) · [Sektorfarben](../../frontend/data/sector-registry.js)

**Bundesländer.** Im grünen Naturatlas unterscheiden die Flächenfarben benachbarte Länder. Beim Überfahren hebt sich das gewählte Land hervor. Wald, Gewässer, Verkehrswege und Relief geben Orientierung. Im Länderfokus bleiben die umliegenden Gebiete sichtbar. Die Grenzen der Länder, die Küsten mit ihren Inseln und die Umrisse der Nachbarländer geben Orientierung. Beim Reinzoomen mit dem Mausrad folgt die Karte dem Ort unter dem Zeiger. Beim Zurückzoomen geht sie von der Gemeinde über das Bundesland zur Deutschlandübersicht über. Über die Ortsauswahl lassen sich dieselben Ebenen direkt erreichen, etwa Brandenburg mit Potsdam oder Frankfurt (Oder), Bayern mit München und Hessen mit Frankfurt am Main. [Navigation](../../frontend/map/atlas/main.js) · [Gelände und Grenzen](../../frontend/map/atlas/land-mesh.js)

**Kontaktliste.** Jede Zeile zeigt den Namen und die Organisation. Links daneben stehen das Foto oder die Initialen. Der geöffnete Eintrag ergänzt Ort, Sektor, zugeordnete Owner und den Zugang zum Kontaktprofil. Sektor, Bundesland und Owner erlauben Mehrfachauswahl. Zwei gewählte Länder liefern Treffer aus beiden Ländern. Ein zusätzlich gewählter Sektor grenzt diese Treffer ein. Die Landesflaggen helfen bei der Auswahl. [Liste und Filter](../../frontend/map/atlas/arbeitsplatz.js)

## Geografische Abdeckung

| Bestandteil | Umfang |
| --- | --- |
| Bundesländer | 16 mit eigener Regionalansicht |
| Auswählbare Orte | 10.751 politisch selbstständige Städte und Gemeinden nach VG250, Stand 1. Januar 2025 |
| Davon Städte | 2.056 Orte mit Stadtstatus und 8.695 weitere Gemeinden |
| Vorbereitete Stadtansichten | 42 Stadtpakete mit Straßen und Gebäuden, zusätzlich ein detaillierteres Zentrum von Potsdam |
| Weitere Ortsdetails | Statische Vektorkacheln für Ausschnitte von Augsburg und Nürnberg. Der lokale Kacheldienst kann für weitere Orte Details nachladen. |

Die Gemeindeauswahl funktioniert auch für Orte ohne Kontakte. Gleichnamige Gemeinden lassen sich über Verwaltungszusätze und ihren amtlichen Schlüssel unterscheiden. Der Detailgrad außerhalb der vorbereiteten Ausschnitte hängt von den verfügbaren Kacheln ab. 198 gemeindefreie Gebiete sind in der Ortsauswahl ausgelassen. [Gemeindeverzeichnis und Stichtag](../../frontend/map/atlas/sources/gemeinden-quelle.txt) · [Stadtpakete](../../frontend/map/atlas/city-pack.json) · [Statisches Kachelverzeichnis](../../frontend/map/atlas/geo-tiles/archive/source.json) · [Kartenquellen](../../frontend/map/atlas/sources/geo-tiles-quellen.txt)

Berlin zeigt seine zwölf Bezirke. In der Stadtansicht markiert das gematik-Logo den Standort in der Rosenthaler Straße 30. Ein Klick öffnet die Gebäudedetails mit Adresse und einem als Archivfoto gekennzeichneten Fassadenbild von 2007. Der äußere Gebäudeumriss wurde mit dem amtlichen Berliner Gebäudemodell abgeglichen. [Standort und Bildnachweis](../../frontend/map/atlas/sources/gematik-quellen.txt) · [Regionale Geodaten](../../frontend/map/atlas/sources/terrain-quelle.txt)

## Wie viele Kontakte zeigt die Demo?

Die öffentliche Pages-Demo zeigt beim ersten Öffnen **130 aktive Kontakte und 130 Kartenpunkte**. Das gilt für alle fünf Demoprofile. Die Kontakte verteilen sich auf 55 unterschiedliche Organisationsnamen, 42 Städte, alle 16 Bundesländer und 13 Sektoren. Für 127 Personen sind eigene Koordinaten hinterlegt. Bei drei Personen zeigt der Punkt den Standort der verknüpften Organisation. [Demodaten](../../frontend/data/demo-data.js) · [Standortübergabe](../../frontend/app/versorgungs-kompass.js)

Die Ausgangsdaten enthalten drei archivierte Kontakte. Der Pages-Build aktiviert für alle synthetischen Kontakte eine fiktive Einladungsfreigabe. Beim Start setzt die Demo-API diese drei Kontakte auf aktiv. In der lokalen Vorschau für Rollen- und Archivprüfungen bleibt die Option ausgeschaltet. Dort bleiben 127 aktive Einträge. Zwei davon sind EHC-Kontakte, die nur ihr Owner Mara mit Standort sehen darf. Die anderen vier Profile sehen für diese beiden Personen eine geschützte Bezeichnung ohne Punkt. [Konfiguration der Pages-Demo](../../scripts/build_static_frontend.sh) · [Aufbereitung und Freigabe in der Demo-API](../../frontend/data/demo-api.js) · [Rollenprüfungen](../../scripts/test_demo_api.mjs)

| Demo und Profil | Aktive Kontakte in der Liste | Eigener Standort | Organisationsstandort | Ohne Punkt | Punkte insgesamt |
| --- | ---: | ---: | ---: | ---: | ---: |
| Öffentliche Pages-Demo, jedes Profil | 130 | 127 | 3 | 0 | 130 |
| Lokale Rollenprüfung, Mara | 127 | 124 | 3 | 0 | 127 |
| Lokale Rollenprüfung, jedes der vier anderen Profile | 127 | 122 | 3 | 2 | 125 |

## Echtdaten und größere Bestände

Die angemeldete Anwendung übergibt die freigegebenen Kontakte an die eingebettete Karte. Das funktioniert auch für neue Kontaktkennungen, Mehrfachowner und ältere Datensätze. Kartenpunkt und Profilaufruf beziehen sich auf dieselbe Kontaktkennung. Für die Darstellung verwendet die Karte hinterlegte Fotos oder Initialen. Aus dem Demobestand werden keine Personen, Themen oder Bilder ergänzt. [Kontaktdatenmodell](../../frontend/map/atlas/contact-model.js) · [Übergabe an die Karte](../../frontend/map/atlas/workspace-layer.js)

Eine Datenübergabe unterstützt bis zu 5.000 Kontakte. Bei einem größeren Bestand zeigt die Kontaktliste einen Hinweis. Im Desktop-Browsertest erschienen 256 Testkontakte. Ein Klick auf den 256. Punkt öffnete den richtigen Listeneintrag. Der automatisierte Test prüft 5.000 Datensätze beim Sortieren, Filtern und Auswählen. Die flüssige Darstellung von 5.000 gleichzeitig sichtbaren Punkten auf einem konkreten Gerät ist damit offen. Die Karte erzeugt je Kontakt einen eigenen Punkt und berechnet die Positionen der Beschriftungen im sichtbaren Ausschnitt. [Test der Kontaktlogik](../../scripts/test_care_map_contacts.mjs) · [Anordnung der Kartenbeschriftungen](../../frontend/map/atlas/label-layout.js)
