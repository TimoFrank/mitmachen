# Design System

Der Versorgungs-Kompass ist eine operative CRM-App. Das Designsystem priorisiert Lesbarkeit, Vergleichbarkeit, schnelle Wiederholungshandlungen und ruhige Datenpflege. Keine Landingpage-Ästhetik, keine dekorativen Kartenstapel, keine punktuellen Sonderstile.

## Farben

### Tokens

- `--primary: #155fe4` für primäre Aktion, aktive Navigation und Links.
- `--primary-hover: #0d4fc4` nur für Hover/Pressed primärer Aktionen.
- `--primary-soft: #eaf1ff` für ausgewählte Filter, ruhige Infoflächen und sekundare Icon-Hintergründe.
- `--background: #f5f7fb` für App-Hintergrund.
- `--surface: #ffffff` für Panels, Tabellen, Cards, Drawers und Popover.
- `--surface-muted: #f8faff` für Headerzeilen, Hover und subtile Bereiche.
- `--border: #dce3f5`, `--border-strong: #b8c7e8`.
- `--text-primary: #17275f`, `--text-secondary: #334155`, `--text-muted: #64748b`.
- Status: `--success: #16a34a`, `--warning: #b7791f`, `--danger: #dc2626`, `--info: #2563eb`.
- Die gemeinsame Karten-Dichteskala nutzt `--care-map-density-empty`, `--care-map-density-low`, `--care-map-density-mid`, `--care-map-density-cobalt` und `--care-map-density-high` in dieser Reihenfolge. Ihre entsättigte, dunkelblaue Abstufung orientiert sich am Navy-Verlauf der TI-Pflegekarte.

### Module, Personen und Organisationen

Die Farbe der Sidebar lässt sich zwischen Dunkelblau und Hell wechseln. Dunkelblau ist die Voreinstellung. Die Inhaltsfläche und ihre Kopfzeile bleiben hell. Das Grün der Navigation kennzeichnet die aktuelle Auswahl. Ein farbiges Label braucht eine erkennbare Aufgabe. Sektor, Priorität und Formattyp sind in Datentabellen lesbare Werte. Warnfarben sind Hinweisen vorbehalten, bei denen jemand handeln muss. Bei Verteilungen dürfen Farben Größen und Kategorien mit einer beschrifteten Legende erklären.

Ein gepflegtes Foto oder Logo hat Vorrang. Ohne Bild zeigen Personen ihre Namenskürzel auf einer ruhigen Fläche. Titel zählen bei der Bildung der Kürzel nicht mit. Das gilt auch für Owner-Auswahl, Filter, Listen, Karten und Profilköpfe. Organisationen erhalten ein organisationsbezogenes Kürzel. Ein Bildfehler führt zur gleichen Darstellung wie ein fehlendes Bild. Eine Person und der Name daneben bilden eine lesbare Einheit. Favoriten stehen an einer festen Position in der Namensspalte.

Das Organigramm der Stakeholder zeigt die fachlichen Gruppen mit direktem Einstieg. Innerhalb einer Gruppe lassen sich Personen und Organisationen mit ihren vorhandenen Verknüpfungen ansehen. Art und Name der Person oder Organisation erklären den Eintrag. Im Verlauf stehen die tatsächlichen Modulzeichen für Ereignisse aus einem Modul. Eine gelbe Sprechblase kennzeichnet eine Gesprächsnotiz, ein Etikett eine Themenänderung und ein Schild mit Häkchen eine Einwilligung. Beschriftungen bleiben neben den Symbolen lesbar.

### Listen und Detailansichten

