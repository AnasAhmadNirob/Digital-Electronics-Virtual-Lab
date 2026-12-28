import { useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  CircuitBoard,
  Keyboard,
  Play,
  Rocket,
  Spline,
  X,
} from "lucide-react";
import {
  loadStarterAndGate,
  loadStarterFlipFlop,
  loadStarterSevenSeg,
} from "../../features/workspace/starterLabs";
import type { AppRoute } from "../../store/uiStore";
import { Button } from "./Button";
import { cn } from "../../utils/cn";

type GuideTabId = "start" | "wiring" | "breadboard" | "simulation" | "shortcuts";

interface UserGuideDialogProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (route: AppRoute) => void;
}

const GUIDE_TABS: readonly {
  id: GuideTabId;
  label: string;
  accent: string;
  icon: typeof Rocket;
}[] = [
  { id: "start", label: "Quick Start", accent: "#38BDF8", icon: Rocket },
  { id: "wiring", label: "Wiring & Editing", accent: "#A78BFA", icon: Spline },
  { id: "breadboard", label: "Breadboard & ICs", accent: "#2DD4BF", icon: CircuitBoard },
  { id: "simulation", label: "Simulation & Logic", accent: "#34D399", icon: Activity },
  { id: "shortcuts", label: "Shortcuts & Tips", accent: "#FBBF24", icon: Keyboard },
];

const SHORTCUTS: readonly { keys: string; action: string }[] = [
  { keys: "V / H / W", action: "Switch to Select, Pan, or Wire tool" },
  { keys: "Tab", action: "Flip active wire bend direction (H→V / V→H)" },
  { keys: "Backspace", action: "Undo last wire bend (while drawing) or delete selection" },
  { keys: "Esc / Right-click", action: "Stop active wire / jumper drawing or clear selection" },
  { keys: "Double-click canvas", action: "Stop active wire drawing cleanly (or connect if snapped)" },
  { keys: "Double-click wire", action: "Insert a draggable bend handle on an existing wire" },
  { keys: "R / Shift+R", action: "Rotate selected part 90° CW / CCW (Flip 180° on Breadboard)" },
  { keys: "Del", action: "Delete selected component(s), wire(s), or jumper" },
  { keys: "Arrow Keys", action: "Nudge selected schematic component(s) by one grid step" },
  { keys: "Space + Drag", action: "Temporarily pan the canvas from any tool" },
  { keys: "Ctrl + Scroll", action: "Zoom smoothly around the cursor position" },
  { keys: "+ / - / 0", action: "Zoom in, zoom out, or reset zoom to 100%" },
  { keys: "Ctrl + Z / Shift+Z", action: "Undo / Redo recent circuit edits" },
  { keys: "Ctrl + A", action: "Select all schematic components" },
  { keys: "Ctrl + S", action: "Save project immediately to IndexedDB" },
  { keys: "Ctrl + B / I / J", action: "Toggle Library, Properties Inspector, or Simulation Dock" },
  { keys: "? / F1", action: "Open or close this User Guide from anywhere" },
];

