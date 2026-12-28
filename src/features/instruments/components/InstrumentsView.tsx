import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Download,
  Eye,
  EyeOff,
  Maximize2,
  Pause,
  Play,
  Plus,
  Radio,
  SkipForward,
  Square,
  Trash2,
  Waves,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge } from "../../../components/common/Badge";
import { Button } from "../../../components/common/Button";
import { formatVirtualTime } from "../../simulation";
import { useCircuitStore } from "../../../store/circuitStore";
import { useInstrumentStore } from "../../../store/instrumentStore";
import { useSimulationStore } from "../../../store/simulationStore";
import type { AppRoute } from "../../../store/uiStore";
import {
  buildBusSegments,
  collectAnalyzerEvents,
  computeCursorDelta,
  downloadAcquiredCsv,
  panTimeRange,
  SCOPE_TIMEBASE_PRESETS_US,
  zoomTimeRange,
  type BusDisplayFormat,
  type EdgeFilter,
  type InstrumentKind,
  type ScopeTriggerEdge,
} from "../index";
import { DigitalWaveformSvg } from "./DigitalWaveformSvg";
import { cn } from "../../../utils/cn";

interface InstrumentsViewProps {
  onNavigate: (route: AppRoute) => void;
}

const INSTRUMENT_TABS: readonly { id: InstrumentKind; label: string; icon: typeof Activity }[] = [
  { id: "waveform", label: "Waveform Viewer", icon: Waves },
  { id: "oscilloscope", label: "Digital Oscilloscope", icon: Activity },
  { id: "analyzer", label: "Logic Analyzer", icon: Radio },
];

const CAPACITY_PRESETS = [256, 1024, 2048, 8192] as const;