- Filter, Owner, Spalten und Ergebniszahl sitzen in einer ruhigen Werkzeugleiste. Beim Öffnen eines Drawers oder bei Mehrfachauswahl bleiben Tabellenanfang und die Position der bedienten Spalte stabil, soweit die vorhandene Breite es zulässt.
- Listen mit vielen Optionen unterstützen Suche und eigenes Scrollen. Die Auswahl desselben Filters funktioniert in Werkzeugleiste und Spaltenkopf gleich. Der Lesestatus einer Nachricht, das Filtern und das Bearbeiten sind getrennt bedienbar.
- Den Kontakt-Drawer begrenzt eine drei Pixel breite blaue Kante. 1,5 Pixel Weichzeichnung lassen den Arbeitskontext im Hintergrund erkennen. Die Stammdaten beider Profile haben auf dem Laptop mindestens 46 Pixel Zeilenhöhe. Diese Maße gehören zur Umsetzung des Versorgungskompasses.
- Lesen, Bearbeiten, Speichern und Abbrechen finden am gleichen Abschnitt statt. Die Reihenfolge der Felder und die Typografie bleiben vertraut. Weitere Bereiche bleiben sichtbar. Änderungen erhalten fachliche Bezeichnungen. Alte und neue Feldwerte lassen sich zeilenweise vergleichen. Bei einer geänderten Zuordnung genügt der Name der hinzugefügten oder entfernten Person.
- Beim Öffnen von Details bleibt der Rückweg zur Liste, zum Filter oder zum aufrufenden Modul erkennbar. Ungespeicherte Eingaben erhalten eine verständliche Entscheidung im Arbeitskontext.
- Kontakt und Organisation verwenden dieselben Bausteine für Profilkopf, Reiter, Stammdaten, Standort, Beteiligung und Verlauf. PLZ, Ort und Bundesland stehen als beschriftete Werte bei der Karte. Primärsysteme gehören zu den Stammdaten der Organisation. Stammdaten lassen sich oben neben der Überschrift bearbeiten. Ansprechpersonen stehen im zweiten Reiter. Das verknüpfte Kontaktprofil öffnet sich in einem eigenen Tab. Einwilligungen gehören zum Personenprofil.
- Im synthetischen Kontaktprofil von Dr. Leonie Albrecht hat jede Einwilligungsart eine aufklappbare Zeile. Unter dem Status steht das Entscheidungsdatum, sobald eine Entscheidung vorliegt. Die Details zeigen Quelle und Ablageort. Dort lässt sich die einzelne Einwilligung bearbeiten. Unter „Nachweise und Vermerke“ bleiben die Profilgrundlage und die allgemeinen Kontaktfreigaben zugänglich. Änderungen am Beispiel gelten bis zum Neuladen.
- Links aus einem Profil in ein anderes Modul öffnen einen neuen Browsertab und benennen das Zielmodul. Der Knopf „Details“ öffnet für jede Aktivität eine gemeinsame Detailfläche über die gesamte Zeilenbreite. Gesprächsnotizen lassen sich dort direkt lesen. Bei einer dokumentierten Beobachtung stehen Beobachtung und Einrichtung, sofern sie im Protokoll vorliegen. Im Kontaktprofil nutzen alle Nachrichten die gleiche Breite. Wer schreibt, steht im Eingabefeld.
- Die Auswertung zeigt die Kontaktzahl bei den Bundesländern und die Zahl der vertretenen Sektoren im beschrifteten Sektorring. Die Legende nennt Anzahl und Anteil. Der Umschalter zur Datenqualität steht unter der Auswertung. Die Stadtmotive dürfen beim Erscheinen animiert sein. Bei reduzierter Bewegung bleiben sie statisch.

### Regeln

- Primärblau ist die einzige dominante Aktionsfarbe.
- Gradients sind für CRM-Komponenten nicht erlaubt, außer in bestehenden Markenassets und sequenziellen Datenlegenden. Primärbuttons und Navigationskarten bleiben flach.
- Statusfarben werden nur für Status, Datenqualität, Gefahr oder Validierung genutzt.
- Admin-/Betriebshinweise sind neutral oder dezent blau, nie dominant.
- Kartenfarben dürfen fachliche Kategorien abbilden, müssen aber in Legende und Listen gleich bleiben.

## Eigener Hospitations-Einstieg

