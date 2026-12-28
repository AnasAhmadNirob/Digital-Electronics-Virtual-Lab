import { useEffect, useState } from "react";
import {
  BookOpen,
  Plus,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import {
  buildBreadboardTopology,
  findAvailablePlacement,
  formatBreadboardEndpoint,
  formatHoleLabel,
  getOccupiedHoleMap,
  HALF_SIZE_CONTINUOUS_CONFIG,
  HALF_SIZE_SPLIT_CONFIG,
  makeTerminalHoleId,
  parsePinEndpointId,
  validateBreadboardPlacements,
  type BreadboardJumper,
} from "../../features/breadboard";
import {
  COMPONENT_CATEGORIES,
  getComponentDefinition,
} from "../../features/components/ComponentRegistry";
import { ComponentSymbol } from "../../features/components/ComponentSymbol";
import { getIcDefinition } from "../../features/ics";
import {
  computeBreadboardStripNets,
  formatPinRef,
} from "../../features/workspace/netModel";
import { loadStarterAndGate, loadStarterFlipFlop } from "../../features/workspace/starterLabs";
import { evaluateSevenSegment, SEVEN_SEG_NAMES } from "../../features/workspace/sevenSegment";
import { IcInspectorPanel } from "./IcInspectorPanel";
import { VALID_GRID_SIZES } from "../../services/projectJson";
import { useCircuitStore } from "../../store/circuitStore";
import { useSimulationStore } from "../../store/simulationStore";
import { MAX_ZOOM, MIN_ZOOM, useUiStore } from "../../store/uiStore";
import type {
  CircuitComponent,
  ComponentDefinition,
  LogicValue,
  PinDirection,
  Rotation,
  Wire,
} from "../../types";
import { Badge } from "../common/Badge";
import { Button } from "../common/Button";
import { cn } from "../../utils/cn";

const PIN_DIR_META: Record<PinDirection, { label: string; dotClass: string }> = {
  input: { label: "IN", dotClass: "bg-[#3B82F6]" },
  output: { label: "OUT", dotClass: "bg-[#22C55E]" },
  bidirectional: { label: "I/O", dotClass: "bg-[#F59E0B]" },
  power: { label: "PWR", dotClass: "bg-[#EF4444]" },
  ground: { label: "GND", dotClass: "bg-[#64748B]" },
  passive: { label: "PAS", dotClass: "bg-[#94A3B8]" },
};

const WIRE_COLORS = [
  { label: "Slate", value: "#7C8EA8" },
  { label: "Sky", value: "#38BDF8" },
  { label: "Blue", value: "#3B82F6" },
  { label: "Emerald", value: "#10B981" },
  { label: "Amber", value: "#F59E0B" },
  { label: "Orange", value: "#FB923C" },
  { label: "Rose", value: "#F43F5E" },
  { label: "Violet", value: "#A78BFA" },
] as const;

const LOGIC_LEGEND = [
  { value: "1", label: "Logic HIGH", color: "#22C55E" },
  { value: "0", label: "Logic LOW", color: "#64748B" },
  { value: "X", label: "Unknown", color: "#F59E0B" },
  { value: "Z", label: "High-Z", color: "#3B82F6" },
] as const;

const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];

