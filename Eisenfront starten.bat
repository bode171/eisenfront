@echo off
REM Startet Eisenfront und oeffnet es im Browser.
cd /d "%~dp0"
if not exist node_modules (
  echo Erster Start: lade Bausteine herunter ...
  call npm install
)
echo.
echo Eisenfront laeuft. Fuer iPad/iPhone im selben WLAN die "Network"-Adresse unten im Safari oeffnen.
echo Zum Beenden dieses Fenster schliessen.
echo.
call npx vite --port 5280 --strictPort --host --open
echo.
echo Eisenfront wurde beendet oder konnte nicht starten.
echo Steht oben "Port 5280 is already in use", laeuft das Spiel vermutlich schon in einem anderen Fenster.
pause