Unter `/hospitationskompass` bleibt die gemeinsame App-Shell auf den
Hospitations-Kompass fokussiert. Die Sidebar zeigt dessen Marke und vorhandene
Fachansichten; „Weitere Anwendungen“ führt zur Gesamtübersicht. Profil, Teams
und verknüpfte Datensätze behalten den Einstiegskontext. Diese Darstellung
verändert keine Rollen oder Datenrechte. Die Übersicht ergänzt höchstens drei
zuletzt bearbeitete Beobachtungen als einfache Textzeilen mit Titel,
Hospitationsbezug und direktem Zugang zum vorhandenen Beobachtungsdrawer.
Der gesamte Zeilenbutton ist per Tastatur erreichbar; ohne Daten erscheint
ein leerer Zustand. Der ursprüngliche lokale Dokumentationseinstieg bleibt
eine eigenständige Betriebsvariante.

## Typografie

- Font: `Inter, "SF Pro Text", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`.
- Basisschrift: `--font-size-md: 0.94rem`.
- Kleine Metadaten: `--font-size-sm: 0.84rem`, `--font-size-xs: 0.74rem`.
- Überschriften in Arbeitsflächen: maximal `--font-size-xl: 1.42rem`.
- Keine Hero-Typografie innerhalb der CRM-App.
- Letter-spacing standardmäßig `0`; nur kleine Uppercase-Labels dürfen `0.03em` bis `0.06em` verwenden.
- Tabellen, Badges und Metriken nutzen tabular-numeric, wenn Zahlen verglichen werden.

## Spacing

- Basisraster: 4px.
- Dichte CRM-Flächen: 8px, 12px, 16px.
- Seitenpadding Desktop: `--page-padding: 22px`; mobil 12-16px.
- Card-Padding: `--card-padding: 16px`.
- Abschnittsabstand: `--section-gap: 16px`.
- Tabellenzeilen: `--row-height: 44px`, kompakt 40px.
- Keine großen Marketing-Leerräume zwischen Arbeitsbereichen.

## Radius

- `--radius-sm: 6px` für kompakte Controls in Toolbars.
- `--radius-md: 8px` Standard für Buttons, Cards, Panels, Inputs.
- `--radius-lg: 12px` für Popover oder größere Eingaben.
- `--radius-xl: 16px` nur für große Modals/Legacy-Übergang.
- `999px` nur für Avatare, echte Pills/Chips und Toggles.
- Neue Cards sollen 8px Radius nutzen.

## Schatten

- `--shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05)` Standard.
- `--shadow-md: 0 8px 24px rgba(15, 23, 42, 0.08)` nur für Popover/Dropdowns.
- `--shadow-lg: 0 18px 48px rgba(15, 23, 42, 0.12)` nur für modale Layer.
- Keine schwebenden Schatten auf normalen Inhaltskarten.
- Hover darf nicht durch große Schatten dramatisiert werden.

## Komponentenregeln

### Codierung von Hospitationsbeobachtungen

Die Erfassung verwendet das [Codebuch für Beobachtungen](HOSPITATION_CODEBUCH.md), Erprobungsfassung 1.1. Die drei primären Codierungen heißen Prozessphase, Problemtyp und Auswirkung. Quelle ist eine separate Herkunftsangabe; die optionale Beobachtungsart gehört zu den späteren Angaben. Alle Auswahlen sind freiwillig. Ein leerer Wert behauptet keine Quelle, kein Problem und kein Gelingen.

