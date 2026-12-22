@echo off
REM ============================================================================
REM build.bat -- builds VcsPlcsimHelloV2.exe with csc.exe shipped with
REM .NET Framework 4.8.1. No .NET SDK and no Siemens DLL/reference needed:
REM the console loads the PLCSIM Advanced API assembly at run time via
REM Assembly.LoadFile, so it compiles with no Siemens assembly present.
REM
REM Run this file from the folder that contains VcsPlcsimHelloV2.cs.
REM Run the resulting exe from an account in the PlcSimUsers group.
REM ============================================================================
setlocal
if not exist VcsPlcsimHelloV2.cs goto :nocs
set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" goto :nocsc
"%CSC%" /nologo /platform:x64 /target:exe /out:VcsPlcsimHelloV2.exe VcsPlcsimHelloV2.cs
if errorlevel 1 goto :buildfail
echo [OK] Built VcsPlcsimHelloV2.exe (x64, .NET Framework 4.8, no Siemens reference).
echo.
echo Run it with instance VCS_S2 powered on and the T-002 sample program
echo RE-DOWNLOADED (v1 erased it with MemoryReset; T-002 guide, Part B/C):
echo   .\VcsPlcsimHelloV2.exe ^> ket-qua-s2-v2.txt 2^>^&1
echo Then send the whole ket-qua-s2-v2.txt back.
goto :end
:nocs
echo [ERROR] VcsPlcsimHelloV2.cs not found in the current folder.
echo Run build.bat from the folder that contains VcsPlcsimHelloV2.cs.
exit /b 2
:nocsc
echo [ERROR] csc.exe not found at %CSC%
echo This console needs .NET Framework 4.x 64-bit installed.
echo The T-002 machine has .NET Framework 4.8.1 -- check the path above.
exit /b 2
:buildfail
echo [ERROR] Build failed.
exit /b 1
:end
endlocal
