@echo off
REM ============================================================================
REM build.bat -- builds VcsPlcsimHelloV5.exe with csc.exe shipped with
REM .NET Framework 4.8.1. No .NET SDK and no Siemens DLL/reference needed:
REM the console loads the PLCSIM Advanced API assembly at run time via
REM Assembly.LoadFile, so it compiles with no Siemens assembly present.
REM
REM Run this file from the folder that contains VcsPlcsimHelloV5.cs.
REM Run the resulting exe from an account in the PlcSimUsers group.
REM ============================================================================
setlocal
if not exist VcsPlcsimHelloV5.cs goto :nocs
set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" goto :nocsc
"%CSC%" /nologo /platform:x64 /target:exe /out:VcsPlcsimHelloV5.exe VcsPlcsimHelloV5.cs
if errorlevel 1 goto :buildfail
echo [OK] Built VcsPlcsimHelloV5.exe (x64, .NET Framework 4.8, no Siemens reference).
echo.
echo Run it with the V21 instance powered on. NO re-download needed
echo before this run (Parts C1'-C3' done, sample program downloaded).
echo With the default instance name VCS_2:
echo   .\VcsPlcsimHelloV5.exe ^> ket-qua-s2-v5.txt 2^>^&1
echo With a different instance name (e.g. VCS_S2_V21):
echo   .\VcsPlcsimHelloV5.exe VCS_S2_V21 ^> ket-qua-s2-v5.txt 2^>^&1
echo Then send the whole ket-qua-s2-v5.txt back.
echo NOTE: if this run S12 succeeds, MemoryReset WILL erase the
echo program -- re-download it before the NEXT run.
goto :end
:nocs
echo [ERROR] VcsPlcsimHelloV5.cs not found in the current folder.
echo Run build.bat from the folder that contains VcsPlcsimHelloV5.cs.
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
