# RAIOS

Ein Echtzeit-Strategiespiel im Stil der klassischen 90er-RTS. Du spielst **Gefechte gegen 1–3 Bots**. Es ist als **installierbare Web-App (PWA) fürs iPhone** gebaut, läuft offline und ist für Touch und Querformat optimiert.

**▶ Spielen:** https://leonrickert42.github.io/raios/

> Hinweis: RAIOS ist ein eigenständiges, von Grund auf neu geschriebenes Spiel, inspiriert von *Command & Conquer: Red Alert* und *OpenRA*. Das Repository enthält **keine** Dateien von EA: ohne Import werden alle Grafiken als Vektorgrafik gezeichnet und alle Sounds live synthetisiert. Optional kannst du – wie bei OpenRA – die **Original-Grafiken, -Sounds und EVA-Ansagen** aus der Red-Alert-Freeware selbst laden (siehe unten). Das Spiel steht in keiner Verbindung zu EA oder OpenRA.

## Auf dem iPhone installieren
1. Den Link oben in **Safari** öffnen.
2. Auf **Teilen** (Quadrat mit Pfeil) tippen und dann **„Zum Home-Bildschirm“** wählen.
3. Die App vom Home-Bildschirm aus starten. Sie läuft dann im Vollbild, auch offline.
4. Das iPhone quer halten.

## Original Red-Alert-Grafik & Sound (optional)
EA hat *Command & Conquer: Red Alert* 2008 als Freeware veröffentlicht. Die Dateien dürfen hier nicht mitverteilt werden, deshalb importierst du sie selbst:

