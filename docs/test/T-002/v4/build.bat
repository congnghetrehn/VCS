@echo off
REM ============================================================================
REM build.bat -- builds VcsPlcsimHelloV4.exe with csc.exe shipped with
REM .NET Framework 4.8.1. No .NET SDK and no Siemens DLL/reference needed:
REM the console loads the PLCSIM Advanced API assembly at run time via
REM Assembly.LoadFile, so it compiles with no Siemens assembly present.
REM
REM Run this file from the folder that contains VcsPlcsimHelloV4.cs.
REM Run the resulting exe from an account in the PlcSimUsers group.
REM ============================================================================
setlocal
if not exist VcsPlcsimHelloV4.cs goto :nocs
set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" goto :nocsc
"%CSC%" /nologo /platform:x64 /target:exe /out:VcsPlcsimHelloV4.exe VcsPlcsimHelloV4.cs
if errorlevel 1 goto :buildfail
echo [OK] Built VcsPlcsimHelloV4.exe (x64, .NET Framework 4.8, no Siemens reference).
echo.
echo Run it with instance VCS_S2 existing (on or off).
echo NO re-download needed BEFORE this run (v3 S12 failed
echo before MemoryReset ran, program intact).
echo   .\VcsPlcsimHelloV4.exe ^> ket-qua-s2-v4.txt 2^>^&1
echo Then send the whole ket-qua-s2-v4.txt back.
echo WARNING: if any MemoryReset in this run SUCCEEDS, it WILL
echo erase the sample program -- re-download it before the NEXT run.
goto :end
:nocs
echo [ERROR] VcsPlcsimHelloV4.cs not found in the current folder.
echo Run build.bat from the folder that contains VcsPlcsimHelloV4.cs.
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
