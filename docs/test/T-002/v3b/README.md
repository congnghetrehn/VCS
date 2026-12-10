# VcsPlcsimHelloV3b — T-002 Spike S2 console (v3b: OQ-422 test — API 6.0 client on the V8.0 runtime)

## Mục lục

- [What v3b is for (OQ-422)](#what-v3b-is-for-oq-422)
- [What changed in v3b (vs v3)](#what-changed-in-v3b-vs-v3)
- [Ground truth](#ground-truth)
- [Build (on the Windows machine)](#build-on-the-windows-machine)
- [Run](#run)
- [How to interpret the result](#how-to-interpret-the-result)
- [Known UNVERIFIED items (and how the console degrades)](#known-unverified-items-and-how-the-console-degrades)
- [Notes on the test flow](#notes-on-the-test-flow)
- [Status](#status)

C# console for the T-002 "PLCSIM Advanced hello" spike. It attaches to the
existing V21 instance **VCS_2** (CPU 1511-1 PN) and checks, against the
S7-PLCSIM Advanced **API V6.0**:

- bit/byte area I/O (`%I0.0 -> %Q0.0`, byte 0 round trip),
- symbolic tag access (`"DB_Count".Count`, CTU fed by `%I0.1`/`%I0.2`),
- SingleStep lockstep via `RunToNextSyncPoint()`,
- measurements E1 (RTT), E2 (cycles/s), E3 (MemoryReset time).

## What v3b is for (OQ-422)

`docs/open-questions.md/OQ-422` asks: **does a client built against
API 6.0 run on the V8.0 runtime?** The V21 machine has **both** API
folders installed (`API\3.0`–`API\8.0`, including `API\6.0` with the
same 3-file layout as on the V19 rig), while the runtime manager is
V8.0 Update 1. Console v5 (API 8.0 client) cannot answer this — v5 ran
13/13 PASS on 2026-12-10 (E1 15635.6 µs, E2 5618.0 cycles/s,
E3 3530 ms) but it **is** an 8.0 client.

v3b is the controlled experiment for OQ-422: it is a **faithful
replication of v3** (the full E1–E7 console, S12 `MemoryReset`
included), so the v3b run differs from the v5 run in **exactly one
variable — the client API version (6.0 vs 8.0)**. Same instance
(`VCS_2`), same sample program, same S01–S12 flow. The two logs
(`ket-qua-s2-v3b.txt` vs `ket-qua-s2-v5.txt`) are directly comparable.

## What changed in v3b (vs v3)

1. **Instance default `VCS_S2` → `VCS_2`** (the V21 instance,
   confirmed at C1' on 2026-12-10; the V19 instance was `VCS_S2`),
   plus a **command-line instance-name override** (same approach as
   v5): any argument that is not a `.dll`/`.exe` path and contains no
   `\` or `/` overrides the instance name (last one wins). The
   console logs the effective instance name at BOOT.
2. **Log file is `ket-qua-s2-v3b.txt`** and the exe is
   `VcsPlcsimHelloV3b.exe`.
3. **Summary block** adds one line stating this run tests OQ-422, plus
   E8/E9 as NOT measured by this console (same wording as v5).
4. **`ApiSubPath` STAYS `API\6.0`** — that is the whole point of this
   test. All "API V6.0" strings stay correct as-is.
5. Everything else is **identical to v3**: same S01–S12 flow, 2-cycle
   E1, `WaitFrozen` before every SingleStep write, 10 ms state poll,
   same exit codes 0/1/2, same MemoryReset behaviour (exit SingleStep
   first; a successful reset **erases** the program).

## Ground truth

Siemens **S7-PLCSIM Advanced API Programming Manual, V6.0 UPD1, 03/2024,
A5E53246567-AB** (public PDF). Every API name used was checked against that
manual's .NET (C#) tables before writing; table numbers are cited in the
source comments. Key verified facts:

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
via reflection** (`Assembly.LoadFile` on the API 6.0 x64 DLL resolved via
registry `HKLM\SOFTWARE\Wow6432Node\Siemens\Shared Tools\PLCSIMADV_SimRT`,
value `Path`, + `API\6.0\...`), so it compiles with no Siemens assembly
present. It must run as **x64** (the API assembly is x64-only).

```bat
build.bat
```

This uses `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`
(`/platform:x64`, no `/reference`). If `csc.exe` is missing there, the
script says so instead of failing cryptically.

## Run

Prerequisites (T-002 guide, Parts B/C): instance `VCS_2` exists and is
powered on, the sample program is downloaded (OB1 `%I0.0 -> %Q0.0`,
`DB_Count` + CTU), and you run from an account in the `PlcSimUsers`
group.

> **⚠️ RE-DOWNLOAD FIRST — read this before running.** v5's S12
> `MemoryReset()` on 2026-12-10 **erased the sample program** from
> `VCS_2` (the instance is in Stop with no program). **Re-download the
> sample program from TIA Portal (same as Part C2) and set the CPU to
> RUN before running v3b.** If the program is missing, S03/S05 fail
> with "no program" — that is **not** an OQ-422 result, it just means
> the prerequisite was skipped.
>
> **And:** if v3b's S12 **succeeds**, `MemoryReset()` **will** erase
> the sample program **again**, and the run *after* that needs another
> re-download.

With the default instance name (`VCS_2`):

```powershell
.\VcsPlcsimHelloV3b.exe > ket-qua-s2-v3b.txt 2>&1
```

With a different instance name:

```powershell
.\VcsPlcsimHelloV3b.exe VCS_S2 > ket-qua-s2-v3b.txt 2>&1
```

Then send the **whole** `ket-qua-s2-v3b.txt` back. The console prints one
`[PASS]`/`[FAIL]` line per check, plus a summary block with E1–E7 and
the OQ-422 line. Exit code is `0` only if every check passed, `1` if
any check failed, `2` if the bootstrap (DLL load / member binding)
failed.

Note: the console also writes its own copy of the same lines to
`ket-qua-s2-v3b.txt` itself. When it is started with the `>` redirection
above, PowerShell already holds that file open, so the console's own
open fails — that is expected: it prints a `[WARN] BOOT cannot open
log file ...` line and continues with console-only output, which the
redirection still captures into `ket-qua-s2-v3b.txt`.

## How to interpret the result

| What the log shows | What it means for OQ-422 |
|---|---|
| BOOT/BIND fails naming a missing member (exit 2), e.g. a type/method the 6.0 assembly expects is absent on this runtime | **NO** — the 6.0 client does not run on the V8.0 runtime. Send the log back. |
| `CreateInterface("VCS_2")` or attach throws (S01/S02 FAIL) | **NO** — the 6.0 client cannot attach to a V8.0 instance. Send the log back. |
| S01–S11 all PASS | **YES** — for attach, area I/O, symbolic tags and SingleStep lockstep, the 6.0 client works on the V8.0 runtime. Compare E1/E2 against the v5 log (same instance, same program; only the client API version differs). |
| S12 (MemoryReset) PASS or FAIL | Recorded **separately** — it does **not** by itself decide OQ-422. (On V19, S12 failed with -14 while everything else passed, for a license-confirmation reason, not an API-compat reason.) |
| S03/S05 fail with "no program" / `IsEmpty` | **Not an OQ-422 result** — the sample program was not re-downloaded before the run. Re-download (TIA C2), RUN, and run v3b again. |

## Known UNVERIFIED items (and how the console degrades)

1. **Whether the manager members are static on `SimulationRuntimeManager`.**
   The manual says the static class is the entry point (§2.3.1) and lists
   the members under `ISimulationRuntimeManager` (Tables 1-12/1-13), but
   no C# example in the manual shows the call shape. The console binds
   them as statics first; if that fails it searches every public type in
   the assembly for a static `CreateInterface(string)`; if that also
   fails it aborts in the bootstrap section, printing the members it did
   find — send that output back and the binding will be fixed.
2. **Event-registration behaviour.** `RegisterOnSyncPointReachedEvent()`
   is parameterless in `.NET` (Table 7-236) and the manual requires
   registration before SingleStep use (§7.7), but the `.NET`
   `RunToNextSyncPoint()` table (7-168) does **not** list a
   `WarningInvalidCall` exception. The console calls the registration in
   `try/catch`: on failure it logs `[WARN]` and continues — whether
   `RunToNextSyncPoint()` still works is a T-002 finding, not a fatal
   error. v2 additionally uses `WaitForOnSyncPointReachedEvent(UInt32)`
   in `WaitFrozen()`; if that member is absent (or the registration
   failed) the wait falls back to polling `OperatingState`, and the
   `[BIND]` log shows which path was taken.
3. **`SimulationRuntimeException` members.** The manual never documents
   the exception class's properties, so the console cannot reliably read
   an error code off a caught exception: it prints the exception type +
   message and best-effort tries properties named `RuntimeErrorCode` /
   `ErrorCode`. If a step fails with an uninformative message, that is
   the reason — the step ID still tells us where it failed.
4. **Enum spelling `DoesNotExist` vs `DoesNotExists`.** Table 9-78
   (`.NET`) says `DoesNotExist = -4`; a few other tables print
   `DoesNotExists` / `NotUpToData` (typos). The console resolves enum
   values by name with fallback spellings, then by documented numeric
   value, so a spelling slip cannot break it.
5. **Tag-list visibility.** Plain `UpdateTagList()` defaults to
   HMI-visible tags only (Table 7-57). If `"DB_Count".Count` is missing
   from the list, the console retries with
   `UpdateTagList(IOMCTDB, IsHMIVisibleOnly=false)` and says so in the
   log.
6. **Sync-point event reset semantics (v2, still open).** The API
   reference says `WaitForOnSyncPointReachedEvent` "blocks until the
   registered event object is in the signaled state or the timeout
   interval elapses", but does not say whether the event is auto-reset
   (consumed by `RunToNextSyncPoint` / by one wait) or manual-reset
   (stays signaled while frozen). `WaitFrozen()` is written to be safe
   either way: it checks `OperatingState == Freeze` first and only
   calls the event wait when the state lags, with a 1 s bound, then
   polls. v2's run showed `WaitFrozen` timeouts = 0 and S09 10/10, so
   the wait works in practice; if the v3b log shows `WaitFrozen`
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
- **E1 (S10) is a 2-cycle exchange in v3/v3b** (write → cycle → cycle →
  read). v1/v2 used 1 cycle and measured the input-latch delay instead
  of the RTT: v2's 99/100 mismatches were perfectly regular (each read
  equalled the previous iteration's write), which is the signature of
  the one-cycle input lag — at each sync point the CPU latches PII +
  writes PIQ and *then* freezes. The E1 average includes the
  `WaitFrozen` waits (small since the v3 10 ms poll).
- `MemoryReset()` does **not** keep the downloaded program — v1 proved
  this on 2026-12-01 (its post-reset bit test failed; MRES clears work
  memory and the PLCSIM instance loses the program); v5 proved it again
  on the V21 rig on 2026-12-10. v3b therefore does **not** re-test after
  the reset; it records "program lost (must re-download)" and ends S12.
  **v3b also exits SingleStep (`OperatingMode=Default`, wait for
  Run/Stop) before calling `MemoryReset()`** — v2 called it while frozen
  and got Error Code -14 (`InstanceNotRunning`). If v3b's S12 succeeds,
  re-download before the next run.
- E7 (instances per license) is **not** measurable by this console
  (V21 E7 was already measured separately on 2026-12-10: 2nd instance
  `VCS_2_B` to STOP, no `LimitReached` — PASS).

## Status

**v3b — NOT YET RUN.** It is the OQ-422 test: API 6.0 client (this
console) against the V8.0 runtime, instance `VCS_2`. **Re-download the
sample program to `VCS_2` and set the CPU to RUN before running it**
(v5's S12 erased the program on 2026-12-10). If v3b's S12 succeeds,
`MemoryReset` erases the program again — re-download before the run
after that.
