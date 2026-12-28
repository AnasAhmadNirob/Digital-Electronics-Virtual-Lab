# Digital Electronics Virtual Lab (DEVL)

A browser-based digital electronics laboratory for designing, wiring, breadboarding, simulating, and inspecting combinational and sequential digital circuits using virtual logic gates and 7400-series TTL ICs.

All simulation, breadboard topology, signal acquisition, and IndexedDB persistence run entirely client-side with zero backend dependencies.

---

## Features

- **Dual Editing Environment (Shared Net Model)**
  - **Schematic Editor**: Custom SVG canvas with infinite-feeling grid, pan/cursor-anchored zoom, drag-and-drop placement, multi/marquee selection, 90° rotation, snap-to-grid, orthogonal pin-to-pin wiring, and undo/redo history.
  - **Physical Breadboard Editor**: Interactive 30-column half-size breadboard with 5-hole terminal strips (`a–e` and `f–j`), electrically isolated central DIP ravine, configurable **continuous** or **split-half** power rails, DIP-14/DIP-16 ravine placement (`0°`/`180°`), drag repositioning, and curved jumper wires.
  - Both editors share the exact same `CircuitProject` components, pins, and Union-Find `Net` graph — switching modes preserves all electrical connections and layout metadata independently.
- **Four-State Combinational Simulation**
  - Headless engine evaluating `0 | 1 | "X" | "Z"` across AND, OR, NOT, NAND, NOR, XOR, XNOR, BUFFER, switches, logic HIGH/LOW sources, LEDs, logic probes, and combinational TTL ICs.
  - Detects floating inputs, undriven nets, multi-driver contention/short circuits, missing/invalid power rails, and combinational feedback loops.
- **Deterministic Discrete-Event Sequential Simulation**
  - Integer microsecond (`µs`) virtual-time scheduler completely independent of React, Zustand, SVG, and browser frame rate.
  - Supports SR, D, JK, and T flip-flops (rising, falling, and master-slave triggering), configurable-width parallel/SIPO/PISO/bidirectional shift registers, up/down binary counters with overflow/underflow flags, configurable clock generators, and manual clock pulses.
- **TTL IC Library & Package Intelligence**
  - Centralized datasheet-backed `IC_DEFINITIONS` catalog driving rendering, net resolution, simulation, and the dedicated **TTL IC Inspector**.
  - Interactive DIP-14/DIP-16 pinouts with bidirectional internal-unit ↔ physical-pin highlighting, live power pin checks, and unused-gate vs. floating-input diagnostics.
- **Integrated Digital Instruments (`#/instruments`)**
  - **Digital Waveform Viewer**: Multi-track `0`/`1`/`X`/`Z` display, glitch-preserving downsampling, horizontal zoom/pan/fit/auto-follow, `Cursor A/B` `Δt` readout, channel visibility/renaming, buffer capacity controls (`256 / 1024 / 2048 / 8192`), and overflow alerts.
  - **Digital Oscilloscope**: `Run / Single / Stop / Clear`, horizontal timebase (`100 µs – 1 s`), strict digital rising/falling trigger edge detection (`0→1` / `1→0` only), pre-/post-trigger window retention (`0–100%`), trigger status badge, and shaded pre/post regions.
  - **Multi-Channel Logic Analyzer**: Independent channel selection, rising/falling/all edge transition table, and multi-bit MSB→LSB **Bus Groups** (`HEX | BIN | DEC`, with explicit `X`/`Z` reporting).
  - **CSV Export**: RFC-4180 export of exact acquired transitions in integer microseconds.
- **Local Multi-Project Persistence & Backups (`#/projects`)**
  - IndexedDB storage (`devl_projects_db`) with separated metadata and payload object stores, 600 ms debounced autosave, save-status indicator, interrupted-session recovery banner, rename/duplicate/delete with confirmation, and optional configuration-only instrument presets.
  - Versioned JSON import/export (`v1.2.0`) with safe migration for `v1.0.0` and `v1.1.0` files and preservation of unknown future fields via `extensions`.

---

## Usage Walkthrough

### 1. Build a Schematic Circuit (`#/workbench`)
1. Search or expand categories in the **Component Library** sidebar (48 definitions across 9 categories). Drag a component onto the canvas, double-click it, or click **`+`** to place it.
2. Click any pin to start a wire, then click a destination pin to connect them (press `Esc` or right-click to cancel). Connected pins automatically merge into shared electrical nets.
3. Click a component or wire to inspect or edit it in the **Properties Inspector**. For TTL ICs, click any internal gate/flip-flop card to highlight its physical pins on the package (or click a pin row to identify its owning unit).
4. Use **Run** in the bottom simulation toolbar to evaluate continuously (toggling switches or editing wiring updates results automatically), **Step** to advance one deterministic cycle/event, **Pause**, **Stop**, or **Reset**.
5. Open the **Signals & Nets** dock tab to inspect resolved net states, LED/probe readouts, sequential states, and recent signal transitions.

