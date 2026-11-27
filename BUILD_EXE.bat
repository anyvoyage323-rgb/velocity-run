@echo off
title Building Asphalt Velocity Ultra (.exe)
echo ====================================================
echo  Installing dependencies and building Windows .exe
echo ====================================================
call npm install
call npm run build-exe
echo.
echo DONE! Your Windows .exe installer is inside the "dist" folder!
pause
