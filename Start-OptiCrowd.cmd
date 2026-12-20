@echo off
cd /d "%~dp0"
for %%D in (controller-web design camera-web) do (
  if exist "%%D\package.json" (
    call npm.cmd --prefix %%D run build
    if errorlevel 1 goto :failed
  )
)
echo Open http://127.0.0.1:5180/ on this computer when the controller is ready.
echo Keep this window open during the show. Press Ctrl+C to stop.
node sync-server/venue.mjs
:failed
pause
