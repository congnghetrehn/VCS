# VcsPlcsimHello — T-002 Spike S2 console (draft)

## Mục lục

- [Ground truth](#ground-truth)
- [Build (on the Windows machine)](#build-on-the-windows-machine)
- [Run](#run)
- [Known UNVERIFIED items (and how the console degrades)](#known-unverified-items-and-how-the-console-degrades)
- [Notes on the test flow](#notes-on-the-test-flow)
- [Status](#status)

C# console for the T-002 "PLCSIM Advanced hello" spike. It attaches to the
existing instance **VCS_S2** (CPU 1511-1 PN) and checks, against the
S7-PLCSIM Advanced **API V6.0**:

- bit/byte area I/O (`%I0.0 -> %Q0.0`, byte 0 round trip),
- symbolic tag access (`"DB_Count".Count`, CTU fed by `%I0.1`/`%I0.2`),
- SingleStep lockstep via `RunToNextSyncPoint()`,
- measurements E1 (RTT), E2 (cycles/s), E3 (MemoryReset time),
- whether the downloaded program survives `MemoryReset()`.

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
  `RegisterOnSyncPointReachedEvent()` parameterless, `.NET` (Table 7-236).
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

Prerequisites (T-002 guide, Parts B/C): instance `VCS_S2` exists and is
powered on, the sample program is downloaded (OB1 `%I0.0 -> %Q0.0`,
`DB_Count` + CTU), and you run from an account in the `PlcSimUsers`
group.

```powershell
.\VcsPlcsimHello.exe > ket-qua-s2.txt 2>&1
```

Then send the **whole** `ket-qua-s2.txt` back. The console prints one
`[PASS]`/`[FAIL]` line per check, plus a summary block with E1–E7.
Exit code is `0` only if every check passed, `1` if any check failed,
`2` if the bootstrap (DLL load / member binding) failed.

Note: the console also writes its own copy of the same lines to
`ket-qua-s2.txt` itself. When it is started with the `>` redirection
above, PowerShell already holds that file open, so the console's own
open fails — that is expected: it prints a `[WARN] BOOT cannot open
log file ...` line and continues with console-only output, which the
redirection still captures into `ket-qua-s2.txt`.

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
   error.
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

## Notes on the test flow

- The byte test only expects output byte 0 to equal `0x01`: the sample
  program drives only `%Q0.0` (= `%I0.0`) and `%Q0.1` (CTU Q, 0 while
  Count < 100), so other output bits are 0 by construction.
- The counter reset (step S08) uses `%I0.2` (CTU `R`) for exactly one
  cycle; the pulse test (S09) is 10 × (I0.1=1 + cycle, I0.1=0 + cycle).
- `MemoryReset()` is expected to keep the downloaded program (MRES
  clears work memory, the program lives in load memory); the console
  re-runs the bit test afterwards and reports explicitly whether the
  program survived or must be re-downloaded.
- E7 (instances per license) is **not** measurable by this console.

## Status

**DRAFT — NOT TESTED.** The console has not been run anywhere (no PLCSIM
on the machine it was written on). The first run on the user's Windows
machine is itself part of T-002.