export function UserGuideDialog({ open, onClose, onNavigate }: UserGuideDialogProps) {
  const [tab, setTab] = useState<GuideTabId>("start");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const launchStarter = (kind: "and" | "ff" | "7seg") => {
    onNavigate("workbench");
    if (kind === "and") loadStarterAndGate();
    else if (kind === "ff") loadStarterFlipFlop();
    else loadStarterSevenSeg();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-[2px]"
      style={{ backgroundColor: "rgba(11, 15, 20, 0.65)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="devl-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-[8px] border border-[#2B3B55] bg-[#131C2E] text-[#E5E7EB] shadow-[0_24px_64px_rgba(0,0,0,0.55)]">
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#263342] bg-[#111821] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#38BDF8]/40 bg-[#0C1220] text-[#38BDF8]">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 id="devl-guide-title" className="text-sm font-semibold text-[#E5E7EB]">
                DEVL User Guide
              </h2>
              <p className="text-[11px] text-[#94A3B8]">
                Everything you need to build, wire, simulate, and inspect digital circuits.
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close user guide">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Section Tabs */}
        <div
          role="tablist"
          aria-label="User guide sections"
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-[#263342] bg-[#0C1220] px-3 py-2"
        >
          {GUIDE_TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-[5px] border px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                  active
                    ? "border-[#38BDF8]/60 bg-[#182338] text-[#E5E7EB]"
                    : "border-transparent text-[#94A3B8] hover:bg-[#151D27] hover:text-[#E5E7EB]",
                )}
              >
                <Icon className="h-3.5 w-3.5" style={{ color: active ? item.accent : undefined }} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-[#94A3B8]">
          {tab === "start" && (
            <div className="space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-[6px] border border-[#263342] bg-[#0C1220] p-3">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#A78BFA]/20 font-mono text-[10px] font-semibold text-[#A78BFA]">
                      1
                    </span>
                    <strong className="text-[#E5E7EB]">Place Components</strong>
                  </div>
                  <p className="text-[11px]">
                    Open the left <strong className="text-[#E5E7EB]">Component Library</strong>, search any part
                    (e.g. <code className="font-mono text-[#7DD3FC]">AND</code>,{" "}
                    <code className="font-mono text-[#7DD3FC]">7474</code>,{" "}
                    <code className="font-mono text-[#7DD3FC]">LED</code>), then drag onto the canvas, double-click,
                    or click its <strong className="text-[#E5E7EB]">+</strong> button.
                  </p>
                </div>

                <div className="rounded-[6px] border border-[#263342] bg-[#0C1220] p-3">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#38BDF8]/20 font-mono text-[10px] font-semibold text-[#38BDF8]">
                      2
                    </span>
                    <strong className="text-[#E5E7EB]">Wire Pins Cleanly</strong>
                  </div>
                  <p className="text-[11px]">
                    Click any component pin to start a wire. Left-click empty canvas to drop neat bends, hover near a
                    target pin to magnetically snap (green ring), and click to connect. Double-click empty canvas or
                    press <kbd className="rounded border border-[#263342] px-1 font-mono text-[10px] text-[#E5E7EB]">Esc</kbd> to stop.
                  </p>
                </div>

                <div className="rounded-[6px] border border-[#263342] bg-[#0C1220] p-3">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#34D399]/20 font-mono text-[10px] font-semibold text-[#34D399]">
                      3
                    </span>
                    <strong className="text-[#E5E7EB]">Run Real Simulation</strong>
                  </div>
                  <p className="text-[11px]">
                    Press <strong className="text-[#E5E7EB]">Run</strong> in the bottom toolbar (or top bar). Click
                    switches on the canvas to toggle <code className="font-mono text-[#4ADE80]">1</code> /{" "}
                    <code className="font-mono text-[#94A3B8]">0</code>, pulse clocks, and watch LEDs, probes, and
                    wire colors react immediately.
                  </p>
                </div>

                <div className="rounded-[6px] border border-[#263342] bg-[#0C1220] p-3">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#FBBF24]/20 font-mono text-[10px] font-semibold text-[#FBBF24]">
                      4
                    </span>
                    <strong className="text-[#E5E7EB]">Inspect, Switch &amp; Save</strong>
                  </div>
                  <p className="text-[11px]">
                    Switch between <strong className="text-[#E5E7EB]">Schematic</strong> and{" "}
                    <strong className="text-[#E5E7EB]">Breadboard</strong> with one shared netlist. Inspect signals in{" "}
                    <strong className="text-[#E5E7EB]">Instruments</strong>, toggle{" "}
                    <strong className="text-[#E5E7EB]">Light / Dark</strong> mode, and autosave in{" "}
                    <strong className="text-[#E5E7EB]">Projects</strong> (IndexedDB) or export JSON backups.
                  </p>
                </div>
              </div>

              <div className="rounded-[6px] border border-[#2B3B55] bg-[#0C1220] p-3.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#E5E7EB]">Jump Right In with a Starter Lab</div>
                    <div className="text-[11px] text-[#94A3B8]">
                      Adds a working, wired, running demo circuit to the schematic canvas.
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" size="xs" onClick={() => launchStarter("and")}>
                    <Play className="h-3 w-3" />
                    Try AND Gate Demo
                  </Button>
                  <Button variant="outline" size="xs" onClick={() => launchStarter("ff")}>
                    <CircuitBoard className="h-3 w-3" />
                    Try SN7474 D Flip-Flop
                  </Button>
                  <Button variant="outline" size="xs" onClick={() => launchStarter("7seg")}>
                    <Activity className="h-3 w-3" />
                    Try 7-Segment Display
                  </Button>
                </div>
              </div>
            </div>
          )}

          {tab === "wiring" && (
            <div className="space-y-3.5">
              <div className="rounded-[6px] border border-[#263342] bg-[#0C1220] p-3">
                <h3 className="mb-2 text-xs font-semibold text-[#7DD3FC]">Drawing &amp; Stopping Wires</h3>
                <ul className="space-y-1.5 text-[11px]">
                  <li>
                    <strong className="text-[#E5E7EB]">Start:</strong> Click any pin circle (works in both Select and Wire tools).
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Bend naturally:</strong> Move the cursor in the direction you want — wires automatically bend horizontally or vertically. Left-click empty canvas to drop a corner bend.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Flip corner:</strong> Press{" "}
                    <kbd className="rounded border border-[#263342] px-1 font-mono text-[10px] text-[#E5E7EB]">Tab</kbd> or click{" "}
                    <strong className="text-[#E5E7EB]">Flip (H→V / V→H)</strong> in the floating wire bar.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Undo last bend:</strong> Press{" "}
                    <kbd className="rounded border border-[#263342] px-1 font-mono text-[10px] text-[#E5E7EB]">Backspace</kbd> or click{" "}
                    <strong className="text-[#E5E7EB]">Undo Bend</strong>.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Connect cleanly:</strong> Bring the cursor near any valid pin — a glowing{" "}
                    <strong className="text-[#4ADE80]">green snap ring</strong> locks on. Click to complete the wire.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Stop wiring cleanly:</strong>{" "}
                    <strong className="text-[#FDE68A]">Double-click empty canvas</strong>, right-click, press{" "}
                    <kbd className="rounded border border-[#263342] px-1 font-mono text-[10px] text-[#E5E7EB]">Esc</kbd>, or click{" "}
                    <strong className="text-[#FDA4AF]">Stop Wire</strong>. No stray probes are automatically spawned.
                  </li>
                </ul>
              </div>

              <div className="rounded-[6px] border border-[#263342] bg-[#0C1220] p-3">
                <h3 className="mb-2 text-xs font-semibold text-[#A78BFA]">Reshaping Wires &amp; Quick Actions</h3>
                <ul className="space-y-1.5 text-[11px]">
                  <li>
                    <strong className="text-[#E5E7EB]">Add a bend to an existing wire:</strong> Double-click directly on any wire to insert a draggable bend handle.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Move or remove a bend:</strong> Select the wire, drag the circular blue handle to reposition it, or double-click / right-click the handle to remove it. Click{" "}
                    <strong className="text-[#E5E7EB]">Auto-Route</strong> in the popup to reset to an automatic orthogonal path.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Moving parts moves wires:</strong> Drag any connected component — attached manual wire bends translate smoothly along with it.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Crossing wires:</strong> Unconnected wires on different nets automatically draw a small{" "}
                    <strong className="text-[#E5E7EB]">jump-over bridge arc</strong> so you can tell crossings apart from junctions.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Quick popup:</strong> Click any component, wire, or jumper to reveal floating{" "}
                    <strong className="text-[#E5E7EB]">Rotate / Flip / Delete</strong> actions right above it.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Want to measure a signal?</strong> Drag a{" "}
                    <strong className="text-[#E5E7EB]">Logic Probe</strong> or <strong className="text-[#E5E7EB]">LED</strong> from Outputs in the left library and wire a pin to it.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {tab === "breadboard" && (
            <div className="space-y-3.5">
              <div className="rounded-[6px] border border-[#263342] bg-[#0C1220] p-3">
                <h3 className="mb-2 text-xs font-semibold text-[#2DD4BF]">Dual-Mode Shared Net Model</h3>
                <p className="mb-2 text-[11px]">
                  <strong className="text-[#E5E7EB]">Schematic</strong> and{" "}
                  <strong className="text-[#E5E7EB]">Breadboard</strong> modes edit the exact same circuit and electrical{" "}
                  <code className="font-mono text-[#7DD3FC]">Net</code> graph — switching modes never loses components,
                  connections, or simulation behavior.
                </p>
                <ul className="space-y-1.5 text-[11px]">
                  <li>
                    <strong className="text-[#E5E7EB]">5-hole strips &amp; ravine:</strong> Vertical 5-hole terminal strips connect internally; the central ravine electrically isolates the top and bottom halves.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Power rails:</strong> Toggle between{" "}
                    <strong className="text-[#E5E7EB]">Continuous</strong> and{" "}
                    <strong className="text-[#E5E7EB]">Split-Half</strong> (isolated at columns 15/16) in the toolbar.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Auto-Place:</strong> After building in Schematic mode, click{" "}
                    <strong className="text-[#E5E7EB]">Auto-Place</strong> in Breadboard mode to drop unplaced parts safely onto valid holes.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Power Supply &amp; Benchtop Modules:</strong> In Breadboard mode, drag a{" "}
                    <strong className="text-[#E5E7EB]">+5V Supply, GND, Switch, Clock, LED, Probe</strong>, or any other part{" "}
                    <strong className="text-[#E5E7EB]">beside the breadboard</strong> (or click <strong className="text-[#E5E7EB]">+</strong> to dock it neatly on the side). Click its circular{" "}
                    <strong className="text-[#E5E7EB]">terminal jack</strong> and click any breadboard hole (such as the <strong className="text-[#F87171]">+</strong> / <strong className="text-[#60A5FA]">−</strong> rails) to run a jumper wire.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Jumper wires:</strong> Click any hole or module jack to start a jumper and click another hole or jack to connect. Click a placed jumper to delete it or change its color.
                  </li>
                </ul>
              </div>

              <div className="rounded-[6px] border border-[#263342] bg-[#0C1220] p-3">
                <h3 className="mb-2 text-xs font-semibold text-[#FBBF24]">TTL IC Package Intelligence</h3>
                <p className="text-[11px]">
                  All 74xx devices (<code className="font-mono text-[#E5E7EB]">7400, 7402, 7404, 7408, 7432, 7486, 7474, 7476</code>)
                  use verified Texas Instruments DIP-14 / DIP-16 pinouts. Select any IC to open the{" "}
                  <strong className="text-[#E5E7EB]">TTL IC Inspector</strong> on the right: click an internal gate unit to
                  highlight its physical pins, or click a pin row to inspect its owning unit, VCC/GND checks, and unused gates.
                </p>
              </div>
            </div>
          )}

          {tab === "simulation" && (
            <div className="space-y-3.5">
              <div className="rounded-[6px] border border-[#263342] bg-[#0C1220] p-3">
                <h3 className="mb-2 text-xs font-semibold text-[#34D399]">Four-State Logic Legend</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="flex items-center gap-2.5 rounded-[5px] border border-[#10B981]/35 bg-[#10B981]/10 px-2.5 py-2">
                    <span className="font-mono text-sm font-bold text-[#4ADE80]">1</span>
                    <div className="text-[11px]">
                      <div className="font-semibold text-[#E5E7EB]">HIGH (Logic 1)</div>
                      <div>Driven active high · emerald wire glow</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-[5px] border border-[#64748B]/35 bg-[#64748B]/10 px-2.5 py-2">
                    <span className="font-mono text-sm font-bold text-[#CBD5E1]">0</span>
                    <div className="text-[11px]">
                      <div className="font-semibold text-[#E5E7EB]">LOW (Logic 0)</div>
                      <div>Driven active low · slate wire</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-[5px] border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2.5 py-2">
                    <span className="font-mono text-sm font-bold text-[#FBBF24]">X</span>
                    <div className="text-[11px]">
                      <div className="font-semibold text-[#E5E7EB]">UNKNOWN</div>
                      <div>Unresolved, loop, or conflicting drivers</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-[5px] border border-[#38BDF8]/35 bg-[#38BDF8]/10 px-2.5 py-2">
                    <span className="font-mono text-sm font-bold text-[#7DD3FC]">Z</span>
                    <div className="text-[11px]">
                      <div className="font-semibold text-[#E5E7EB]">HIGH-Z (Floating)</div>
                      <div>Unconnected / undriven net · dashed sky wire</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-[6px] border border-[#263342] bg-[#0C1220] p-3">
                <h3 className="mb-2 text-xs font-semibold text-[#38BDF8]">Sequential Time &amp; Instruments</h3>
                <ul className="space-y-1.5 text-[11px]">
                  <li>
                    <strong className="text-[#E5E7EB]">Controls:</strong> Use <strong className="text-[#E5E7EB]">Run</strong>,{" "}
                    <strong className="text-[#E5E7EB]">Pause</strong>, <strong className="text-[#E5E7EB]">Step</strong>,{" "}
                    <strong className="text-[#E5E7EB]">Stop</strong>, and <strong className="text-[#E5E7EB]">Reset</strong> in
                    the bottom dock. Sequential time advances deterministically in integer microseconds (µs).
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">TTL power required:</strong> Remember to wire{" "}
                    <code className="font-mono text-[#E5E7EB]">VCC</code> and{" "}
                    <code className="font-mono text-[#E5E7EB]">GND</code> pins on TTL ICs (e.g. SN7474N pin 14/7, SN7476N pin 5/13) and tie unused active-low inputs like{" "}
                    <code className="font-mono text-[#E5E7EB]">PRE</code>/<code className="font-mono text-[#E5E7EB]">CLR</code> high when idle.
                  </li>
                  <li>
                    <strong className="text-[#E5E7EB]">Instruments tab:</strong> Open{" "}
                    <strong className="text-[#E5E7EB]">Instruments</strong> in the top bar for the{" "}
                    <strong className="text-[#E5E7EB]">Digital Waveform Viewer</strong>,{" "}
                    <strong className="text-[#E5E7EB]">Digital Oscilloscope</strong> (rising/falling edge trigger, pre/post-trigger capture), and{" "}
                    <strong className="text-[#E5E7EB]">Logic Analyzer</strong> with cursors, multi-bit bus groups, and CSV export.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {tab === "shortcuts" && (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-[6px] border border-[#263342] bg-[#0C1220]">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-[#263342] bg-[#111821] text-[10px] uppercase tracking-wider text-[#64748B]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Key / Gesture</th>
                      <th className="px-3 py-2 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2937]">
                    {SHORTCUTS.map((row) => (
                      <tr key={row.keys}>
                        <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[10.5px] text-[#7DD3FC]">
                          {row.keys}
                        </td>
                        <td className="px-3 py-1.5 text-[#CBD5E1]">{row.action}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-[6px] border border-[#263342] bg-[#0C1220] p-3 text-[11px]">
                <strong className="text-[#E5E7EB]">Projects &amp; Themes:</strong> Your circuits autosave to local browser{" "}
                <strong className="text-[#E5E7EB]">IndexedDB</strong> (manage multiple labs under{" "}
                <strong className="text-[#E5E7EB]">Projects</strong>). Use the top-bar JSON Import/Export buttons for
                portable backups (<code className="font-mono text-[#7DD3FC]">v1.2.0</code>, backward-compatible with{" "}
                <code className="font-mono text-[#7DD3FC]">v1.0.0/v1.1.0</code>), and click the Sun/Moon icon to switch
                between Dark and Light themes anytime.
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[#263342] bg-[#111821] px-5 py-2.5">
          <span className="font-mono text-[10px] text-[#64748B]">
            Tip: Press <strong className="text-[#94A3B8]">?</strong> anytime to reopen this guide
          </span>
          <Button variant="primary" size="xs" onClick={onClose}>
            Got it
          </Button>
        </div>
      </div>
    </div>
  );
}
