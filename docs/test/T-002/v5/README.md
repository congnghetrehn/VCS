# VcsPlcsimHelloV5 — T-002 Spike S2 console (v5: V21 branch, API 8.0)

## Mục lục

- [What changed in v5 (vs v3)](#what-changed-in-v5-vs-v3)
- [ASSUMPTION: API 8.0 keeps the 6.0 .NET surface](#assumption-api-80-keeps-the-60-net-surface)
- [Ground truth](#ground-truth)
- [Build (on the Windows machine)](#build-on-the-windows-machine)
- [Run](#run)
- [Trial-license rule (still applies on V21)](#trial-license-rule-still-applies-on-v21)
- [Known UNVERIFIED items (and how the console degrades)](#known-unverified-items-and-how-the-console-degrades)
- [Notes on the test flow](#notes-on-the-test-flow)
- [Status](#status)

C# console for the T-002 "PLCSIM Advanced hello" spike, **V21 branch**
(docs/test/T-002-test-guide.md §11). It attaches to the existing V21
instance (default name **VCS_2**, overridable — see [Run](#run))
(CPU 1511-1 PN) and checks, against the S7-PLCSIM Advanced **API V8.0**:

- bit/byte area I/O (`%I0.0 -> %Q0.0`, byte 0 round trip),
- symbolic tag access (`"DB_Count".Count`, CTU fed by `%I0.1`/`%I0.2`),
- SingleStep lockstep via `RunToNextSyncPoint()`,
- measurements E1 (RTT), E2 (cycles/s), E3 (MemoryReset time).

E8/E9 (guide §11.5) are **not** covered by this console: E8 (remote /
encrypted Runtime Manager) — this console runs local, so the result to
record is "local — chưa thử remote" unless the run was remote; E9 (V19
project on V8.0) is a TIA download test, not a console test. Both are
recorded as NOT measured in the console's summary block.

## What changed in v5 (vs v3)

v5 is based on **v3** (not v4 — v4 is only the `-14` diagnostic console,
no E1/E2 measurements). Everything else is identical to v3: same S01–S12
flow, same 2-cycle E1, same `WaitFrozen` before every SingleStep write,
same 10 ms state poll, same exit codes 0/1/2, same MemoryReset behaviour
(exit SingleStep first; a successful reset **erases** the program).

1. **API target 6.0 → 8.0.** `ApiSubPath` is now `API\8.0\...` (the V8.0
   install has no `API\6.0` folder — v3/v4 hardcode 6.0 and cannot run
   on the V8.0 rig). All user-visible strings, the exe name
   (`VcsPlcsimHelloV5.exe`) and the log file (`ket-qua-s2-v5.txt`)
   say V5 / API V8.0.
2. **Instance name is overridable from the command line.** Default is
   `VCS_2` — confirmed at C1' on 2026-12-10 (first reported as `VCS_S2`,
   corrected by the user to `VCS_2` the same day). The override stays for flexibility in
   case the instance is ever renamed. The console logs the effective
   instance name at BOOT. Rule: any argument that is not a `.dll`/`.exe`
   path and contains no `\` or `/` is treated as the instance name
   (last one wins); a `.dll` path as the first argument still overrides
   the DLL path exactly as in v3.
3. **Summary records E8/E9** as NOT measured by this console (see above).
4. **Header comment rewritten** for the V21 branch, including the
   ASSUMPTION below and the solved `-14` finding from v4.

History kept from v3: v2 **ran** on 2026-12-01 15:46 (instance VCS_S2):
**S09 PASS 10/10** — the "v1 wrote before the CPU froze" hypothesis is
**proven**. **S10: 99/100 mismatches, but perfectly regular** — the Q0.0
read always equalled the value written in the *previous* iteration, i.e.
**inputs lag exactly one cycle**; v3's two-cycle E1 is the true RTT.
**S11 E2 PASS** (1194.7 cycles/s). v3 **ran** 2026-12-01 16:01: S10 E1
PASS (0 mismatches, avg 15771.6 µs/exchange), E2 1197.6 cycles/s,
E4/E5/E6 PASS. T-002 V19 branch **CLOSED** 2026-12-01 (PR #67).

## ASSUMPTION: API 8.0 keeps the 6.0 .NET surface

v5 **assumes** API 8.0 keeps the same .NET surface as API 6.0
(`SimulationRuntimeManager`, `IInstance`, `IIOArea`, same
method/property/enum names), because the console is **fully late-bound
via reflection** — it never references a Siemens assembly at compile
time, so it builds and runs against whichever API DLL it loads at
runtime.

**If the assumption is wrong, the console fails LOUDLY, not silently:**
the BOOT/BIND phase resolves every member by name and aborts with exit
code 2, printing the exact missing type/member in the log (e.g.
`type not found: ...IInstance` or `IInstance method not found: ...`).
That log line is the signal. If you see it, send back the whole
`ket-qua-s2-v5.txt` **plus** the API 8.0 manual (or the header file
`SimulationRuntimeApi.h` from the `API\8.0` folder) so the binding can
be fixed — do not guess member names.

The V6.0 manual is the only ground truth available at write time (see
[Ground truth](#ground-truth)); table numbers in the source comments
refer to it.

Observed API 8.0 folder (user screenshot, 2026-12-10): the
`API\8.0` folder has exactly the same 3-file layout as `API\6.0`,
only larger — `Siemens.Simatic.Simulation.Runtime.Api.x64.dll`
2,853 KB, `Siemens.Simatic.Simulation.Runtime.Api.x86.dll` 2,580 KB,
`SimulationRuntimeApi.h` 183 KB (all dated 5/4/2026 1:08 PM). The DLL
filename is unchanged; only the version folder (8.0) and the file
sizes differ. This supports the ASSUMPTION above but does not prove
it — the .NET surface is only proven by the first v5 run's BOOT/BIND
log.

## Ground truth

Siemens **S7-PLCSIM Advanced API Programming Manual, V6.0 UPD1, 03/2024,
A5E53246567-AB** (public PDF) — the manual the V6.0 console was verified
against. The **API 8.0 manual was NOT available** when v5 was written;
v5 assumes the 8.0 .NET surface is unchanged from 6.0 (see ASSUMPTION
above). Key verified facts (from the 6.0 manual):

- Entry point is the static class
  `Siemens.Simatic.Simulation.Runtime.SimulationRuntimeManager`; the API
  initialises on first use (§2.3.1, Table 2-3).
- `CreateInterface(string)` / `CreateInterface(Int32)` → `IInstance`
  (Table 5-2); `RegisteredInstanceInfo { get; }` → `SInstanceInfo[]`
  (`{ Int32 ID; String Name; }`, Tables 5-4/9-54).
- `IInstance`: `PowerOn()`/`PowerOn(UInt32)` → `ERuntimeErrorCode`
  (Table 7-45; timeout ≥ 8500 ms recommended), `Run(UInt32)` /
  `Stop()` / `MemoryReset()` / `MemoryReset(UInt32)` → void
  (Tables 7-49/7-55), `UpdateTagList()` + overloads (Table 7-57),
  `TagInfos { get; }` → `STagInfo[]` (Table 7-62),
  `InputArea`/`OutputArea` → `IIOArea` (Table 7-65),
  `ReadBool(string)` / `ReadInt16(string)` (Tables 7-87/7-91),
  `OperatingMode { get; set; }` (Table 7-160),
  `RunToNextSyncPoint()` (Table 7-168),
  `RegisterOnSyncPointReachedEvent()` parameterless, `.NET` (Table 7-236),
  `WaitForOnSyncPointReachedEvent()` / `WaitForOnSyncPointReachedEvent(UInt32)`
  → `SOnSyncPointReachedResult` (OK = event received, Timeout,
  DoesNotExist = no event registered; signatures verified against the
  Siemens API reference at developer.siemens.com, `IInstance` — the
  manual's table number for this method was not verified).
- `IIOArea`: `ReadBit(UInt32, Byte)`, `ReadByte(UInt32)`,
  `ReadBytes(UInt32, UInt32)`, `WriteBit(UInt32, Byte, bool)`,
  `WriteByte(UInt32, Byte)`, `WriteBytes(UInt32, Byte[])` /
  `WriteBytes(UInt32, UInt32, Byte[])` → `UInt32`
  (Tables 7-69/7-71/7-73/7-77/7-79/7-81).
- Enums (`.NET`, §9.7): `ERuntimeErrorCode` (Table 9-78 — note
  `DoesNotExist = -4`, `WarningAlreadyExists = 18`,
  `WarningTrialModeActive = 44`), `EOperatingState` (Table 9-82),
  `EOperatingMode` (Table 9-84: `Default = 0`, `SingleStep_C = 1`),
  `ETagListDetails` (Table 9-103: `IOMCTDB = 15`).
- Sync point is **before** inputs are read (§7.6.1/§7.8): while frozen,
  write inputs → `RunToNextSyncPoint()` runs exactly one cycle → frozen
  again → read outputs. API-written inputs are invisible to TIA watch
  tables and vice versa (§7.6.1).

## Build (on the Windows machine)

No .NET SDK and no Siemens DLL needed — the console is **fully late-bound
via reflection** (`Assembly.LoadFile` on the API 8.0 x64 DLL resolved via
registry `HKLM\SOFTWARE\Wow6432Node\Siemens\Shared Tools\PLCSIMADV_SimRT`,
value `Path`, + `API\8.0\...`), so it compiles with no Siemens assembly
present. It must run as **x64** (the API assembly is x64-only).

```bat
build.bat
```

This uses `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`
(`/platform:x64`, no `/reference`). If `csc.exe` is missing there, the
script says so instead of failing cryptically. `build.bat` has CRLF line
endings (the v1 LF bug must not come back).

## Run

Prerequisites (T-002 guide, Parts B'/C'): the V21 instance exists and is
powered on, the sample program is downloaded (OB1 `%I0.0 -> %Q0.0`,
`DB_Count` + CTU), and you run from an account in the `PlcSimUsers`
group. Parts C1'–C3' are already done on this rig (instance created,
program downloaded, CPU RUN, watch-table checks passed).

> **NO RE-DOWNLOAD NEEDED before this run.** The sample program was
> freshly downloaded in Part C2'.
>
> **But:** if v5's S12 **succeeds**, `MemoryReset()` **will** erase the
> sample program, and the run *after* that needs a re-download (TIA
> Portal, same as Part C2').

With the default instance name (`VCS_2`):

```powershell
.\VcsPlcsimHelloV5.exe > ket-qua-s2-v5.txt 2>&1
```

With a different instance name (e.g. `VCS_S2_V21`):

```powershell
.\VcsPlcsimHelloV5.exe VCS_S2_V21 > ket-qua-s2-v5.txt 2>&1
```

With an explicit DLL path (first argument) plus an instance name:

```powershell
.\VcsPlcsimHelloV5.exe "C:\Program Files (x86)\Common Files\Siemens\PLCSIMADV\API\8.0\Siemens.Simatic.Simulation.Runtime.Api.x64.dll" VCS_S2_V21 > ket-qua-s2-v5.txt 2>&1
```

Then send the **whole** `ket-qua-s2-v5.txt` back. The console prints one
`[PASS]`/`[FAIL]` line per check, plus a summary block with E1–E7 (and
E8/E9 marked NOT measured). Exit code is `0` only if every check passed,
`1` if any check failed, `2` if the bootstrap (DLL load / member
binding) failed.

Note: the console also writes its own copy of the same lines to
`ket-qua-s2-v5.txt` itself. When it is started with the `>` redirection
above, PowerShell already holds that file open, so the console's own
open fails — that is expected: it prints a `[WARN] BOOT cannot open
log file ...` line and continues with console-only output, which the
redirection still captures into `ket-qua-s2-v5.txt`.

## Trial-license rule (still applies on V21)

From the V19 branch (solved by the v4 diagnostic console, 2026-12-01):
`MemoryReset` succeeds only when the license status is OK. If the trial
dialog is left unconfirmed (`LicenseStatus = WarningTrialModeActive`,
44), `MemoryReset` throws `SimulationRuntimeException` Error Code -14
(`InstanceNotRunning`) — even from Run state, even after settling.
**Click OK on the trial/license dialog promptly at every instance
start, especially around MemoryReset.** On the V21 rig the license is a
separately purchased license (not a trial — see guide §11.6), so this
should not trigger; if S12 still fails with -14, the first thing to
check is the license status line in the log.

## Known UNVERIFIED items (and how the console degrades)

1. **Whether API 8.0 kept the 6.0 .NET surface.** See
   [ASSUMPTION](#assumption-api-80-keeps-the-60-net-surface) — a
   missing member aborts the bootstrap with exit code 2 and names the
   member. Send the log + the API 8.0 manual/header.
2. **Whether the manager members are static on `SimulationRuntimeManager`.**
   The manual says the static class is the entry point (§2.3.1) and lists
   the members under `ISimulationRuntimeManager` (Tables 1-12/1-13), but
   no C# example in the manual shows the call shape. The console binds
   them as statics first; if that fails it searches every public type in
   the assembly for a static `CreateInterface(string)`; if that also
   fails it aborts in the bootstrap section, printing the members it did
   find — send that output back and the binding will be fixed.
3. **Event-registration behaviour.** `RegisterOnSyncPointReachedEvent()`
   is parameterless in `.NET` (Table 7-236) and the manual requires
   registration before SingleStep use (§7.7), but the `.NET`
   `RunToNextSyncPoint()` table (7-168) does **not** list a
   `WarningInvalidCall` exception. The console calls the registration in
   `try/catch`: on failure it logs `[WARN]` and continues — whether
   `RunToNextSyncPoint()` still works is a T-002 finding, not a fatal
   error. The console additionally uses
   `WaitForOnSyncPointReachedEvent(UInt32)` in `WaitFrozen()`; if that
   member is absent (or the registration failed) the wait falls back to
   polling `OperatingState`, and the `[BIND]` log shows which path was
   taken.
4. **`SimulationRuntimeException` members.** The manual never documents
   the exception class's properties, so the console cannot reliably read
   an error code off a caught exception: it prints the exception type +
   message and best-effort tries properties named `RuntimeErrorCode` /
   `ErrorCode`. If a step fails with an uninformative message, that is
   the reason — the step ID still tells us where it failed.
5. **Enum spelling `DoesNotExist` vs `DoesNotExists`.** Table 9-78
   (`.NET`) says `DoesNotExist = -4`; a few other tables print
   `DoesNotExists` / `NotUpToData` (typos). The console resolves enum
   values by name with fallback spellings, then by documented numeric
   value, so a spelling slip cannot break it.
6. **Tag-list visibility.** Plain `UpdateTagList()` defaults to
   HMI-visible tags only (Table 7-57). If `"DB_Count".Count` is missing
   from the list, the console retries with
   `UpdateTagList(IOMCTDB, IsHMIVisibleOnly=false)` and says so in the
   log.
7. **Sync-point event reset semantics (still open).** The API
   reference says `WaitForOnSyncPointReachedEvent` "blocks until the
   registered event object is in the signaled state or the timeout
   interval elapses", but does not say whether the event is auto-reset
   (consumed by `RunToNextSyncPoint` / by one wait) or manual-reset
   (stays signaled while frozen). `WaitFrozen()` is written to be safe
   either way: it checks `OperatingState == Freeze` first and only
   calls the event wait when the state lags, with a 1 s bound, then
   polls. The V19 runs showed `WaitFrozen` timeouts = 0 and S09 10/10,
   so the wait works in practice; if the v5 log shows `WaitFrozen`
   timeouts or a slow S10, the per-pulse S09 states and the S10
   mismatch lines will show whether the freeze was actually late —
   that is the experiment's data, not a failure of the console.

## Notes on the test flow

- The byte test only expects output byte 0 to equal `0x01`: the sample
  program drives only `%Q0.0` (= `%I0.0`) and `%Q0.1` (CTU Q, 0 while
  Count < 100), so other output bits are 0 by construction.
- The counter reset (step S08) uses `%I0.2` (CTU `R`) for exactly one
  cycle; the pulse test (S09) is 10 × (I0.1=1 + cycle, I0.1=0 + cycle),
  with a `WaitFrozen()` before each write and one `[INFO]` line per
  pulse (state before/after the set-cycle + `Count`).
- **E1 (S10) is a 2-cycle exchange in v3/v5** (write → cycle → cycle →
  read). v1/v2 used 1 cycle and measured the input-latch delay instead
  of the RTT: v2's 99/100 mismatches were perfectly regular (each read
  equalled the previous iteration's write), which is the signature of
  the one-cycle input lag — at each sync point the CPU latches PII +
  writes PIQ and *then* freezes. The E1 average includes the
  `WaitFrozen` waits (small since the 10 ms poll).
- `MemoryReset()` does **not** keep the downloaded program — v1 proved
  this on 2026-12-01 (its post-reset bit test failed; MRES clears work
  memory and the PLCSIM instance loses the program). v5 therefore does
  **not** re-test after the reset; it records "program lost
  (must re-download)" and ends S12. **v5 also exits SingleStep
  (`OperatingMode=Default`, wait for Run/Stop) before calling
  `MemoryReset()`** — v2 called it while frozen and got Error Code -14
  (`InstanceNotRunning`). If v5's S12 succeeds, re-download before the
  next run.
- E7 (instances per license) is **not** measurable by this console.

## Status

**v5 — NOT YET RUN.** v3 ran on 2026-12-01 16:01 (S10 E1 PASS
0 mismatches, 15771.6 µs avg; E2 1197.6 cycles/s; E4/E5/E6 PASS; S12
FAIL -14, later solved by v4: trial dialog unconfirmed). The first v5
run on the user's Windows machine (V21 rig, API 8.0) is itself part of
T-002 §11; **no re-download is needed** before it (Parts C1'–C3' done,
program freshly downloaded). If v5's S12 succeeds, `MemoryReset`
erases the program — re-download before the run after that.
