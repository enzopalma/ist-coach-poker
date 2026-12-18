@echo off
setlocal
cd /d "%~dp0"
title IST Coach - Sincronizador PT4 -> Supabase Cloud
cls

echo ============================================================
echo     IST COACH - SINCRONIZADOR AUTOMATICO PT4 A LA NUBE
echo ============================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] No se encontro Node.js en esta computadora.
    pause
    exit /b
)

if not exist "node_modules" (
    echo [1/2] Instalando dependencias...
    call npm install
)

echo Vigilando PokerTracker 4 y subiendo manos nuevas a Supabase...
echo Deja esta ventana minimizada mientras juegas.
echo.

node pt4-sync-agent.mjs --watch --interval=30
pause
