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
import {
  buildBreadboardTopology,
  coordToNearestHole,
  formatHoleLabel,
  getOccupiedHoleMap,
  LOWER_ROWS,
  UPPER_ROWS,
  type BreadboardHole,
} from "./index";
import { useCircuitStore } from "../../store/circuitStore";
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

function jumperArcPath(a: Position, b: Position): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const lift = Math.min(48, Math.max(18, dist * 0.2));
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
  const placeComponentOnBreadboard = useCircuitStore((s) => s.placeComponentOnBreadboard);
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
  const [cursorWorld, setCursorWorld] = useState<Position | null>(null);
  const [draggingCompId, setDraggingCompId] = useState<string | null>(null);
  const [dropHoleId, setDropHoleId] = useState<string | null>(null);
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

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    onViewportMouseMove(event);
    const world = toWorld(event.clientX, event.clientY);
    setCursorWorld(world);
    onCursorWorldChange(world);
    if (!world) return;
    const nearest = coordToNearestHole(topology, world, 12);
    setHoveredHoleId(nearest?.id ?? null);
  };

  const handleMouseUp = () => {
    if (draggingCompId && hoveredHoleId) {
      const res = placeComponentOnBreadboard(draggingCompId, hoveredHoleId);
      if (!res.ok) {
        appendLog("warn", "BREADBOARD", res.error ?? "Cannot place component there.");
      } else {
        appendLog("info", "BREADBOARD", `Moved component to ${hoveredHoleId}.`);
      }
    }
    setDraggingCompId(null);
    onViewportMouseUp();
  };

  const handleHoleClick = (event: MouseEvent<SVGCircleElement>, hole: BreadboardHole) => {
    if (activeTool === "pan" || spacePressed) return;
    event.stopPropagation();

    if (activeTool === "wire" || activeJumperSourceHoleId) {
      if (!activeJumperSourceHoleId) {
        setActiveJumperSourceHole(hole.id);
        appendLog("info", "JUMPER", `Started jumper at ${formatHoleLabel(hole)}. Click destination hole.`);
        return;
      }
      const nextColor =
        JUMPER_PALETTE[project.breadboard.jumpers.length % JUMPER_PALETTE.length];
      const res = addBreadboardJumper(activeJumperSourceHoleId, hole.id, nextColor);
      if (!res.ok) {
        appendLog("warn", "JUMPER", res.error ?? "Invalid jumper connection.");
        return;
      }
      const srcHole = topology.holeById.get(activeJumperSourceHoleId);
      appendLog(
        "info",
        "JUMPER",
        `Connected jumper ${srcHole ? formatHoleLabel(srcHole) : activeJumperSourceHoleId} ↔ ${formatHoleLabel(hole)}.`,
      );
      setActiveJumperSourceHole(null);
      if (res.jumper) selectJumper(res.jumper.id);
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

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes(DEVL_DRAG_MIME) && !draggedCatalogType) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    const world = toWorld(event.clientX, event.clientY);
    if (!world) return;
    const nearest = coordToNearestHole(topology, world, 16);
    setDropHoleId(nearest?.id ?? null);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const targetHoleId = dropHoleId;
    setDropHoleId(null);
    const type =
      event.dataTransfer.getData(DEVL_DRAG_MIME) ||
      event.dataTransfer.getData("text/plain") ||
      draggedCatalogType;
    setDraggedCatalogType(null);
    if (!type || !targetHoleId) return;

    const res = addAndPlaceOnBreadboard(type, targetHoleId);
    if (!res.ok) {
      appendLog("warn", "BREADBOARD", res.error ?? "Could not place component at target hole.");
      return;
    }
    if (res.component) {
      selectComponents([res.component.id], false);
      appendLog("info", "BREADBOARD", `Placed ${res.component.name} at ${targetHoleId}.`);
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

  const jumperSourceHole = activeJumperSourceHoleId
    ? topology.holeById.get(activeJumperSourceHoleId)
    : undefined;
  const jumperPreviewEnd =
    hoveredHoleId && topology.holeById.has(hoveredHoleId)
      ? topology.holeById.get(hoveredHoleId)?.position ?? cursorWorld
      : cursorWorld;

  const renderPlacedComponent = (comp: CircuitComponent) => {
    const placement = project.breadboard.placements[comp.id];
    if (!placement) return null;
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
          setDraggingCompId(comp.id);
        }}
      >
        {/* Metallic leads into occupied holes */}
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
            {/* Physical DIP Package straddling central ravine */}
            <rect
              x={minX - 8}
              y={minY + 4}
              width={maxX - minX + 16}
              height={maxY - minY - 8}
              rx="3"
              fill="#151D27"
              stroke={selected ? "#3B82F6" : "#475569"}
              strokeWidth={selected ? "2" : "1.4"}
            />
            {/* Orientation notch (left for 0°, right for 180°) */}
            <path
              d={
                placement.orientation === 0
                  ? `M ${minX - 8} ${cy - 7} A 7 7 0 0 1 ${minX - 8} ${cy + 7}`
                  : `M ${maxX + 8} ${cy - 7} A 7 7 0 0 0 ${maxX + 8} ${cy + 7}`
              }
              fill="#0B0F14"
              stroke={selected ? "#3B82F6" : "#475569"}
              strokeWidth="1.2"
            />
            {/* Pin-1 dot */}
            <circle
              cx={placement.orientation === 0 ? minX : maxX}
              cy={placement.orientation === 0 ? maxY - 11 : minY + 11}
              r="2.2"
              fill="#3B82F6"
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
                  ? "#3B82F6"
                  : ledState?.status === "on"
                    ? "#22C55E"
                    : probeVal !== undefined
                      ? LOGIC_COLOR[probeVal]
                      : comp.type === "power-vcc"
                        ? "#EF4444"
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
                <rect x={cx - 14} y={minY - 22} width="28" height="10" rx="2" fill="#0B0F14" stroke="#3B82F6" strokeWidth="0.9" />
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
        setCursorWorld(null);
        onCursorWorldChange(null);
        onViewportMouseUp();
      }}
      onDragOver={handleDragOver}
      onDragLeave={() => setDropHoleId(null)}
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

          {/* Central DIP Ravine (electrically isolates rows a..e from f..j) */}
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
                          ? "rgba(59,130,246,0.3)"
                          : isDropTarget
                            ? "rgba(34,197,94,0.28)"
                            : "rgba(59,130,246,0.16)"
                      }
                      stroke={isDropTarget ? "#22C55E" : "#3B82F6"}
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

          {/* Placed Components */}
          <g data-layer="breadboard-components">
            {project.components.map(renderPlacedComponent)}
          </g>

          {/* Jumper Wires */}
          <g data-layer="breadboard-jumpers">
            {project.breadboard.jumpers.map((jumper) => {
              const fromHole = topology.holeById.get(jumper.fromHoleId);
              const toHole = topology.holeById.get(jumper.toHoleId);
              if (!fromHole || !toHole) return null;
              const d = jumperArcPath(fromHole.position, toHole.position);
              const isSelected = selectedJumperId === jumper.id;
              const netId = stripToNet.get(fromHole.stripId);
              const isConflicted = netId ? (simResult?.conflictedNetIds.includes(netId) ?? false) : false;
              const netVal = netId && simResult ? simResult.netValues[netId] : undefined;
              const color = isSelected
                ? "#60A5FA"
                : isConflicted
                  ? "#EF4444"
                  : netVal !== undefined
                    ? LOGIC_COLOR[netVal]
                    : jumper.color ?? "#3B82F6";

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
                  <circle cx={fromHole.position.x} cy={fromHole.position.y} r="3" fill={color} stroke="#0B0F14" strokeWidth="1" pointerEvents="none" />
                  <circle cx={toHole.position.x} cy={toHole.position.y} r="3" fill={color} stroke="#0B0F14" strokeWidth="1" pointerEvents="none" />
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
                      Jumper {formatHoleLabel(fromHole)} ↔ {formatHoleLabel(toHole)}
                      {jumper.label ? ` (${jumper.label})` : ""}
                    </title>
                  </path>
                </g>
              );
            })}

            {/* Live Jumper Drawing Preview */}
            {jumperSourceHole && jumperPreviewEnd && (
              <path
                d={jumperArcPath(jumperSourceHole.position, jumperPreviewEnd)}
                fill="none"
                stroke="#3B82F6"
                strokeWidth="2"
                strokeDasharray="4 3"
                pointerEvents="none"
              />
            )}
          </g>
        </g>
      </svg>

      {/* Active Jumper Mode Banner */}
      {activeJumperSourceHoleId && jumperSourceHole && (
        <div className="pointer-events-none absolute top-2.5 left-1/2 z-20 -translate-x-1/2 rounded-[3px] border border-[#3B82F6]/50 bg-[#111821]/95 px-2.5 py-1 font-mono text-[10px] text-[#93C5FD]">
          Jumper from <span className="font-semibold text-[#E5E7EB]">{formatHoleLabel(jumperSourceHole)}</span> — click destination hole (Esc or right-click cancels)
        </div>
      )}

      {/* Drag Hint */}
      {draggingCompId && !isPanning && (
        <div className="pointer-events-none absolute top-2.5 right-3 z-20 rounded-[3px] border border-[#263342] bg-[#111821]/95 px-2 py-1 font-mono text-[10px] text-[#94A3B8]">
          {hoveredHoleId ? `Drop on ${hoveredHoleId}` : "Drag over a valid hole"}
        </div>
      )}
    </div>
  );
}
