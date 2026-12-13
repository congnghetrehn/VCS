@echo off
REM ============================================================================
REM build.bat -- builds vcs-tia-export-v21.exe with csc.exe shipped with
REM .NET Framework 4.8.1. No .NET SDK needed, and NO Siemens DLL is
REM referenced: the exporter binds TIA Openness by reflection at run
REM time (inherited from the T-003 v5 prototype, PASS 10/10 on the real
REM V21 rig), so this build works on any machine with csc.exe. The
REM Siemens DLLs are only needed when the exe RUNS, on the TIA machine.
REM
REM   build.bat        -> vcs-tia-export-v21.exe (default, verified)
REM   build.bat v19    -> vcs-tia-export-v19.exe (UNVERIFIED, OQ-449:
REM                       builds, but V19 support is not claimed until
REM                       it is run on a real V19 rig)
REM
REM One binary, one TIA version (VF-5.1): the version is chosen here by
REM /define, never at run time. Core + adapter compile into ONE exe.
REM
REM This file MUST keep CRLF line endings -- cmd.exe cannot run a .bat
REM file with LF endings. .gitattributes pins it (tools/tia-export/).
REM Run from the tools\tia-export folder. Run the exe from an account
REM in the "Siemens TIA Openness" Windows group, with TIA Offline.
REM Full guide + live checklist T3: docs\tia-export.md
REM ============================================================================
setlocal
set VER=21
if /i "%~1"=="v19" set VER=19
if /i "%~1"=="19" set VER=19
if not exist VCS.TiaExport\Program.cs goto :nosrc
set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" goto :nocsc
"%CSC%" /nologo /langversion:5 /platform:x64 /target:exe /define:TIA_V%VER% /out:vcs-tia-export-v%VER%.exe VCS.TiaExport.Core\*.cs VCS.TiaExport\*.cs
if errorlevel 1 goto :buildfail
echo [OK] Built vcs-tia-export-v%VER%.exe (x64, .NET Framework 4.8, C# 5, TIA V%VER% Openness, no Siemens DLL referenced).
echo.
echo Run --dry-run first (checks the environment, does not open TIA):
echo   .\vcs-tia-export-v%VER%.exe --tia-version %VER% --project Z:\PLC\VCS-projects\VCS_S3_Openness_V21\VCS_S3_Openness_V21.ap21 --plc PLC_1 --out Z:\PLC\VCS-tests\VCS_TiaExport_P56 --dry-run ^> ket-qua-p56-dryrun.txt 2^>^&1
echo.
echo Then the real export (TIA must be Offline):
echo   .\vcs-tia-export-v%VER%.exe --tia-version %VER% --project Z:\PLC\VCS-projects\VCS_S3_Openness_V21\VCS_S3_Openness_V21.ap21 --plc PLC_1 --out Z:\PLC\VCS-tests\VCS_TiaExport_P56 ^> ket-qua-p56.txt 2^>^&1
echo.
echo NOTE: the first run may show a TIA dialog asking to allow Openness
echo access -- click Allow / Yes (asked only once).
goto :end
:nosrc
echo [ERROR] VCS.TiaExport\Program.cs not found.
echo Run build.bat from the tools\tia-export folder.
exit /b 2
:nocsc
echo [ERROR] csc.exe not found at %CSC%
echo This tool needs .NET Framework 4.x 64-bit installed.
exit /b 2
:buildfail
echo [ERROR] Build failed.
exit /b 1
:end
endlocal
