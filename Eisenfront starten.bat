@echo off
REM Startet Eisenfront und oeffnet es im Browser.
cd /d "%~dp0"
if not exist node_modules (
  echo Erster Start: lade Bausteine herunter ...
  call npm install
)
start "" http://localhost:5173
echo.
echo Eisenfront laeuft. Fuer iPad/iPhone im selben WLAN die "Network"-Adresse unten im Safari oeffnen.
echo Zum Beenden dieses Fenster schliessen.
echo.
call npx vite --port 5173 --host