- Eine neue Beobachtung zeigt zuerst Kurzfassung, das gemeinsame Feld „Beobachtung“ und Quelle. Ein eigenes Feld „Situation“ entfällt. Bereits vorhandene Situationsangaben bleiben im gemeinsamen Text erhalten; enthaltene Angaben werden nicht verdoppelt. Beteiligte Rollen und ergänzende Angaben lassen sich bei Bedarf öffnen.
- Die Kopfzeile der Neuanlage enthält nur Titel und Schließen. Die Hospitationsauswahl nutzt den gemeinsamen durchsuchbaren Select-Baustein und zeigt Organisation, Datum sowie Kontaktname mit vorhandenem Bild beziehungsweise Initialen. Kleine Info-Schaltflächen neben Kurzfassung, Beobachtung, Quelle und Codierung öffnen kurze Ausfüllhinweise. Sie funktionieren per Klick und Tastatur, bleiben beim Öffnen des Drawers geschlossen und lassen sich mit Escape oder einem Klick außerhalb schließen. Das Info-Symbol der Codierung öffnet ausschließlich den Hinweis, nicht den Codierungsbereich. Popover stehen über dem Formular und bleiben innerhalb des sichtbaren Bildschirms.
- „Codierung ergänzen“ ist standardmäßig geschlossen und enthält die drei Auswahlen Prozessphase, Problemtyp und Auswirkung. Die ebenfalls geschlossene Hilfe „Codierung verstehen“ liegt innerhalb dieses freiwilligen Bereichs. Das Öffnen einer neuen Beobachtung öffnet weder Codierung noch Codebuch.
- Im Erfassungs- und Bearbeitungsdrawer stehen Beobachtung und Codierung in getrennten Karten. Die geschlossene Codierung zeigt ihre drei Kategorien als kleine farbige Kennzeichen. Geöffnet verwenden Beschriftung, gewählter Wert und Auswahlmenü dieselben Farben wie die Leseansicht: Prozessphase blau, Problemtyp violett, Auswirkung orange. Offene Auswahlen bleiben weiß mit gestricheltem Rand und dem Text „Noch offen“; Farbe allein trägt keine Bedeutung. Auf Mobilgeräten stehen die drei Auswahlen untereinander. Die Erfassung bleibt ein Formular ohne zusätzliche Schritt-Navigation.
- Die Patient Journey steht in dieser Hilfe. Sie zeigt sechs Schritte von links nach rechts, auf schmalen Ansichten in zwei geordneten Zeilen. Wo eine einzelne Beobachtung bearbeitet wird, wird der gewählte Schritt zusätzlich mit `aria-current="step"` ausgezeichnet; übergreifende und ungeklärte Zuordnungen markieren keinen einzelnen Schritt. Eine gemeinsame Hilfe für mehrere Beobachtungen zeigt keine Auswahl eines einzelnen Eintrags.
- Jede Auswahl nutzt den gemeinsamen Select-Baustein. Definitionsbezogene Hinweise sind für assistive Technik zugänglich. Sichtbare Definitionen, Beispiele und Ausschlussregeln stehen ausschließlich in der optionalen Hilfe „Codierung verstehen“.
- Beobachtungsart, konkrete Folge, Quellenbezug, offene Fragen und spätere Bewertung stehen geschlossen unter „Weitere Angaben“ beziehungsweise im bestehenden Detailbereich. Folgen dürfen direkt im Beobachtungstext stehen. Zusätzliche Felder verlangen keine doppelte Erfassung. Leere ergänzende Befundkarten erscheinen nicht in der Leseansicht.
- Vertraute Problembezeichnungen wie „Fehlende Information“ und „Doppelte Dokumentation“ beschreiben den konkreten Befund. Reine Labeländerungen erhalten den gespeicherten Wert. „Übernahme nötig“ bleibt wegen seiner breiteren Bedeutung als bisherige Codierung erhalten; es wird nicht automatisch zu „Doppelte Dokumentation“. Auch ältere Werte bleiben sichtbar und lassen sich unverändert speichern.
- „Kein Problem erkennbar“ und leere Problemauswahlen führen nicht automatisch zur Beobachtungsart „Gelungener Ablauf“. Eine positive Beobachtung benötigt eine eigene konkrete Beschreibung.
- Gleiche Codes erzeugen nur Vergleichshinweise mit prüfbarem Quellenbezug. Häufigkeiten sind keine Evidenz- oder Prioritätsstufen. Synthetische Beispiele und Annahmen bleiben als Beobachtungen auffindbar, begründen aber keine automatischen Vergleichshinweise.

### Buttons

- Primär: eine Hauptaktion pro Kontext, flach blau, 38-42px hoch.
- Sekundär: weiße Fläche, Border, primäre Textfarbe.
- Gefahr: `--danger-soft` plus `--danger`, nur für destructive actions.
- Icon-Buttons: quadratisch, 38px, mit `aria-label`.
- Keine neuen Gradient-Buttons.

### Tabs und Navigation

- Die Atlas-Startseite führt über die Kopfzeile direkt zu Versorgung, Stakeholder, Hospitation und Formaten. Beim Scrollen stellt ein Kapitel nach dem anderen die vier Module vor. Sowohl die Kopfzeile als auch die Kapitel öffnen das gewählte Modul in derselben Anwendung.

