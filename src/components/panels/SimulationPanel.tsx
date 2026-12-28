import { lazy, Suspense, useRef, type MouseEvent } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";
import { buildBusSegments } from "../../features/instruments";
import { formatVirtualTime } from "../../features/simulation";

const DigitalWaveformSvg = lazy(() =>
  import("../../features/instruments/components/DigitalWaveformSvg").then((m) => ({
    default: m.DigitalWaveformSvg,
  })),
);
import { useCircuitStore } from "../../store/circuitStore";
import { useInstrumentStore } from "../../store/instrumentStore";
import { SPEED_MULTIPLIERS, useSimulationStore } from "../../store/simulationStore";
import { useUiStore, type AppRoute } from "../../store/uiStore";
import type { BottomPanelTab, LogicValue, LogLevel, SimulationStatus } from "../../types";
import { Badge, type BadgeVariant } from "../common/Badge";
import { Button } from "../common/Button";
import { cn } from "../../utils/cn";

const LEVEL_STYLES: Record<LogLevel, string> = {
  sys: "text-[#60A5FA]",
  info: "text-[#94A3B8]",
  warn: "text-[#FBBF24]",
  error: "text-[#F87171]",
};

const STATUS_META: Record<
  SimulationStatus,
  { label: string; dot: string; variant: BadgeVariant }
> = {
  uninitialized: { label: "Uninitialized", dot: "bg-[#64748B]", variant: "neutral" },
  idle: { label: "Engine Idle", dot: "bg-[#64748B]", variant: "neutral" },
  running: { label: "Running", dot: "bg-[#22C55E]", variant: "success" },
  paused: { label: "Paused", dot: "bg-[#F59E0B]", variant: "warning" },
  stopped: { label: "Stopped", dot: "bg-[#94A3B8]", variant: "neutral" },
  error: { label: "Error", dot: "bg-[#EF4444]", variant: "error" },
};

const LOGIC_BADGE: Record<LogicValue, { cls: string; text: string }> = {
  1: { cls: "bg-[#22C55E]/15 text-[#4ADE80] border-[#22C55E]/40", text: "1 (HIGH)" },
  0: { cls: "bg-[#1B2532] text-[#94A3B8] border-[#35475C]", text: "0 (LOW)" },
  X: { cls: "bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/40", text: "X (UNK)" },
  Z: { cls: "bg-[#3B82F6]/15 text-[#60A5FA] border-[#3B82F6]/40", text: "Z (HI-Z)" },
};

const TABS: readonly { id: BottomPanelTab; label: string }[] = [
  { id: "console", label: "Console & Validation" },
  { id: "signals", label: "Signals & Nets" },
  { id: "waveform", label: "Waveform Viewer" },
  { id: "analyzer", label: "Logic Analyzer" },
];