export function InstrumentsView({ onNavigate }: InstrumentsViewProps) {
  const project = useCircuitStore((s) => s.project);
  const simStatus = useSimulationStore((s) => s.status);
  const autoEvaluate = useSimulationStore((s) => s.autoEvaluate);
  const simTimeUs = useSimulationStore((s) => s.runtime.timeUs);
  const runSimulation = useSimulationStore((s) => s.runSimulation);
  const stepSimulation = useSimulationStore((s) => s.stepSimulation);
  const appendLog = useSimulationStore((s) => s.appendLog);

  const activeInstrument = useInstrumentStore((s) => s.activeInstrument);
  const setActiveInstrument = useInstrumentStore((s) => s.setActiveInstrument);
  const session = useInstrumentStore((s) => s.session);
  const scope = useInstrumentStore((s) => s.scope);
  const cursors = useInstrumentStore((s) => s.cursors);
  const viewRange = useInstrumentStore((s) => s.viewRange);
  const autoFollow = useInstrumentStore((s) => s.autoFollow);

  const startAcquisition = useInstrumentStore((s) => s.startAcquisition);
  const stopAcquisition = useInstrumentStore((s) => s.stopAcquisition);
  const clearAcquisition = useInstrumentStore((s) => s.clearAcquisition);
  const setBufferCapacity = useInstrumentStore((s) => s.setBufferCapacity);
  const toggleChannel = useInstrumentStore((s) => s.toggleChannel);
  const setChannelLabel = useInstrumentStore((s) => s.setChannelLabel);
  const createBusGroup = useInstrumentStore((s) => s.createBusGroup);
  const updateBusGroupFormat = useInstrumentStore((s) => s.updateBusGroupFormat);
  const deleteBusGroup = useInstrumentStore((s) => s.deleteBusGroup);
  const setScopeConfig = useInstrumentStore((s) => s.setScopeConfig);
  const armScopeMode = useInstrumentStore((s) => s.armScopeMode);
  const stopScopeCapture = useInstrumentStore((s) => s.stopScopeCapture);
  const clearScope = useInstrumentStore((s) => s.clearScope);
  const setCursorA = useInstrumentStore((s) => s.setCursorA);
  const setCursorB = useInstrumentStore((s) => s.setCursorB);
  const clearCursors = useInstrumentStore((s) => s.clearCursors);
  const setViewRange = useInstrumentStore((s) => s.setViewRange);
  const fitViewRange = useInstrumentStore((s) => s.fitViewRange);
  const setAutoFollow = useInstrumentStore((s) => s.setAutoFollow);

  const [edgeFilter, setEdgeFilter] = useState<EdgeFilter>("all");
  const [busNameDraft, setBusNameDraft] = useState("BUS0");
  const [busFormatDraft, setBusFormatDraft] = useState<BusDisplayFormat>("hex");
  const [selectedBusMembers, setSelectedBusMembers] = useState<string[]>([]);

  const visibleChannels = useMemo(
    () => session.channels.filter((ch) => ch.visible),
    [session.channels],
  );
  const visibleNetIdSet = useMemo(
    () => new Set(visibleChannels.map((ch) => ch.netId)),
    [visibleChannels],
  );
  const scopeChannels = useMemo(
    () => session.channels.filter((ch) => scope.config.visibleNetIds.includes(ch.netId)),
    [session.channels, scope.config.visibleNetIds],
  );

  const busTracks = useMemo(
    () =>
      session.busGroups.map((group) => ({
        group,
        segments: buildBusSegments(group, session.buffer, viewRange.startUs, viewRange.endUs),
      })),
    [session.busGroups, session.buffer, viewRange.startUs, viewRange.endUs],
  );

  const analyzerEvents = useMemo(
    () => collectAnalyzerEvents(session.buffer, visibleNetIdSet, edgeFilter),
    [session.buffer, visibleNetIdSet, edgeFilter],
  );

  const cursorDelta = computeCursorDelta(cursors.cursorAUs, cursors.cursorBUs);
  const spanUs = Math.max(10, viewRange.endUs - viewRange.startUs);

  const snapshot = {
    components: project.components,
    wires: project.wires,
    nets: project.nets,
    breadboard: project.breadboard,
  };

  const handleExportCsv = () => {
    downloadAcquiredCsv(
      session.buffer,
      session.channels,
      `devl-${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "capture"}.csv`,
    );
    appendLog("info", "EXPORT", `Exported ${session.buffer.items.length} transition(s) to CSV.`);
  };

  const handleCreateBus = () => {
    if (selectedBusMembers.length < 2) return;
    createBusGroup(busNameDraft.trim() || "BUS", selectedBusMembers, busFormatDraft);
    setSelectedBusMembers([]);
    setBusNameDraft(`BUS${session.busGroups.length + 1}`);
  };

  const toggleBusMember = (netId: string) => {
    setSelectedBusMembers((prev) =>
      prev.includes(netId) ? prev.filter((id) => id !== netId) : [...prev, netId],
    );
  };

  const scopeRange = useMemo(() => {
    if (scope.windowStartUs !== null && scope.windowEndUs !== null) {
      return { startUs: scope.windowStartUs, endUs: scope.windowEndUs };
    }
    return { startUs: 0, endUs: Math.max(10, scope.config.timebaseUs) };
  }, [scope.windowStartUs, scope.windowEndUs, scope.config.timebaseUs]);

  const scopeStatusVariant =
    scope.status === "complete" || scope.status === "triggered"
      ? "success"
      : scope.status === "waiting-post" || scope.status === "armed"
        ? "warning"
        : "neutral";

  return (
    <main
      aria-label="Digital instruments suite"
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0B0F14] text-[#E5E7EB]"
    >
      {/* Top Acquisition & Simulation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#263342] bg-[#111821] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-0.5 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-0.5"
            role="tablist"
            aria-label="Instrument selector"
          >
            {INSTRUMENT_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeInstrument === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveInstrument(tab.id)}
                  className={cn(
                    "flex h-6 items-center gap-1.5 rounded-[3px] px-2.5 text-[11px] font-medium transition-colors",
                    active
                      ? "bg-[#1B2532] text-[#E5E7EB]"
                      : "text-[#94A3B8] hover:text-[#E5E7EB]",
                  )}
                >
                  <Icon className="h-3.5 w-3.5 text-[#3B82F6]" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <Badge variant={simStatus === "error" ? "error" : autoEvaluate ? "success" : "neutral"}>
            SIM: {simStatus.toUpperCase()}
          </Badge>
          <span className="rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 py-0.5 font-mono text-[10px] text-[#94A3B8] tabular-nums">
            t = {formatVirtualTime(simTimeUs)}
          </span>
          <span className="hidden rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 py-0.5 font-mono text-[10px] uppercase text-[#94A3B8] md:inline">
            {project.mode}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Quick Sim Run / Step triggers */}
          <div className="flex items-center gap-0.5 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-0.5">
            <Button
              variant="ghost"
              size="icon-sm"
              active={autoEvaluate}
              onClick={() => runSimulation(snapshot)}
              title="Run simulation"
              aria-label="Run simulation from instruments"
            >
              <Play className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => stepSimulation(snapshot)}
              title="Step one deterministic event / cycle"
              aria-label="Step simulation from instruments"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </Button>
          </div>

          {/* Acquisition controls */}
          <div className="flex items-center gap-0.5 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-0.5">
            <Button
              variant="ghost"
              size="xs"
              active={session.active}
              onClick={() => (session.active ? stopAcquisition() : startAcquisition())}
              aria-label={session.active ? "Stop acquisition" : "Start acquisition"}
            >
              {session.active ? (
                <>
                  <Pause className="h-3 w-3" />
                  Acq On
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" />
                  Acq Paused
                </>
              )}
            </Button>
            <Button
              variant="ghost"
              size="xs"
              onClick={clearAcquisition}
              title="Clear captured transitions independently of circuit reset"
              aria-label="Clear acquisition buffer"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </Button>
          </div>

          <select
            value={String(session.buffer.capacity)}
            onChange={(e) => setBufferCapacity(Number(e.target.value))}
            aria-label="Acquisition buffer capacity"
            className="h-7 rounded-[4px] border border-[#263342] bg-[#0B0F14] px-1.5 font-mono text-[10px] text-[#E5E7EB]"
          >
            {CAPACITY_PRESETS.map((cap) => (
              <option key={cap} value={String(cap)}>
                Cap {cap}
              </option>
            ))}
          </select>

          <Badge variant={session.buffer.overflowed ? "warning" : "neutral"}>
            {session.buffer.items.length} / {session.buffer.capacity}
          </Badge>

          <Button
            variant="outline"
            size="xs"
            disabled={session.buffer.items.length === 0}
            onClick={handleExportCsv}
            aria-label="Export acquired CSV"
          >
            <Download className="h-3 w-3" />
            CSV
          </Button>
          <Button variant="ghost" size="xs" onClick={() => onNavigate("workbench")}>
            Workbench
          </Button>
        </div>
      </div>

      {/* Overflow Alert Banner */}
      {session.buffer.overflowed && (
        <div
          role="alert"
          className="flex items-center gap-2 border-b border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-1.5 font-mono text-[10px] text-[#FDE68A]"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
          <span>
            Acquisition buffer overflow: {session.buffer.droppedCount} oldest transition(s)
            evicted (capacity {session.buffer.capacity}). Increase capacity or clear history.
          </span>
        </div>
      )}

      {/* Body Layout */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Context Sidebar */}
        <aside className="flex w-[252px] shrink-0 flex-col border-r border-[#263342] bg-[#111821]">
          {activeInstrument !== "oscilloscope" ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#263342] px-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Channels ({session.channels.length})
                </span>
              </div>
              <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
                {session.channels.length === 0 ? (
                  <p className="p-2 text-[11px] text-[#64748B]">
                    Wire or breadboard a circuit to monitor nets here.
                  </p>
                ) : (
                  session.channels.map((ch) => (
                    <div
                      key={ch.netId}
                      className="flex items-center gap-1.5 rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 py-1"
                    >
                      <span
                        className="h-3 w-1 shrink-0 rounded-full"
                        style={{ backgroundColor: ch.color }}
                      />
                      <button
                        type="button"
                        onClick={() => toggleChannel(ch.netId)}
                        aria-label={`Toggle channel ${ch.label}`}
                        aria-pressed={ch.visible}
                        className="text-[#94A3B8] hover:text-[#E5E7EB]"
                      >
                        {ch.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      </button>
                      <input
                        type="text"
                        value={ch.label}
                        onChange={(e) => setChannelLabel(ch.netId, e.target.value)}
                        aria-label={`Rename channel ${ch.netId}`}
                        className="min-w-0 flex-1 bg-transparent font-mono text-[10px] text-[#E5E7EB] focus:outline-none"
                      />
                      {activeInstrument === "analyzer" && (
                        <input
                          type="checkbox"
                          checked={selectedBusMembers.includes(ch.netId)}
                          onChange={() => toggleBusMember(ch.netId)}
                          title="Include in multi-bit bus group (MSB -> LSB selection order)"
                          aria-label={`Select ${ch.label} for bus group`}
                          className="accent-[#A78BFA]"
                        />
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Bus Group Builder in Logic Analyzer */}
              {activeInstrument === "analyzer" && (
                <div className="shrink-0 space-y-2 border-t border-[#263342] p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Multi-Bit Bus Groups
                  </div>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={busNameDraft}
                      onChange={(e) => setBusNameDraft(e.target.value)}
                      placeholder="BUS0"
                      aria-label="Bus group name"
                      className="h-6 min-w-0 flex-1 rounded-[3px] border border-[#263342] bg-[#0B0F14] px-1.5 font-mono text-[10px] text-[#E5E7EB]"
                    />
                    <select
                      value={busFormatDraft}
                      onChange={(e) => setBusFormatDraft(e.target.value as BusDisplayFormat)}
                      aria-label="Bus display format"
                      className="h-6 rounded-[3px] border border-[#263342] bg-[#0B0F14] px-1 font-mono text-[10px] text-[#E5E7EB]"
                    >
                      <option value="hex">HEX</option>
                      <option value="bin">BIN</option>
                      <option value="dec">DEC</option>
                    </select>
                  </div>
                  <Button
                    variant="outline"
                    size="xs"
                    className="w-full"
                    disabled={selectedBusMembers.length < 2}
                    onClick={handleCreateBus}
                  >
                    <Plus className="h-3 w-3" />
                    Group Selected ({selectedBusMembers.length})
                  </Button>
                  {session.busGroups.map((group) => (
                    <div
                      key={group.id}
                      className="flex items-center justify-between gap-1 rounded-[3px] border border-[#A78BFA]/40 bg-[#0B0F14] px-2 py-1 font-mono text-[10px]"
                    >
                      <span className="truncate text-[#E5E7EB]">
                        {group.name} ({group.memberNetIds.length}b)
                      </span>
                      <div className="flex items-center gap-1">
                        <select
                          value={group.format}
                          onChange={(e) =>
                            updateBusGroupFormat(group.id, e.target.value as BusDisplayFormat)
                          }
                          aria-label={`Format for bus ${group.name}`}
                          className="h-5 rounded-[2px] border border-[#263342] bg-[#111821] px-1 text-[9px]"
                        >
                          <option value="hex">HEX</option>
                          <option value="bin">BIN</option>
                          <option value="dec">DEC</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => deleteBusGroup(group.id)}
                          aria-label={`Delete bus ${group.name}`}
                          className="text-[#64748B] hover:text-[#F87171]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <p className="text-[9px] text-[#64748B]">
                    Digital states only — protocol decoders (UART/SPI/I2C) are deferred.
                  </p>
                </div>
              )}
            </div>
          ) : (
            /* Digital Oscilloscope Trigger & Timebase Panel */
            <div className="flex min-h-0 flex-1 flex-col space-y-3 overflow-y-auto p-3 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Trigger Status
                </span>
                <Badge variant={scopeStatusVariant}>{scope.status.toUpperCase()}</Badge>
              </div>

              <div className="grid grid-cols-3 gap-1">
                <Button
                  variant={scope.config.mode === "run" ? "primary" : "outline"}
                  size="xs"
                  onClick={() => armScopeMode("run")}
                >
                  Run
                </Button>
                <Button
                  variant={scope.config.mode === "single" ? "primary" : "outline"}
                  size="xs"
                  onClick={() => armScopeMode("single")}
                >
                  Single
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={stopScopeCapture}
                >
                  <Square className="h-3 w-3" />
                  Stop
                </Button>
              </div>

              <Button variant="ghost" size="xs" className="w-full" onClick={clearScope}>
                Clear Capture
              </Button>

              <div className="space-y-1 border-t border-[#1E2937] pt-3">
                <label
                  htmlFor="scope-timebase"
                  className="block text-[10px] uppercase tracking-wider text-[#64748B]"
                >
                  Horizontal Timebase
                </label>
                <select
                  id="scope-timebase"
                  value={String(scope.config.timebaseUs)}
                  onChange={(e) => setScopeConfig({ timebaseUs: Number(e.target.value) })}
                  className="h-7 w-full rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 font-mono text-[10px] text-[#E5E7EB]"
                >
                  {SCOPE_TIMEBASE_PRESETS_US.map((tb) => (
                    <option key={tb} value={String(tb)}>
                      {formatVirtualTime(tb)} window
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="scope-trigger-src"
                  className="block text-[10px] uppercase tracking-wider text-[#64748B]"
                >
                  Trigger Source
                </label>
                <select
                  id="scope-trigger-src"
                  value={scope.config.triggerChannelNetId ?? ""}
                  onChange={(e) =>
                    setScopeConfig({ triggerChannelNetId: e.target.value || null })
                  }
                  className="h-7 w-full rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 font-mono text-[10px] text-[#E5E7EB]"
                >
                  <option value="">None</option>
                  {session.channels.map((ch) => (
                    <option key={ch.netId} value={ch.netId}>
                      {ch.label} ({ch.netId})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <span className="block text-[10px] uppercase tracking-wider text-[#64748B]">
                  Trigger Edge
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {(["rising", "falling"] as ScopeTriggerEdge[]).map((edge) => (
                    <Button
                      key={edge}
                      variant={scope.config.triggerEdge === edge ? "default" : "outline"}
                      size="xs"
                      active={scope.config.triggerEdge === edge}
                      onClick={() => setScopeConfig({ triggerEdge: edge })}
                    >
                      {edge === "rising" ? "↑ Rising" : "↓ Falling"}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="uppercase tracking-wider text-[#64748B]">Pre-Trigger Pos</span>
                  <span className="font-mono text-[#E5E7EB] tabular-nums">
                    {scope.config.triggerPositionPercent}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={scope.config.triggerPositionPercent}
                  onChange={(e) =>
                    setScopeConfig({ triggerPositionPercent: Number(e.target.value) })
                  }
                  aria-label="Trigger position percentage"
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[#263342] accent-[#3B82F6]"
                />
              </div>

              <div className="space-y-1 border-t border-[#1E2937] pt-3">
                <span className="block text-[10px] uppercase tracking-wider text-[#64748B]">
                  Scope Channels
                </span>
                {session.channels.map((ch) => {
                  const checked = scope.config.visibleNetIds.includes(ch.netId);
                  return (
                    <label
                      key={ch.netId}
                      className="flex cursor-pointer items-center gap-2 rounded-[3px] px-1.5 py-1 hover:bg-[#151D27]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? scope.config.visibleNetIds.filter((id) => id !== ch.netId)
                            : [...scope.config.visibleNetIds, ch.netId];
                          setScopeConfig({ visibleNetIds: next });
                        }}
                        className="accent-[#3B82F6]"
                      />
                      <span className="truncate font-mono text-[10px] text-[#E5E7EB]">
                        {ch.label}
                      </span>
                    </label>
                  );
                })}
              </div>

              <p className="rounded-[3px] border border-[#263342] bg-[#0B0F14] p-2 text-[9px] leading-relaxed text-[#64748B]">
                Digital logic levels only (0, 1, X, Z). Analog voltage, current, noise, and probe
                physics are not simulated.
              </p>
            </div>
          )}
        </aside>

        {/* Main Timing Display & Controls */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Shared Zoom / Pan / Cursor Toolbar */}
          {activeInstrument !== "oscilloscope" && (
            <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-[#263342] bg-[#0F151D] px-2.5 font-mono text-[10px]">
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setViewRange(zoomTimeRange(viewRange, 0.7))}
                  title="Zoom in (Ctrl+Wheel)"
                  aria-label="Zoom waveform in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setViewRange(zoomTimeRange(viewRange, 1.4))}
                  title="Zoom out (Ctrl+Wheel)"
                  aria-label="Zoom waveform out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setViewRange(panTimeRange(viewRange, -Math.round(spanUs * 0.25)))}
                  title="Pan left"
                  aria-label="Pan waveform left"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setViewRange(panTimeRange(viewRange, Math.round(spanUs * 0.25)))}
                  title="Pan right"
                  aria-label="Pan waveform right"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={fitViewRange}
                  title="Fit captured range"
                  aria-label="Fit waveform view"
                >
                  <Maximize2 className="h-3 w-3" />
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  active={autoFollow}
                  onClick={() => setAutoFollow(!autoFollow)}
                >
                  Follow
                </Button>
              </div>

              <div className="flex items-center gap-2.5 text-[#94A3B8] tabular-nums">
                <span>
                  {formatVirtualTime(viewRange.startUs)} – {formatVirtualTime(viewRange.endUs)}
                </span>
                {cursors.cursorAUs !== null && (
                  <span className="text-[#60A5FA]">A: {formatVirtualTime(cursors.cursorAUs)}</span>
                )}
                {cursors.cursorBUs !== null && (
                  <span className="text-[#FBBF24]">B: {formatVirtualTime(cursors.cursorBUs)}</span>
                )}
                {cursorDelta && (
                  <span className="text-[#E5E7EB]">
                    Δt: {formatVirtualTime(cursorDelta.absDeltaUs)}
                  </span>
                )}
                {(cursors.cursorAUs !== null || cursors.cursorBUs !== null) && (
                  <button
                    type="button"
                    onClick={clearCursors}
                    className="text-[#64748B] hover:text-[#E5E7EB]"
                  >
                    Clear Cursors
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Active Instrument Plot */}
          <div className="min-h-0 flex-1 overflow-hidden">
            {activeInstrument === "oscilloscope" ? (
              <div className="flex h-full flex-col">
                <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#263342] bg-[#0F151D] px-3 font-mono text-[10px] text-[#94A3B8]">
                  <span>
                    Window: {formatVirtualTime(scopeRange.startUs)} →{" "}
                    {formatVirtualTime(scopeRange.endUs)} ({formatVirtualTime(scope.config.timebaseUs)})
                  </span>
                  <span>
                    {scope.triggerTimeUs !== null
                      ? `Trigger @ ${formatVirtualTime(scope.triggerTimeUs)} (${scope.config.triggerEdge})`
                      : "Waiting for digital trigger edge…"}
                  </span>
                </div>
                <div className="min-h-0 flex-1">
                  <DigitalWaveformSvg
                    channels={scopeChannels}
                    transitions={scope.capturedTransitions}
                    initialValues={scope.initialValues}
                    range={scopeRange}
                    triggerTimeUs={scope.triggerTimeUs}
                    cursors={cursors}
                    onCursorA={setCursorA}
                    onCursorB={setCursorB}
                    emptyLabel="Arm the Digital Oscilloscope (Run or Single) and select a trigger source net to capture pre- and post-trigger digital logic transitions."
                  />
                </div>
              </div>
            ) : (
              <DigitalWaveformSvg
                channels={visibleChannels}
                busTracks={activeInstrument === "analyzer" ? busTracks : []}
                transitions={session.buffer.items}
                initialValues={session.buffer.initialValues}
                range={viewRange}
                cursors={cursors}
                onRangeChange={setViewRange}
                onCursorA={setCursorA}
                onCursorB={setCursorB}
                emptyLabel="No digital signal transitions captured yet. Run or Step your circuit in Schematic or Breadboard mode — click plot to set Cursor A, Shift+click (or right-click) for Cursor B."
              />
            )}
          </div>

          {/* Bottom Edge Observation Table (Logic Analyzer) */}
          {activeInstrument === "analyzer" && (
            <div className="flex h-44 shrink-0 flex-col border-t border-[#263342] bg-[#0F151D]">
              <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#1E2937] px-3">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Observed Edge Transitions ({analyzerEvents.length})
                </span>
                <div className="flex items-center gap-1">
                  {(["all", "rising", "falling"] as EdgeFilter[]).map((mode) => (
                    <Button
                      key={mode}
                      variant={edgeFilter === mode ? "default" : "ghost"}
                      size="xs"
                      active={edgeFilter === mode}
                      onClick={() => setEdgeFilter(mode)}
                      className="capitalize"
                    >
                      {mode}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {analyzerEvents.length === 0 ? (
                  <div className="p-3 font-mono text-[10px] text-[#64748B]">
                    No matching transitions captured for the selected channels and edge filter.
                  </div>
                ) : (
                  <table className="w-full border-collapse text-left font-mono text-[10px]">
                    <thead className="sticky top-0 bg-[#151D27] text-[#64748B]">
                      <tr>
                        <th className="px-3 py-1">Time (µs)</th>
                        <th className="px-3 py-1">Channel</th>
                        <th className="px-3 py-1">Net ID</th>
                        <th className="px-3 py-1 text-right">Transition</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2937]">
                      {[...analyzerEvents].reverse().slice(0, 100).map((evt) => (
                        <tr key={evt.seq} className="hover:bg-[#151D27]/60">
                          <td className="px-3 py-1 text-[#94A3B8] tabular-nums">{evt.timeUs}</td>
                          <td className="px-3 py-1 text-[#E5E7EB]">
                            {session.channels.find((c) => c.netId === evt.netId)?.label ?? evt.netName}
                          </td>
                          <td className="px-3 py-1 text-[#64748B]">{evt.netId}</td>
                          <td className="px-3 py-1 text-right text-[#CBD5E1]">
                            {String(evt.previousValue)} → {String(evt.nextValue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
