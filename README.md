# Eisenfront

Ein eigenes, modernes Echtzeit-Strategiespiel für den Browser: Basisbau, Rohstoffe, Produktion,
Kampf gegen eine KI und Nebel des Krieges. Läuft auf PC, iPad und iPhone und kann als App
installiert werden (PWA).

## Spielen

- **Im Internet:** https://bode171.github.io/eisenfront/ (läuft nach dem ersten Laden auch offline).
  Jeder Push auf `main` veröffentlicht automatisch die neue Version.
- **Am PC:** Doppelklick auf `Eisenfront starten.bat`. Der Browser öffnet sich mit dem Spiel.
- **Auf iPad/iPhone (gleiches WLAN):** Nach dem Start zeigt das schwarze Fenster eine Zeile
  `Network: http://192.168.…:5280`. Diese Adresse in Safari öffnen.

Voraussetzung am PC: [Node.js](https://nodejs.org) (ist bereits installiert).

## Nationen

Spielbar sind die 19 Staaten der G20. Jede Nation hat ihre Flagge, eine Teamfarbe und einen eigenen
Vorteil (z. B. Deutschland: stärkere Kampfpanzer, USA: schnellerer Artillerieschlag, China: günstigere
Infanterie). Die Werte stehen in `src/nations.js`. Der Konflikt im Spiel ist frei erfunden.

## Steuerung

| | Maus & Tastatur | Touch |
|---|---|---|
| Auswählen | Linksklick, Rahmen ziehen, Doppelklick = alle gleichen | Antippen, lange drücken + ziehen = Rahmen, Doppeltippen |
| Befehl | Rechtsklick auf Boden / Feind / Erz | Nach Auswahl auf Boden / Feind / Erz tippen |
| Kamera | WASD, Pfeiltasten, Bildrand, Mausrad, rechte Maustaste ziehen = drehen | Ein Finger ziehen, zwei Finger = Zoom/Drehen |
| Sonstiges | R = Angriffsmarsch, X = Stopp, Strg+1–9 = Gruppe, Leertaste = zur Auswahl, H = Basis, Entf = verkaufen | Knöpfe unten |

## Für Entwickler

```
npm install
npm run dev      # Entwicklungsserver
npm run build    # fertige Dateien in dist/ (für Webhosting)
```

Aufbau: `src/config.js` (alle Spielwerte), `terrain.js` (Karte), `nav.js` (Wegfindung),
`entities.js` (Einheiten, Gebäude, Geschosse), `game.js` (Spielregeln), `ai.js` (Gegner),
`effects.js` (Explosionen, Rauch), `fog.js` (Nebel des Krieges), `input.js` (Steuerung),
`ui.js` (Oberfläche), `nations.js` (Nationen und Vorteile), `flags.js` (Flaggen), `models.js` (3D-Modelle aus Grundformen), `audio.js` (Geräusche).
