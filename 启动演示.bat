@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

set "PORT=8123"
set "URL=http://127.0.0.1:%PORT%/"

echo.
echo   太阳系 · 手势演示（土星 / 水星）
echo   ----------------------------------------
echo   地址: %URL%
echo   关掉这个窗口 = 停止服务
echo.

rem ---- 找一个能用的 node ----
set "NODE="
where node >nul 2>nul && set "NODE=node"

if not defined NODE (
  for %%P in ("%USERPROFILE%\.dsh\dsh-runtimes\*\dependencies\node\bin\node.exe") do (
    if exist "%%~fP" set "NODE=%%~fP"
  )
)

if not defined NODE (
  if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
)
if not defined NODE (
  if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
)

if not defined NODE (
  echo   [x] 没找到 Node.js。
  echo.
  echo   这个演示需要一个本地服务（浏览器只在 localhost / https 下
  echo   才允许用摄像头），所以不能直接双击 index.html。
  echo.
  echo   装一个 Node.js 就能用了: https://nodejs.org/
  echo.
  pause
  exit /b 1
)

echo   用这个 node: !NODE!
echo.

rem 服务起来后再开浏览器
start "" /b cmd /c "timeout /t 2 >nul & start "" %URL%"

"!NODE!" serve.mjs %PORT%

echo.
echo   服务已停止。
pause
endlocal
