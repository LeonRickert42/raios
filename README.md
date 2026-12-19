# IRONCLASH

Ein Echtzeit-Strategiespiel im Stil der klassischen 90er-RTS. Du spielst **Gefechte gegen 1–3 Bots**. Es ist als **installierbare Web-App (PWA) fürs iPhone** gebaut, läuft offline und ist für Touch und Querformat optimiert.

**▶ Spielen:** https://leonrickert42.github.io/ironclash/

> Hinweis: IRONCLASH ist ein eigenständiges, von Grund auf neu geschriebenes Spiel, inspiriert von Klassikern wie *Command & Conquer: Red Alert* und dem Open-Source-Projekt *OpenRA*. Es nutzt **keinen** Code, keine Grafiken und keine Sounds aus diesen Spielen. Alle Grafiken werden als Vektorgrafik gezeichnet, alle Sounds werden live synthetisiert. Das Spiel steht in keiner Verbindung zu EA oder OpenRA.

## Auf dem iPhone installieren
1. Den Link oben in **Safari** öffnen.
2. Auf **Teilen** (Quadrat mit Pfeil) tippen und dann **„Zum Home-Bildschirm“** wählen.
3. Die App vom Home-Bildschirm aus starten. Sie läuft dann im Vollbild, auch offline.
4. Das iPhone quer halten.

## Spielprinzip
- **Kraftwerk → Raffinerie → Kaserne → Fahrzeugwerk → Radar**, dazu Bunker und Geschütztürme zur Verteidigung.
- Sammler ernten Erz und bringen es zur Raffinerie. So kommt Geld rein.
- Bei zu wenig Strom läuft die Produktion nur halb so schnell und Geschütztürme fallen aus.
- Einheiten: Schütze, Raketenschütze, Späher, Panzer, schwerer Panzer, Artillerie und Sammler. Es gilt ein Schere-Stein-Papier-Prinzip über Panzerungs- und Sprengkopfarten.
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
| `js/ui.js` | Touch-/Maussteuerung, Bauleiste, Minikarte, WebAudio-Sounds |
| `js/main.js` | Menü und Spielschleife |
| `sw.js` | Service Worker für den Offline-Betrieb |

Lokal starten: `python3 -m http.server` im Ordner ausführen und dann http://localhost:8000 öffnen.
Icons neu erzeugen: `python3 tools/make_icons.py`
