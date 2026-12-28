export interface RoadmapMilestone {
  number: number;
  tag: string;
  title: string;
  status: "completed" | "current" | "planned";
  summary: string;
  deliverables: readonly string[];
  acceptanceCriteria: string;
}

export const ROADMAP_MILESTONES: readonly RoadmapMilestone[] = [
  {
    number: 1,
    tag: "M1",
    title: "Foundation and UI",
    status: "completed",
    summary:
      "Establish the React, TypeScript, Vite, Tailwind CSS foundation and dark engineering dashboard shell.",
    deliverables: [
      "Dark graphite engineering design system & layout shell",
      "Hash-routed navigation (Workbench, Catalog, Roadmap)",
      "Searchable 9-category component library with verified TTL pinouts",
      "Workspace properties inspector & collapsible simulation dock",
      "Real JSON import/export validation and draft save",
    ],
    acceptanceCriteria:
      "The application runs successfully and the main dashboard is responsive and visually consistent.",
  },
  {
    number: 2,
    tag: "M2",
    title: "Circuit Workspace",
    status: "completed",
    summary: "Interactive schematic grid canvas for placing, moving, rotating, and wiring components.",
    deliverables: [
      "Interactive grid placement & snap-to-grid",
      "Selection, multi-selection, rotation, and deletion",
      "Smooth pan/zoom and wire drawing between pins",
      "Instance-level property editing",
    ],
    acceptanceCriteria: "Users can create and edit a circuit layout.",
  },
  {
    number: 3,
    tag: "M3",
    title: "Combinational Simulation",
    status: "completed",
    summary: "Standalone four-state digital logic simulation engine independent of React.",
    deliverables: [
      "Four-state logic algebra (0, 1, X, Z)",
      "Individual gates (AND, OR, NOT, NAND, NOR, XOR, XNOR, BUFFER)",
      "Interactive switches, LEDs, and net resolution",
      "Automated truth-table unit tests",
    ],
    acceptanceCriteria: "Users can build and simulate working basic logic circuits.",
  },
  {
    number: 4,
    tag: "M4",
    title: "TTL IC Library",
    status: "completed",
    summary: "Physical 7400-series DIP IC packages with multi-gate internal mappings and power validation.",
    deliverables: [
      "DIP-14 and DIP-16 SVG package graphics with notch & pin indicators",
      "7400, 7402, 7404, 7408, 7432, 7486, 7474, and 7476 models",
      "VCC/GND power pin validation and floating input warnings",
      "Per-pin signal inspection in the Properties Inspector",
    ],
    acceptanceCriteria: "Users can build working circuits using actual TTL package pins.",
  },
  {
    number: 5,
    tag: "M5",
    title: "Sequential Logic",
    status: "completed",
    summary: "Deterministic simulation-time clock generator and stateful sequential components.",
    deliverables: [
      "Configurable clock generator & manual pulse trigger",
      "SR, JK, D, and T flip-flops with async PRE/CLR",
      "4-bit binary counter, parallel register, and shift register",
    ],
    acceptanceCriteria: "Clock-driven sequential circuits behave correctly.",
  },
  {
    number: 6,
    tag: "M6",
    title: "Dual Editing Environment",
    status: "completed",
    summary: "Synchronized breadboard and schematic modes backed by one shared electrical circuit model.",
    deliverables: [
      "Virtual breadboard with real internal row & power-rail connectivity",
      "DIP IC placement across the central ravine",
      "Lossless mode switching between Breadboard and Schematic",
    ],
    acceptanceCriteria:
      "The same logical circuit can be viewed and edited in both modes without losing its connections or behavior.",
  },
  {
    number: 7,
    tag: "M7",
    title: "Instruments and Advanced Simulation",
    status: "completed",
    summary: "Headless signal acquisition, digital waveform viewer, triggered digital oscilloscope, multi-channel logic analyzer, and CSV export.",
    deliverables: [
      "Headless bounded signal acquisition buffer with explicit overflow tracking",
      "Digital Waveform Viewer with zoom/pan, cursors (Δt), and glitch-preserving downsampling",
      "Triggered Digital Oscilloscope (Run/Single/Stop, rising/falling edge, pre/post-trigger)",
      "Multi-channel Logic Analyzer with edge filters and multi-bit bus groups (HEX/BIN/DEC)",
      "RFC-4180 CSV export using exact integer microsecond timestamps",
    ],
    acceptanceCriteria: "Users can analyze simulation results and inspect signal transitions.",
  },
  {
    number: 8,
    tag: "M8",
    title: "Persistence and Deployment",
    status: "completed",
    summary: "IndexedDB multi-project storage, debounced autosave, recovery, hardened JSON import/export, optional instrument presets, route code-splitting, and GitHub Pages CI/CD.",
    deliverables: [
      "IndexedDB persistence with separate metadata and payload object stores",
      "Project Manager UI (create, open, rename, duplicate, delete with confirm)",
      "Debounced autosave, save-status indicator, and interrupted-session recovery",
      "Hardened JSON import/export preserving v1.0.0–v1.2.0 migrations & extension fields",
      "Optional configuration-only instrument preset persistence",
      "Automated GitHub Actions workflow deploying to GitHub Pages after typecheck & tests",
    ],
    acceptanceCriteria:
      "Users can create, save, reopen, export and import projects on the deployed GitHub Pages website.",
  },
];

export const KEYBOARD_SHORTCUTS = [
  { keys: "Ctrl / Cmd + B", action: "Toggle Component Library sidebar" },
  { keys: "Ctrl / Cmd + I", action: "Toggle Properties Inspector" },
  { keys: "Ctrl / Cmd + J", action: "Toggle Simulation Panel dock" },
  { keys: "Ctrl / Cmd + S", action: "Save project draft locally" },
  { keys: "Ctrl / Cmd + Z", action: "Undo last edit" },
  { keys: "Ctrl / Cmd + Shift + Z", action: "Redo last edit" },
  { keys: "Ctrl / Cmd + A", action: "Select all placed components" },
  { keys: "V / H / W", action: "Select / Pan / Wire tool" },
  { keys: "R / Shift + R", action: "Rotate selected 90° CW / CCW" },
  { keys: "Del / Backspace", action: "Delete selected components or wires" },
  { keys: "Arrow Keys", action: "Nudge selected components on grid" },
  { keys: "Esc", action: "Cancel wire drawing or clear selection" },
  { keys: "+ / - / 0", action: "Zoom in / out / reset to 100%" },
] as const;
