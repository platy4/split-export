@echo off
rem Removes the Split Export panel from Premiere Pro.
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$d = Join-Path $env:APPDATA 'Adobe\CEP\extensions\splitexport';" ^
  "if (Test-Path $d) {" ^
  "  $i = Get-Item $d -Force;" ^
  "  if ($i.Attributes -match 'ReparsePoint') { $i.Delete() } else { Remove-Item $d -Recurse -Force };" ^
  "  'Split Export removed. Restart Premiere Pro.'" ^
  "} else { 'Split Export is not installed.' }"
echo.
pause
