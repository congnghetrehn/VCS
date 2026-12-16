@echo off
REM ============================================================================
REM build.bat -- builds VcsPlcsimHelloV3b.exe with csc.exe shipped with
REM .NET Framework 4.8.1. No .NET SDK and no Siemens DLL/reference needed:
REM the console loads the PLCSIM Advanced API assembly at run time via
REM Assembly.LoadFile, so it compiles with no Siemens assembly present.
REM
REM Run this file from the folder that contains VcsPlcsimHelloV3b.cs.
REM Run the resulting exe from an account in the PlcSimUsers group.
REM ============================================================================
setlocal
if not exist VcsPlcsimHelloV3b.cs goto :nocs
set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" goto :nocsc
"%CSC%" /nologo /platform:x64 /target:exe /out:VcsPlcsimHelloV3b.exe VcsPlcsimHelloV3b.cs
if errorlevel 1 goto :buildfail
echo [OK] Built VcsPlcsimHelloV3b.exe (x64, .NET Framework 4.8, no Siemens reference).
echo.
echo OQ-422 TEST: this is the API 6.0 client. It loads API\6.0 while the
echo runtime manager on this machine is V8.0 Update 1.
echo.
echo BEFORE RUNNING: re-download the sample program to instance VCS_2
echo (TIA Portal, same as Part C2) and set the CPU to RUN -- v5's S12
echo MemoryReset on 2026-12-10 ERASED the program from VCS_2.
echo Run it with the default instance name VCS_2:
echo   .\VcsPlcsimHelloV3b.exe ^> ket-qua-s2-v3b.txt 2^>^&1
echo With a different instance name (e.g. VCS_S2):
echo   .\VcsPlcsimHelloV3b.exe VCS_S2 ^> ket-qua-s2-v3b.txt 2^>^&1
echo Then send the whole ket-qua-s2-v3b.txt back.
echo NOTE: if this run S12 succeeds, MemoryReset WILL erase the
echo program -- re-download it before the NEXT run.
goto :end
:nocs
echo [ERROR] VcsPlcsimHelloV3b.cs not found in the current folder.
echo Run build.bat from the folder that contains VcsPlcsimHelloV3b.cs.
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
