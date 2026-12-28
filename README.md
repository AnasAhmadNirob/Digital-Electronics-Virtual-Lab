# Digital Electronics Virtual Lab (DEVL)

A browser-based digital electronics laboratory for designing, wiring, and simulating combinational and sequential digital circuits using virtual logic gates and 7400-series TTL ICs.

See [ANTIGRAVITY.md](./ANTIGRAVITY.md) for the primary technical specification and full 8-milestone roadmap.

## Project Status

- **Milestone 1 — Foundation and UI**: Complete
- **Milestone 2 — Interactive Circuit Workspace**: Complete
- **Milestone 3 — Combinational Digital Simulation Engine**: Complete
- **Milestone 4 — TTL IC Library and Package Intelligence**: Complete
- **Milestone 5 — Sequential Logic Simulation Engine**: Complete
- **Milestone 6 — Dual Editing Environment (Physical Breadboard Editor)**: Complete
- **Milestone 7 — Instruments and Advanced Digital Simulation**: Complete
- **Milestone 8 — Project Persistence, Project Management & GitHub Pages Deployment**: Complete
  - Dedicated **IndexedDB** persistence layer (`src/features/projects/`) with separated `projects_meta`, `projects_data`, and `app_state` object stores, idempotent migrations, and explicit error classification (`UNAVAILABLE`, `QUOTA_EXCEEDED`, `TX_FAILED`, `CORRUPT_DATA`, `NOT_FOUND`).
  - **Project Manager** (`#/projects`): create, open, inline rename, duplicate, delete with confirmation dialog, active project indicator, save-status pill in the top bar, interrupted-session recovery banner, and clear separation between IndexedDB storage and `.devl.json` backups.
  - **Autosave & Recovery**: 600 ms debounced digest-checked autosave storing only persistent `CircuitProject` data (never simulation runtime, active clocks, acquisition buffers, or cursors). Save status reflects `"saved"` only after IndexedDB transaction commit.
  - **JSON Import/Export**: hardened validation for `v1.0.0–v1.2.0`, duplicate ID/name protection on import, and preservation of unknown future fields in `extensions`.
  - **Optional Instrument Presets**: explicit `"Save Instrument Preset"` persists channel labels/visibility/colors, bus groups, scope trigger settings, and view range — zero live acquisition buffers or event queues.
  - **Code Splitting & GitHub Pages CI**: route-level lazy loading (`ProjectManager`, `InstrumentsView`, `CatalogView`, `RoadmapView`, and dock `DigitalWaveformSvg`) plus `.github/workflows/deploy.yml` running `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, and deploying `./dist` to GitHub Pages.

> **Scope note**: Analog/DC/AC simulation, propagation-delay modeling, protocol decoders (`UART`/`SPI`/`I2C`), PCB layout/autorouting, predefined lab experiment packs, and backend/cloud persistence remain out of scope for v1.

## GitHub Pages Deployment Setup

1. Ensure the repository `base` in `vite.config.ts` matches your GitHub Pages repository name (`/Digital-Electronics-Virtual-Lab/`).
2. In GitHub repository settings: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or manually trigger **Deploy DEVL to GitHub Pages** via `workflow_dispatch`).
4. All routes use hash URLs (`#/workbench`, `#/projects`, `#/instruments`, `#/library`, `#/roadmap`), so direct links and page refreshes work without server-side rewrites.

## IndexedDB Persistence & Recovery

- **Stores (`devl_projects_db` v1)**: `projects_meta` (lightweight index cards with `by_updated_at` and `by_name` indexes), `projects_data` (full `CircuitProject` payload + optional `instrumentPreset`), and `app_state` (`lastActiveProjectId`).
- **Atomic writes**: Follow-up `put`/`delete` calls execute synchronously inside IDB `onsuccess` callbacks so transactions never auto-commit across async microtasks.
- **Upgrade migration**: If IndexedDB is empty on startup and a legacy `localStorage` draft (`devl:draft-project:v1`) exists, it is migrated once automatically.
- **Recovery marker**: A lightweight `localStorage` marker (`devl:recovery-marker:v1`) records failed saves or tab closes with unsaved changes so the Project Manager offers recovery on reopen.

## Signal Acquisition & CSV Export

- **Virtual Time Unit**: Integer microseconds (`µs`), matching the Milestone 5 event queue.
- **CSV Format**: `time_us,net_id,signal_name,previous_state,new_state` (RFC-4180 escaped; exact integer `time_us`; no fabricated samples or inferred analog voltages).
- **Non-destructive**: Acquisition lives strictly inside transient `instrumentStore`, separate from `CircuitProject` JSON. Clearing acquisition resets captured transitions and overflow flags without resetting the simulation runtime.

## Breadboard Topology & Dual-Mode Architecture

- **Terminal strips**: Each column contains two electrically isolated 5-hole strips — upper (`a–e`) and lower (`f–j`) — separated by the central DIP ravine (`y = 0`).
- **Power rails**: Top and bottom `+/-` rails follow explicit board topology (`continuous` connects columns `1–30`; `split-half` isolates columns `1–15` from `16–30` with a dashed amber divider).
- **DIP IC mapping**: Pin numbering follows top-view counterclockwise convention across the central ravine (`0°` notch left: pins `1..N/2` on row `f` left→right, `N/2+1..N` on row `e` right→left; `180°` flips notch right). `7476` retains `VCC = 5, GND = 13`.
- **Shared Net Model**: Physical layout metadata lives under `CircuitProject.breadboard` (`config`, `jumpers`, `placements`), while electrical connectivity is resolved uniformly into `CircuitProject.nets` without creating a separate breadboard simulator.
- **Persistence**: Project schema `v1.2.0` saves schematic layouts, schematic wires, and breadboard metadata together; importing `v1.0.0`/`v1.1.0` initializes a clean default continuous-rail breadboard layout safely.