1. Lade **ra-quickinstall.zip** (≈13 MB, das offizielle Paket, das auch OpenRA nutzt) in Safari herunter, z. B. von
   [Quelle 1](https://openra.baxxster.no/openra/ra-quickinstall.zip) ·
   [Quelle 2](https://republic.community/hosted/files/command-and-conquer/openra/ra-quickinstall.zip) ·
   [Quelle 3](https://openra.0x47.net/ra-quickinstall.zip)
2. Öffne RAIOS (am besten die installierte App vom Home-Bildschirm) → **„Original-Dateien“** → **Datei wählen** → ZIP aus „Downloads“ wählen.

Die App liest die Original-Formate (MIX inkl. verschlüsselter Archive, SHP, TMP, PAL, AUD) direkt im Browser und speichert nur die benötigten Dateien lokal auf deinem Gerät (IndexedDB) – nichts wird hochgeladen. Danach siehst und hörst du:
- Original-Hauptmenü (Titelbild, Metallrahmen-Dialoge mit Blaupausen-Hintergrund)
- Original-Einheiten (Schütze, Grenadier, Raketenschütze, Flammenwerfer, Ranger, Leichter/Mittlerer/Schwerer Panzer, Mammutpanzer, Artillerie, Sammler) mit 32 Blickrichtungen, Geschütztürmen und Infanterie-Animationen
- Original-Gebäude mit Aufbau-Animation, Schadensstufen und Teamfarben, Original-Gelände, Erz und Explosionen
- Original-Waffensounds, Einheiten-Stimmen („Acknowledged“, „Yes Sir“ …) und EVA-Ansagen („Construction complete“, „Unit ready“, „Our base is under attack“ …)
- Original-Symbole in der Bauleiste

Über ✕ im Dialog „Original-Dateien“ lassen sich die Dateien wieder entfernen. Nach einem Update mit neuen Einheiten/Gebäuden zeigt das Menü einen Hinweis – dann die ZIP einfach einmal neu importieren.

## Spielprinzip
- Wie im Original wird die Bauleiste schrittweise freigeschaltet (EVA: „Neue Bauoptionen“, neue Symbole leuchten):

  | Gebäude | schaltet frei |
  |---|---|
  | Kraftwerk | Kaserne, Raffinerie |
  | Kaserne | Bunker · Schütze, Grenadier, Raketenschütze |
  | Raffinerie | Waffenfabrik, Radarstation |
  | Waffenfabrik | Großkraftwerk, Reparaturwerk, Geschützturm · Ranger, Leichter & Mittlerer Panzer, Sammler |
  | Radarstation | Flammenwerfer, Schwerer Panzer, Artillerie |
  | Waffenfabrik + Radar | Technologiezentrum |
  | Technologiezentrum | Tesla-Spule, Mammutpanzer |
- **Reparaturwerk**: Fahrzeuge auswählen und das Werk antippen – sie werden gegen Geld repariert. Der Mammutpanzer repariert sich selbst bis zur Hälfte.
- Sammler ernten Erz und bringen es zur Raffinerie. So kommt Geld rein.
- Bei zu wenig Strom läuft die Produktion nur halb so schnell und Geschütztürme fallen aus.
- Es gilt ein Schere-Stein-Papier-Prinzip über Panzerungs- und Sprengkopfarten.
- Du gewinnst, wenn alle gegnerischen Gebäude und Einheiten zerstört sind.

## Steuerung (Touch)
| Geste | Aktion |
|---|---|
| Ein Finger ziehen | Karte verschieben |
| Zwei Finger | Zoomen |
| Einheit antippen | Auswählen |
| Doppeltipp auf Einheit | Alle Einheiten dieses Typs im Bild auswählen |
| Lang drücken + ziehen / Knopf **▭ Rahmen** | Auswahlrahmen |
| Mit Auswahl auf Boden tippen | Bewegen |
| Mit Auswahl auf Gegner tippen | Angreifen |
| Sammler auswählen und auf Erz tippen | Ernten |
| **➶ Angriff** | Angriffsbewegung (greift unterwegs alles an) |
| Bauleiste antippen | Bauen bzw. in die Warteschlange; lang drücken bricht ab |
| Fertiges Gebäude in der Leiste antippen | Platzieren (Vorschau grün/rot) |
| Kaserne/Werk antippen, dann Karte antippen | Sammelpunkt setzen |
| Minikarte | Ansicht springen |

Am Computer: Linksklick wählt aus bzw. zieht einen Rahmen, Rechtsklick gibt einen Befehl, das Mausrad zoomt, Leertaste pausiert.

## Optionen
Kartengröße, 1–3 Gegner, Schwierigkeit (Leicht/Normal/Schwer), Startgeld, „Alle gegen alle“ oder „Bots im Team gegen dich“, Spieltempo, Soundeffekte und Sprachansagen.

## Technik
Reines HTML5/Canvas/JavaScript ohne Abhängigkeiten oder Build-Schritt.

| Datei | Inhalt |
|---|---|
| `js/data.js` | Werte für Einheiten, Gebäude und Waffen |
| `js/map.js` | Zufallskarten-Generator und A*-Wegfindung |
| `js/game.js` | Simulation (30 Ticks/s) |
| `js/ai.js` | Bot-KI (Basisbau, Wirtschaft, Verteidigung, Angriffswellen) |
| `js/render.js` | Darstellung mit Nebel des Krieges |
| `js/raformats.js` | Leser für die Westwood-Formate: MIX (inkl. Blowfish/RSA-Schlüssel), SHP, TMP, PAL, AUD (IMA/WS-ADPCM), ZIP |
| `js/raassets.js` | Import, lokale Speicherung, Teamfarben-Remap, Sprite- & Sound-Cache |
| `js/bfinit.js` | Blowfish-Startwerte (Pi-Stellen), erzeugt mit `tools/make_bfinit.py` |
| `js/ui.js` | Touch-/Maussteuerung, Bauleiste, Minikarte, WebAudio-Sounds |
| `js/main.js` | Menü und Spielschleife |
| `sw.js` | Service Worker für den Offline-Betrieb |

Lokal starten: `python3 -m http.server` im Ordner ausführen und dann http://localhost:8000 öffnen.
Icons neu erzeugen: `python3 tools/make_icons.py`