- Hauptnavigation bleibt links als Sidebar oder mobile Tabbar.
- Die Sidebar ist die primäre App-Navigation. Neue Funktionen werden zuerst dort fachlich eingeordnet: Hauptarbeit, Administration/Pflege oder Persönlich/System.
- Im Fuß der Sidebar gibt es eine eigene Zeile für die Darstellung. „Dunkel“ mit blauem Hintergrund ist die erste Option und die Voreinstellung. „Hell“ ist die zweite Option. Die gespeicherte Auswahl gilt beim nächsten Aufruf wieder. In der kompakten Leiste übernimmt eine einzelne Schaltfläche den Wechsel.
- „Alle Module“ öffnet die Auswahl in der Sidebar. Sie trägt die statische Überschrift „Module“. Ihre Kopfzeile sitzt an derselben Stelle wie „Alle Module“ und hat dieselbe Höhe. Während der Auswahl bleibt die aktuelle Seite geöffnet. Die Wortmarke der Gesamtanwendung öffnet die Versorgungsübersicht mit der Karte und zeigt links die Module. Die Modulzeilen und der Modulname im geöffneten Bereich sind gleich hoch. Unterseiten haben kompaktere Zeilen, die aktive Seite ist mintgrün hinterlegt.
- Der Schalter zum Ein- und Ausklappen sitzt im Kopf der Sidebar. In der schmalen Desktop-Leiste steht er allein und mittig auf derselben Höhe. Der Griff am Rand verändert die Breite. Beim Umschalten am Desktop erhält der Arbeitsbereich seine neue Breite in einem Schritt.
- „Über die App“ öffnet einen Dialog mit dem Kompasszeichen links neben dem Titel. Der Einstieg nennt die Initiative #Mitmachen, das Ziel der Stabsstelle Versorgung und die KI-Unterstützung bei der Entwicklung. Unter „Module“ lassen sich die Aufgaben der vier Kompasse aufklappen. Der Feedbackkontakt steht am Ende der Liste.
- Im Reiter „App-Tour“ stehen die verfügbaren Rundgänge als Schnellfilter direkt über der Vorschau. Das geöffnete Modul ist vorausgewählt. Wer einen anderen Filter wählt, sieht dessen Vorschau und Stationen in der Reihenfolge des Rundgangs. Die Versorgungskarte und die Stakeholder-Landkarte sind vollständig zu sehen. Nach der Tour kehrt man in die ursprüngliche Ansicht zurück. Der Changelog hebt den jüngsten Eintrag hervor.
- Unter den Benachrichtigungen trennt eine Linie das persönliche Profil ab. Der Profilbereich zeigt Bild und Namen und lässt Abstand zum unteren Rand. Ungelesene Benachrichtigungen erscheinen ausgeklappt als Zahl und in der schmalen Leiste als Punkt.
- Tabs sind segmentierte Kontextwechsel, nicht dekorative Pills.
- Aktiver Zustand ist eindeutig: `--primary` Hintergrund oder linke aktive Kante, nicht beides plus Schatten.
- Nutzerprofil und Einstellungen sind getrennt: Profil ist persönlich, Einstellungen sind System-/App-Konfiguration.

### Badges und Chips

- Badge = Status/Kategorie, nicht CTA.
- Chip = interaktive Auswahl oder Tag.
- Count-Indicator = ungelesene Anzahl oder technische Menge an einer Navigation/Aktion. Er ist keine Status- oder Kategorieauszeichnung und wird sparsam eingesetzt.
- Filterchips dürfen entfernt werden; Tagchips nicht automatisch.
- Keine Badge-Dopplung, wenn die gleiche Information schon im Tabellenfeld oder Profilheader steht.

### Cards

- Cards sind wiederholbare Einheiten oder klar gerahmte Werkzeuge.
- Keine Cards in Cards.
- Dashboard-Cards sind dicht, scanbar und flach.
- Summary-Cards dürfen nicht visuell wichtiger sein als die Kontaktliste.

### Modulübersichten

