import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Plus,
  RotateCw,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  buildBreadboardTopology,
  findAvailablePlacement,
  formatHoleLabel,
  makeTerminalHoleId,
} from "../../features/breadboard";
import { analyzeIcInstance, type IcUnitFunction } from "../../features/ics";
import { useCircuitStore } from "../../store/circuitStore";
import { useSimulationStore } from "../../store/simulationStore";
import { useUiStore } from "../../store/uiStore";
import type { CircuitComponent, LogicValue, PinDirection, Rotation } from "../../types";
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

const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];

function logicTextClass(val: LogicValue | null): string {
  if (val === 1) return "text-[#4ADE80]";
  if (val === "X") return "text-[#FBBF24]";
  if (val === "Z") return "text-[#60A5FA]";
  if (val === 0) return "text-[#94A3B8]";
  return "text-[#475569]";
}

/** Miniature inline SVG glyph representing an internal TTL functional unit. */
function UnitGlyph({ fn }: { fn: IcUnitFunction }) {
  switch (fn) {
    case "AND":
      return (
        <svg viewBox="0 0 28 18" className="h-4 w-6 shrink-0" fill="none" aria-hidden="true">
          <path d="M1 5H6M1 13H6M21 9H27" stroke="#64748B" strokeWidth="1.2" />
          <path d="M6 2H13C17.5 2 21 5 21 9C21 13 17.5 16 13 16H6Z" stroke="#CBD5E1" strokeWidth="1.3" />
        </svg>
      );
    case "NAND":
      return (
        <svg viewBox="0 0 28 18" className="h-4 w-6 shrink-0" fill="none" aria-hidden="true">
          <path d="M1 5H6M1 13H6M23 9H27" stroke="#64748B" strokeWidth="1.2" />
          <path d="M6 2H12C16 2 19 5 19 9C19 13 16 16 12 16H6Z" stroke="#CBD5E1" strokeWidth="1.3" />
          <circle cx="21" cy="9" r="2" stroke="#CBD5E1" strokeWidth="1.2" />
        </svg>
      );
    case "OR":
      return (
        <svg viewBox="0 0 28 18" className="h-4 w-6 shrink-0" fill="none" aria-hidden="true">
          <path d="M1 5H7M1 13H7M21 9H27" stroke="#64748B" strokeWidth="1.2" />
          <path d="M5 2C8 6 8 12 5 16H12C16.5 16 19.5 12.5 21 9C19.5 5.5 16.5 2 12 2Z" stroke="#CBD5E1" strokeWidth="1.3" />
        </svg>
      );
    case "NOR":
      return (
        <svg viewBox="0 0 28 18" className="h-4 w-6 shrink-0" fill="none" aria-hidden="true">
          <path d="M1 5H7M1 13H7M23 9H27" stroke="#64748B" strokeWidth="1.2" />
          <path d="M5 2C8 6 8 12 5 16H10C14.5 16 17.5 12.5 19 9C17.5 5.5 14.5 2 10 2Z" stroke="#CBD5E1" strokeWidth="1.3" />
          <circle cx="21" cy="9" r="2" stroke="#CBD5E1" strokeWidth="1.2" />
        </svg>
      );
    case "XOR":
      return (
        <svg viewBox="0 0 28 18" className="h-4 w-6 shrink-0" fill="none" aria-hidden="true">
          <path d="M1 5H5M1 13H5M22 9H27" stroke="#64748B" strokeWidth="1.2" />
          <path d="M4 2C7 6 7 12 4 16" stroke="#CBD5E1" strokeWidth="1.2" />
          <path d="M7 2C10 6 10 12 7 16H13C17.5 16 20.5 12.5 22 9C20.5 5.5 17.5 2 13 2Z" stroke="#CBD5E1" strokeWidth="1.3" />
        </svg>
      );
    case "NOT":
      return (
        <svg viewBox="0 0 28 18" className="h-4 w-6 shrink-0" fill="none" aria-hidden="true">
          <path d="M1 9H6M22 9H27" stroke="#64748B" strokeWidth="1.2" />
          <path d="M6 3L18 9L6 15Z" stroke="#CBD5E1" strokeWidth="1.3" />
          <circle cx="20" cy="9" r="2" stroke="#CBD5E1" strokeWidth="1.2" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 28 18" className="h-4 w-6 shrink-0" fill="none" aria-hidden="true">
          <rect x="6" y="2" width="16" height="14" rx="1.5" stroke="#F59E0B" strokeWidth="1.2" />
          <path d="M6 11L9 13L6 15" stroke="#3B82F6" strokeWidth="1.1" />
        </svg>
      );
  }
}