function DipPinoutPreview({ definition }: { definition: ComponentDefinition }) {
  const total = definition.pinDefinitions.length;
  if (total !== 14 && total !== 16) return null;

  const half = total / 2;
  const leftPins = definition.pinDefinitions.slice(0, half);
  const rightPins = definition.pinDefinitions.slice(half).reverse();

  return (
    <div className="rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2.5">
      <div className="mb-2 flex items-center justify-between font-mono text-[10px] text-[#64748B]">
        <span>{definition.packageType} TOP VIEW</span>
        <span>NOTCH ↑</span>
      </div>
      <div className="relative mx-auto flex max-w-[216px] items-stretch justify-between">
        <div className="flex w-[70px] flex-col justify-between gap-1 py-1">
          {leftPins.map((pin) => (
            <div key={pin.number} className="flex items-center justify-end gap-1 font-mono text-[9px]">
              <span
                className={cn(
                  "truncate text-[#CBD5E1]",
                  pin.activeLow && "overline decoration-[#94A3B8]",
                )}
              >
                {pin.name}
              </span>
              <span className="w-3 text-right text-[#64748B] tabular-nums">{pin.number}</span>
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", PIN_DIR_META[pin.direction].dotClass)} />
            </div>
          ))}
        </div>

        <div className="relative flex w-14 flex-col items-center justify-center rounded-[2px] border border-[#35475C] bg-[#151D27] px-1">
          <div className="absolute -top-px h-1.5 w-4 rounded-b-full border border-t-0 border-[#35475C] bg-[#0B0F14]" />
          <span className="absolute top-1.5 left-1.5 h-1 w-1 rounded-full bg-[#3B82F6]" />
          <span className="font-mono text-[10px] font-semibold tracking-wide text-[#E5E7EB]">
            {definition.model}
          </span>
        </div>

        <div className="flex w-[70px] flex-col justify-between gap-1 py-1">
          {rightPins.map((pin) => (
            <div key={pin.number} className="flex items-center justify-start gap-1 font-mono text-[9px]">
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", PIN_DIR_META[pin.direction].dotClass)} />
              <span className="w-3 text-left text-[#64748B] tabular-nums">{pin.number}</span>
              <span
                className={cn(
                  "truncate text-[#CBD5E1]",
                  pin.activeLow && "overline decoration-[#94A3B8]",
                )}
              >
                {pin.name}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ComponentDefinitionView({ definition }: { definition: ComponentDefinition }) {
  const selectCatalogType = useUiStore((s) => s.selectCatalogType);
  const selectComponents = useUiStore((s) => s.selectComponents);
  const project = useCircuitStore((s) => s.project);
  const addComponent = useCircuitStore((s) => s.addComponent);
  const setEditorMode = useCircuitStore((s) => s.setEditorMode);
  const appendLog = useSimulationStore((s) => s.appendLog);

  const category = COMPONENT_CATEGORIES.find((c) => c.id === definition.category);

  const handlePlace = () => {
    if (project.mode !== "schematic") {
      setEditorMode("schematic");
      appendLog("info", "WORKSPACE", "Switched to Schematic mode to place component.");
    }
    const offset = (project.components.length % 6) * 20;
    const placed = addComponent(definition.type, { x: offset, y: offset });
    if (!placed) return;
    selectComponents([placed.id], false);
    appendLog("info", "PLACE", `Placed ${placed.name} (${definition.type}).`);
  };

  return (
    <div className="space-y-3 p-3">
      <div className="rounded-[4px] border border-[#263342] bg-[#0B0F14] p-3">
        <div className="mb-2 flex items-center justify-between">
          <Badge variant="accent">{definition.plannedMilestone}</Badge>
          <span className="font-mono text-[10px] text-[#64748B]">{definition.packageType}</span>
        </div>
        <div className="flex h-20 items-center justify-center text-[#E5E7EB]">
          <ComponentSymbol
            symbolKey={definition.symbolKey}
            model={definition.model}
            className="h-14 w-24"
          />
        </div>
        <div className="mt-2 border-t border-[#1E2937] pt-2">
          <div className="text-xs font-semibold text-[#E5E7EB]">{definition.name}</div>
          <div className="mt-0.5 text-[11px] text-[#94A3B8]">{category?.label}</div>
        </div>
      </div>

      <Button variant="primary" size="xs" className="w-full" onClick={handlePlace}>
        <Plus className="h-3 w-3" />
        Place on Workspace
      </Button>

      <section className="space-y-1.5">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          Specification
        </h3>
        <p className="text-[11px] leading-relaxed text-[#94A3B8]">{definition.description}</p>
        <div className="grid grid-cols-2 gap-1.5 pt-1 font-mono text-[10px]">
          <div className="rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 py-1.5">
            <div className="text-[#64748B]">Model</div>
            <div className="mt-0.5 text-[#E5E7EB]">{definition.model}</div>
          </div>
          <div className="rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 py-1.5">
            <div className="text-[#64748B]">Pins</div>
            <div className="mt-0.5 text-[#E5E7EB] tabular-nums">
              {definition.pinDefinitions.length}
            </div>
          </div>
          {definition.internalUnits && (
            <div className="col-span-2 rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 py-1.5">
              <div className="text-[#64748B]">Internal Units</div>
              <div className="mt-0.5 text-[#E5E7EB]">
                {definition.internalUnits} independent internal stages
              </div>
            </div>
          )}
        </div>
        {(() => {
          const icDef = getIcDefinition(definition.type);
          if (icDef) {
            return (
              <div className="space-y-1 rounded-[3px] border border-[#3B82F6]/30 bg-[#3B82F6]/8 px-2 py-1.5 text-[10px] text-[#93C5FD]">
                <div className="font-mono font-semibold text-[#E5E7EB]">
                  {icDef.datasheet.manufacturer} · {icDef.datasheet.partVariant}
                </div>
                <div>{icDef.datasheet.sourceLabel}</div>
                <div className="text-[#CBD5E1]">{icDef.datasheet.truthTableSummary}</div>
                {icDef.datasheet.notes && (
                  <div className="text-[#FDE68A]">{icDef.datasheet.notes}</div>
                )}
              </div>
            );
          }
          return definition.datasheetNote ? (
            <div className="rounded-[3px] border border-[#3B82F6]/30 bg-[#3B82F6]/8 px-2 py-1.5 text-[10px] text-[#93C5FD]">
              {definition.datasheetNote}
            </div>
          ) : null;
        })()}
      </section>

      <DipPinoutPreview definition={definition} />

      <section className="space-y-1.5">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          Pin Configuration
        </h3>
        <div className="overflow-hidden rounded-[4px] border border-[#263342]">
          <table className="w-full border-collapse text-left font-mono text-[10px]">
            <thead className="bg-[#151D27] text-[#64748B]">
              <tr>
                <th className="w-7 border-b border-[#263342] px-1.5 py-1">#</th>
                <th className="border-b border-[#263342] px-1.5 py-1">Pin</th>
                <th className="w-11 border-b border-[#263342] px-1.5 py-1">Dir</th>
                <th className="border-b border-[#263342] px-1.5 py-1">Unit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2937] bg-[#0B0F14]">
              {definition.pinDefinitions.map((pin) => (
                <tr key={pin.number} title={pin.description}>
                  <td className="px-1.5 py-1 text-[#64748B] tabular-nums">{pin.number}</td>
                  <td className={cn("px-1.5 py-1 text-[#E5E7EB]", pin.activeLow && "overline")}>
                    {pin.name}
                  </td>
                  <td className="px-1.5 py-1">
                    <span className="inline-flex items-center gap-1 text-[#94A3B8]">
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          PIN_DIR_META[pin.direction].dotClass,
                        )}
                      />
                      {PIN_DIR_META[pin.direction].label}
                    </span>
                  </td>
                  <td className="truncate px-1.5 py-1 text-[#64748B]">{pin.unit ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Button
        variant="outline"
        size="xs"
        className="w-full"
        onClick={() => selectCatalogType(null)}
      >
        <X className="h-3 w-3" />
        Back to Workspace Properties
      </Button>
    </div>
  );
}

function SelectedComponentView({ component }: { component: CircuitComponent }) {
  const project = useCircuitStore((s) => s.project);
  const updateComponentName = useCircuitStore((s) => s.updateComponentName);
  const updateComponentProperty = useCircuitStore((s) => s.updateComponentProperty);
  const setComponentRotation = useCircuitStore((s) => s.setComponentRotation);
  const rotateComponents = useCircuitStore((s) => s.rotateComponents);
  const deleteElements = useCircuitStore((s) => s.deleteElements);
  const placeComponentOnBreadboard = useCircuitStore((s) => s.placeComponentOnBreadboard);
  const rotateBreadboardPlacement = useCircuitStore((s) => s.rotateBreadboardPlacement);
  const removeComponentFromBreadboard = useCircuitStore((s) => s.removeComponentFromBreadboard);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const selectWires = useUiStore((s) => s.selectWires);
  const appendLog = useSimulationStore((s) => s.appendLog);
  const simResult = useSimulationStore((s) => s.result);
  const simRuntime = useSimulationStore((s) => s.runtime);
  const externalInputs = useSimulationStore((s) => s.externalInputs);
  const setInputValue = useSimulationStore((s) => s.setInputValue);
  const pulseManualClock = useSimulationStore((s) => s.pulseManualClock);
  const toggleClockEnabled = useSimulationStore((s) => s.toggleClockEnabled);

  const [nameDraft, setNameDraft] = useState(component.name);
  useEffect(() => {
    setNameDraft(component.name);
  }, [component.id, component.name]);

  const definition = getComponentDefinition(component.type);
  const isSwitch = component.type === "input-toggle" || component.type === "input-push";
  const isClock = component.type === "input-clock";
  const isManualPulse = component.type === "input-manual-clock";
  const clkState = isClock ? simRuntime.clocks[component.id] : undefined;
  const ffState = simRuntime.flipFlops[component.id];
  const regState = simRuntime.registers[component.id];
  const ctrState = simRuntime.counters[component.id];
  const ledEval = simResult?.ledStates[component.id];
  const probeVal = simResult?.probeValues[component.id];
  const switchVal: LogicValue =
    externalInputs[component.id] ??
    (component.properties.state === 1 || component.properties.state === true ? 1 : 0);
  const snapshot = {
    components: project.components,
    wires: project.wires,
    nets: project.nets,
    breadboard: project.breadboard,
  };
  const bbPlacement = project.breadboard.placements[component.id];
  const bbTopology =
    project.mode === "breadboard" || bbPlacement
      ? buildBreadboardTopology(project.breadboard.config)
      : null;

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== component.name) {
      updateComponentName(component.id, trimmed);
    } else {
      setNameDraft(component.name);
    }
  };

  const handleDelete = () => {
    const { removedWires } = deleteElements([component.id], []);
    clearSelection();
    appendLog(
      "info",
      "EDIT",
      `Deleted ${component.name}${removedWires > 0 ? ` and ${removedWires} connected wire(s)` : ""}.`,
    );
  };

  return (
    <div className="space-y-3.5 p-3">
      {/* Instance Header */}
      <div className="rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] text-[#64748B]">{component.id}</span>
          <Badge variant="accent">{definition?.model ?? component.type}</Badge>
        </div>
        <div>
          <label
            htmlFor="instance-designator"
            className="mb-1 block text-[10px] uppercase tracking-wider text-[#64748B]"
          >
            Designator
          </label>
          <input
            id="instance-designator"
            type="text"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitName();
              if (e.key === "Escape") setNameDraft(component.name);
            }}
            className="h-7 w-full rounded-[3px] border border-[#263342] bg-[#111821] px-2 font-mono text-xs text-[#E5E7EB] focus:border-[#3B82F6] focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px] tabular-nums">
          <div className="rounded-[3px] border border-[#1E2937] bg-[#111821] px-2 py-1">
            <span className="text-[#64748B]">X </span>
            <span className="text-[#E5E7EB]">{component.position.x}</span>
          </div>
          <div className="rounded-[3px] border border-[#1E2937] bg-[#111821] px-2 py-1">
            <span className="text-[#64748B]">Y </span>
            <span className="text-[#E5E7EB]">{component.position.y}</span>
          </div>
        </div>
      </div>

      {/* Clock Generator Runtime Control */}
      {isClock && (
        <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Clock Generator
            </h3>
            <Badge variant={clkState?.enabled ? "success" : "neutral"}>
              {clkState ? (clkState.enabled ? `CLK = ${clkState.currentLevel}` : "Stopped") : "Idle"}
            </Badge>
          </div>
          {clkState && (
            <div className="rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2 font-mono text-[10px] space-y-1">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Half High / Low</span>
                <span className="text-[#E5E7EB]">
                  {clkState.halfHighUs} / {clkState.halfLowUs} µs
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Next Edge</span>
                <span className="text-[#60A5FA]">
                  {clkState.nextEdgeTimeUs !== null ? `${clkState.nextEdgeTimeUs} µs` : "—"}
                </span>
              </div>
            </div>
          )}
          <Button
            variant="outline"
            size="xs"
            className="w-full"
            onClick={() => toggleClockEnabled(component.id, snapshot)}
          >
            {clkState?.enabled ? "Stop Clock" : "Start Clock"}
          </Button>
        </section>
      )}

      {/* Manual Clock Pulse Runtime Control */}
      {isManualPulse && (
        <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Manual Clock Pulse
            </h3>
            <Badge variant="accent">
              CLK = {simRuntime.manualPulseLevels[component.id] ?? 0}
            </Badge>
          </div>
          <Button
            variant="primary"
            size="xs"
            className="w-full"
            onClick={() => pulseManualClock(component.id, snapshot)}
          >
            Pulse CLK (0 → 1 → 0)
          </Button>
        </section>
      )}

      {/* Sequential State Readouts */}
      {(ffState || regState || ctrState) && (
        <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Sequential Runtime State
          </h3>
          {ffState && (
            <div className="space-y-1 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2 font-mono text-[10px]">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Q / Q&apos;</span>
                <span className="text-[#E5E7EB]">
                  {ffState.q} / {ffState.qBar}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Prev CLK</span>
                <span className="text-[#94A3B8]">{ffState.prevClk}</span>
              </div>
            </div>
          )}
          {regState && (
            <div className="flex justify-between rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2 font-mono text-[10px]">
              <span className="text-[#64748B]">Stored Bits</span>
              <span className="text-[#E5E7EB]">{[...regState.bits].reverse().join("")}</span>
            </div>
          )}
          {ctrState && (
            <div className="space-y-1 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2 font-mono text-[10px]">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Count</span>
                <span className="text-[#4ADE80]">
                  {ctrState.value !== null ? ctrState.value : "X"} (
                  {[...ctrState.bits].reverse().join("")})
                </span>
              </div>
              {(ctrState.overflow || ctrState.underflow) && (
                <div className="text-[#FBBF24]">
                  {ctrState.overflow ? "Overflow wrap occurred" : "Underflow wrap occurred"}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Runtime Switch / Push Button Control */}
      {isSwitch && (
        <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Runtime Input State
            </h3>
            <Badge variant={switchVal === 1 ? "success" : switchVal === "X" ? "warning" : switchVal === "Z" ? "accent" : "neutral"}>
              {String(switchVal)}
            </Badge>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {([0, 1, "X", "Z"] as const).map((val) => (
              <button
                key={String(val)}
                type="button"
                onClick={() => setInputValue(component.id, val, snapshot)}
                className={cn(
                  "h-7 rounded-[3px] border font-mono text-[11px] font-semibold transition-colors",
                  switchVal === val
                    ? val === 1
                      ? "border-[#22C55E] bg-[#22C55E]/15 text-[#4ADE80]"
                      : val === "X"
                        ? "border-[#F59E0B] bg-[#F59E0B]/15 text-[#FBBF24]"
                        : val === "Z"
                          ? "border-[#3B82F6] bg-[#3B82F6]/15 text-[#60A5FA]"
                          : "border-[#94A3B8] bg-[#1B2532] text-[#E5E7EB]"
                    : "border-[#263342] bg-[#0B0F14] text-[#94A3B8] hover:text-[#E5E7EB]",
                )}
              >
                {val === 1 ? "1" : val === 0 ? "0" : val}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-[#64748B]">
            Runtime-only state — does not alter saved circuit JSON.
          </p>
        </section>
      )}

      {/* Runtime Output Readout (LED / Probe) */}
      {(ledEval || probeVal !== undefined) && (
        <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Evaluated Output
          </h3>
          {ledEval && (
            <div className="space-y-1 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2 font-mono text-[10px]">
              <div className="flex items-center justify-between">
                <span className="text-[#64748B]">LED Status</span>
                <Badge
                  variant={
                    ledEval.status === "on"
                      ? "success"
                      : ledEval.status === "unknown"
                        ? "warning"
                        : ledEval.status === "high-z"
                          ? "accent"
                          : "neutral"
                  }
                >
                  {ledEval.status}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#64748B]">Anode (A)</span>
                <span className="text-[#E5E7EB]">{ledEval.anodeValue}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#64748B]">Cathode (K)</span>
                <span className="text-[#E5E7EB]">
                  {ledEval.cathodeValue === null ? "Open" : ledEval.cathodeValue}
                </span>
              </div>
            </div>
          )}
          {probeVal !== undefined && (
            <div className="flex items-center justify-between rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2 font-mono text-[10px]">
              <span className="text-[#64748B]">Probe Reading</span>
              <Badge
                variant={
                  probeVal === 1
                    ? "success"
                    : probeVal === "X"
                      ? "warning"
                      : probeVal === "Z"
                        ? "accent"
                        : "neutral"
                }
              >
                {String(probeVal)}
              </Badge>
            </div>
          )}
        </section>
      )}

      {/* Dedicated Seven-Segment Display Controls & Live Readout */}
      {component.type === "output-7seg" && (() => {
        const eval7 = evaluateSevenSegment(component, simResult?.pinValues);
        const ledSwatches = [
          { label: "Red", value: "#F43F5E" },
          { label: "Green", value: "#10B981" },
          { label: "Amber", value: "#F59E0B" },
          { label: "Cyan", value: "#38BDF8" },
        ];
        return (
          <section className="space-y-2 border-t border-[#1E2937] pt-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                Seven-Segment Display
              </h3>
              <Badge variant={eval7.litCount > 0 ? "success" : "neutral"}>
                {eval7.decodedChar !== null ? `Digit: ${eval7.decodedChar}` : `${eval7.litCount}/8 lit`}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(["cathode", "anode"] as const).map((mode) => (
                <Button
                  key={mode}
                  variant={eval7.common === mode ? "default" : "outline"}
                  size="xs"
                  active={eval7.common === mode}
                  onClick={() => updateComponentProperty(component.id, "common", mode)}
                >
                  {mode === "cathode" ? "Common Cathode" : "Common Anode"}
                </Button>
              ))}
            </div>
            <div className="text-[10px] text-[#94A3B8]">
              {eval7.common === "cathode"
                ? "Active HIGH — drive a–g or dp to 1 to illuminate."
                : "Active LOW — drive a–g or dp to 0 to illuminate."}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-[#64748B]">LED Color:</span>
              {ledSwatches.map((swatch) => (
                <button
                  key={swatch.value}
                  type="button"
                  title={swatch.label}
                  aria-label={`Set 7-segment color to ${swatch.label}`}
                  onClick={() => updateComponentProperty(component.id, "color", swatch.value)}
                  className={cn(
                    "h-4 w-4 rounded-full border",
                    eval7.color === swatch.value
                      ? "border-[#E5E7EB] ring-1 ring-[#38BDF8]"
                      : "border-[#263342]",
                  )}
                  style={{ backgroundColor: swatch.value }}
                />
              ))}
            </div>
            <div className="grid grid-cols-4 gap-1 font-mono text-[10px]">
              {SEVEN_SEG_NAMES.map((segName) => {
                const seg = eval7.segments[segName];
                return (
                  <div
                    key={segName}
                    className={cn(
                      "flex items-center justify-between rounded-[3px] border px-1.5 py-0.5",
                      seg.lit
                        ? "border-[#10B981]/50 bg-[#10B981]/15 text-[#E5E7EB]"
                        : seg.isUnknown
                          ? "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#FBBF24]"
                          : "border-[#263342] bg-[#0B0F14] text-[#94A3B8]",
                    )}
                  >
                    <span className="uppercase">{segName}</span>
                    <span className="font-bold">{String(seg.value)}</span>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* Rotation Controls */}
      <section className="space-y-1.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Orientation
          </h3>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => rotateComponents([component.id], "cw")}
            aria-label="Rotate component 90 degrees"
          >
            <RotateCw className="h-3 w-3" />
            +90°
          </Button>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {ROTATIONS.map((deg) => (
            <button
              key={deg}
              type="button"
              onClick={() => setComponentRotation(component.id, deg)}
              className={cn(
                "h-6 rounded-[3px] border font-mono text-[10px] tabular-nums transition-colors",
                component.rotation === deg
                  ? "border-[#3B82F6] bg-[#3B82F6]/15 text-[#60A5FA]"
                  : "border-[#263342] bg-[#0B0F14] text-[#94A3B8] hover:text-[#E5E7EB]",
              )}
            >
              {deg}°
            </button>
          ))}
        </div>
      </section>

      {/* Instance Properties */}
      {Object.keys(component.properties).length > 0 && (
        <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Parameters
          </h3>
          <div className="space-y-1.5">
            {Object.entries(component.properties).map(([key, value]) => (
              <div key={key} className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[10px] text-[#94A3B8]">{key}</span>
                {typeof value === "boolean" ? (
                  <button
                    type="button"
                    onClick={() => updateComponentProperty(component.id, key, !value)}
                    className="rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 py-0.5 font-mono text-[10px] text-[#E5E7EB]"
                  >
                    {String(value)}
                  </button>
                ) : (
                  <input
                    type={typeof value === "number" ? "number" : "text"}
                    value={value}
                    onChange={(e) => {
                      const next =
                        typeof value === "number" ? Number(e.target.value) : e.target.value;
                      if (typeof value === "number" && !Number.isFinite(next)) return;
                      updateComponentProperty(component.id, key, next);
                    }}
                    className="h-6 w-24 rounded-[3px] border border-[#263342] bg-[#0B0F14] px-1.5 text-right font-mono text-[10px] text-[#E5E7EB] focus:border-[#3B82F6] focus:outline-none"
                  />
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Connected Pin Table */}
      <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          Pins &amp; Nets
        </h3>
        <div className="overflow-hidden rounded-[4px] border border-[#263342]">
          <table className="w-full border-collapse text-left font-mono text-[10px]">
            <thead className="bg-[#151D27] text-[#64748B]">
              <tr>
                <th className="w-6 border-b border-[#263342] px-1.5 py-1">#</th>
                <th className="border-b border-[#263342] px-1.5 py-1">Pin</th>
                <th className="border-b border-[#263342] px-1.5 py-1">Net</th>
                <th className="w-10 border-b border-[#263342] px-1.5 py-1 text-right">Val</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2937] bg-[#0B0F14]">
              {component.pins.map((pin) => {
                const net = pin.netId
                  ? project.nets.find((n) => n.id === pin.netId)
                  : undefined;
                const evaluated = simResult?.pinValues[`${component.id}:${pin.id}`];
                return (
                  <tr key={pin.id}>
                    <td className="px-1.5 py-1 text-[#64748B] tabular-nums">{pin.number}</td>
                    <td className={cn("px-1.5 py-1 text-[#E5E7EB]", pin.activeLow && "overline")}>
                      <span className="inline-flex items-center gap-1">
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            PIN_DIR_META[pin.direction].dotClass,
                          )}
                        />
                        {pin.name}
                      </span>
                    </td>
                    <td className="px-1.5 py-1">
                      {net ? (
                        <button
                          type="button"
                          onClick={() => {
                            const netWires = project.wires
                              .filter((w) => w.netId === net.id)
                              .map((w) => w.id);
                            if (netWires.length > 0) selectWires(netWires, false);
                          }}
                          className="rounded-[2px] border border-[#3B82F6]/35 bg-[#3B82F6]/12 px-1 py-px text-[9px] text-[#60A5FA] hover:bg-[#3B82F6]/20"
                        >
                          {net.name}
                        </button>
                      ) : (
                        <span className="text-[#475569]">—</span>
                      )}
                    </td>
                    <td
                      className={cn(
                        "px-1.5 py-1 text-right font-semibold",
                        evaluated === 1
                          ? "text-[#4ADE80]"
                          : evaluated === "X"
                            ? "text-[#FBBF24]"
                            : evaluated === "Z"
                              ? "text-[#60A5FA]"
                              : evaluated === 0
                                ? "text-[#94A3B8]"
                                : "text-[#475569]",
                      )}
                    >
                      {evaluated !== undefined ? String(evaluated) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!simResult && (
          <p className="text-[10px] text-[#64748B]">
            Click Run or Step in the simulation toolbar to evaluate pin logic states.
          </p>
        )}
      </section>

      {/* Breadboard Physical Placement */}
      {(project.mode === "breadboard" || bbPlacement) && bbTopology && (
        <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Breadboard Placement
            </h3>
            <Badge variant={bbPlacement ? "success" : "warning"}>
              {bbPlacement ? `${bbPlacement.orientation}°` : "Unplaced"}
            </Badge>
          </div>
          {bbPlacement ? (
            <div className="space-y-1.5">
              <div className="rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2 font-mono text-[10px] space-y-1">
                {component.pins.map((pin) => {
                  const holeId = bbPlacement.pinHoles[pin.id];
                  const hole = holeId ? bbTopology.holeById.get(holeId) : undefined;
                  return (
                    <div key={pin.id} className="flex items-center justify-between">
                      <span className="text-[#94A3B8]">{pin.name}</span>
                      <span className="text-[#E5E7EB]">
                        {hole ? formatHoleLabel(hole) : holeId ?? "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-1">
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    const res = rotateBreadboardPlacement(component.id);
                    if (!res.ok) {
                      appendLog("warn", "BREADBOARD", res.error ?? "Cannot flip component.");
                    } else {
                      appendLog("info", "BREADBOARD", `Flipped ${component.name} orientation.`);
                    }
                  }}
                >
                  <RotateCw className="h-3 w-3" />
                  Flip 180°
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    if (removeComponentFromBreadboard(component.id)) {
                      appendLog("info", "BREADBOARD", `Removed ${component.name} from board.`);
                    }
                  }}
                >
                  Unplace
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="primary"
              size="xs"
              className="w-full"
              onClick={() => {
                const slot = findAvailablePlacement(
                  bbTopology,
                  component,
                  project.breadboard.placements,
                );
                if (!slot) {
                  appendLog("warn", "BREADBOARD", `No free space for ${component.name}.`);
                  return;
                }
                const anchorId = makeTerminalHoleId(slot.anchorCol, slot.anchorRow ?? "f");
                const res = placeComponentOnBreadboard(component.id, anchorId, 0);
                if (!res.ok) {
                  appendLog("warn", "BREADBOARD", res.error ?? "Could not place component.");
                } else {
                  appendLog("info", "BREADBOARD", `Placed ${component.name} at ${anchorId}.`);
                }
              }}
            >
              <Plus className="h-3 w-3" />
              Place on Breadboard
            </Button>
          )}
        </section>
      )}

      <Button variant="danger" size="xs" className="w-full" onClick={handleDelete}>
        <Trash2 className="h-3 w-3" />
        Delete Component
      </Button>
    </div>
  );
}

function MultiSelectionView({ components }: { components: CircuitComponent[] }) {
  const rotateComponents = useCircuitStore((s) => s.rotateComponents);
  const deleteElements = useCircuitStore((s) => s.deleteElements);
  const selectComponents = useUiStore((s) => s.selectComponents);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const appendLog = useSimulationStore((s) => s.appendLog);

  const ids = components.map((c) => c.id);

  return (
    <div className="space-y-3 p-3">
      <div className="rounded-[4px] border border-[#263342] bg-[#0B0F14] p-3">
        <div className="text-xs font-semibold text-[#E5E7EB]">
          {components.length} components selected
        </div>
        <p className="mt-1 text-[11px] text-[#94A3B8]">
          Drag any selected component to move the group together, or rotate/delete in bulk.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <Button
          variant="outline"
          size="xs"
          onClick={() => {
            rotateComponents(ids, "cw");
            appendLog("info", "EDIT", `Rotated ${ids.length} component(s) 90° CW.`);
          }}
        >
          <RotateCw className="h-3 w-3" />
          Rotate 90°
        </Button>
        <Button
          variant="danger"
          size="xs"
          onClick={() => {
            const { removedComponents, removedWires } = deleteElements(ids, []);
            clearSelection();
            appendLog(
              "info",
              "EDIT",
              `Deleted ${removedComponents} component(s) and ${removedWires} wire(s).`,
            );
          }}
        >
          <Trash2 className="h-3 w-3" />
          Delete All
        </Button>
      </div>

      <section className="space-y-1 border-t border-[#1E2937] pt-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          Selected Items
        </h3>
        <div className="space-y-1">
          {components.map((comp) => (
            <button
              key={comp.id}
              type="button"
              onClick={() => selectComponents([comp.id], false)}
              className="flex w-full items-center justify-between rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 py-1.5 text-left font-mono text-[10px] hover:border-[#35475C]"
            >
              <span className="text-[#E5E7EB]">{comp.name}</span>
              <span className="text-[#64748B]">
                ({comp.position.x}, {comp.position.y})
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function SelectedWireView({ wire }: { wire: Wire }) {
  const project = useCircuitStore((s) => s.project);
  const updateWire = useCircuitStore((s) => s.updateWire);
  const renameNet = useCircuitStore((s) => s.renameNet);
  const deleteWire = useCircuitStore((s) => s.deleteWire);
  const deleteNet = useCircuitStore((s) => s.deleteNet);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const appendLog = useSimulationStore((s) => s.appendLog);
  const simResult = useSimulationStore((s) => s.result);

  const net = wire.netId ? project.nets.find((n) => n.id === wire.netId) : undefined;
  const netVal = net ? simResult?.netValues[net.id] : undefined;
  const isConflicted = net ? (simResult?.conflictedNetIds.includes(net.id) ?? false) : false;
  const [labelDraft, setLabelDraft] = useState(wire.label ?? "");
  const [netNameDraft, setNetNameDraft] = useState(net?.name ?? "");

  useEffect(() => {
    setLabelDraft(wire.label ?? "");
    setNetNameDraft(net?.name ?? "");
  }, [wire.id, wire.label, net?.id, net?.name]);

  const srcText = formatPinRef(project.components, wire.source);
  const dstText = formatPinRef(project.components, wire.target);

  return (
    <div className="space-y-3.5 p-3">
      <div className="space-y-2 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2.5">
        <div className="flex items-center justify-between font-mono text-[10px]">
          <span className="text-[#64748B]">{wire.id}</span>
          {net && <Badge variant="accent">{net.name}</Badge>}
        </div>
        <div className="font-mono text-[11px] text-[#E5E7EB]">
          {srcText} <span className="text-[#64748B]">↔</span> {dstText}
        </div>
        <div>
          <label
            htmlFor="wire-label-input"
            className="mb-1 block text-[10px] uppercase tracking-wider text-[#64748B]"
          >
            Wire Label
          </label>
          <input
            id="wire-label-input"
            type="text"
            value={labelDraft}
            placeholder="Optional label"
            onChange={(e) => setLabelDraft(e.target.value)}
            onBlur={() => updateWire(wire.id, { label: labelDraft })}
            onKeyDown={(e) => {
              if (e.key === "Enter") updateWire(wire.id, { label: labelDraft });
            }}
            className="h-7 w-full rounded-[3px] border border-[#263342] bg-[#111821] px-2 font-mono text-xs text-[#E5E7EB] focus:border-[#3B82F6] focus:outline-none"
          />
        </div>
        <div>
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-[#64748B]">
            Wire Color
          </span>
          <div className="flex items-center gap-1.5">
            {WIRE_COLORS.map((swatch) => {
              const active = (wire.color ?? "#64748B") === swatch.value;
              return (
                <button
                  key={swatch.value}
                  type="button"
                  title={swatch.label}
                  aria-label={`Set wire color to ${swatch.label}`}
                  onClick={() => updateWire(wire.id, { color: swatch.value })}
                  className={cn(
                    "h-5 w-5 rounded-[3px] border",
                    active ? "border-[#E5E7EB] ring-1 ring-[#3B82F6]" : "border-[#263342]",
                  )}
                  style={{ backgroundColor: swatch.value }}
                />
              );
            })}
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-[#1E2937] pt-2 text-[10px]">
          <span className="font-mono text-[#94A3B8]">
            {wire.waypoints && wire.waypoints.length > 0
              ? `${wire.waypoints.length} custom bend${wire.waypoints.length === 1 ? "" : "s"}`
              : "Auto-routed path"}
          </span>
          {wire.waypoints && wire.waypoints.length > 0 && (
            <button
              type="button"
              onClick={() => updateWire(wire.id, { waypoints: null })}
              className="rounded-[3px] border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-1.5 py-0.5 font-mono text-[9px] text-[#7DD3FC] hover:bg-[#38BDF8]/20"
            >
              Auto-Route
            </button>
          )}
        </div>
        <p className="text-[9.5px] text-[#64748B]">
          Double-click any wire segment on the canvas to insert a bend handle, or drag handles to reshape.
        </p>
      </div>

      {net && (
        <section className="space-y-2 border-t border-[#1E2937] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Electrical Net
            </h3>
            {net.isPowerRail && (
              <Badge variant={net.railType === "VCC" ? "error" : "neutral"}>
                {net.railType} RAIL
              </Badge>
            )}
          </div>
          <div>
            <label
              htmlFor="net-name-input"
              className="mb-1 block text-[10px] uppercase tracking-wider text-[#64748B]"
            >
              Net Name
            </label>
            <input
              id="net-name-input"
              type="text"
              value={netNameDraft}
              onChange={(e) => setNetNameDraft(e.target.value)}
              onBlur={() => renameNet(net.id, netNameDraft)}
              onKeyDown={(e) => {
                if (e.key === "Enter") renameNet(net.id, netNameDraft);
              }}
              className="h-7 w-full rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 font-mono text-xs text-[#E5E7EB] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
          <div className="rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2">
            {netVal !== undefined && (
              <div className="mb-2 flex items-center justify-between border-b border-[#1E2937] pb-1.5 font-mono text-[10px]">
                <span className="text-[#64748B]">Resolved State</span>
                <Badge
                  variant={
                    isConflicted
                      ? "error"
                      : netVal === 1
                        ? "success"
                        : netVal === "X"
                          ? "warning"
                          : netVal === "Z"
                            ? "accent"
                            : "neutral"
                  }
                >
                  {isConflicted ? "CONFLICT (X)" : String(netVal)}
                </Badge>
              </div>
            )}
            <div className="mb-1.5 font-mono text-[10px] text-[#64748B]">
              {net.pins.length} connected pin{net.pins.length === 1 ? "" : "s"}
            </div>
            <div className="flex flex-wrap gap-1">
              {net.pins.map((ref) => (
                <span
                  key={`${ref.componentId}:${ref.pinId}`}
                  className="rounded-[2px] border border-[#1E2937] bg-[#151D27] px-1.5 py-0.5 font-mono text-[10px] text-[#CBD5E1]"
                >
                  {formatPinRef(project.components, ref)}
                </span>
              ))}
            </div>
          </div>
        </section>
      )}

      <div className="space-y-1.5">
        <Button
          variant="danger"
          size="xs"
          className="w-full"
          onClick={() => {
            if (deleteWire(wire.id)) {
              clearSelection();
              appendLog("info", "WIRE", `Deleted wire ${srcText} ↔ ${dstText}.`);
            }
          }}
        >
          <Trash2 className="h-3 w-3" />
          Delete Wire
        </Button>
        {net && net.pins.length > 2 && (
          <Button
            variant="outline"
            size="xs"
            className="w-full"
            onClick={() => {
              if (deleteNet(net.id)) {
                clearSelection();
                appendLog("info", "WIRE", `Deleted all wires on net ${net.name}.`);
              }
            }}
          >
            Delete Entire Net ({net.name})
          </Button>
        )}
      </div>
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-2 py-1">
      <div className="text-[11px] text-[#E5E7EB]">{label}</div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-4.5 w-8 shrink-0 rounded-full border transition-colors",
          checked ? "border-[#3B82F6] bg-[#3B82F6]" : "border-[#35475C] bg-[#0B0F14]",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-3 w-3 rounded-full bg-[#E5E7EB] transition-transform",
            checked ? "translate-x-4" : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  );
}

function SelectedJumperView({ jumper }: { jumper: BreadboardJumper }) {
  const project = useCircuitStore((s) => s.project);
  const updateBreadboardJumper = useCircuitStore((s) => s.updateBreadboardJumper);
  const deleteBreadboardJumper = useCircuitStore((s) => s.deleteBreadboardJumper);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const appendLog = useSimulationStore((s) => s.appendLog);
  const simResult = useSimulationStore((s) => s.result);

  const topology = buildBreadboardTopology(project.breadboard.config);
  const stripToNet = computeBreadboardStripNets(topology, project.components, project.breadboard);
  const resolveNetId = (endpointId: string): string | undefined => {
    const parsed = parsePinEndpointId(endpointId);
    if (parsed) {
      const comp = project.components.find((c) => c.id === parsed.componentId);
      return comp?.pins.find((p) => p.id === parsed.pinId)?.netId ?? undefined;
    }
    const hole = topology.holeById.get(endpointId);
    return hole ? stripToNet.get(hole.stripId) : undefined;
  };
  const netId = resolveNetId(jumper.fromHoleId) ?? resolveNetId(jumper.toHoleId);
  const net = netId ? project.nets.find((n) => n.id === netId) : undefined;
  const netVal = net ? simResult?.netValues[net.id] : undefined;
  const isConflicted = net ? (simResult?.conflictedNetIds.includes(net.id) ?? false) : false;

  const [labelDraft, setLabelDraft] = useState(jumper.label ?? "");
  useEffect(() => {
    setLabelDraft(jumper.label ?? "");
  }, [jumper.id, jumper.label]);

  const fromLabel = formatBreadboardEndpoint(topology, project.components, jumper.fromHoleId);
  const toLabel = formatBreadboardEndpoint(topology, project.components, jumper.toHoleId);

  return (
    <div className="space-y-3.5 p-3">
      <div className="space-y-2 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2.5">
        <div className="flex items-center justify-between font-mono text-[10px]">
          <span className="text-[#64748B]">{jumper.id}</span>
          {net && <Badge variant="accent">{net.name}</Badge>}
        </div>
        <div className="font-mono text-[11px] text-[#E5E7EB]">
          {fromLabel} <span className="text-[#64748B]">↔</span> {toLabel}
        </div>
        <div>
          <label
            htmlFor="jumper-label-input"
            className="mb-1 block text-[10px] uppercase tracking-wider text-[#64748B]"
          >
            Jumper Label
          </label>
          <input
            id="jumper-label-input"
            type="text"
            value={labelDraft}
            placeholder="Optional label"
            onChange={(e) => setLabelDraft(e.target.value)}
            onBlur={() => updateBreadboardJumper(jumper.id, { label: labelDraft })}
            onKeyDown={(e) => {
              if (e.key === "Enter") updateBreadboardJumper(jumper.id, { label: labelDraft });
            }}
            className="h-7 w-full rounded-[3px] border border-[#263342] bg-[#111821] px-2 font-mono text-xs text-[#E5E7EB] focus:border-[#3B82F6] focus:outline-none"
          />
        </div>
        <div>
          <span className="mb-1 block text-[10px] uppercase tracking-wider text-[#64748B]">
            Jumper Color
          </span>
          <div className="flex items-center gap-1.5">
            {WIRE_COLORS.map((swatch) => {
              const active = (jumper.color ?? "#3B82F6") === swatch.value;
              return (
                <button
                  key={swatch.value}
                  type="button"
                  title={swatch.label}
                  aria-label={`Set jumper color to ${swatch.label}`}
                  onClick={() => updateBreadboardJumper(jumper.id, { color: swatch.value })}
                  className={cn(
                    "h-5 w-5 rounded-[3px] border",
                    active ? "border-[#E5E7EB] ring-1 ring-[#3B82F6]" : "border-[#263342]",
                  )}
                  style={{ backgroundColor: swatch.value }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {net && (
        <div className="rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2.5 font-mono text-[10px] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">Shared Net</span>
            <span className="text-[#60A5FA]">{net.name}</span>
          </div>
          {netVal !== undefined && (
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Resolved State</span>
              <Badge
                variant={
                  isConflicted
                    ? "error"
                    : netVal === 1
                      ? "success"
                      : netVal === "X"
                        ? "warning"
                        : netVal === "Z"
                          ? "accent"
                          : "neutral"
                }
              >
                {isConflicted ? "CONFLICT (X)" : String(netVal)}
              </Badge>
            </div>
          )}
          <div className="text-[#94A3B8]">{net.pins.length} connected pins</div>
        </div>
      )}

      <Button
        variant="danger"
        size="xs"
        className="w-full"
        onClick={() => {
          if (deleteBreadboardJumper(jumper.id)) {
            clearSelection();
            appendLog("info", "JUMPER", `Deleted jumper ${fromLabel} ↔ ${toLabel}.`);
          }
        }}
      >
        <Trash2 className="h-3 w-3" />
        Delete Jumper
      </Button>
    </div>
  );
}

function SelectedHoleView({ holeId }: { holeId: string }) {
  const project = useCircuitStore((s) => s.project);
  const selectComponents = useUiStore((s) => s.selectComponents);
  const setActiveJumperSourceHole = useUiStore((s) => s.setActiveJumperSourceHole);
  const setActiveTool = useUiStore((s) => s.setActiveTool);
  const simResult = useSimulationStore((s) => s.result);
  const appendLog = useSimulationStore((s) => s.appendLog);

  const topology = buildBreadboardTopology(project.breadboard.config);
  const hole = topology.holeById.get(holeId);
  if (!hole) return null;

  const strip = topology.stripById.get(hole.stripId);
  const occupiedMap = getOccupiedHoleMap(project.breadboard.placements);
  const occ = occupiedMap.get(hole.id);
  const occComp = occ ? project.components.find((c) => c.id === occ.componentId) : undefined;
  const occPin = occ && occComp ? occComp.pins.find((p) => p.id === occ.pinId) : undefined;

  const stripToNet = computeBreadboardStripNets(topology, project.components, project.breadboard);
  const netId = stripToNet.get(hole.stripId);
  const net = netId ? project.nets.find((n) => n.id === netId) : undefined;
  const netVal = net ? simResult?.netValues[net.id] : undefined;

  return (
    <div className="space-y-3 p-3">
      <div className="space-y-1.5 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2.5 font-mono text-[10px]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#E5E7EB]">{formatHoleLabel(hole)}</span>
          <Badge variant="neutral">{hole.kind === "rail" ? "Power Rail" : "Terminal"}</Badge>
        </div>
        <div className="text-[#64748B]">ID: {hole.id}</div>
        {strip && <div className="text-[#94A3B8]">Strip: {strip.label}</div>}
        {net && (
          <div className="flex items-center justify-between border-t border-[#1E2937] pt-1.5">
            <span className="text-[#64748B]">Net</span>
            <span className="text-[#60A5FA]">
              {net.name}
              {netVal !== undefined ? ` (${netVal})` : ""}
            </span>
          </div>
        )}
      </div>

      {occComp && occPin && (
        <div className="space-y-1.5 rounded-[4px] border border-[#3B82F6]/35 bg-[#3B82F6]/10 p-2.5 text-[10px]">
          <div className="font-mono text-[#E5E7EB]">
            Occupied by {occComp.name} pin #{occPin.number} ({occPin.name})
          </div>
          <Button
            variant="outline"
            size="xs"
            className="w-full"
            onClick={() => selectComponents([occComp.id], false)}
          >
            Inspect {occComp.name}
          </Button>
        </div>
      )}

      {strip && (
        <section className="space-y-1.5">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Connected Strip ({strip.holeIds.length} holes)
          </h3>
          <div className="flex flex-wrap gap-1">
            {strip.holeIds.map((hid) => {
              const h = topology.holeById.get(hid);
              return (
                <span
                  key={hid}
                  className={cn(
                    "rounded-[2px] border px-1.5 py-0.5 font-mono text-[9px]",
                    hid === hole.id
                      ? "border-[#3B82F6] bg-[#3B82F6]/20 text-[#E5E7EB]"
                      : occupiedMap.has(hid)
                        ? "border-[#94A3B8]/50 bg-[#151D27] text-[#E5E7EB]"
                        : "border-[#1E2937] bg-[#0B0F14] text-[#94A3B8]",
                  )}
                >
                  {h ? formatHoleLabel(h) : hid}
                </span>
              );
            })}
          </div>
        </section>
      )}

      <Button
        variant="primary"
        size="xs"
        className="w-full"
        onClick={() => {
          setActiveTool("wire");
          setActiveJumperSourceHole(hole.id);
          appendLog("info", "JUMPER", `Started jumper at ${formatHoleLabel(hole)}.`);
        }}
      >
        Start Jumper from {formatHoleLabel(hole)}
      </Button>
    </div>
  );
}

function WorkspacePropertiesView() {
  const project = useCircuitStore((s) => s.project);
  const lastSavedAt = useCircuitStore((s) => s.lastSavedAt);
  const isDirty = useCircuitStore((s) => s.isDirty);
  const updateSettings = useCircuitStore((s) => s.updateSettings);
  const setEditorMode = useCircuitStore((s) => s.setEditorMode);
  const setBreadboardConfig = useCircuitStore((s) => s.setBreadboardConfig);
  const placeComponentOnBreadboard = useCircuitStore((s) => s.placeComponentOnBreadboard);
  const autoPlaceUnplacedOnBreadboard = useCircuitStore((s) => s.autoPlaceUnplacedOnBreadboard);
  const appendLog = useSimulationStore((s) => s.appendLog);
  const setUserGuideOpen = useUiStore((s) => s.setUserGuideOpen);

  const zoom = useUiStore((s) => s.zoom);
  const setZoom = useUiStore((s) => s.setZoom);
  const resetZoom = useUiStore((s) => s.resetZoom);

  const bbTopology = buildBreadboardTopology(project.breadboard.config);
  const bbIssues = validateBreadboardPlacements(
    bbTopology,
    project.components,
    project.breadboard.placements,
  );
  const unplaced = project.components.filter((c) => !project.breadboard.placements[c.id]);

  return (
    <div className="space-y-4 p-3">
      {/* About the Interface Guide */}
      <section className="space-y-2 rounded-[6px] border border-[#2B3B55] bg-[#0C1220] p-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
            About the Interface
          </h3>
          <span className="font-mono text-[9px] text-[#64748B]">GUIDE</span>
        </div>
        <div className="space-y-1.5 text-[10.5px] leading-snug text-[#94A3B8]">
          <div className="flex items-start gap-2">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A78BFA]" />
            <span><strong className="text-[#E5E7EB]">Library (Left):</strong> Drag parts, double-click, or click <strong className="text-[#E5E7EB]">+</strong> to place gates, TTL ICs, clocks, and LEDs.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#38BDF8]" />
            <span><strong className="text-[#E5E7EB]">Canvas (Center):</strong> Click pins to wire. Left-click to bend, double-click empty canvas (or press <strong className="text-[#E5E7EB]">Esc</strong>) to stop wiring, or click any part for <strong className="text-[#E5E7EB]">Rotate / Delete</strong>.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#34D399]" />
            <span><strong className="text-[#E5E7EB]">Breadboard &amp; Sim:</strong> Toggle Schematic/Breadboard in the top bar; use <strong className="text-[#E5E7EB]">Run / Step</strong> below to simulate live 4-state logic.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FBBF24]" />
            <span><strong className="text-[#E5E7EB]">Top Bar:</strong> Open <strong className="text-[#E5E7EB]">Guide</strong> (<strong className="text-[#E5E7EB]">?</strong>), toggle <strong className="text-[#E5E7EB]">Light / Dark</strong> mode, manage <strong className="text-[#E5E7EB]">Projects</strong>, or view <strong className="text-[#E5E7EB]">Instruments</strong>.</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <Button variant="primary" size="xs" onClick={loadStarterAndGate}>
            Try AND Gate
          </Button>
          <Button variant="outline" size="xs" onClick={loadStarterFlipFlop}>
            Try 7474 FF
          </Button>
        </div>
        <Button
          variant="outline"
          size="xs"
          className="w-full"
          onClick={() => setUserGuideOpen(true)}
        >
          <BookOpen className="h-3 w-3 text-[#38BDF8]" />
          Open Full User Guide (?)
        </Button>
      </section>

      <section className="space-y-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          Active Project
        </h3>
        <div className="divide-y divide-[#1E2937] rounded-[4px] border border-[#263342] bg-[#0B0F14] text-[11px]">
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <span className="text-[#64748B]">Name</span>
            <span className="truncate font-medium text-[#E5E7EB]">{project.name}</span>
          </div>
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 font-mono text-[10px]">
            <span className="font-sans text-[11px] text-[#64748B]">ID</span>
            <span className="truncate text-[#94A3B8]">{project.id}</span>
          </div>
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <span className="text-[#64748B]">Schema</span>
            <span className="font-mono text-[10px] text-[#94A3B8]">v{project.version}</span>
          </div>
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <span className="text-[#64748B]">Entities</span>
            <span className="font-mono text-[10px] text-[#94A3B8] tabular-nums">
              {project.components.length} comp · {project.wires.length} wires ·{" "}
              {project.nets.length} nets
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <span className="text-[#64748B]">Draft State</span>
            <span className="text-[10px] text-[#94A3B8]">
              {isDirty
                ? "Unsaved changes"
                : lastSavedAt
                  ? `Saved ${new Date(lastSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                  : "Clean"}
            </span>
          </div>
        </div>
      </section>

      <section className="space-y-2 border-t border-[#1E2937] pt-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          Editor Environment
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          {(["schematic", "breadboard"] as const).map((mode) => (
            <Button
              key={mode}
              variant={project.mode === mode ? "default" : "outline"}
              size="xs"
              active={project.mode === mode}
              onClick={() => setEditorMode(mode)}
              className="capitalize"
            >
              {mode}
            </Button>
          ))}
        </div>
      </section>

      <section className="space-y-2 border-t border-[#1E2937] pt-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          Breadboard Topology
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            variant={
              project.breadboard.config.railSegmentation === "continuous" ? "default" : "outline"
            }
            size="xs"
            active={project.breadboard.config.railSegmentation === "continuous"}
            onClick={() => {
              setBreadboardConfig(HALF_SIZE_CONTINUOUS_CONFIG);
              appendLog("info", "BREADBOARD", "Switched power rails to Continuous.");
            }}
          >
            Continuous
          </Button>
          <Button
            variant={
              project.breadboard.config.railSegmentation === "split-half" ? "default" : "outline"
            }
            size="xs"
            active={project.breadboard.config.railSegmentation === "split-half"}
            onClick={() => {
              setBreadboardConfig(HALF_SIZE_SPLIT_CONFIG);
              appendLog("info", "BREADBOARD", "Switched power rails to Split-Half.");
            }}
          >
            Split-Half
          </Button>
        </div>
        <div className="rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2.5 py-1.5 font-mono text-[10px] text-[#94A3B8]">
          {Object.values(project.breadboard.placements).filter((p) => p.kind !== "offboard").length} on-board ·{" "}
          {Object.values(project.breadboard.placements).filter((p) => p.kind === "offboard").length} benchtop ·{" "}
          {project.breadboard.jumpers.length} jumpers · {project.nets.length} nets
        </div>
        {bbIssues.length > 0 && (
          <div className="space-y-1">
            {bbIssues.map((issue) => (
              <div
                key={issue.id}
                className="rounded-[3px] border border-[#EF4444]/40 bg-[#EF4444]/10 px-2 py-1 text-[10px] text-[#FCA5A5]"
              >
                {issue.message}
              </div>
            ))}
          </div>
        )}
        {unplaced.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-[#FBBF24]">
                Unplaced ({unplaced.length})
              </span>
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  const placed = autoPlaceUnplacedOnBreadboard();
                  appendLog("info", "BREADBOARD", `Auto-placed ${placed} component(s).`);
                }}
              >
                Auto-Place All
              </Button>
            </div>
            <div className="max-h-28 space-y-1 overflow-y-auto">
              {unplaced.map((comp) => (
                <div
                  key={comp.id}
                  className="flex items-center justify-between rounded-[3px] border border-[#1E2937] bg-[#0B0F14] px-2 py-1 font-mono text-[10px]"
                >
                  <span className="truncate text-[#E5E7EB]">{comp.name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const slot = findAvailablePlacement(
                        bbTopology,
                        comp,
                        project.breadboard.placements,
                      );
                      if (!slot) {
                        appendLog("warn", "BREADBOARD", `No free slot for ${comp.name}.`);
                        return;
                      }
                      const anchorId = makeTerminalHoleId(slot.anchorCol, slot.anchorRow ?? "f");
                      const res = placeComponentOnBreadboard(comp.id, anchorId, 0);
                      if (res.ok) {
                        appendLog("info", "BREADBOARD", `Placed ${comp.name} at ${anchorId}.`);
                      }
                    }}
                    className="rounded-[2px] border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-1.5 py-0.5 text-[9px] text-[#60A5FA] hover:bg-[#3B82F6]/25"
                  >
                    Place
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="space-y-2 border-t border-[#1E2937] pt-3">
        <h3 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          <SlidersHorizontal className="h-3 w-3" />
          Workspace Grid
        </h3>

        <div>
          <span className="mb-1 block text-[11px] text-[#94A3B8]">Grid Spacing</span>
          <div className="grid grid-cols-5 gap-1">
            {VALID_GRID_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => updateSettings({ gridSize: size })}
                className={cn(
                  "h-6 rounded-[3px] border font-mono text-[10px] tabular-nums transition-colors",
                  project.settings.gridSize === size
                    ? "border-[#3B82F6] bg-[#3B82F6]/15 text-[#60A5FA]"
                    : "border-[#263342] bg-[#0B0F14] text-[#94A3B8] hover:text-[#E5E7EB]",
                )}
              >
                {size}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1 pt-1">
          <ToggleRow
            label="Show Grid"
            checked={project.settings.showGrid}
            onChange={(showGrid) => updateSettings({ showGrid })}
          />
          <ToggleRow
            label="Snap to Grid"
            checked={project.settings.snapToGrid}
            onChange={(snapToGrid) => updateSettings({ snapToGrid })}
          />
          <ToggleRow
            label="Origin Guides"
            checked={project.settings.showOriginGuides}
            onChange={(showOriginGuides) => updateSettings({ showOriginGuides })}
          />
        </div>

        <div className="pt-1">
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="text-[#94A3B8]">Canvas Zoom</span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[10px] text-[#E5E7EB] tabular-nums">{zoom}%</span>
              <button
                type="button"
                onClick={resetZoom}
                title="Reset zoom to 100%"
                className="text-[#64748B] hover:text-[#E5E7EB]"
                aria-label="Reset zoom"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          </div>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={10}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Canvas zoom percentage"
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[#263342] accent-[#3B82F6]"
          />
        </div>
      </section>

      <section className="space-y-2 border-t border-[#1E2937] pt-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Logic State Legend
          </h3>
          <span className="font-mono text-[9px] text-[#64748B]">REF</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {LOGIC_LEGEND.map((item) => (
            <div
              key={item.value}
              className="flex items-center gap-2 rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 py-1"
            >
              <span
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] font-mono text-[10px] font-bold text-[#0B0F14]"
                style={{ backgroundColor: item.color }}
              >
                {item.value}
              </span>
              <span className="truncate text-[10px] text-[#94A3B8]">{item.label}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function PropertiesInspector() {
  const project = useCircuitStore((s) => s.project);
  const selectedCatalogType = useUiStore((s) => s.selectedCatalogType);
  const selectedComponentIds = useUiStore((s) => s.selectedComponentIds);
  const selectedWireIds = useUiStore((s) => s.selectedWireIds);
  const selectedJumperId = useUiStore((s) => s.selectedJumperId);
  const selectedHoleId = useUiStore((s) => s.selectedHoleId);

  const selectedComponents = project.components.filter((c) =>
    selectedComponentIds.includes(c.id),
  );
  const selectedWire =
    selectedWireIds.length > 0
      ? project.wires.find((w) => w.id === selectedWireIds[0])
      : undefined;
  const selectedJumper = selectedJumperId
    ? project.breadboard.jumpers.find((j) => j.id === selectedJumperId)
    : undefined;
  const catalogDef = getComponentDefinition(selectedCatalogType);

  let headerTitle = "Properties Inspector";
  let badgeLabel = "Workspace";
  let badgeVariant: "neutral" | "accent" = "neutral";

  const selectedIcDef =
    selectedComponents.length === 1 ? getIcDefinition(selectedComponents[0].type) : undefined;

  if (selectedComponents.length === 1) {
    headerTitle = selectedIcDef ? "TTL IC Inspector" : "Component Instance";
    badgeLabel = selectedIcDef
      ? `${selectedComponents[0].name} · ${selectedIcDef.icNumber}`
      : selectedComponents[0].name;
    badgeVariant = "accent";
  } else if (selectedComponents.length > 1) {
    headerTitle = "Multi-Selection";
    badgeLabel = `${selectedComponents.length} items`;
    badgeVariant = "accent";
  } else if (selectedJumper) {
    headerTitle = "Breadboard Jumper";
    badgeLabel = selectedJumper.label || selectedJumper.id;
    badgeVariant = "accent";
  } else if (selectedHoleId) {
    headerTitle = "Tie-Point / Strip";
    badgeLabel = selectedHoleId;
    badgeVariant = "accent";
  } else if (selectedWire) {
    headerTitle = "Wire & Net";
    badgeLabel =
      (selectedWire.netId
        ? project.nets.find((n) => n.id === selectedWire.netId)?.name
        : undefined) ?? "Wire";
    badgeVariant = "accent";
  } else if (catalogDef) {
    headerTitle = "Component Spec";
    badgeLabel = catalogDef.model;
    badgeVariant = "accent";
  }

  return (
    <aside
      aria-label="Properties inspector"
      className="flex h-full w-full flex-col bg-[#111821] text-[#E5E7EB]"
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#263342] px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
          {headerTitle}
        </span>
        <Badge variant={badgeVariant}>{badgeLabel}</Badge>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {selectedComponents.length === 1 && selectedIcDef ? (
          <IcInspectorPanel component={selectedComponents[0]} />
        ) : selectedComponents.length === 1 ? (
          <SelectedComponentView component={selectedComponents[0]} />
        ) : selectedComponents.length > 1 ? (
          <MultiSelectionView components={selectedComponents} />
        ) : selectedJumper ? (
          <SelectedJumperView jumper={selectedJumper} />
        ) : selectedHoleId ? (
          <SelectedHoleView holeId={selectedHoleId} />
        ) : selectedWire ? (
          <SelectedWireView wire={selectedWire} />
        ) : catalogDef ? (
          <ComponentDefinitionView definition={catalogDef} />
        ) : (
          <WorkspacePropertiesView />
        )}
      </div>
    </aside>
  );
}
