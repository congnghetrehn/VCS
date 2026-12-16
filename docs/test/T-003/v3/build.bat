@echo off
REM ============================================================================
REM build.bat -- builds VcsTiaExport.exe with csc.exe shipped with
REM .NET Framework 4.8.1. No .NET SDK needed. The console references
REM Siemens.Engineering.Base.dll + Siemens.Engineering.Step7.dll
REM (TIA Portal V21.0, File version 2100.0.121.1) with /reference: --
REM csc.exe never copies referenced assemblies to the output folder,
REM so this is Copy Local: False by construction. No Siemens DLL is
REM copied into the repo or next to the exe by this build, and the
REM console itself loads the DLLs at run time via Assembly.LoadFile
REM (fully late-bound via reflection -- see VcsTiaExport.cs).
REM
REM This file MUST keep CRLF line endings -- cmd.exe cannot run a .bat
REM file with LF endings (2026-12-01: "installed. was unexpected at
REM this time"). Before committing, add a line for
REM docs/test/T-003/*/build.bat to .gitattributes (same pattern as the
REM T-002 build.bat files), or git will normalise this file to LF.
REM
REM Run this file from the folder that contains VcsTiaExport.cs.
REM Run the resulting exe from an account in the "Siemens TIA Openness"
REM Windows group, with TIA Portal Offline.
REM ============================================================================
setlocal
if not exist VcsTiaExport.cs goto :nocs
set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" goto :nocsc
set APIDIR=C:\Program Files\Siemens\Automation\Portal V21\PublicAPI\V21\net48
if defined TIA_PUBLICAPI_DIR set APIDIR=%TIA_PUBLICAPI_DIR%
if not exist "%APIDIR%\Siemens.Engineering.Base.dll" goto :nodll
if not exist "%APIDIR%\Siemens.Engineering.Step7.dll" goto :nodll
"%CSC%" /nologo /langversion:5 /platform:x64 /target:exe /out:VcsTiaExport.exe /reference:"%APIDIR%\Siemens.Engineering.Base.dll" /reference:"%APIDIR%\Siemens.Engineering.Step7.dll" VcsTiaExport.cs
if errorlevel 1 goto :buildfail
echo [OK] Built VcsTiaExport.exe (x64, .NET Framework 4.8, C# 5, TIA V21 Openness).
echo.
echo Run --dry-run first (checks the environment, does not open TIA):
echo   .\VcsTiaExport.exe --project Z:\PLC\VCS-projects\VCS_S3_Openness_V21\VCS_S3_Openness_V21.ap21 --plc PLC_1 --out Z:\PLC\VCS-tests\VCS_S3_Export_V21 --dry-run ^> ket-qua-s3-v21-dryrun.txt 2^>^&1
echo.
echo Then the real export (TIA must be Offline):
echo   .\VcsTiaExport.exe --project Z:\PLC\VCS-projects\VCS_S3_Openness_V21\VCS_S3_Openness_V21.ap21 --plc PLC_1 --out Z:\PLC\VCS-tests\VCS_S3_Export_V21 ^> ket-qua-s3-v21.txt 2^>^&1
echo.
echo Then send back ket-qua-s3-v21.txt + manifest.json + the 10 .xml files.
echo NOTE: the first run may show a TIA dialog asking to allow Openness
echo access -- click Allow / Yes (asked only once).
goto :end
:nocs
echo [ERROR] VcsTiaExport.cs not found in the current folder.
echo Run build.bat from the folder that contains VcsTiaExport.cs.
exit /b 2
:nocsc
echo [ERROR] csc.exe not found at %CSC%
echo This console needs .NET Framework 4.x 64-bit installed.
echo The T-003 machine has .NET Framework 4.8.1 -- check the path above.
exit /b 2
:nodll
echo [ERROR] Siemens Openness DLLs not found in %APIDIR%
echo Expected: Siemens.Engineering.Base.dll + Siemens.Engineering.Step7.dll
echo (TIA Portal V21.0 base, File version 2100.0.121.1).
echo Set TIA_PUBLICAPI_DIR to the PublicAPI\V21\net48 folder if TIA is
echo installed somewhere else.
exit /b 2
:buildfail
echo [ERROR] Build failed.
exit /b 1
:end
endlocal