- Eigene Orientierungsansichten kommen ohne globale Suche, Filtertoolbar oder primäre Pflegeaktion aus.
- Im Versorgungs-Kompass ist die interaktive Deutschlandkarte selbst die Übersicht. Sie verwendet die präzisen GeoJSON-Flächen und die mengenabhängige Farbskala für Bundesländer. Suche und Kartenfilter grenzen die angezeigten Kontakte ein.

### Tabellen

- Tabellen sind Primäransicht für Kontakte und Organisationen.
- Header: sticky, 44px, `--surface-muted`, Uppercase klein.
- Rows: 44-48px, Hover `--surface-muted`, Active mit subtiler linker Kante.
- Actions bleiben in einer festen Aktionsspalte.
- Zellen dürfen ellipsieren, aber Detaildaten müssen im Profil voll lesbar sein.

### Drawer, Modals, Detailpanels

- Detail-Sidepanel: Lesemodus, rechts, 420-520px, kein Overlay auf Desktop.
- Editor-Sidepanel: expliziter Formularmodus, rechts, bis 820px.
- Personen- und Organisationsprofilseiten: kanonische CRM-Profile innerhalb der App-Shell, deeplinkbar und für längere Lese-/Pflegearbeit. Der rechte Detaildrawer bleibt nur kompakte Vorschau.
- Fullscreen-Workspace: Import, Karte, Auswertung nur wenn die Aufgabe Platz braucht.
- Modals: nur für Bestätigungen oder isolierte kleine Entscheidungen. Das Nutzerprofil ist eine eigene Seite innerhalb der App-Shell, kein Drawer und kein temporäres Pop-up.
- Detailpanel-Titel darf nicht mit Seitentitel oder Tabtitel doppeln.

### Filter und Suche

- Eine Suche pro Kontext.
- Filterpanel ist die zentrale Facettensteuerung und enthält nur Filter, keine gespeicherten Ansichten.
- Primäre Filter stehen zuerst: Kontakte/Karte/Auswertung nutzen Sektor, Bundesland, Fachrichtung und Owner; Organisationen nutzen Sektor, Bundesland, Organisationstyp bzw. Kontaktbezug, sofern vorhanden.
- Weitere Filter liegen in einem standardmäßig geschlossenen Bereich `Weitere Filter`; dazu zählen Priorität, Themen, Datenqualität, Quelle, Aktualität, fehlende Angaben und Archivstatus.
- Datenqualität ist kein dominanter Alltagsfilter und wird nur nachrangig bzw. rollenabhängig sichtbar.
- Spaltenfilter sind Zusatzfacetten, keine zweite globale Suche.
- Aktive Filter werden einheitlich als entfernbare Chips im Muster `Label: Wert` gezeigt und auf eine sinnvolle Anzahl begrenzt.
- Filter-Popover auf Desktop hat Header, Schnellfilter, geschlossenes `Weitere Filter` und Footer mit `Zurücksetzen`/`Anwenden`; Mobile nutzt ein Bottom Sheet mit gleichem Inhalt und sticky Footer.
- Gespeicherte Ansichten sind Arbeitsansichten, keine Filteroption. Sie sitzen separat im Ansichts-Dropdown oder im Einstellungsbereich.

### Formulare