interface IcInspectorPanelProps {
  component: CircuitComponent;
}

export function IcInspectorPanel({ component }: IcInspectorPanelProps) {
  const project = useCircuitStore((s) => s.project);
  const updateComponentName = useCircuitStore((s) => s.updateComponentName);
  const updateComponentProperty = useCircuitStore((s) => s.updateComponentProperty);
  const setComponentRotation = useCircuitStore((s) => s.setComponentRotation);
  const rotateComponents = useCircuitStore((s) => s.rotateComponents);
  const deleteElements = useCircuitStore((s) => s.deleteElements);
  const placeComponentOnBreadboard = useCircuitStore((s) => s.placeComponentOnBreadboard);
  const rotateBreadboardPlacement = useCircuitStore((s) => s.rotateBreadboardPlacement);
  const removeComponentFromBreadboard = useCircuitStore((s) => s.removeComponentFromBreadboard);

  const simResult = useSimulationStore((s) => s.result);
  const appendLog = useSimulationStore((s) => s.appendLog);

  const clearSelection = useUiStore((s) => s.clearSelection);
  const selectWires = useUiStore((s) => s.selectWires);
  const inspectedPin = useUiStore((s) => s.inspectedPin);
  const setInspectedPin = useUiStore((s) => s.setInspectedPin);
  const highlightedUnit = useUiStore((s) => s.highlightedUnit);
  const setHighlightedUnit = useUiStore((s) => s.setHighlightedUnit);

  const [nameDraft, setNameDraft] = useState(component.name);
  useEffect(() => {
    setNameDraft(component.name);
  }, [component.id, component.name]);

  const analysis = useMemo(
    () => analyzeIcInstance(component, simResult?.pinValues),
    [component, simResult?.pinValues],
  );
  const bbPlacement = project.breadboard.placements[component.id];
  const bbTopology = useMemo(
    () =>
      project.mode === "breadboard" || bbPlacement
        ? buildBreadboardTopology(project.breadboard.config)
        : null,
    [project.mode, bbPlacement, project.breadboard.config],
  );

  if (!analysis) return null;

  const { definition, power, unitStates, pinToUnitMap, unitToPinsMap, validationIssues } = analysis;
  const activePinNumber =
    inspectedPin?.componentId === component.id ? inspectedPin.pinNumber : null;
  const activeUnitId =
    highlightedUnit?.componentId === component.id ? highlightedUnit.unitId : null;
  const highlightedPins = new Set<number>(
    activeUnitId ? (unitToPinsMap[activeUnitId] ?? []) : [],
  );

  const half = definition.pinCount / 2;
  const leftPins = definition.pins.slice(0, half);
  const rightPins = definition.pins.slice(half).reverse();

  const handleSelectPin = (pinNumber: number) => {
    const unit = pinToUnitMap[pinNumber];
    if (activePinNumber === pinNumber) {
      setInspectedPin(null);
      setHighlightedUnit(null);
    } else {
      setInspectedPin({ componentId: component.id, pinNumber });
      setHighlightedUnit(unit ? { componentId: component.id, unitId: unit.id } : null);
    }
  };

  const handleSelectUnit = (unitId: string) => {
    if (activeUnitId === unitId) {
      setHighlightedUnit(null);
      setInspectedPin(null);
    } else {
      setHighlightedUnit({ componentId: component.id, unitId });
      setInspectedPin(null);
    }
  };

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== component.name) {
      updateComponentName(component.id, trimmed);
    } else {
      setNameDraft(component.name);
    }
  };

  const selectedPinMeta =
    activePinNumber !== null
      ? definition.pins.find((p) => p.number === activePinNumber)
      : undefined;
  const selectedPinOwner =
    activePinNumber !== null ? pinToUnitMap[activePinNumber] : undefined;
  const selectedCompPin =
    activePinNumber !== null
      ? component.pins.find((p) => p.number === activePinNumber)
      : undefined;

  return (
    <div className="space-y-3 p-3">
      {/* Identity & Editable Designator */}
      <div className="space-y-2 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-[#64748B]">{component.id}</span>
          <Badge variant={definition.classification === "sequential" ? "accent" : "accent"}>
            {definition.classification === "sequential" ? "Sequential" : "Combinational"}
          </Badge>
        </div>

        {/* Exact variant trigger selector for 7476 (SN7476N master-slave vs SN74LS76AN neg-edge) */}
        {component.type === "ttl-7476" && (
          <div className="space-y-1">
            <span className="block text-[10px] uppercase tracking-wider text-[#64748B]">
              Device Variant Trigger
            </span>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: "SN7476N", label: "SN7476N (M/S)" },
                  { id: "SN74LS76AN", label: "SN74LS76AN (↓)" },
                ] as const
              ).map((opt) => {
                const active = (component.properties.variant ?? "SN7476N") === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateComponentProperty(component.id, "variant", opt.id)}
                    className={cn(
                      "h-6 rounded-[3px] border font-mono text-[9px] transition-colors",
                      active
                        ? "border-[#3B82F6] bg-[#3B82F6]/15 text-[#60A5FA]"
                        : "border-[#263342] bg-[#111821] text-[#94A3B8] hover:text-[#E5E7EB]",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="ic-designator"
            className="mb-1 block text-[10px] uppercase tracking-wider text-[#64748B]"
          >
            Designator
          </label>
          <input
            id="ic-designator"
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

        <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
          <div className="rounded-[3px] border border-[#1E2937] bg-[#111821] px-2 py-1">
            <div className="text-[#64748B]">Package</div>
            <div className="text-[#E5E7EB]">{definition.packageType} ({definition.pinCount}p)</div>
          </div>
          <div className="rounded-[3px] border border-[#1E2937] bg-[#111821] px-2 py-1">
            <div className="text-[#64748B]">Power Pins</div>
            <div className="text-[#E5E7EB]">
              VCC {definition.vccPin} · GND {definition.gndPin}
            </div>
          </div>
        </div>

        {/* Orientation */}
        <div className="flex items-center justify-between pt-1">
          <div className="grid flex-1 grid-cols-4 gap-1">
            {ROTATIONS.map((deg) => (
              <button
                key={deg}
                type="button"
                onClick={() => setComponentRotation(component.id, deg)}
                className={cn(
                  "h-6 rounded-[3px] border font-mono text-[10px] tabular-nums transition-colors",
                  component.rotation === deg
                    ? "border-[#3B82F6] bg-[#3B82F6]/15 text-[#60A5FA]"
                    : "border-[#263342] bg-[#111821] text-[#94A3B8] hover:text-[#E5E7EB]",
                )}
              >
                {deg}°
              </button>
            ))}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-1"
            onClick={() => rotateComponents([component.id], "cw")}
            aria-label="Rotate component 90 degrees"
            title="Rotate +90° (R)"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Breadboard Physical Placement */}
      {(project.mode === "breadboard" || bbPlacement) && bbTopology && (
        <section className="space-y-1.5 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Breadboard Placement
            </span>
            <Badge variant={bbPlacement ? "success" : "warning"}>
              {bbPlacement ? `Col ${bbPlacement.anchorCol} · ${bbPlacement.orientation}°` : "Unplaced"}
            </Badge>
          </div>
          {bbPlacement ? (
            <div className="grid grid-cols-2 gap-1">
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  const res = rotateBreadboardPlacement(component.id);
                  if (!res.ok) {
                    appendLog("warn", "BREADBOARD", res.error ?? "Cannot flip IC.");
                  } else {
                    appendLog("info", "BREADBOARD", `Flipped ${component.name} (0° ↔ 180°).`);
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
                  appendLog("warn", "BREADBOARD", `No free DIP ravine slot for ${component.name}.`);
                  return;
                }
                const anchorId = makeTerminalHoleId(slot.anchorCol, slot.anchorRow ?? "f");
                const res = placeComponentOnBreadboard(component.id, anchorId, 0);
                if (res.ok) {
                  appendLog("info", "BREADBOARD", `Placed ${component.name} at ${anchorId}.`);
                } else {
                  appendLog("warn", "BREADBOARD", res.error ?? "Placement rejected.");
                }
              }}
            >
              <Plus className="h-3 w-3" />
              Place Across Ravine
            </Button>
          )}
        </section>
      )}

      {/* Datasheet Reference */}
      <section className="space-y-1.5 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2.5 text-[10px]">
        <div className="flex items-center justify-between">
          <span className="font-semibold uppercase tracking-wider text-[#64748B]">
            Datasheet Reference
          </span>
          <a
            href={definition.datasheet.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-mono text-[#60A5FA] hover:underline"
          >
            {definition.datasheet.documentId ?? "TI Product"}
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
        </div>
        <div className="font-mono text-[#E5E7EB]">
          {definition.datasheet.manufacturer} · {definition.datasheet.partVariant}
        </div>
        <div className="text-[#94A3B8]">{definition.datasheet.sourceLabel}</div>
        <div className="grid grid-cols-1 gap-0.5 text-[#64748B]">
          <span>Supply: {definition.datasheet.supplyRangeVolts}</span>
          <span>Temp: {definition.datasheet.tempRange}</span>
        </div>
        <div className="border-t border-[#1E2937] pt-1.5 text-[#CBD5E1]">
          {definition.datasheet.truthTableSummary}
        </div>
        {definition.datasheet.notes && (
          <div className="rounded-[3px] border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-2 py-1 text-[#FDE68A]">
            {definition.datasheet.notes}
          </div>
        )}
      </section>

      {/* Power Connection Status */}
      <section className="space-y-1.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Power Status
          </h3>
          <Badge
            variant={
              power.status === "ok"
                ? "success"
                : power.status === "unsimulated"
                  ? "neutral"
                  : "error"
            }
          >
            {power.status === "ok"
              ? "Powered OK"
              : power.status === "missing"
                ? "Missing Rail"
                : power.status === "invalid"
                  ? "Invalid Rail"
                  : "Wired (Unsimulated)"}
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
          <div className="rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 py-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[#F87171]">VCC (#{power.vccPin})</span>
              <span className={logicTextClass(power.vccValue)}>
                {power.vccValue !== null ? String(power.vccValue) : power.vccConnected ? "wired" : "open"}
              </span>
            </div>
          </div>
          <div className="rounded-[3px] border border-[#263342] bg-[#0B0F14] px-2 py-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[#94A3B8]">GND (#{power.gndPin})</span>
              <span className={logicTextClass(power.gndValue)}>
                {power.gndValue !== null ? String(power.gndValue) : power.gndConnected ? "wired" : "open"}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Internal Functional Units */}
      <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Internal Units
          </h3>
          <span className="font-mono text-[10px] text-[#64748B] tabular-nums">
            {analysis.activeUnitCount} active · {analysis.unusedUnitCount} unused
          </span>
        </div>

        <div className="space-y-1.5">
          {unitStates.map((unitState) => {
            const isSelected = activeUnitId === unitState.unit.id;
            return (
              <button
                key={unitState.unit.id}
                type="button"
                onClick={() => handleSelectUnit(unitState.unit.id)}
                aria-pressed={isSelected}
                className={cn(
                  "w-full rounded-[4px] border p-2 text-left transition-colors",
                  isSelected
                    ? "border-[#3B82F6] bg-[#3B82F6]/12"
                    : "border-[#263342] bg-[#0B0F14] hover:border-[#35475C]",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <UnitGlyph fn={unitState.unit.fn} />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[#E5E7EB]">
                        {unitState.unit.label}
                      </div>
                      <div className="truncate font-mono text-[9px] text-[#64748B]">
                        {unitState.unit.expression}
                      </div>
                    </div>
                  </div>
                  <Badge
                    variant={
                      unitState.hasFloatingInputs
                        ? "warning"
                        : unitState.isUnused
                          ? "neutral"
                          : "success"
                    }
                  >
                    {unitState.hasFloatingInputs
                      ? "Floating"
                      : unitState.isUnused
                        ? "Unused"
                        : "Active"}
                  </Badge>
                </div>

                {/* Live Input / Control / Output pin chips */}
                <div className="mt-1.5 flex flex-wrap gap-1 font-mono text-[9px]">
                  {[...unitState.inputStates, ...unitState.controlStates].map((pin) => (
                    <span
                      key={pin.pinNumber}
                      className={cn(
                        "rounded-[2px] border px-1 py-0.5",
                        pin.connected
                          ? "border-[#263342] bg-[#151D27] text-[#CBD5E1]"
                          : "border-dashed border-[#35475C] bg-[#0B0F14] text-[#64748B]",
                      )}
                    >
                      <span className={pin.activeLow ? "overline" : undefined}>{pin.name}</span>
                      <span className="text-[#475569]">(#{pin.pinNumber})</span>:{" "}
                      <span className={cn("font-semibold", logicTextClass(pin.value))}>
                        {pin.value !== null ? String(pin.value) : "—"}
                      </span>
                    </span>
                  ))}
                  {unitState.outputStates.map((pin) => (
                    <span
                      key={pin.pinNumber}
                      className={cn(
                        "rounded-[2px] border px-1 py-0.5",
                        pin.connected
                          ? "border-[#22C55E]/35 bg-[#22C55E]/10 text-[#E5E7EB]"
                          : "border-dashed border-[#35475C] bg-[#0B0F14] text-[#94A3B8]",
                      )}
                    >
                      → <span className={pin.activeLow ? "overline" : undefined}>{pin.name}</span>
                      <span className="text-[#64748B]">(#{pin.pinNumber})</span>:{" "}
                      <span className={cn("font-semibold", logicTextClass(pin.value))}>
                        {pin.value !== null ? String(pin.value) : "—"}
                      </span>
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
        <p className="text-[10px] text-[#64748B]">
          Click a unit to highlight its physical pins on the IC package.
        </p>
      </section>

      {/* Interactive Top-View DIP Pinout */}
      <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          Interactive {definition.packageType} Pinout
        </h3>
        <div className="rounded-[4px] border border-[#263342] bg-[#0B0F14] p-2">
          <div className="relative mx-auto flex max-w-[228px] items-stretch justify-between">
            <div className="flex w-[76px] flex-col justify-between gap-0.5 py-1">
              {leftPins.map((pin) => {
                const isSelected = activePinNumber === pin.number;
                const isUnitHL = highlightedPins.has(pin.number);
                return (
                  <button
                    key={pin.number}
                    type="button"
                    onClick={() => handleSelectPin(pin.number)}
                    className={cn(
                      "flex items-center justify-end gap-1 rounded-[2px] px-1 py-px font-mono text-[9px] transition-colors",
                      isSelected
                        ? "bg-[#3B82F6]/30 text-[#E5E7EB]"
                        : isUnitHL
                          ? "bg-[#3B82F6]/15 text-[#E5E7EB]"
                          : "hover:bg-[#151D27] text-[#CBD5E1]",
                    )}
                  >
                    <span className={pin.activeLow ? "overline" : undefined}>{pin.name}</span>
                    <span className="w-3 text-right text-[#64748B] tabular-nums">{pin.number}</span>
                    <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", PIN_DIR_META[pin.direction].dotClass)} />
                  </button>
                );
              })}
            </div>

            <div className="relative flex w-14 flex-col items-center justify-center rounded-[2px] border border-[#35475C] bg-[#151D27]">
              <div className="absolute -top-px h-1.5 w-4 rounded-b-full border border-t-0 border-[#35475C] bg-[#0B0F14]" />
              <span className="absolute top-1.5 left-1.5 h-1 w-1 rounded-full bg-[#3B82F6]" />
              <span className="font-mono text-[10px] font-bold text-[#E5E7EB]">
                {definition.icNumber}
              </span>
            </div>

            <div className="flex w-[76px] flex-col justify-between gap-0.5 py-1">
              {rightPins.map((pin) => {
                const isSelected = activePinNumber === pin.number;
                const isUnitHL = highlightedPins.has(pin.number);
                return (
                  <button
                    key={pin.number}
                    type="button"
                    onClick={() => handleSelectPin(pin.number)}
                    className={cn(
                      "flex items-center justify-start gap-1 rounded-[2px] px-1 py-px font-mono text-[9px] transition-colors",
                      isSelected
                        ? "bg-[#3B82F6]/30 text-[#E5E7EB]"
                        : isUnitHL
                          ? "bg-[#3B82F6]/15 text-[#E5E7EB]"
                          : "hover:bg-[#151D27] text-[#CBD5E1]",
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", PIN_DIR_META[pin.direction].dotClass)} />
                    <span className="w-3 text-left text-[#64748B] tabular-nums">{pin.number}</span>
                    <span className={pin.activeLow ? "overline" : undefined}>{pin.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedPinMeta && (
            <div className="mt-2 rounded-[3px] border border-[#3B82F6]/40 bg-[#3B82F6]/10 px-2 py-1.5 font-mono text-[10px] text-[#E5E7EB]">
              <div>
                Pin {selectedPinMeta.number} ·{" "}
                <span className={selectedPinMeta.activeLow ? "overline" : undefined}>
                  {selectedPinMeta.name}
                </span>{" "}
                ({selectedPinMeta.direction})
              </div>
              <div className="mt-0.5 text-[9px] text-[#93C5FD]">
                {selectedPinOwner
                  ? `Belongs to ${selectedPinOwner.label} (${selectedPinOwner.expression})`
                  : selectedPinMeta.number === definition.vccPin
                    ? "Package positive supply rail (VCC)"
                    : selectedPinMeta.number === definition.gndPin
                      ? "Package ground reference (GND)"
                      : selectedPinMeta.description}
              </div>
              {selectedCompPin?.netId && (
                <div className="mt-0.5 text-[9px] text-[#94A3B8]">
                  Net: {project.nets.find((n) => n.id === selectedCompPin.netId)?.name ?? "—"}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Pin Configuration Table */}
      <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          Pin Configuration Table
        </h3>
        <div className="overflow-hidden rounded-[4px] border border-[#263342]">
          <table className="w-full border-collapse text-left font-mono text-[10px]">
            <thead className="bg-[#151D27] text-[#64748B]">
              <tr>
                <th className="w-6 border-b border-[#263342] px-1 py-1">#</th>
                <th className="border-b border-[#263342] px-1 py-1">Pin</th>
                <th className="border-b border-[#263342] px-1 py-1">Unit</th>
                {bbPlacement && bbTopology && (
                  <th className="border-b border-[#263342] px-1 py-1">Hole</th>
                )}
                <th className="border-b border-[#263342] px-1 py-1">Net</th>
                <th className="w-8 border-b border-[#263342] px-1 py-1 text-right">Val</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2937] bg-[#0B0F14]">
              {component.pins.map((pin) => {
                const net = pin.netId
                  ? project.nets.find((n) => n.id === pin.netId)
                  : undefined;
                const val = simResult?.pinValues[`${component.id}:${pin.id}`] ?? null;
                const isSelected = activePinNumber === pin.number;
                const isUnitHL = highlightedPins.has(pin.number);
                return (
                  <tr
                    key={pin.id}
                    onClick={() => handleSelectPin(pin.number)}
                    className={cn(
                      "cursor-pointer transition-colors",
                      isSelected
                        ? "bg-[#3B82F6]/25"
                        : isUnitHL
                          ? "bg-[#3B82F6]/12"
                          : "hover:bg-[#151D27]",
                    )}
                  >
                    <td className="px-1 py-1 text-[#64748B] tabular-nums">{pin.number}</td>
                    <td className={cn("px-1 py-1 text-[#E5E7EB]", pin.activeLow && "overline")}>
                      {pin.name}
                    </td>
                    <td className="px-1 py-1 text-[#94A3B8]">
                      {pinToUnitMap[pin.number]?.label ?? (pin.number === definition.vccPin || pin.number === definition.gndPin ? "PWR" : "—")}
                    </td>
                    {bbPlacement && bbTopology && (
                      <td className="px-1 py-1 text-[#CBD5E1]">
                        {(() => {
                          const hid = bbPlacement.pinHoles[pin.id];
                          const h = hid ? bbTopology.holeById.get(hid) : undefined;
                          return h ? formatHoleLabel(h) : hid ?? "—";
                        })()}
                      </td>
                    )}
                    <td className="px-1 py-1">
                      {net ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const wireIds = project.wires
                              .filter((w) => w.netId === net.id)
                              .map((w) => w.id);
                            if (wireIds.length > 0) selectWires(wireIds, false);
                          }}
                          className="rounded-[2px] border border-[#3B82F6]/35 bg-[#3B82F6]/12 px-1 py-px text-[9px] text-[#60A5FA]"
                        >
                          {net.name}
                        </button>
                      ) : (
                        <span className="text-[#475569]">open</span>
                      )}
                    </td>
                    <td className={cn("px-1 py-1 text-right font-semibold", logicTextClass(val))}>
                      {val !== null ? String(val) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Diagnostics */}
      <section className="space-y-1.5 border-t border-[#1E2937] pt-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          Validation Diagnostics ({validationIssues.length})
        </h3>
        {validationIssues.length === 0 ? (
          <div className="flex items-center gap-1.5 rounded-[3px] border border-[#22C55E]/30 bg-[#22C55E]/10 px-2 py-1.5 text-[10px] text-[#4ADE80]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>No IC validation issues detected.</span>
          </div>
        ) : (
          <div className="space-y-1">
            {validationIssues.map((issue) => (
              <div
                key={issue.id}
                className={cn(
                  "flex items-start gap-1.5 rounded-[3px] border px-2 py-1.5 text-[10px] leading-snug",
                  issue.severity === "error"
                    ? "border-[#EF4444]/35 bg-[#EF4444]/10 text-[#FCA5A5]"
                    : "border-[#F59E0B]/30 bg-[#F59E0B]/8 text-[#FDE68A]",
                )}
              >
                {issue.severity === "error" ? (
                  <XCircle className="mt-0.5 h-3 w-3 shrink-0 text-[#EF4444]" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[#F59E0B]" />
                )}
                <span>
                  <span className="font-mono font-semibold">{issue.code}:</span> {issue.message}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <Button
        variant="danger"
        size="xs"
        className="w-full"
        onClick={() => {
          const { removedWires } = deleteElements([component.id], []);
          clearSelection();
          appendLog(
            "info",
            "EDIT",
            `Deleted ${component.name}${removedWires > 0 ? ` and ${removedWires} connected wire(s)` : ""}.`,
          );
        }}
      >
        <Trash2 className="h-3 w-3" />
        Delete IC Package
      </Button>
    </div>
  );
}