### 2. Assemble & Verify on the Breadboard (`#/workbench` → **Breadboard**)
1. Click **Breadboard** in the top bar (or mode selector). Your schematic components remain intact in the shared project.
2. Drag new parts directly onto breadboard holes, click **`+`** in the library, or click **Auto-Place** to position unplaced schematic parts across the board automatically. DIP-14/DIP-16 ICs straddle the central ravine (`rows e/f`), and pressing `R` flips orientation (`0° ↔ 180°`).
3. Toggle the power rail topology between **Continuous** (columns `1–30`) and **Split-Half** (isolated at columns `15/16`).
4. Activate the **Jumper** tool (`W`), click a source hole, and click a destination hole to bridge terminal strips or power rails.
5. Click **Run** or **Step** — the exact same combinational and sequential simulation engines evaluate breadboard circuits and highlight live `0`/`1`/`X`/`Z` states across holes, pins, and jumpers.

### 3. Capture & Analyze Signals (`#/instruments`)
1. While your circuit runs or steps (in either Schematic or Breadboard mode), open **Instruments** in the top bar (or click **Open Full Instruments** from the bottom dock's **Waveform Viewer** / **Logic Analyzer** tabs).
2. In **Waveform Viewer**, toggle/rename channels, drag horizontally to pan, `Ctrl + Wheel` (or toolbar buttons) to zoom, left-click to place **Cursor A**, and `Shift + Click` (or right-click) to place **Cursor B** for exact `Δt` measurements.
3. In **Digital Oscilloscope**, choose a trigger source net, edge (`↑ Rising` or `↓ Falling`), horizontal timebase, and pre-trigger percentage, then click **Run** or **Single** to capture a pre-/post-trigger window.
4. In **Logic Analyzer**, filter the edge transition table (`All / Rising / Falling`) or select 2+ channel checkboxes (MSB→LSB order) to group them into a **Multi-Bit Bus** formatted as `HEX`, `BIN`, or `DEC`.
5. Click **CSV** to download captured transitions (`time_us,net_id,signal_name,previous_state,new_state`), or **Clear** to reset acquisition without resetting the simulation runtime.

### 4. Manage Projects, Presets & JSON Backups (`#/projects`)
1. Open **Projects** to view all circuits stored locally in IndexedDB, check the top-bar save-status pill (`Saved`, `Unsaved`, `Saving…`, `Save Error`, `No IDB`), or create, open, inline-rename, duplicate, and delete projects.
2. Click **Save Instrument Preset** to save channel labels/visibility/colors, bus groups, oscilloscope trigger settings, and view range with the active project (live acquisition buffers and event queues are never persisted).
3. Click **Export JSON** (or the download icon in the top bar) to save a portable `.devl.json` backup file separate from browser storage.
4. Click **Import JSON** (or the folder icon in the top bar) to validate and migrate `v1.0.0–v1.2.0` backups. Invalid files are rejected without corrupting your active circuit, and ID collisions are automatically assigned fresh IDs and copy names.

---

## Architecture Overview

| Layer | Location | Responsibility |
|---|---|---|
| **Domain Types** | `src/types/` | `CircuitProject`, `CircuitComponent`, `Pin`, `Wire`, `Net`, `LogicValue`, `SimulationStatus` |
| **Component Registry & TTL Catalog** | `src/features/components/`, `src/features/ics/` | Single-source metadata, SVG symbols, and datasheet-verified `IC_DEFINITIONS` |
| **Schematic & Shared Net Model** | `src/features/workspace/` | Coordinate math, orthogonal routing, pin anchors, and unified Union-Find `rebuildNets` |
| **Breadboard Core** | `src/features/breadboard/` | Headless geometry, strip/ravine/rail topology, DIP placement rules, and `BreadboardCanvas` |
| **Simulation Engine** | `src/features/simulation/` | Headless 4-state combinational logic, net resolver, flip-flops, registers, counters, and µs event scheduler |
| **Digital Instruments** | `src/features/instruments/` | Headless bounded acquisition buffer, waveform downsampling, scope trigger engine, bus grouping, CSV exporter, and SVG UI |
| **Persistence & Projects** | `src/features/projects/`, `src/services/` | IndexedDB repository, schema migrations, autosave/recovery hook, `ProjectManager`, and JSON validation |
| **State Stores** | `src/store/` | Zustand stores (`circuitStore`, `simulationStore`, `instrumentStore`, `projectStore`, `uiStore`) |
| **Dashboard Shell** | `src/app/`, `src/components/`, `src/features/dashboard/` | Hash routing (`#/workbench`, `#/projects`, `#/instruments`, `#/library`, `#/roadmap`), panels, and lazy-loaded views |

Key architectural guarantees:
- The simulation engine, breadboard topology, and signal acquisition core have zero React, Zustand, SVG, or browser API dependencies.
- Transient runtime state (simulation outputs, pending clock events, acquisition buffers, cursors, selection) is kept strictly separate from persistent `CircuitProject` data.
- Route-level `React.lazy` + `<Suspense>` code splits `ProjectManager`, `InstrumentsView`, `CatalogView`, `RoadmapView`, and the dock `DigitalWaveformSvg` renderer.

---

## Simulation & TTL Reference

### Virtual Time & Event Scheduling
- **Time unit**: Integer microseconds (`µs`), avoiding floating-point drift (`1 Hz = 1,000,000 µs`, `1 kHz = 1,000 µs`).
- **Stable event priority order**: `(timeUs ASC, priority ASC, seq ASC)` where `input-change (0) < manual-pulse (1) < clock-edge (2) < state-update (3)`.
- **Pipeline**: Pop earliest event → advance virtual `timeUs` → apply input/clock update → resolve nets & combinational logic → evaluate async controls (`PRE'`, `CLR'`, `RST`) → detect active clock edges → commit next sequential states → run bounded delta settling (`MAX_DELTA_ITERATIONS = 16`) → record net transitions → schedule next clock edge.
- **UI Speed Multiplier** (`0.5× – 10×`) paces browser event pops only; virtual timestamps and results are deterministic and frame-rate independent.

### Four-State Sequential & Flip-Flop Semantics
- All sequential elements power up unknown (**`Q = X, Q' = X`**), never fabricated `0`.
- **Async active-LOW `PRE'` / `CLR'`**: `0,1 → Q=1, Q'=0`; `1,0 → Q=0, Q'=1`; `0,0 → Q=1, Q'=1` (non-stable per TI `SDLS119`/`SDLS121`); any `X`/`Z` async control holds output at `"X"`.
- **SR**: `00` hold, `10` set, `01` reset, `11` invalid (`X`).
- **D**: captures `D` on active clock edge; holds between edges.
- **JK**: `00` hold, `10` set, `01` reset, `11` toggle (`X` stays `X`).
- **T**: `0` hold, `1` toggle (`X` stays `X`).
- **Supported sequential blocks**: `Clock Generator` (`input-clock`), `Manual Clock Pulse` (`input-manual-clock`), `SR`/`D`/`JK`/`T` flip-flops, `SN7474N`, `SN7476N`/`SN74LS76AN`, configurable-width parallel register (`reg-parallel`), SIPO/PISO/bidirectional shift register (`reg-shift`), and up/down binary counter (`reg-binary-counter`).

### Verified TTL IC Library (Texas Instruments)

| IC | Variant(s) | Package | Power Pins | Internal Units | Datasheet Reference |
|---|---|---|---|---|---|
| `7400` | SN7400N | DIP-14 | VCC 14 / GND 7 | 4× NAND | TI `SDLS025` |
| `7402` | SN7402N | DIP-14 | VCC 14 / GND 7 | 4× NOR (`1Y=1, 1A=2, 1B=3`) | TI SN7402 docs (`documentId: null`) |
| `7404` | SN7404N | DIP-14 | VCC 14 / GND 7 | 6× NOT | TI `SDLS029` |
| `7408` | SN7408N | DIP-14 | VCC 14 / GND 7 | 4× AND | TI `SDLS033` |
| `7432` | SN7432N | DIP-14 | VCC 14 / GND 7 | 4× OR | TI SN7432 docs (`documentId: null`) |
| `7486` | SN7486N | DIP-14 | VCC 14 / GND 7 | 4× XOR | TI `SDLS124` |
| `7474` | SN7474N | DIP-14 | VCC 14 / GND 7 | 2× D FF (↑CLK) | TI `SDLS119` |
| `7476` | SN7476N / SN74LS76AN | DIP-16 | **VCC 5 / GND 13** | 2× JK FF (M/S 1's-catching or ↓CLK) | TI `SDLS121` |

### Breadboard & Persistence Details
- **Terminal strips**: Upper (`a–e`) and lower (`f–j`) 5-hole groups isolated across the central ravine (`y = 0`).
- **Power rails**: `continuous` links columns `1–30`; `split-half` isolates `1–15` from `16–30` (dashed amber divider).
- **IndexedDB (`devl_projects_db` v1)**: Stores `projects_meta`, `projects_data`, and `app_state`. Follow-up `put`/`delete` calls stay inside `onsuccess` callbacks so transactions never auto-commit across async microtasks. Empty databases automatically migrate any legacy `localStorage` draft (`devl:draft-project:v1`) once.
- **Recovery marker**: Lightweight `localStorage` key (`devl:recovery-marker:v1`) flags interrupted unsaved sessions or failed saves without using `localStorage` as the primary database.
- **JSON Schema (`v1.2.0`)**: Exports components, schematic wires, resolved nets, `breadboard` layout state, settings, and optional unknown top-level `extensions`. CSV exports use `time_us,net_id,signal_name,previous_state,new_state` in integer microseconds.

---

## Tech Stack

- **UI & Styling**: React 19, TypeScript (strict, zero `any`), Tailwind CSS v4, Lucide icons
- **State**: Zustand 5
- **Build & Test**: Vite 8, Vitest 5, Testing Library, jsdom
- **Storage & CI**: Browser IndexedDB, GitHub Actions, GitHub Pages

---

## Getting Started

```bash
npm ci             # Install dependencies from package-lock.json
npm run dev        # Start local Vite dev server
npm run typecheck  # Strict TypeScript check (tsc -b --noEmit)
npm test           # Run full Vitest suite (9 test files, 93 tests)
npm run build      # Typecheck and build production bundle to dist/
npm run preview    # Preview the built dist/ bundle locally
```

> **Windows PowerShell note**: If execution policy blocks `npm.ps1`, run `npm.cmd` instead (e.g., `npm.cmd run dev`, `npm.cmd test`, `npm.cmd run build`).

---

## GitHub Pages Deployment

1. Confirm `base` in `vite.config.ts` matches your repository name (`/Digital-Electronics-Virtual-Lab/`).
2. In your GitHub repository, set **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or trigger **Deploy DEVL to GitHub Pages** manually via `workflow_dispatch`).
4. [.github/workflows/deploy.yml](./.github/workflows/deploy.yml) runs `npm ci`, `npm run typecheck`, `npm test`, and `npm run build`, then uploads and deploys `./dist` only after all checks pass.
5. Hash routing (`#/workbench`, `#/projects`, `#/instruments`, `#/library`, `#/roadmap`) ensures direct navigation and page refreshes work cleanly on static hosting.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + B` / `I` / `J` | Toggle Library / Inspector / Simulation Dock |
| `Ctrl/Cmd + S` | Save local project draft |
| `Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z` | Undo / Redo |
| `Ctrl/Cmd + A` | Select all placed components |
| `V` / `H` / `W` | Select / Pan / Wire (or Breadboard Jumper) tool |
| `R` / `Shift + R` | Rotate schematic 90° CW/CCW or flip breadboard 0° ↔ 180° |
| `Del` / `Backspace` | Delete selected components, wires, or jumpers |
| `Arrow Keys` | Nudge selected components |
| `Esc` | Cancel wire/jumper drawing or clear selection |
| `+` / `-` / `0` | Zoom in / out / reset to 100% |

---

## Project Status

All 8 planned milestones are complete:

- **M1** — Foundation and UI
- **M2** — Interactive Circuit Workspace
- **M3** — Combinational Digital Simulation Engine
- **M4** — TTL IC Library and Package Intelligence
- **M5** — Sequential Logic Simulation Engine
- **M6** — Dual Editing Environment (Physical Breadboard Editor)
- **M7** — Instruments and Advanced Digital Simulation
- **M8** — Project Persistence, Project Management & GitHub Pages Deployment

### Scope & Known Limitations
- Analog/DC/AC circuit simulation, propagation-delay modeling, PCB layout/autorouting, protocol decoders (`UART`/`SPI`/`I2C`), predefined lab experiment packs, and cloud sync are outside the current v1 scope.
- `SN7402N` and `SN7432N` pinouts/functions follow TI product documentation, but their legacy `SDLS` document IDs remain marked unconfirmed (`documentId: null`).
- The initial entry JS bundle (`~589 kB`) shares React, React DOM, Zustand, and the Workbench core (lazy-loaded route/dock chunks are split separately).
