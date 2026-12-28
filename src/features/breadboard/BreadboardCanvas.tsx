import {
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
} from "react";
import { getComponentDefinition } from "../components/ComponentRegistry";
import { getIcDefinition } from "../ics";
import { computeBreadboardStripNets } from "../workspace/netModel";
import { screenToWorld } from "../workspace/geometry";
import { evaluateSevenSegment } from "../workspace/sevenSegment";
import { SevenSegmentGraphic } from "../workspace/SevenSegmentGraphic";
import {
  buildBreadboardTopology,
  coordToNearestHole,
  formatBreadboardEndpoint,
  formatHoleLabel,
  getOccupiedHoleMap,
  getOffBoardCardSize,
  getOffBoardPinOffset,
  isPinEndpointId,
  isPointInsideBreadboard,
  LOWER_ROWS,
  makePinEndpointId,
  parsePinEndpointId,
  resolveBreadboardEndpointPosition,
  UPPER_ROWS,
  type BreadboardHole,
} from "./index";
import {
  takeProjectSnapshot,
  useCircuitStore,
  type ProjectSnapshot,
} from "../../store/circuitStore";
import { useSimulationStore } from "../../store/simulationStore";
import { useUiStore } from "../../store/uiStore";
import type { CircuitComponent, LogicValue, Position } from "../../types";
import { DEVL_DRAG_MIME } from "../../components/panels/WorkspaceCanvas";

const LOGIC_COLOR: Record<LogicValue, string> = {
  1: "#10B981",
  0: "#64748B",
  X: "#F59E0B",
  Z: "#38BDF8",
};

const JUMPER_PALETTE = [
  "#38BDF8",
  "#10B981",
  "#F59E0B",
  "#F43F5E",
  "#A78BFA",
  "#2DD4BF",
  "#FB923C",
] as const;

const LED_ON_COLORS: Record<string, string> = {
  "output-led": "#EF4444",
  "output-led-red": "#EF4444",
  "output-led-green": "#22C55E",
  "output-led-amber": "#F59E0B",
  "output-led-blue": "#38BDF8",
};

export interface BreadboardCanvasProps {
  zoom: number;
  pan: Position;
  viewportSize: { width: number; height: number };
  isPanning: boolean;
  spacePressed: boolean;
  onViewportMouseDown: (event: MouseEvent<HTMLDivElement>) => void;
  onViewportMouseMove: (event: MouseEvent<HTMLDivElement>) => void;
  onViewportMouseUp: () => void;
  onCursorWorldChange: (world: Position | null) => void;
}

interface DragState {
  componentId: string;
  isOffBoard: boolean;
  offsetX: number;
  offsetY: number;
  beforeSnapshot: ProjectSnapshot;
}

function jumperArcPath(a: Position, b: Position): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const lift = Math.min(56, Math.max(18, dist * 0.2));
  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2 - lift;
  return `M ${a.x} ${a.y} Q ${midX} ${midY} ${b.x} ${b.y}`;
}

