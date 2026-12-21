@echo off
REM ============================================================================
REM build.bat -- builds VcsPlcsimHello.exe with csc.exe shipped with
REM .NET Framework 4.8.1. No .NET SDK and no Siemens DLL/reference needed:
REM the console loads the PLCSIM Advanced API assembly at run time via
REM Assembly.LoadFile, so it compiles with no Siemens assembly present.
REM
REM Run this file from the folder that contains VcsPlcsimHello.cs.
REM Run the resulting exe from an account in the PlcSimUsers group.
REM ============================================================================
setlocal
if not exist VcsPlcsimHello.cs goto :nocs
set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" goto :nocsc
"%CSC%" /nologo /platform:x64 /target:exe /out:VcsPlcsimHello.exe VcsPlcsimHello.cs
if errorlevel 1 goto :buildfail
echo [OK] Built VcsPlcsimHello.exe (x64, .NET Framework 4.8, no Siemens reference).
echo.
echo Run it with instance VCS_S2 powered on and the T-002 sample program
echo downloaded (T-002 guide, Part B/C):
echo   .\VcsPlcsimHello.exe ^> ket-qua-s2.txt 2^>^&1
echo Then send the whole ket-qua-s2.txt back.
goto :end
:nocs
echo [ERROR] VcsPlcsimHello.cs not found in the current folder.
echo Run build.bat from the folder that contains VcsPlcsimHello.cs.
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
