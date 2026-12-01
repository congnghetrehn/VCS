@echo off
REM ============================================================================
REM build.bat -- builds VcsPlcsimHelloV3.exe with csc.exe shipped with
REM .NET Framework 4.8.1. No .NET SDK and no Siemens DLL/reference needed:
REM the console loads the PLCSIM Advanced API assembly at run time via
REM Assembly.LoadFile, so it compiles with no Siemens assembly present.
REM
REM Run this file from the folder that contains VcsPlcsimHelloV3.cs.
REM Run the resulting exe from an account in the PlcSimUsers group.
REM ============================================================================
setlocal
if not exist VcsPlcsimHelloV3.cs goto :nocs
set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" goto :nocsc
"%CSC%" /nologo /platform:x64 /target:exe /out:VcsPlcsimHelloV3.exe VcsPlcsimHelloV3.cs
if errorlevel 1 goto :buildfail
echo [OK] Built VcsPlcsimHelloV3.exe (x64, .NET Framework 4.8, no Siemens reference).
echo.
echo Run it with instance VCS_S2 powered on. NO re-download needed
echo this time (v2 S12 failed before MemoryReset ran, program intact).
echo   .\VcsPlcsimHelloV3.exe ^> ket-qua-s2-v3.txt 2^>^&1
echo Then send the whole ket-qua-s2-v3.txt back.
echo NOTE: if this run S12 succeeds, MemoryReset WILL erase the
echo program -- re-download it before the NEXT run.
goto :end
:nocs
echo [ERROR] VcsPlcsimHelloV3.cs not found in the current folder.
echo Run build.bat from the folder that contains VcsPlcsimHelloV3.cs.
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