export function SimulationPanel({ onNavigate }: { onNavigate?: (route: AppRoute) => void }) {
  const project = useCircuitStore((s) => s.project);
  const instSession = useInstrumentStore((s) => s.session);
  const instViewRange = useInstrumentStore((s) => s.viewRange);
  const instCursors = useInstrumentStore((s) => s.cursors);
  const setActiveInstrument = useInstrumentStore((s) => s.setActiveInstrument);
  const setViewRange = useInstrumentStore((s) => s.setViewRange);
  const setCursorA = useInstrumentStore((s) => s.setCursorA);
  const setCursorB = useInstrumentStore((s) => s.setCursorB);

  const status = useSimulationStore((s) => s.status);
  const autoEvaluate = useSimulationStore((s) => s.autoEvaluate);
  const cycle = useSimulationStore((s) => s.cycle);
  const speedMultiplier = useSimulationStore((s) => s.speedMultiplier);
  const runtime = useSimulationStore((s) => s.runtime);
  const result = useSimulationStore((s) => s.result);
  const validationIssues = useSimulationStore((s) => s.validationIssues);
  const logs = useSimulationStore((s) => s.logs);
  const runSimulation = useSimulationStore((s) => s.runSimulation);
  const pauseSimulation = useSimulationStore((s) => s.pauseSimulation);
  const stepSimulation = useSimulationStore((s) => s.stepSimulation);
  const stopSimulation = useSimulationStore((s) => s.stopSimulation);
  const resetSimulation = useSimulationStore((s) => s.resetSimulation);
  const setSpeedMultiplier = useSimulationStore((s) => s.setSpeedMultiplier);
  const clearLogs = useSimulationStore((s) => s.clearLogs);

  const bottomPanelOpen = useUiStore((s) => s.bottomPanelOpen);
  const bottomPanelHeight = useUiStore((s) => s.bottomPanelHeight);
  const activeBottomTab = useUiStore((s) => s.activeBottomTab);
  const toggleBottomPanel = useUiStore((s) => s.toggleBottomPanel);
  const setBottomPanelHeight = useUiStore((s) => s.setBottomPanelHeight);
  const setActiveBottomTab = useUiStore((s) => s.setActiveBottomTab);

  const dragStartRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const snapshot = {
    components: project.components,
    wires: project.wires,
    nets: project.nets,
    breadboard: project.breadboard,
  };

  const errorCount = validationIssues.filter((i) => i.severity === "error").length;
  const warningCount = validationIssues.filter((i) => i.severity === "warning").length;
  const statusMeta = STATUS_META[status];

  const startResize = (event: MouseEvent<HTMLDivElement>) => {
    if (!bottomPanelOpen) return;
    event.preventDefault();
    dragStartRef.current = { startY: event.clientY, startHeight: bottomPanelHeight };

    const handleMove = (moveEvent: globalThis.MouseEvent) => {
      if (!dragStartRef.current) return;
      const delta = dragStartRef.current.startY - moveEvent.clientY;
      setBottomPanelHeight(dragStartRef.current.startHeight + delta);
    };

    const handleUp = () => {
      dragStartRef.current = null;
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };

    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
  };

  return (
    <section
      aria-label="Simulation toolbar and panel"
      className="relative z-20 flex shrink-0 flex-col border-t border-[#263342] bg-[#111821]"
    >
      {bottomPanelOpen && (
        <div
          onMouseDown={startResize}
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize simulation panel"
          className="h-1 cursor-ns-resize bg-transparent hover:bg-[#3B82F6]/40 transition-colors"
        />
      )}

      {/* Persistent Simulation Toolbar Header */}
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b border-[#1E2937] px-2.5 py-1">
        <div className="flex items-center gap-2">
          <div
            className="flex items-center gap-0.5 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-0.5"
            role="group"
            aria-label="Simulation playback controls"
          >
            <Button
              variant="ghost"
              size="icon-sm"
              active={autoEvaluate}
              onClick={() => runSimulation(snapshot)}
              title="Run combinational evaluation (auto-updates on edits and switch toggles)"
              aria-label="Run simulation"
            >
              <Play className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={!autoEvaluate}
              onClick={pauseSimulation}
              title={autoEvaluate ? "Pause automatic evaluation" : "Simulation is not running"}
              aria-label="Pause simulation"
            >
              <Pause className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => stepSimulation(snapshot)}
              title="Step one deterministic combinational cycle"
              aria-label="Step simulation"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={status === "idle" || status === "stopped"}
              onClick={stopSimulation}
              title="Stop active run (keeps last evaluated values)"
              aria-label="Stop simulation"
            >
              <Square className="h-3 w-3" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={status === "idle" && result === null}
              onClick={resetSimulation}
              title="Reset simulation runtime state and switch overrides"
              aria-label="Reset simulation"
            >
              <RotateCcw className="h-3 w-3" />
            </Button>
          </div>

          <Badge variant={statusMeta.variant} className="py-1">
            <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)} />
            <span>{statusMeta.label}</span>
          </Badge>

          <div className="hidden items-center gap-2 font-mono text-[10px] text-[#94A3B8] tabular-nums md:flex">
            <span title="Virtual integer microsecond clock">
              t = {formatVirtualTime(runtime.timeUs)}
            </span>
            <span className="text-[#263342]">|</span>
            <span title="Processed discrete events or combinational cycles">
              evt = {cycle}
            </span>
            {Object.keys(runtime.clocks).length > 0 && (
              <>
                <span className="text-[#263342]">|</span>
                <span className="text-[#60A5FA]">
                  clk: {Object.values(runtime.clocks).filter((c) => c.enabled).length}/
                  {Object.keys(runtime.clocks).length}
                </span>
              </>
            )}
            <span className="text-[#263342]">|</span>
            <select
              value={String(speedMultiplier)}
              onChange={(e) => setSpeedMultiplier(Number(e.target.value))}
              aria-label="Simulation speed multiplier"
              title="Pacing speed for discrete scheduled events (does not alter virtual timestamps)"
              className="h-5 rounded-[3px] border border-[#263342] bg-[#0B0F14] px-1 text-[10px] text-[#E5E7EB]"
            >
              {SPEED_MULTIPLIERS.map((s) => (
                <option key={s} value={String(s)}>
                  {s}×
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2.5 font-mono text-[10px] tabular-nums sm:flex">
            <span
              className={cn(
                "inline-flex items-center gap-1",
                errorCount > 0 ? "text-[#F87171]" : "text-[#94A3B8]",
              )}
            >
              <XCircle className={cn("h-3 w-3", errorCount > 0 ? "text-[#EF4444]" : "text-[#64748B]")} />
              {errorCount} Error{errorCount === 1 ? "" : "s"}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1",
                warningCount > 0 ? "text-[#FBBF24]" : "text-[#94A3B8]",
              )}
            >
              <AlertTriangle
                className={cn("h-3 w-3", warningCount > 0 ? "text-[#F59E0B]" : "text-[#64748B]")}
              />
              {warningCount} Warning{warningCount === 1 ? "" : "s"}
            </span>
          </div>

          <div className="hidden h-4 w-px bg-[#263342] sm:block" />

          <div className="flex items-center gap-0.5 overflow-x-auto" role="tablist" aria-label="Simulation dock tabs">
            {TABS.map((tab) => {
              const selected = bottomPanelOpen && activeBottomTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveBottomTab(tab.id)}
                  className={cn(
                    "rounded-[3px] px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors",
                    selected
                      ? "bg-[#1B2532] text-[#E5E7EB]"
                      : "text-[#94A3B8] hover:bg-[#151D27] hover:text-[#E5E7EB]",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleBottomPanel}
            title={bottomPanelOpen ? "Collapse simulation panel (Ctrl+J)" : "Expand simulation panel (Ctrl+J)"}
            aria-label={bottomPanelOpen ? "Collapse simulation panel" : "Expand simulation panel"}
          >
            {bottomPanelOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>

      {/* Collapsible Dock Body */}
      {bottomPanelOpen && (
        <div
          style={{ height: `${bottomPanelHeight}px` }}
          className="flex min-h-0 flex-col bg-[#0B0F14]"
        >
          {activeBottomTab === "console" && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#1E2937] bg-[#0F151D] px-3">
                <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#64748B]">
                  <Terminal className="h-3 w-3" />
                  <span>DIAGNOSTICS &amp; SYSTEM LOG</span>
                </div>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={clearLogs}
                  className="h-5 px-1.5 text-[10px]"
                  aria-label="Clear console log"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </Button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2 font-mono text-[11px] leading-relaxed">
                {validationIssues.length > 0 && (
                  <div className="mb-2 space-y-1 border-b border-[#1E2937] pb-2">
                    {validationIssues.map((issue) => (
                      <div key={issue.id} className="flex gap-2">
                        <span
                          className={cn(
                            "w-12 shrink-0 uppercase",
                            issue.severity === "error" ? "text-[#F87171]" : "text-[#FBBF24]",
                          )}
                        >
                          [{issue.severity === "error" ? "err" : "warn"}]
                        </span>
                        <span className="w-36 shrink-0 truncate text-[#64748B]">{issue.code}</span>
                        <span className="min-w-0 break-words text-[#E5E7EB]">{issue.message}</span>
                      </div>
                    ))}
                  </div>
                )}

                {logs.map((entry) => (
                  <div key={entry.id} className="flex gap-2.5">
                    <span className="shrink-0 text-[#475569] tabular-nums">{entry.timestamp}</span>
                    <span className={cn("w-11 shrink-0 uppercase", LEVEL_STYLES[entry.level])}>
                      [{entry.level}]
                    </span>
                    <span className="w-20 shrink-0 text-[#64748B]">{entry.source}</span>
                    <span className="min-w-0 break-words text-[#CBD5E1]">{entry.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeBottomTab === "signals" && (
            <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3">
              {!result ? (
                <div className="flex h-full items-center justify-center">
                  <div className="max-w-md border border-[#263342] bg-[#111821] px-4 py-3 text-center">
                    <div className="text-xs font-medium text-[#E5E7EB]">No Evaluation Snapshot</div>
                    <p className="mt-1 text-[11px] text-[#94A3B8]">
                      Click Run or Step in the simulation toolbar to inspect resolved net values,
                      flip-flops, counters, clocks, and signal transitions.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {/* Resolved Nets */}
                  <div className="overflow-hidden rounded-[4px] border border-[#263342]">
                    <div className="border-b border-[#263342] bg-[#151D27] px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                      Resolved Nets ({project.nets.length})
                    </div>
                    {project.nets.length === 0 ? (
                      <div className="p-3 text-[11px] text-[#64748B]">No connected nets yet.</div>
                    ) : (
                      <table className="w-full border-collapse text-left font-mono text-[10px]">
                        <tbody className="divide-y divide-[#1E2937]">
                          {project.nets.map((net) => {
                            const val = result.netValues[net.id] ?? "Z";
                            const conflicted = result.conflictedNetIds.includes(net.id);
                            return (
                              <tr key={net.id}>
                                <td className="px-2.5 py-1.5 text-[#E5E7EB]">{net.name}</td>
                                <td className="px-2.5 py-1.5 text-[#64748B]">
                                  {net.pins.length} pins
                                </td>
                                <td className="px-2.5 py-1.5 text-right">
                                  <span
                                    className={cn(
                                      "inline-flex rounded-[2px] border px-1.5 py-0.5 text-[9px] font-semibold",
                                      conflicted
                                        ? "border-[#EF4444]/50 bg-[#EF4444]/15 text-[#F87171]"
                                        : LOGIC_BADGE[val].cls,
                                    )}
                                  >
                                    {conflicted ? "CONFLICT (X)" : LOGIC_BADGE[val].text}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>

                  {/* Outputs: LEDs & Probes */}
                  <div className="overflow-hidden rounded-[4px] border border-[#263342]">
                    <div className="border-b border-[#263342] bg-[#151D27] px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                      LEDs &amp; Logic Probes
                    </div>
                    {Object.keys(result.ledStates).length === 0 &&
                    Object.keys(result.probeValues).length === 0 ? (
                      <div className="p-3 text-[11px] text-[#64748B]">
                        Place an LED or Logic Probe to inspect evaluated output readings.
                      </div>
                    ) : (
                      <table className="w-full border-collapse text-left font-mono text-[10px]">
                        <tbody className="divide-y divide-[#1E2937]">
                          {Object.entries(result.ledStates).map(([compId, led]) => {
                            const comp = project.components.find((c) => c.id === compId);
                            return (
                              <tr key={compId}>
                                <td className="px-2.5 py-1.5 text-[#E5E7EB]">
                                  {comp?.name ?? compId}
                                </td>
                                <td className="px-2.5 py-1.5 text-[#64748B]">
                                  A={led.anodeValue}
                                  {led.returnPathValid ? " · GND OK" : " · open K"}
                                </td>
                                <td className="px-2.5 py-1.5 text-right uppercase">
                                  <Badge
                                    variant={
                                      led.status === "on"
                                        ? "success"
                                        : led.status === "unknown"
                                          ? "warning"
                                          : led.status === "high-z"
                                            ? "accent"
                                            : "neutral"
                                    }
                                  >
                                    {led.status}
                                  </Badge>
                                </td>
                              </tr>
                            );
                          })}
                          {Object.entries(result.probeValues).map(([compId, val]) => {
                            const comp = project.components.find((c) => c.id === compId);
                            return (
                              <tr key={compId}>
                                <td className="px-2.5 py-1.5 text-[#E5E7EB]">
                                  {comp?.name ?? compId}
                                </td>
                                <td className="px-2.5 py-1.5 text-[#64748B]">Probe</td>
                                <td className="px-2.5 py-1.5 text-right">
                                  <span
                                    className={cn(
                                      "inline-flex rounded-[2px] border px-1.5 py-0.5 text-[9px] font-semibold",
                                      LOGIC_BADGE[val].cls,
                                    )}
                                  >
                                    {LOGIC_BADGE[val].text}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>

                {/* Sequential State Summary & Transition History */}
                {(Object.keys(runtime.flipFlops).length > 0 ||
                  Object.keys(runtime.registers).length > 0 ||
                  Object.keys(runtime.counters).length > 0 ||
                  Object.keys(runtime.clocks).length > 0 ||
                  runtime.signalHistory.length > 0) && (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="overflow-hidden rounded-[4px] border border-[#263342]">
                      <div className="border-b border-[#263342] bg-[#151D27] px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                        Sequential State &amp; Clocks
                      </div>
                      <table className="w-full border-collapse text-left font-mono text-[10px]">
                        <tbody className="divide-y divide-[#1E2937]">
                          {Object.entries(runtime.clocks).map(([id, clk]) => {
                            const comp = project.components.find((c) => c.id === id);
                            return (
                              <tr key={`clk-${id}`}>
                                <td className="px-2.5 py-1 text-[#E5E7EB]">{comp?.name ?? id}</td>
                                <td className="px-2.5 py-1 text-[#64748B]">
                                  {clk.frequencyHz} Hz · {clk.dutyCyclePercent}%
                                </td>
                                <td className="px-2.5 py-1 text-right text-[#60A5FA]">
                                  {clk.enabled ? `CLK=${clk.currentLevel}` : "STOPPED"}
                                </td>
                              </tr>
                            );
                          })}
                          {Object.entries(runtime.flipFlops).map(([key, ff]) => {
                            const [compId, unitId] = key.split(":");
                            const comp = project.components.find((c) => c.id === compId);
                            return (
                              <tr key={`ff-${key}`}>
                                <td className="px-2.5 py-1 text-[#E5E7EB]">
                                  {comp?.name ?? compId}
                                  {unitId ? ` (${unitId})` : ""}
                                </td>
                                <td className="px-2.5 py-1 text-[#64748B]">
                                  Q={ff.q} Q&apos;={ff.qBar}
                                </td>
                                <td className="px-2.5 py-1 text-right text-[#94A3B8]">
                                  clk:{ff.prevClk}
                                </td>
                              </tr>
                            );
                          })}
                          {Object.entries(runtime.registers).map(([id, reg]) => {
                            const comp = project.components.find((c) => c.id === id);
                            return (
                              <tr key={`reg-${id}`}>
                                <td className="px-2.5 py-1 text-[#E5E7EB]">{comp?.name ?? id}</td>
                                <td className="px-2.5 py-1 text-[#64748B]">Register</td>
                                <td className="px-2.5 py-1 text-right text-[#CBD5E1]">
                                  {[...reg.bits].reverse().join("")}
                                </td>
                              </tr>
                            );
                          })}
                          {Object.entries(runtime.counters).map(([id, ctr]) => {
                            const comp = project.components.find((c) => c.id === id);
                            return (
                              <tr key={`ctr-${id}`}>
                                <td className="px-2.5 py-1 text-[#E5E7EB]">{comp?.name ?? id}</td>
                                <td className="px-2.5 py-1 text-[#64748B]">
                                  {[...ctr.bits].reverse().join("")}
                                  {ctr.overflow ? " · OVF" : ctr.underflow ? " · UDF" : ""}
                                </td>
                                <td className="px-2.5 py-1 text-right text-[#4ADE80]">
                                  {ctr.value !== null ? ctr.value : "X"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="overflow-hidden rounded-[4px] border border-[#263342]">
                      <div className="border-b border-[#263342] bg-[#151D27] px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                        Signal Transitions ({runtime.signalHistory.length}) · M7 Preview
                      </div>
                      {runtime.signalHistory.length === 0 ? (
                        <div className="p-3 text-[11px] text-[#64748B]">
                          No transitions recorded yet. Trigger a clock edge or switch toggle.
                        </div>
                      ) : (
                        <div className="max-h-32 overflow-y-auto">
                          <table className="w-full border-collapse text-left font-mono text-[10px]">
                            <tbody className="divide-y divide-[#1E2937]">
                              {[...runtime.signalHistory].reverse().slice(0, 20).map((evt, idx) => (
                                <tr key={`${evt.timeUs}-${evt.netId}-${idx}`}>
                                  <td className="px-2.5 py-1 text-[#64748B] tabular-nums">
                                    {formatVirtualTime(evt.timeUs)}
                                  </td>
                                  <td className="px-2.5 py-1 text-[#E5E7EB]">
                                    {evt.netName ?? evt.netId}
                                  </td>
                                  <td className="px-2.5 py-1 text-right text-[#CBD5E1]">
                                    {evt.previousValue} → {evt.nextValue}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}
                </>
              )}
            </div>
          )}

          {activeBottomTab === "waveform" && (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#1E2937] bg-[#0F151D] px-3 font-mono text-[10px] text-[#94A3B8]">
                <span>
                  LIVE WAVEFORM · {instSession.buffer.items.length} transition(s)
                  {instSession.buffer.overflowed ? " · OVERFLOW" : ""}
                </span>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveInstrument("waveform");
                      onNavigate("instruments");
                    }}
                    className="inline-flex items-center gap-1 text-[#60A5FA] hover:underline"
                  >
                    Open Full Instruments
                    <ExternalLink className="h-3 w-3" />
                  </button>
                )}
              </div>
              <div className="min-h-0 flex-1 overflow-hidden">
                <Suspense fallback={<div className="p-3 font-mono text-[10px] text-[#64748B]">Loading waveform…</div>}>
                  <DigitalWaveformSvg
                    compact
                    channels={instSession.channels.filter((c) => c.visible)}
                    transitions={instSession.buffer.items}
                    initialValues={instSession.buffer.initialValues}
                    range={instViewRange}
                    cursors={instCursors}
                    onRangeChange={setViewRange}
                    onCursorA={setCursorA}
                    onCursorB={setCursorB}
                    emptyLabel="No captured nets yet. Wire components and click Run or Step to inspect live digital waveforms."
                  />
                </Suspense>
              </div>
            </div>
          )}

          {activeBottomTab === "analyzer" && (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#1E2937] bg-[#0F151D] px-3 font-mono text-[10px] text-[#94A3B8]">
                <span>
                  LOGIC ANALYZER · {instSession.channels.filter((c) => c.visible).length} ch ·{" "}
                  {instSession.busGroups.length} bus
                </span>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveInstrument("analyzer");
                      onNavigate("instruments");
                    }}
                    className="inline-flex items-center gap-1 text-[#60A5FA] hover:underline"
                  >
                    Open Analyzer &amp; Scope
                    <ExternalLink className="h-3 w-3" />
                  </button>
                )}
              </div>
              <div className="min-h-0 flex-1 overflow-hidden">
                <Suspense fallback={<div className="p-3 font-mono text-[10px] text-[#64748B]">Loading analyzer…</div>}>
                  <DigitalWaveformSvg
                    compact
                    channels={instSession.channels.filter((c) => c.visible)}
                    busTracks={instSession.busGroups.map((group) => ({
                      group,
                      segments: buildBusSegments(
                        group,
                        instSession.buffer,
                        instViewRange.startUs,
                        instViewRange.endUs,
                      ),
                    }))}
                    transitions={instSession.buffer.items}
                    initialValues={instSession.buffer.initialValues}
                    range={instViewRange}
                    cursors={instCursors}
                    onRangeChange={setViewRange}
                    onCursorA={setCursorA}
                    onCursorB={setCursorB}
                    emptyLabel="No channels captured yet. Open Full Instruments to group multi-bit buses and filter rising/falling edges."
                  />
                </Suspense>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