## Simulation-Time Model & Event Scheduling

- **Virtual Time Unit**: Integer microseconds (`µs`), eliminating floating-point drift across clock periods (`1 Hz = 1,000,000 µs`, `1 kHz = 1,000 µs`).
- **Event Priority Order** (stable deterministic tie-breaking): `(timeUs ASC, priority ASC, seq ASC)` where `input-change (0) < manual-pulse (1) < clock-edge (2) < state-update (3)`.
- **Pipeline**: Pop earliest event → advance virtual `timeUs` → apply input/clock update → resolve nets & combinational logic → evaluate async controls (`PRE'`, `CLR'`, `RST`) → detect active clock edges → compute & commit sequential next states → run bounded delta settling (`MAX_DELTA_ITERATIONS = 16`) → record net transitions → schedule next clock edge.
- **UI Speed Multiplier** (`0.5×` – `10×`) controls only pacing between discrete event pops in the browser; virtual timestamps and circuit results are 100% deterministic and frame-rate independent.

## Flip-Flop & TTL Semantics

- All sequential elements power up in unknown state **`Q = X, Q' = X`** (never fabricated `0`).
- **Async active-LOW `PRE'` / `CLR'`**: `0,1 → Q=1,Q'=0`; `1,0 → Q=0,Q'=1`; `0,0 → Q=1,Q'=1` (non-stable/invalid per TI `SDLS119`/`SDLS121`); any floating/unknown `Z`/`X` async control keeps output `"X"`.
- **SR**: `00` hold, `10` set, `01` reset, `11` invalid (`X`).
- **D**: captures `D` on active clock edge; holds between edges.
- **JK**: `00` hold, `10` set, `01` reset, `11` toggle (`X` stays `X`).
- **T**: `0` hold, `1` toggle (`X` stays `X`).
- **SN7474N** (DIP-14, VCC 14 / GND 7, TI `SDLS119`): positive-edge-triggered (`0 → 1`) dual D flip-flop.
- **SN7476N** (DIP-16, **VCC 5 / GND 13**, TI `SDLS121`): pulse-triggered master-slave (1's-catching while `CLK=1`, transfers on `1 → 0`).
- **SN74LS76AN** (DIP-16, **VCC 5 / GND 13**, TI `SDLS121`): negative-edge-triggered (`1 → 0`, no 1's-catching).

## Verified TTL IC Library (Texas Instruments)

| IC | Variant(s) | Package | Power Pins | Type | Datasheet Reference |
|---|---|---|---|---|---|
| `7400` | SN7400N | DIP-14 | VCC 14 / GND 7 | 4× NAND | TI `SDLS025` |
| `7402` | SN7402N | DIP-14 | VCC 14 / GND 7 | 4× NOR (`1Y=1, 1A=2, 1B=3`) | TI SN7402 docs (`documentId: null`) |
| `7404` | SN7404N | DIP-14 | VCC 14 / GND 7 | 6× NOT | TI `SDLS029` |
| `7408` | SN7408N | DIP-14 | VCC 14 / GND 7 | 4× AND | TI `SDLS033` |
| `7432` | SN7432N | DIP-14 | VCC 14 / GND 7 | 4× OR | TI SN7432 docs (`documentId: null`) |
| `7486` | SN7486N | DIP-14 | VCC 14 / GND 7 | 4× XOR | TI `SDLS124` |
| `7474` | SN7474N | DIP-14 | VCC 14 / GND 7 | 2× D FF (↑CLK) | TI `SDLS119` |
| `7476` | SN7476N / SN74LS76AN | DIP-16 | **VCC 5 / GND 13** | 2× JK FF (M/S or ↓CLK) | TI `SDLS121` |

## Supported Sequential Components (Milestone 5)

- **Clocks**: `Clock Generator` (`input-clock`), `Manual Clock Pulse` (`input-manual-clock`)
- **Flip-Flops**: `SR`, `D`, `JK`, `T` (`ff-sr`, `ff-d`, `ff-jk`, `ff-t`)
- **TTL Sequential ICs**: `SN7474N`, `SN7476N` / `SN74LS76AN`
- **Registers & Counters**: Configurable-width parallel register (`reg-parallel`), SIPO/PISO/bidirectional shift registers (`reg-shift`), and up/down binary counter (`reg-binary-counter`) with overflow/underflow flags.

## Running & Testing

```bash
npm run dev        # Start local Vite dev server
npm run typecheck  # Strict TypeScript check (tsc -b --noEmit)
npm test           # Run full Vitest suite
npm run build      # Typecheck and build production bundle to dist/
```

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + B` / `I` / `J` | Toggle Library / Inspector / Simulation Dock |
| `Ctrl/Cmd + S` | Save project draft locally |
| `Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z` | Undo / Redo |
| `Ctrl/Cmd + A` | Select all placed components |
| `V` / `H` / `W` | Select / Pan / Wire (or Breadboard Jumper) tool |
| `R` / `Shift + R` | Rotate schematic 90° CW/CCW or flip breadboard 0° ↔ 180° |
| `Del` / `Backspace` | Delete selected components, wires, or jumpers |
| `Arrow Keys` | Nudge selected components |
| `Esc` | Cancel wire drawing or clear selection |
| `+` / `-` / `0` | Zoom in / out / reset to 100% |