export function BreadboardCanvas({
  zoom,
  pan,
  viewportSize,
  isPanning,
  spacePressed,
  onViewportMouseDown,
  onViewportMouseMove,
  onViewportMouseUp,
  onCursorWorldChange,
}: BreadboardCanvasProps) {
  const project = useCircuitStore((s) => s.project);
  const addAndPlaceOnBreadboard = useCircuitStore((s) => s.addAndPlaceOnBreadboard);
  const addAndPlaceOffBoard = useCircuitStore((s) => s.addAndPlaceOffBoard);
  const placeComponentOnBreadboard = useCircuitStore((s) => s.placeComponentOnBreadboard);
  const placeComponentOffBoard = useCircuitStore((s) => s.placeComponentOffBoard);
  const moveOffBoardLive = useCircuitStore((s) => s.moveOffBoardLive);
  const commitSnapshotIfChanged = useCircuitStore((s) => s.commitSnapshotIfChanged);
  const addBreadboardJumper = useCircuitStore((s) => s.addBreadboardJumper);

  const simResult = useSimulationStore((s) => s.result);
  const externalInputs = useSimulationStore((s) => s.externalInputs);
  const toggleSwitchValue = useSimulationStore((s) => s.toggleSwitchValue);
  const pulseManualClock = useSimulationStore((s) => s.pulseManualClock);
  const appendLog = useSimulationStore((s) => s.appendLog);

  const activeTool = useUiStore((s) => s.activeTool);
  const selectedComponentIds = useUiStore((s) => s.selectedComponentIds);
  const selectComponents = useUiStore((s) => s.selectComponents);
  const selectedJumperId = useUiStore((s) => s.selectedJumperId);
  const selectJumper = useUiStore((s) => s.selectJumper);
  const selectedHoleId = useUiStore((s) => s.selectedHoleId);
  const selectHole = useUiStore((s) => s.selectHole);
  const activeJumperSourceHoleId = useUiStore((s) => s.activeJumperSourceHoleId);
  const setActiveJumperSourceHole = useUiStore((s) => s.setActiveJumperSourceHole);
  const draggedCatalogType = useUiStore((s) => s.draggedCatalogType);
  const setDraggedCatalogType = useUiStore((s) => s.setDraggedCatalogType);

  const [hoveredHoleId, setHoveredHoleId] = useState<string | null>(null);
  const [hoveredPinEndpointId, setHoveredPinEndpointId] = useState<string | null>(null);
  const [cursorWorld, setCursorWorld] = useState<Position | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dropHoleId, setDropHoleId] = useState<string | null>(null);
  const [dropBenchPos, setDropBenchPos] = useState<{ type: string; pos: Position } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const topology = useMemo(
    () => buildBreadboardTopology(project.breadboard.config),
    [project.breadboard.config],
  );
  const occupiedMap = useMemo(
    () => getOccupiedHoleMap(project.breadboard.placements),
    [project.breadboard.placements],
  );
  const stripToNet = useMemo(
    () => computeBreadboardStripNets(topology, project.components, project.breadboard),
    [topology, project.components, project.breadboard],
  );

  const selectedCompSet = useMemo(() => new Set(selectedComponentIds), [selectedComponentIds]);
  const scale = zoom / 100;
  const originX = viewportSize.width / 2 + pan.x;
  const originY = viewportSize.height / 2 + pan.y;

  const activeHole = hoveredHoleId
    ? topology.holeById.get(hoveredHoleId)
    : selectedHoleId
      ? topology.holeById.get(selectedHoleId)
      : undefined;
  const activeStrip = activeHole ? topology.stripById.get(activeHole.stripId) : undefined;
  const activeStripHoleSet = useMemo(
    () => new Set(activeStrip?.holeIds ?? []),
    [activeStrip],
  );

  const toWorld = (clientX: number, clientY: number): Position | null => {
    const el = svgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return screenToWorld(clientX, clientY, rect, { zoom, pan });
  };

  const completeJumperTo = (targetEndpointId: string) => {
    if (!activeJumperSourceHoleId) return;
    const nextColor =
      JUMPER_PALETTE[project.breadboard.jumpers.length % JUMPER_PALETTE.length];
    const res = addBreadboardJumper(activeJumperSourceHoleId, targetEndpointId, nextColor);
    if (!res.ok) {
      appendLog("warn", "JUMPER", res.error ?? "Invalid jumper connection.");
      return;
    }
    const srcLabel = formatBreadboardEndpoint(
      topology,
      project.components,
      activeJumperSourceHoleId,
    );
    const dstLabel = formatBreadboardEndpoint(topology, project.components, targetEndpointId);
    appendLog("info", "JUMPER", `Connected jumper ${srcLabel} ↔ ${dstLabel}.`);
    setActiveJumperSourceHole(null);
    if (res.jumper) selectJumper(res.jumper.id);
  };

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    onViewportMouseMove(event);
    const world = toWorld(event.clientX, event.clientY);
    setCursorWorld(world);
    onCursorWorldChange(world);
    if (!world) return;
    const nearest = coordToNearestHole(topology, world, 12);
    setHoveredHoleId(nearest?.id ?? null);

    if (dragState && dragState.isOffBoard) {
      const nextPos = { x: world.x - dragState.offsetX, y: world.y - dragState.offsetY };
      moveOffBoardLive(dragState.componentId, nextPos);
    }
  };

  const handleMouseUp = () => {
    if (dragState) {
      if (dragState.isOffBoard) {
        if (hoveredHoleId) {
          // User dragged benchtop component directly onto a breadboard hole -> dock it on-board!
          const res = placeComponentOnBreadboard(dragState.componentId, hoveredHoleId);
          if (!res.ok) {
            appendLog("warn", "BREADBOARD", res.error ?? "Cannot place component on that hole.");
            if (cursorWorld) {
              commitSnapshotIfChanged(dragState.beforeSnapshot);
            }
          } else {
            appendLog("info", "BREADBOARD", `Docked component onto hole ${hoveredHoleId}.`);
          }
        } else {
          const cur = project.breadboard.placements[dragState.componentId]?.position;
          if (cur) {
            moveOffBoardLive(dragState.componentId, {
              x: Math.round(cur.x / 20) * 20,
              y: Math.round(cur.y / 20) * 20,
            });
          }
          commitSnapshotIfChanged(dragState.beforeSnapshot);
        }
      } else if (hoveredHoleId) {
        const res = placeComponentOnBreadboard(dragState.componentId, hoveredHoleId);
        if (!res.ok) {
          appendLog("warn", "BREADBOARD", res.error ?? "Cannot place component there.");
        } else {
          appendLog("info", "BREADBOARD", `Moved component to ${hoveredHoleId}.`);
        }
      } else if (cursorWorld && !isPointInsideBreadboard(topology, cursorWorld, 16)) {
        // Dragged off the breadboard onto the benchtop beside it!
        const res = placeComponentOffBoard(dragState.componentId, cursorWorld);
        if (res.ok) {
          appendLog(
            "info",
            "BREADBOARD",
            "Moved component beside the breadboard. Click its terminal jack to wire a jumper.",
          );
        }
      }
      setDragState(null);
    }
    onViewportMouseUp();
  };

  const handleHoleClick = (event: MouseEvent<SVGCircleElement>, hole: BreadboardHole) => {
    if (activeTool === "pan" || spacePressed) return;
    event.stopPropagation();

    if (activeTool === "wire" || activeJumperSourceHoleId) {
      if (!activeJumperSourceHoleId) {
        setActiveJumperSourceHole(hole.id);
        appendLog(
          "info",
          "JUMPER",
          `Started jumper at ${formatHoleLabel(hole)}. Click another hole or a component terminal jack.`,
        );
        return;
      }
      completeJumperTo(hole.id);
      return;
    }

    // In Select tool, clicking an occupied hole selects its component; empty hole selects the hole/strip.
    const occ = occupiedMap.get(hole.id);
    if (occ) {
      selectComponents([occ.componentId], false);
    } else {
      selectHole(hole.id);
    }
  };

  const handlePinJackClick = (
    event: MouseEvent<SVGGElement>,
    componentId: string,
    pinId: string,
  ) => {
    if (activeTool === "pan" || spacePressed) return;
    event.stopPropagation();
    const endpointId = makePinEndpointId(componentId, pinId);
    if (!activeJumperSourceHoleId) {
      setActiveJumperSourceHole(endpointId);
      const label = formatBreadboardEndpoint(topology, project.components, endpointId);
      appendLog(
        "info",
        "JUMPER",
        `Started jumper from ${label}. Click any breadboard hole (e.g., + or - rail) or another terminal jack.`,
      );
      return;
    }
    completeJumperTo(endpointId);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes(DEVL_DRAG_MIME) && !draggedCatalogType) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    const world = toWorld(event.clientX, event.clientY);
    if (!world) return;
    const type = draggedCatalogType || "power-vcc";

    // Inside or right next to the board: snap to nearest hole.
    if (isPointInsideBreadboard(topology, world, 14)) {
      const nearest = coordToNearestHole(topology, world, 18);
      setDropHoleId(nearest?.id ?? null);
      setDropBenchPos(null);
      return;
    }

    // Anywhere outside the board: allow placing beside the breadboard!
    setDropHoleId(null);
    setDropBenchPos({
      type,
      pos: { x: Math.round(world.x / 20) * 20, y: Math.round(world.y / 20) * 20 },
    });
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const targetHoleId = dropHoleId;
    const targetBench = dropBenchPos;
    setDropHoleId(null);
    setDropBenchPos(null);
    const type =
      event.dataTransfer.getData(DEVL_DRAG_MIME) ||
      event.dataTransfer.getData("text/plain") ||
      draggedCatalogType;
    setDraggedCatalogType(null);
    if (!type) return;

    if (targetHoleId) {
      const res = addAndPlaceOnBreadboard(type, targetHoleId);
      if (!res.ok) {
        appendLog("warn", "BREADBOARD", res.error ?? "Could not place component at target hole.");
        return;
      }
      if (res.component) {
        selectComponents([res.component.id], false);
        appendLog("info", "BREADBOARD", `Placed ${res.component.name} at ${targetHoleId}.`);
      }
      return;
    }

    const dropPos = targetBench?.pos ?? toWorld(event.clientX, event.clientY);
    if (!dropPos) return;
    const orientation: 0 | 180 = dropPos.x > 0 && type.startsWith("output-") ? 180 : 0;
    const res = addAndPlaceOffBoard(type, dropPos, orientation);
    if (!res.ok) {
      appendLog("warn", "BREADBOARD", res.error ?? "Could not place component beside breadboard.");
      return;
    }
    if (res.component) {
      selectComponents([res.component.id], false);
      appendLog(
        "info",
        "BREADBOARD",
        `Placed ${res.component.name} beside the breadboard. Click its terminal jack to wire a jumper.`,
      );
    }
  };

  const snapshot = {
    components: project.components,
    wires: project.wires,
    nets: project.nets,
    breadboard: project.breadboard,
  };

  const halfCol = Math.floor(topology.config.columns / 2);
  const splitActive = topology.config.railSegmentation === "split-half";
  const splitX =
    ((topology.holeById.get(`R-top-pos-${halfCol}`)?.position.x ?? 0) +
      (topology.holeById.get(`R-top-pos-${halfCol + 1}`)?.position.x ?? 0)) /
    2;

  const boardW = topology.bounds.width;
  const boardH = topology.bounds.height;

  const jumperSourcePos = activeJumperSourceHoleId
    ? resolveBreadboardEndpointPosition(
        topology,
        project.components,
        project.breadboard.placements,
        activeJumperSourceHoleId,
      )
    : null;
  const jumperPreviewEnd = hoveredPinEndpointId
    ? resolveBreadboardEndpointPosition(
        topology,
        project.components,
        project.breadboard.placements,
        hoveredPinEndpointId,
      ) ?? cursorWorld
    : hoveredHoleId && topology.holeById.has(hoveredHoleId)
      ? topology.holeById.get(hoveredHoleId)?.position ?? cursorWorld
      : cursorWorld;

  const renderOnBoardComponent = (comp: CircuitComponent) => {
    const placement = project.breadboard.placements[comp.id];
    if (!placement || placement.kind === "offboard") return null;
    const def = getComponentDefinition(comp.type);
    const icDef = getIcDefinition(comp.type);
    const selected = selectedCompSet.has(comp.id);

    const occupiedCoords: Array<{ pinId: string; pinName: string; pinNum: number; pos: Position }> = [];
    for (const pin of comp.pins) {
      const hId = placement.pinHoles[pin.id];
      const pos = hId ? topology.holeById.get(hId)?.position : undefined;
      if (pos) {
        occupiedCoords.push({ pinId: pin.id, pinName: pin.name, pinNum: pin.number, pos });
      }
    }
    if (occupiedCoords.length === 0) return null;

    const xs = occupiedCoords.map((p) => p.pos.x);
    const ys = occupiedCoords.map((p) => p.pos.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const isDip = def?.packageType === "DIP-14" || def?.packageType === "DIP-16";
    const isSwitch = comp.type === "input-toggle" || comp.type === "input-push";
    const isManualPulse = comp.type === "input-manual-clock";
    const ledState = simResult?.ledStates[comp.id];
    const probeVal = simResult?.probeValues[comp.id];
    const swVal: LogicValue =
      simResult?.inputValues[comp.id] ??
      externalInputs[comp.id] ??
      (comp.properties.state === 1 || comp.properties.state === true ? 1 : 0);

    return (
      <g
        key={comp.id}
        data-breadboard-component={comp.id}
        className={activeTool === "wire" || activeJumperSourceHoleId ? "pointer-events-none" : "cursor-grab"}
        onMouseDown={(e) => {
          if (e.button !== 0 || activeTool === "pan" || spacePressed || activeTool === "wire") return;
          e.stopPropagation();
          selectComponents([comp.id], e.shiftKey);
          setDragState({
            componentId: comp.id,
            isOffBoard: false,
            offsetX: 0,
            offsetY: 0,
            beforeSnapshot: takeProjectSnapshot(project),
          });
        }}
      >
        {occupiedCoords.map((entry) => {
          const pinVal = simResult?.pinValues[`${comp.id}:${entry.pinId}`];
          return (
            <circle
              key={entry.pinId}
              cx={entry.pos.x}
              cy={entry.pos.y}
              r="4.2"
              fill={pinVal !== undefined ? LOGIC_COLOR[pinVal] : "#CBD5E1"}
              stroke="#0B0F14"
              strokeWidth="1.2"
            />
          );
        })}

        {isDip ? (
          <g>
            <rect
              x={minX - 8}
              y={minY + 4}
              width={maxX - minX + 16}
              height={maxY - minY - 8}
              rx="3"
              fill="#151D27"
              stroke={selected ? "#38BDF8" : "#475569"}
              strokeWidth={selected ? "2" : "1.4"}
            />
            <path
              d={
                placement.orientation === 0
                  ? `M ${minX - 8} ${cy - 7} A 7 7 0 0 1 ${minX - 8} ${cy + 7}`
                  : `M ${maxX + 8} ${cy - 7} A 7 7 0 0 0 ${maxX + 8} ${cy + 7}`
              }
              fill="#0B0F14"
              stroke={selected ? "#38BDF8" : "#475569"}
              strokeWidth="1.2"
            />
            <circle
              cx={placement.orientation === 0 ? minX : maxX}
              cy={placement.orientation === 0 ? maxY - 11 : minY + 11}
              r="2.2"
              fill="#38BDF8"
            />
            <text
              x={cx}
              y={cy + 3.5}
              textAnchor="middle"
              fill="#E5E7EB"
              fontSize="11"
              fontFamily="ui-monospace, monospace"
              fontWeight="700"
            >
              {comp.name} · {icDef?.icNumber ?? def?.model}
            </text>
          </g>
        ) : (
          <g>
            <rect
              x={minX - 10}
              y={minY - 10}
              width={Math.max(24, maxX - minX + 20)}
              height={Math.max(20, maxY - minY + 20)}
              rx="3"
              fill={
                ledState?.status === "on"
                  ? "rgba(34,197,94,0.28)"
                  : probeVal === 1
                    ? "rgba(34,197,94,0.2)"
                    : "#151D27"
              }
              stroke={
                selected
                  ? "#38BDF8"
                  : ledState?.status === "on"
                    ? "#22C55E"
                    : probeVal !== undefined
                      ? LOGIC_COLOR[probeVal]
                      : comp.type === "power-vcc"
                        ? "#F43F5E"
                        : "#475569"
              }
              strokeWidth={selected ? "2" : "1.3"}
            />
            <text
              x={cx}
              y={cy + 3}
              textAnchor="middle"
              fill="#E5E7EB"
              fontSize="8"
              fontFamily="ui-monospace, monospace"
              fontWeight="600"
            >
              {probeVal !== undefined
                ? `${comp.name}:${probeVal}`
                : ledState
                  ? `${comp.name}:${ledState.status.toUpperCase()}`
                  : isSwitch
                    ? `${comp.name}:${swVal}`
                    : `${comp.name}`}
            </text>

            {isSwitch && (
              <g
                className="cursor-pointer"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSwitchValue(comp.id, snapshot);
                }}
              >
                <rect x={cx - 12} y={minY - 22} width="24" height="10" rx="2" fill="#0B0F14" stroke={swVal === 1 ? "#22C55E" : "#35475C"} strokeWidth="0.9" />
                <text x={cx} y={minY - 14.5} textAnchor="middle" fill={swVal === 1 ? "#4ADE80" : "#94A3B8"} fontSize="6.5" fontFamily="ui-monospace, monospace" fontWeight="700">
                  {swVal === 1 ? "HIGH" : "LOW"}
                </text>
              </g>
            )}

            {isManualPulse && (
              <g
                className="cursor-pointer"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  pulseManualClock(comp.id, snapshot);
                }}
              >
                <rect x={cx - 14} y={minY - 22} width="28" height="10" rx="2" fill="#0B0F14" stroke="#38BDF8" strokeWidth="0.9" />
                <text x={cx} y={minY - 14.5} textAnchor="middle" fill="#60A5FA" fontSize="6.5" fontFamily="ui-monospace, monospace" fontWeight="700">
                  PULSE
                </text>
              </g>
            )}
          </g>
        )}
      </g>
    );
  };

  const renderOffBoardComponent = (comp: CircuitComponent) => {
    const placement = project.breadboard.placements[comp.id];
    if (!placement || placement.kind !== "offboard" || !placement.position) return null;
    const def = getComponentDefinition(comp.type);
    const { width, height } = getOffBoardCardSize(comp);
    const { x, y } = placement.position;
    const selected = selectedCompSet.has(comp.id);

    const isVcc = comp.type === "power-vcc";
    const isGnd = comp.type === "power-gnd";
    const isSwitch = comp.type === "input-toggle" || comp.type === "input-push";
    const isManualPulse = comp.type === "input-manual-clock";
    const isClockGen = comp.type === "input-clock";
    const isLed = comp.type.startsWith("output-led");
    const isSevenSeg = comp.type === "output-7seg";
    const isProbe = comp.type === "output-probe";
    const sevenSegEval = isSevenSeg ? evaluateSevenSegment(comp, simResult?.pinValues) : null;
    const ledState = simResult?.ledStates[comp.id];
    const probeVal = simResult?.probeValues[comp.id];
    const swVal: LogicValue =
      simResult?.inputValues[comp.id] ??
      externalInputs[comp.id] ??
      (comp.properties.state === 1 || comp.properties.state === true ? 1 : 0);

    const accent = isVcc
      ? "#F43F5E"
      : isGnd
        ? "#38BDF8"
        : isSwitch || isClockGen || isManualPulse
          ? "#38BDF8"
          : isSevenSeg && sevenSegEval
            ? sevenSegEval.litCount > 0
              ? sevenSegEval.color
              : "#A78BFA"
          : isLed
            ? ledState?.status === "on"
              ? LED_ON_COLORS[comp.type] ?? "#22C55E"
              : "#475569"
            : isProbe
              ? probeVal !== undefined
                ? LOGIC_COLOR[probeVal]
                : "#A78BFA"
              : "#A78BFA";

    return (
      <g
        key={comp.id}
        data-breadboard-offboard={comp.id}
        data-breadboard-component={comp.id}
        transform={`translate(${x} ${y})`}
      >
        {/* Benchtop module card */}
        <g
          className={activeTool === "wire" || activeJumperSourceHoleId ? "cursor-crosshair" : "cursor-grab"}
          onMouseDown={(e) => {
            if (e.button !== 0 || activeTool === "pan" || spacePressed || activeTool === "wire") return;
            e.stopPropagation();
            const world = toWorld(e.clientX, e.clientY);
            if (!world) return;
            selectComponents([comp.id], e.shiftKey);
            setDragState({
              componentId: comp.id,
              isOffBoard: true,
              offsetX: world.x - x,
              offsetY: world.y - y,
              beforeSnapshot: takeProjectSnapshot(project),
            });
          }}
        >
          {/* Glow halo when selected or LED ON */}
          {(selected || (isLed && ledState?.status === "on")) && (
            <rect
              x={-width / 2 - 4}
              y={-height / 2 - 4}
              width={width + 8}
              height={height + 8}
              rx="10"
              fill="none"
              stroke={selected ? "#38BDF8" : accent}
              strokeOpacity={selected ? 0.45 : 0.35}
              strokeWidth="2.5"
              pointerEvents="none"
            />
          )}

          <rect
            x={-width / 2}
            y={-height / 2}
            width={width}
            height={height}
            rx="7"
            fill="#151D27"
            stroke={selected ? "#38BDF8" : accent}
            strokeWidth={selected ? "2" : "1.5"}
          />

          {/* Top accent bar */}
          <rect
            x={-width / 2 + 1}
            y={-height / 2 + 1}
            width={width - 2}
            height="14"
            rx="6"
            fill={accent}
            fillOpacity="0.16"
            pointerEvents="none"
          />
          <text
            x={0}
            y={-height / 2 + 10.5}
            textAnchor="middle"
            fill="#E5E7EB"
            fontSize="7.5"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
            pointerEvents="none"
          >
            {isVcc
              ? `${comp.name} · +5V SUPPLY`
              : isGnd
                ? `${comp.name} · 0V GND`
                : isClockGen
                  ? `${comp.name} · CLOCK`
                  : isManualPulse
                    ? `${comp.name} · PULSE`
                    : `${comp.name} · ${def?.model ?? comp.type}`}
          </text>

          {/* Module body content */}
          {isVcc && (
            <g pointerEvents="none">
              <circle cx={-width / 2 + 18} cy={8} r="5.5" fill="#F43F5E" stroke="#0B0F14" strokeWidth="1" />
              <circle cx={-width / 2 + 18} cy={8} r="9" fill="#F43F5E" fillOpacity="0.22" />
              <text x={8} y={12} textAnchor="middle" fill="#FDA4AF" fontSize="13" fontFamily="ui-monospace, monospace" fontWeight="700">
                +5V DC
              </text>
            </g>
          )}

          {isGnd && (
            <g pointerEvents="none">
              <g transform={`translate(${-width / 2 + 20}, 6)`} stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round">
                <line x1="0" y1="-6" x2="0" y2="2" />
                <line x1="-8" y1="2" x2="8" y2="2" />
                <line x1="-5" y1="6" x2="5" y2="6" />
                <line x1="-2.5" y1="10" x2="2.5" y2="10" />
              </g>
              <text x={12} y={12} textAnchor="middle" fill="#7DD3FC" fontSize="12" fontFamily="ui-monospace, monospace" fontWeight="700">
                0V GND
              </text>
            </g>
          )}

          {isSwitch && (
            <g
              className="cursor-pointer"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                toggleSwitchValue(comp.id, snapshot);
              }}
            >
              <rect
                x={-34}
                y={-2}
                width="68"
                height="20"
                rx="4"
                fill={swVal === 1 ? "rgba(16,185,129,0.22)" : "#0B0F14"}
                stroke={swVal === 1 ? "#10B981" : "#475569"}
                strokeWidth="1.2"
              />
              <text
                x={0}
                y={11.5}
                textAnchor="middle"
                fill={swVal === 1 ? "#4ADE80" : "#CBD5E1"}
                fontSize="9.5"
                fontFamily="ui-monospace, monospace"
                fontWeight="700"
              >
                {swVal === 1 ? "HIGH (1)" : "LOW (0)"}
              </text>
            </g>
          )}

          {isManualPulse && (
            <g
              className="cursor-pointer"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                pulseManualClock(comp.id, snapshot);
              }}
            >
              <rect
                x={-36}
                y={-2}
                width="72"
                height="20"
                rx="4"
                fill="rgba(56,189,248,0.18)"
                stroke="#38BDF8"
                strokeWidth="1.2"
              />
              <text
                x={0}
                y={11.5}
                textAnchor="middle"
                fill="#7DD3FC"
                fontSize="9.5"
                fontFamily="ui-monospace, monospace"
                fontWeight="700"
              >
                PULSE CLK
              </text>
            </g>
          )}

          {isClockGen && (
            <text x={0} y={12} textAnchor="middle" fill="#7DD3FC" fontSize="10" fontFamily="ui-monospace, monospace" fontWeight="600" pointerEvents="none">
              {String(comp.properties.frequencyHz ?? 1)} Hz
            </text>
          )}

          {isLed && (
            <g pointerEvents="none">
              <circle
                cx={-18}
                cy={8}
                r="8"
                fill={ledState?.status === "on" ? accent : "#0B0F14"}
                stroke={accent}
                strokeWidth="1.6"
              />
              <text x={14} y={11.5} textAnchor="middle" fill="#E5E7EB" fontSize="9.5" fontFamily="ui-monospace, monospace" fontWeight="700">
                {ledState ? ledState.status.toUpperCase() : "LED"}
              </text>
            </g>
          )}

          {isSevenSeg && sevenSegEval && (
            <g pointerEvents="none">
              <text
                x={14}
                y={-height / 2 + 27}
                textAnchor="middle"
                fill="#94A3B8"
                fontSize="7.5"
                fontFamily="ui-monospace, monospace"
                fontWeight="700"
              >
                {sevenSegEval.common === "anode" ? "Common Anode" : "Common Cathode"}
                {sevenSegEval.decodedChar !== null ? ` · ${sevenSegEval.decodedChar}` : ""}
              </text>
              <SevenSegmentGraphic evaluation={sevenSegEval} cx={12} cy={14} scale={1.12} />
            </g>
          )}

          {isProbe && (
            <g pointerEvents="none">
              <rect
                x={-28}
                y={-3}
                width="56"
                height="20"
                rx="4"
                fill="#0B0F14"
                stroke={probeVal !== undefined ? LOGIC_COLOR[probeVal] : "#475569"}
                strokeWidth="1.2"
              />
              <text
                x={0}
                y={11}
                textAnchor="middle"
                fill={probeVal !== undefined ? LOGIC_COLOR[probeVal] : "#94A3B8"}
                fontSize="12"
                fontFamily="ui-monospace, monospace"
                fontWeight="700"
              >
                {probeVal !== undefined ? String(probeVal) : "—"}
              </text>
            </g>
          )}

          {!isVcc && !isGnd && !isSwitch && !isManualPulse && !isClockGen && !isLed && !isSevenSeg && !isProbe && (
            <text x={0} y={10} textAnchor="middle" fill="#94A3B8" fontSize="8.5" fontFamily="ui-monospace, monospace" pointerEvents="none">
              {def?.packageType === "DIP-14" || def?.packageType === "DIP-16"
                ? `${def.packageType} (bench)`
                : "Bench Module"}
            </text>
          )}
        </g>

        {/* Interactive Banana Jack Terminal Pins for Jumper Wiring */}
        {comp.pins.map((pin) => {
          const offset = getOffBoardPinOffset(comp, pin.id, placement.orientation);
          const endpointId = makePinEndpointId(comp.id, pin.id);
          const isSrc = activeJumperSourceHoleId === endpointId;
          const isHover = hoveredPinEndpointId === endpointId;
          const pinVal = simResult?.pinValues[`${comp.id}:${pin.id}`];
          const jackColor = isSrc
            ? "#38BDF8"
            : pinVal !== undefined
              ? LOGIC_COLOR[pinVal]
              : isVcc
                ? "#F43F5E"
                : isGnd
                  ? "#38BDF8"
                  : "#CBD5E1";
          const edgeX = offset.x > 0 ? width / 2 : -width / 2;

          return (
            <g
              key={pin.id}
              data-offboard-pin={endpointId}
              className="cursor-crosshair"
              onMouseEnter={() => setHoveredPinEndpointId(endpointId)}
              onMouseLeave={() =>
                setHoveredPinEndpointId((cur) => (cur === endpointId ? null : cur))
              }
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => handlePinJackClick(e, comp.id, pin.id)}
            >
              <line
                x1={edgeX}
                y1={offset.y}
                x2={offset.x}
                y2={offset.y}
                stroke="#64748B"
                strokeWidth="2"
                pointerEvents="none"
              />
              {(isSrc || isHover) && (
                <circle
                  cx={offset.x}
                  cy={offset.y}
                  r="9"
                  fill={isSrc ? "rgba(56,189,248,0.28)" : "rgba(16,185,129,0.22)"}
                  stroke={isSrc ? "#38BDF8" : "#10B981"}
                  strokeWidth="1.2"
                  pointerEvents="none"
                />
              )}
              <circle
                cx={offset.x}
                cy={offset.y}
                r="5"
                fill={jackColor}
                stroke="#0B0F14"
                strokeWidth="1.6"
                pointerEvents="none"
              />
              <circle cx={offset.x} cy={offset.y} r="11" fill="transparent">
                <title>
                  {comp.name}.{pin.name} — click to start or finish a jumper wire
                </title>
              </circle>
              {comp.pins.length > 1 && (
                <text
                  x={offset.x > 0 ? width / 2 - 4 : -width / 2 + 4}
                  y={offset.y + 3}
                  textAnchor={offset.x > 0 ? "end" : "start"}
                  fill="#94A3B8"
                  fontSize="6.5"
                  fontFamily="ui-monospace, monospace"
                  pointerEvents="none"
                >
                  {pin.name}
                </text>
              )}
            </g>
          );
        })}
      </g>
    );
  };

  const ghostDef = dropBenchPos ? getComponentDefinition(dropBenchPos.type) : undefined;

  return (
    <div
      data-testid="breadboard-viewport"
      onMouseDown={(e) => {
        if (e.button === 2 && activeJumperSourceHoleId) {
          e.preventDefault();
          setActiveJumperSourceHole(null);
          return;
        }
        onViewportMouseDown(e);
      }}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        setHoveredHoleId(null);
        setHoveredPinEndpointId(null);
        setCursorWorld(null);
        onCursorWorldChange(null);
        onViewportMouseUp();
      }}
      onDragOver={handleDragOver}
      onDragLeave={() => {
        setDropHoleId(null);
        setDropBenchPos(null);
      }}
      onDrop={handleDrop}
      className="relative flex h-full w-full flex-1 overflow-hidden bg-[#0B0F14] select-none"
    >
      <svg
        ref={svgRef}
        data-testid="breadboard-svg"
        className="h-full w-full"
        aria-label="Physical breadboard canvas"
      >
        <g transform={`translate(${originX} ${originY}) scale(${scale})`}>
          {/* Chassis */}
          <rect
            x={-boardW / 2}
            y={-boardH / 2}
            width={boardW}
            height={boardH}
            rx="8"
            fill="#111821"
            stroke="#263342"
            strokeWidth="2"
          />

          {/* Top & Bottom Power Rail Channels */}
          {topology.config.includeTopRail && (
            <g>
              <line x1={-boardW / 2 + 26} y1={-163} x2={splitActive ? splitX - 8 : boardW / 2 - 26} y2={-163} stroke="#EF4444" strokeOpacity="0.65" strokeWidth="1.6" />
              <line x1={-boardW / 2 + 26} y1={-141} x2={splitActive ? splitX - 8 : boardW / 2 - 26} y2={-141} stroke="#3B82F6" strokeOpacity="0.65" strokeWidth="1.6" />
              {splitActive && (
                <>
                  <line x1={splitX + 8} y1={-163} x2={boardW / 2 - 26} y2={-163} stroke="#EF4444" strokeOpacity="0.65" strokeWidth="1.6" />
                  <line x1={splitX + 8} y1={-141} x2={boardW / 2 - 26} y2={-141} stroke="#3B82F6" strokeOpacity="0.65" strokeWidth="1.6" />
                </>
              )}
            </g>
          )}
          {topology.config.includeBottomRail && (
            <g>
              <line x1={-boardW / 2 + 26} y1={141} x2={splitActive ? splitX - 8 : boardW / 2 - 26} y2={141} stroke="#EF4444" strokeOpacity="0.65" strokeWidth="1.6" />
              <line x1={-boardW / 2 + 26} y1={163} x2={splitActive ? splitX - 8 : boardW / 2 - 26} y2={163} stroke="#3B82F6" strokeOpacity="0.65" strokeWidth="1.6" />
              {splitActive && (
                <>
                  <line x1={splitX + 8} y1={141} x2={boardW / 2 - 26} y2={141} stroke="#EF4444" strokeOpacity="0.65" strokeWidth="1.6" />
                  <line x1={splitX + 8} y1={163} x2={boardW / 2 - 26} y2={163} stroke="#3B82F6" strokeOpacity="0.65" strokeWidth="1.6" />
                </>
              )}
            </g>
          )}

          {/* Split-rail visual isolation indicator */}
          {splitActive && (
            <g pointerEvents="none">
              <line x1={splitX} y1={-176} x2={splitX} y2={-128} stroke="#F59E0B" strokeOpacity="0.5" strokeDasharray="3 2" strokeWidth="1" />
              <line x1={splitX} y1={128} x2={splitX} y2={176} stroke="#F59E0B" strokeOpacity="0.5" strokeDasharray="3 2" strokeWidth="1" />
            </g>
          )}

          {/* Central DIP Ravine */}
          <rect
            x={-boardW / 2 + 16}
            y={-11}
            width={boardW - 32}
            height={22}
            rx="2"
            fill="#0B0F14"
            stroke="#1E2937"
            strokeWidth="1"
          />

          {/* Row Labels */}
          {[...UPPER_ROWS, ...LOWER_ROWS].map((row) => {
            const sample = topology.holeById.get(`T-1-${row}`);
            if (!sample) return null;
            return (
              <g key={row} pointerEvents="none">
                <text x={-boardW / 2 + 22} y={sample.position.y + 3} textAnchor="middle" fill="#64748B" fontSize="8" fontFamily="ui-monospace, monospace">
                  {row}
                </text>
                <text x={boardW / 2 - 22} y={sample.position.y + 3} textAnchor="middle" fill="#64748B" fontSize="8" fontFamily="ui-monospace, monospace">
                  {row}
                </text>
              </g>
            );
          })}

          {/* Column Index Labels */}
          {[1, 5, 10, 15, 20, 25, 30]
            .filter((c) => c <= topology.config.columns)
            .map((col) => {
              const topHole = topology.holeById.get(`T-${col}-a`);
              const botHole = topology.holeById.get(`T-${col}-j`);
              if (!topHole || !botHole) return null;
              return (
                <g key={col} pointerEvents="none">
                  <text x={topHole.position.x} y={topHole.position.y - 12} textAnchor="middle" fill="#64748B" fontSize="7.5" fontFamily="ui-monospace, monospace">
                    {col}
                  </text>
                  <text x={botHole.position.x} y={botHole.position.y + 18} textAnchor="middle" fill="#64748B" fontSize="7.5" fontFamily="ui-monospace, monospace">
                    {col}
                  </text>
                </g>
              );
            })}

          {/* Physical Holes + Connected Strip Highlighting */}
          <g data-layer="breadboard-holes">
            {topology.holes.map((hole) => {
              const isOccupied = occupiedMap.has(hole.id);
              const isStripActive = activeStripHoleSet.has(hole.id);
              const isDropTarget = dropHoleId === hole.id;
              const isJumperSrc = activeJumperSourceHoleId === hole.id;
              const netId = stripToNet.get(hole.stripId);
              const netVal = netId && simResult ? simResult.netValues[netId] : undefined;

              return (
                <g key={hole.id} data-hole-id={hole.id}>
                  {(isStripActive || isDropTarget || isJumperSrc) && (
                    <rect
                      x={hole.position.x - 6.5}
                      y={hole.position.y - 6.5}
                      width="13"
                      height="13"
                      rx="2"
                      fill={
                        isJumperSrc
                          ? "rgba(56,189,248,0.3)"
                          : isDropTarget
                            ? "rgba(34,197,94,0.28)"
                            : "rgba(56,189,248,0.16)"
                      }
                      stroke={isDropTarget ? "#22C55E" : "#38BDF8"}
                      strokeWidth="0.9"
                      pointerEvents="none"
                    />
                  )}
                  <rect
                    x={hole.position.x - 3.6}
                    y={hole.position.y - 3.6}
                    width="7.2"
                    height="7.2"
                    rx="1"
                    fill="#0B0F14"
                    stroke={
                      netVal !== undefined
                        ? LOGIC_COLOR[netVal]
                        : isOccupied
                          ? "#94A3B8"
                          : "#2F3F52"
                    }
                    strokeWidth={netVal !== undefined || isOccupied ? "1.3" : "0.9"}
                    pointerEvents="none"
                  />
                  <circle
                    cx={hole.position.x}
                    cy={hole.position.y}
                    r="8.5"
                    fill="transparent"
                    className={activeTool === "pan" || spacePressed ? "cursor-grab" : "cursor-crosshair"}
                    onClick={(e) => handleHoleClick(e, hole)}
                  >
                    <title>
                      {formatHoleLabel(hole)} ({hole.stripId}
                      {netId ? ` · net ${project.nets.find((n) => n.id === netId)?.name ?? netId}` : ""}
                      {netVal !== undefined ? ` · val=${netVal}` : ""})
                    </title>
                  </circle>
                </g>
              );
            })}
          </g>

          {/* Off-board Benchtop Drop Ghost */}
          {dropBenchPos && (
            <g
              pointerEvents="none"
              transform={`translate(${dropBenchPos.pos.x} ${dropBenchPos.pos.y})`}
            >
              <rect
                x={-56}
                y={-28}
                width="112"
                height="56"
                rx="7"
                fill="rgba(56,189,248,0.12)"
                stroke="#38BDF8"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
              <text
                x={0}
                y={3}
                textAnchor="middle"
                fill="#7DD3FC"
                fontSize="9"
                fontFamily="ui-monospace, monospace"
              >
                + {ghostDef?.model ?? dropBenchPos.type}
              </text>
            </g>
          )}

          {/* On-Board Plugged Components */}
          <g data-layer="breadboard-components">
            {project.components.map(renderOnBoardComponent)}
          </g>

          {/* Off-Board Benchtop Modules Placed Beside the Breadboard */}
          <g data-layer="breadboard-offboard">
            {project.components.map(renderOffBoardComponent)}
          </g>

          {/* Jumper Wires (Hole↔Hole, Pin↔Hole, Pin↔Pin) */}
          <g data-layer="breadboard-jumpers">
            {project.breadboard.jumpers.map((jumper) => {
              const fromPos = resolveBreadboardEndpointPosition(
                topology,
                project.components,
                project.breadboard.placements,
                jumper.fromHoleId,
              );
              const toPos = resolveBreadboardEndpointPosition(
                topology,
                project.components,
                project.breadboard.placements,
                jumper.toHoleId,
              );
              if (!fromPos || !toPos) return null;

              const d = jumperArcPath(fromPos, toPos);
              const isSelected = selectedJumperId === jumper.id;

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
              const isConflicted = netId ? (simResult?.conflictedNetIds.includes(netId) ?? false) : false;
              const netVal = netId && simResult ? simResult.netValues[netId] : undefined;
              const color = isSelected
                ? "#38BDF8"
                : isConflicted
                  ? "#F43F5E"
                  : netVal !== undefined
                    ? LOGIC_COLOR[netVal]
                    : jumper.color ?? "#38BDF8";

              const fromLabel = formatBreadboardEndpoint(
                topology,
                project.components,
                jumper.fromHoleId,
              );
              const toLabel = formatBreadboardEndpoint(
                topology,
                project.components,
                jumper.toHoleId,
              );

              return (
                <g key={jumper.id} data-jumper-id={jumper.id}>
                  <path d={d} fill="none" stroke="#0B0F14" strokeWidth={isSelected ? 6 : 4.6} strokeLinecap="round" pointerEvents="none" />
                  <path
                    d={d}
                    fill="none"
                    stroke={color}
                    strokeWidth={isSelected ? 2.8 : 2.1}
                    strokeDasharray={isConflicted ? "5 3" : netVal === "Z" ? "3 3" : undefined}
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                  <circle cx={fromPos.x} cy={fromPos.y} r="3" fill={color} stroke="#0B0F14" strokeWidth="1" pointerEvents="none" />
                  <circle cx={toPos.x} cy={toPos.y} r="3" fill={color} stroke="#0B0F14" strokeWidth="1" pointerEvents="none" />
                  <path
                    d={d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth="11"
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      selectJumper(jumper.id);
                    }}
                  >
                    <title>
                      Jumper {fromLabel} ↔ {toLabel}
                      {jumper.label ? ` (${jumper.label})` : ""}
                    </title>
                  </path>
                </g>
              );
            })}

            {/* Live Jumper Drawing Preview */}
            {jumperSourcePos && jumperPreviewEnd && (
              <path
                d={jumperArcPath(jumperSourcePos, jumperPreviewEnd)}
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2"
                strokeDasharray="4 3"
                pointerEvents="none"
              />
            )}
          </g>
        </g>
      </svg>

      {/* Active Jumper Mode Banner */}
      {activeJumperSourceHoleId && jumperSourcePos && (
        <div className="pointer-events-none absolute top-2.5 left-1/2 z-20 -translate-x-1/2 rounded-[5px] border border-[#38BDF8]/50 bg-[#131C2E]/95 px-2.5 py-1 font-mono text-[10px] text-[#7DD3FC]">
          Jumper from{" "}
          <span className="font-semibold text-[#E5E7EB]">
            {formatBreadboardEndpoint(topology, project.components, activeJumperSourceHoleId)}
          </span>{" "}
          — click a {isPinEndpointId(activeJumperSourceHoleId) ? "breadboard hole or pin" : "hole or module jack"} (Esc / right-click cancels)
        </div>
      )}

      {/* Drag Hint */}
      {dragState && !isPanning && (
        <div className="pointer-events-none absolute top-2.5 right-3 z-20 rounded-[4px] border border-[#263342] bg-[#131C2E]/95 px-2 py-1 font-mono text-[10px] text-[#94A3B8]">
          {hoveredHoleId
            ? `Drop onto hole ${hoveredHoleId}`
            : cursorWorld && !isPointInsideBreadboard(topology, cursorWorld, 16)
              ? "Drop beside the breadboard"
              : "Drag over a hole or outside the board"}
        </div>
      )}
    </div>
  );
}