- Default ist Lesemodus.
- Bearbeiten ist ein bewusster Modus mit Speichern/Abbrechen.
- Hospitations- und Beobachtungsdrawer verwenden dieselben Bausteine für Drawerbreite, Kopfzeile und Kontaktprofil (`is-profile-mode`). Die Beobachtungsnummer steht unmittelbar am Befundtitel im grauen Kreis der Liste. Der Abschnitt „Hospitation“ zeigt ein schreibgeschütztes Profil mit 44px-Kontaktavatar, Kontaktname und Organisationsname als normalem Text. Nur der Ursprungseintrag ist über „In Hospitation öffnen“ in der Abschnittsüberschrift erreichbar. Datum und Ort stehen in einer gemeinsamen Textzeile, der Ownername darunter; diese Angaben haben keine eigenen Icons, Badges oder Owneravatare. Desktop ordnet Identität und Terminbezug nebeneinander an, mobil untereinander. Die normale Hospitationsdarstellung bleibt unverändert.
- Beobachtung, Codierung und Hospitation werden durch Abschnittsabstände und Trennlinien gegliedert. Die Texte bestehen aus einer kurzen, aussagekräftigen Kurzfassung als Überschrift und einem ausführlichen Feld „Beobachtung“ auf dezent grauer Fläche über die gesamte Breite. Eine kräftige Feldüberschrift mit feiner Trennlinie grenzt den Text ab. Relevanter Situationskontext gehört an den Anfang der Beobachtung; ein eigenes Situationsfeld entfällt. Die Beobachtungsliste zeigt nur die Kurzfassung.
- Kurzfassung und Beobachtung nutzen kleine runde `hospitation-edit-trigger`-Stifte unmittelbar am Titel bzw. neben der Feldüberschrift mit Speichern/Abbrechen. Angaben zur Ursprungshospitation sind im Beobachtungsdrawer nicht bearbeitbar. Codierungen erhalten dezente Feldrahmen und werden direkt geändert: Relevanz über fünf anklickbare Punkte mit Rücksetzung auf offen, Quelle und weitere Codes über farbig hinterlegte Werte mit kompakter Auswahlliste und Definitionen. Auch noch nicht festgelegte Werte behalten die Farbe ihrer Codierung. Eine Auswahl speichert genau das betreffende Feld ohne zusätzlichen Speicherdialog. Tastatursteuerung, sichtbarer Fokus, Speicherstatus und Fehlermeldungen gehören zum Control; bei fehlender Berechtigung erscheinen ausschließlich lesbare Werte.
- Beobachtung, Quelle und alle Codierungen besitzen Info-Buttons, die kurze Ausfüllhinweise im Lesefluss einblenden. Sie sind auch mit Leserechten per Klick und Tastatur zugänglich; Escape schließt zuerst die Hilfe und erhält einen laufenden Entwurf. Die gleichen Hinweise begleiten die Textbearbeitung und Codeauswahl; auch der Kurzfassungseditor enthält einen Ausfüllhinweis.
- Im Beobachtungsdrawer stammen Codewerte, Anzeigenamen und Ausfüllhinweise aus Codebuch 1.1. Prozessphase, Problemtyp und Auswirkung bilden die primäre Codierung; Quelle steht unmittelbar am Beobachtungstext. Beobachtungsart, nächste Nutzung und Relevanz liegen eingeklappt unter „Spätere Bewertung“. Direkte Auswahl speichert einen einzelnen Wert; Relevanz bleibt über Punkte bedienbar. Alte Codierungen werden angezeigt und erhalten, bis ausdrücklich eine andere Auswahl getroffen wird. Quelle darf offenbleiben. Der gemeinsame Formular- und Exportstand erhält dieselben Werte und Anzeigenamen.
- Bestehende Situationsangaben werden durch den gemeinsamen `observationText`-Helper unverändert als erster Absatz vor dem Beobachtungstext angezeigt und exportiert. Identische oder bereits am Textanfang enthaltene Angaben werden nicht doppelt eingefügt. Lesen löst keine Datenmigration aus. Erst beim Speichern des gemeinsam bearbeiteten Beobachtungstexts werden die bisherigen Kontextfelder im selben Schreibvorgang geleert; Änderungen allein an Kurzfassung oder Codierungen behalten sie bei. Word und PDF folgen in allen drei Exportarten derselben Struktur: Kurzfassung als Überschrift, darunter ein zusammenhängendes Feld „Beobachtung“, kein eigenes Feld „Situation“.
- Labels kurz, Hilfetexte sparsam.
- Validierung direkt am Feld, Statusmeldung oben nur für zusammenfassende Fehler.
- Pflichtfelder werden sachlich markiert, nicht alarmistisch.
- Kontaktanlage nutzt den Quick-Add-Grundsatz: Im Drawer ist nur `Name` Pflicht, Organisation/Sektor/Standort/Owner sind empfohlen und dürfen nicht blockieren.
- Optionale Formularbereiche werden als kompakte Accordions geführt. Sie nutzen dieselben Inputs, Selects, Textareas, Fehler- und Fokuszustände wie Bearbeitungsformulare.
- Prioritäten werden deutsch angezeigt: `Hoch`, `Mittel`, `Niedrig`, `Keine / Unbekannt`; rohe Werte wie `medium` erscheinen nicht im UI.

