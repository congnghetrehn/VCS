# VcsPlcsimHelloV4 — T-002 Spike S2 console (v4: MemoryReset -14 DIAGNOSIS)

## Mục lục

- [Safety — read first](#safety--read-first)
- [Ground truth](#ground-truth)
- [Build (on the Windows machine)](#build-on-the-windows-machine)
- [Run](#run)
- [What v4 does NOT do](#what-v4-does-not-do)
- [Status](#status)

Minimal diagnostic console for the **only** open problem of T-002:
`MemoryReset(60000)` threw `SimulationRuntimeException` Error Code **-14
`InstanceNotRunning`** in v2 *and* v3, while the **identical** call in v1
worked (42893 ms). v3 already **refuted** the "because it was Frozen"
hypothesis (v3 left SingleStep, settled to Run, and still got -14).

v4 does **not** enter SingleStep, does **not** cycle, does **not** touch
I/O or tags. It only runs, in order:

- **D1** — list instances, attach to `VCS_S2`, log
  `OperatingState`/`OperatingMode`/`CPUType` and **`LicenseStatus`**
  (the `IInstance` property returning `ERuntimeErrorCode` — direct
  evidence about the license at run time).
- **D2 (baseline, H6 race)** — ensure state Run, wait **5 s**, re-confirm
  Run, then `MemoryReset(60000)`. If it passes, the run **stops here**.
- **D3 (only if D2 fails; H2 "needs Stop")** — `Stop()` the CPU, then
  `MemoryReset(60000)`. If it passes, the run **stops here**.
- **D4 (only if D3 fails; H5 "process channel broken")** — `PowerOff()`,
  `PowerOn(60000)`, then `MemoryReset(60000)`. `PowerOff`/`PowerOn` are
  process-management calls like `MemoryReset`: if `PowerOff` **also**
  throws -14 (or a similar process error), that is strong evidence the
  process-management channel is broken while the CPU channel (S01–S11
  in v1–v3) still works fine. If a step throws `InterfaceRemoved` /
  `DoesNotExist`, the interface is re-created once and the call retried
  once before failing.

The summary prints D1–D4 PASS/FAIL plus a verdict per hypothesis:

- **H2** — `MemoryReset` needs state Stop, not Run.
- **H5** — the process-management channel broke after the user
  restarted the runtime (before the v2 run); the CPU channel works.
- **H6** — the call was made too soon after a mode change (race).

## Safety — read first

> **NO re-download is needed BEFORE this run.** v3's S12 failed before
> `MemoryReset` ran, so the sample program is still in `VCS_S2`.
>
> **But: any `MemoryReset` that SUCCEEDS in this run ERASES the sample
> program** (proven by v1). The summary says whether a reset passed:
> if it did, **re-download the program** (TIA Portal, same as Part C2)
> before the next run. If every reset failed, the program is intact.

## Ground truth

Siemens **S7-PLCSIM Advanced API Programming Manual, V6.0 UPD1,
03/2024, A5E53246567-AB** + the Siemens API reference at
developer.siemens.com (`IInstance`):

- `MemoryReset()` — "Shuts down the virtual controller, closes its
  process and restarts it." Expected states for success: `{STOP, RUN}`.
- `-14 InstanceNotRunning` — "The process of the virtual controller
  is not running."
- `LicenseStatus` (property, `IInstance`) — `ERuntimeErrorCode`,
  "information about whether a Trial License is currently in use".
- A Siemens KB article about -14 (SIMIT start failure) blames a broken
  Npcap / virtual-Ethernet-adapter install and prescribes repair /
  reinstall of PLCSIM Advanced — but the TIA download still works on
  this machine, so that hypothesis is weak here; v4 tests H2/H5/H6
  first because they are cheap to discriminate.

## Build (on the Windows machine)

No .NET SDK and no Siemens DLL needed — the console is **fully
late-bound via reflection** (`Assembly.LoadFile` on the API 6.0 x64 DLL
resolved via registry
`HKLM\SOFTWARE\Wow6432Node\Siemens\Shared Tools\PLCSIMADV_SimRT`,
value `Path`, + `API\6.0\...`), so it compiles with no Siemens assembly
present. It must run as **x64** (the API assembly is x64-only).

```bat
build.bat
```

This uses `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`
(`/platform:x64`, no `/reference`).

## Run

Prerequisites: instance `VCS_S2` exists (powered on or off — D2 powers
it on if needed), and you run from an account in the `PlcSimUsers`
group. No sample program is needed for this run (v4 never reads I/O
or tags), but leave the program in place: if a reset passes, it is the
program that gets erased, and the summary will say so.

```powershell
.\VcsPlcsimHelloV4.exe > ket-qua-s2-v4.txt 2>&1
```

Then send the **whole** `ket-qua-s2-v4.txt` back. The console prints
one `[PASS]`/`[FAIL]` line per step, plus a summary block with the
D1–D4 table and the H2/H5/H6 verdicts. Exit code is `0` only if every
check passed, `1` if any check failed, `2` if the bootstrap (DLL load
/ member binding) failed.

Note: the console also writes its own copy of the same lines to
`ket-qua-s2-v4.txt` itself. When it is started with the `>` redirection
above, PowerShell already holds that file open, so the console's own
open fails — that is expected: it prints a `[WARN] BOOT cannot open
log file ...` line and continues with console-only output, which the
redirection still captures into `ket-qua-s2-v4.txt`.

## What v4 does NOT do

- No SingleStep, no `RunToNextSyncPoint`, no I/O or tag access — the
  E1/E2/E4/E5/E6 results from v1–v3 already stand (E1 PASS 0 mismatches
  with 2 cycles/exchange in v3; E2 ≈ 1197.6 cycles/s).
- No `Run()` after a successful reset: if a reset passed, the instance
  is left in Stop with no program (starting it would be pointless);
  the summary tells you to re-download instead.

## Status

**v4 — NOT YET RUN.** The first v4 run on the user's Windows machine
is itself part of T-002; **no re-download is needed** before it.
