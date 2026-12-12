@echo off
setlocal
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Installe la version LTS de Node.js depuis https://nodejs.org/fr/download
  echo Puis double-clique a nouveau sur ce fichier.
  pause
  exit /b 1
)
set "JARPEN_HOST=127.0.0.1"
set "JARPEN_ORIGIN="
node.exe "%~dp0application\server.mjs" --ouvrir
set "JARPEN_EXIT=%ERRORLEVEL%"
if not "%JARPEN_EXIT%"=="0" pause
exit /b %JARPEN_EXIT%