### Kontaktprofil und Medien

- Kontaktprofile nutzen einen ruhigen Profilkopf mit Bild/Initialen, Name, Organisation, Sektor, Fachrichtung, Ort und dezenten Schnellaktionen.
- Stammdaten, Kontaktwege, Themen, Notizen, Quelle sowie `Bild & Quelle` erscheinen im Lesemodus als kompakte Zeilen oder Chips.
- Vollständige Personenprofile nutzen eigene Routen wie `#person/contact/<id>`, `#person/expert/<id>` und `#person/stakeholder/<id>`. Vollständige Organisationsprofile nutzen `#organization/care/<id>`, `#organization/expert/<id>` und `#organization/stakeholder/<id>`. Tabellen- und Kartenkontexte dürfen auf Desktop vorher eine kompakte Vorschau zeigen.
- Keine alten Fact-Card-Muster für einzelne Felder; Profilsektionen nutzen flache Cards mit Zeilenstruktur.
- Kontaktbilder nutzen zentrale Avatar-Klassen: `.avatar`, `.avatar-sm`, `.avatar-md`, `.avatar-lg`, `.avatar-fallback`, `.contact-image`.
- Kontaktbilder müssen `object-fit: cover` und `object-position: center` nutzen. Bei fehlender oder kaputter URL erscheint ein Initialen-Fallback.
- Bildquellen sind dokumentierbar, aber nicht prominent im Profilkopf. Hinweise zu fehlender Bildquelle bleiben dezent und adminnah.

### Topbar und globale Aktionen

- Die Topbar bleibt ruhig; primäre Arbeitsaktionen wie Kontakt oder Organisation anlegen sollen im jeweiligen Workspace bzw. in der Tabellen-Command-Row stehen.
- Kontaktimport gehört in den Bereich `Importe`, nicht dauerhaft in die globale Topbar.
- Profilzugang erfolgt über den Nutzerbereich der Sidebar; keine zweite prominente Nutzeranzeige, wenn die Sidebar sichtbar ist.

### Kontaktanlage und Bulk-Anlage

- Es gibt drei getrennte Wege: Einzelkontakt per Drawer, Bulk-Anlage per Online-Tabelle und Dateiimport per CSV/Excel.
- Die Online-Tabelle gehört in den Bereich `Importe`, ist aber kein Dateiimport und nutzt kein CSV-Mapping.
- Die Bulk-Tabelle orientiert sich visuell an der Kontaktliste: kompakte Tabellenheader, ruhige Zellinputs, fixe Spalten und eine knappe Statuszusammenfassung.

## UX-Muster

- Kontaktprofil als CRM-Profil: Name, Organisation, Rolle, Ort, Kontaktwege, Themen, Notizen, Aktivität.
- Nutzerprofil als eigene App-Seite: Anzeigename, Rolle, E-Mail, Foto/Initialen und wenige persönliche Einstellungen.
- Admin-Hinweise dezent: keine dominanten Banner, solange keine Aktion erforderlich ist.
- Kartenmodus ist Analyse-/Orientierungsmodus, nicht zweite Kontaktverwaltung.
- Auswertung ist operativ: Zahlen helfen Entscheidungen, keine dekorativen Charts.
- Import ist Wizard/Workflow, darf visuell dichter und geführter sein, muss aber dieselben Controls nutzen.

## Verstoßkriterien

Eine UI-Änderung verstößt gegen dieses Designsystem, wenn sie:

- neue Farben, Schatten, Radien oder Gradients hart codiert, obwohl Tokens existieren,
- neue Button-/Badge-/Card-Varianten ohne Designsystem-Erweiterung einführt,
- eine zweite Suche im gleichen Kontext erzeugt,
- Lesemodus durch Formularfelder ersetzt,
- Admin-/Systemhinweise prominenter macht als fachliche CRM-Daten,
- Titel oder Statusinformationen doppelt anzeigt,
- Cards als dekorative Layoutsektionen statt als Inhaltseinheiten nutzt.
