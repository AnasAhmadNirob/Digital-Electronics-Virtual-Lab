import type { MouseEvent } from "react";
import type { CircuitComponent, LogicValue, PinReference, Position, Wire } from "../../types";
import { getPinWorldAnchor } from "./componentLayout";
import {
  buildOrthogonalPoints,
  computeCrossoverBridges,
  pointsToSvgPath,
  pointsToSvgPathWithBridges,
  polylineLabelAnchor,
  type BendOrientation,
  type PinSide,
} from "./geometry";
import { pinKey } from "./netModel";

const NET_LOGIC_COLOR: Record<LogicValue, string> = {
  1: "#10B981",
  0: "#64748B",
  X: "#F59E0B",
  Z: "#38BDF8",
};

export interface WireLayerProps {
  components: readonly CircuitComponent[];
  wires: readonly Wire[];
  selectedWireIds: readonly string[];
  activeWireSource: PinReference | null;
  activeWireWaypoints: readonly Position[];
  hoveredPin: PinReference | null;
  previewEnd: Position | null;
  previewInvalid: boolean;
  bendOrientation?: BendOrientation;
  magneticPin?: PinReference | null;
  draggingBend?: { wireId: string; index: number; position: Position } | null;
  netValues?: Readonly<Record<string, LogicValue>>;
  conflictedNetIds?: readonly string[];
  onWireClick: (event: MouseEvent<SVGPathElement>, wireId: string) => void;
  onWireDoubleClick?: (event: MouseEvent<SVGPathElement>, wireId: string) => void;
  onBendMouseDown?: (event: MouseEvent<SVGCircleElement>, wireId: string, index: number) => void;
  onBendRemove?: (event: MouseEvent<SVGCircleElement>, wireId: string, index: number) => void;
}

function guessEndSide(start: Position, end: Position): PinSide {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? "left" : "right";
  }
  return dy >= 0 ? "top" : "bottom";
}

export function WireLayer({
  components,
  wires,
  selectedWireIds,
  activeWireSource,
  activeWireWaypoints,
  hoveredPin,
  previewEnd,
  previewInvalid,
  bendOrientation = "horizontal",
  magneticPin = null,
  draggingBend = null,
  netValues,
  conflictedNetIds,
  onWireClick,
  onWireDoubleClick,
  onBendMouseDown,
  onBendRemove,
}: WireLayerProps) {
  const selectedWireSet = new Set(selectedWireIds);
  const conflictSet = new Set(conflictedNetIds ?? []);
  const selectedNetIds = new Set<string>();
  for (const wire of wires) {
    if (selectedWireSet.has(wire.id) && wire.netId) {
      selectedNetIds.add(wire.netId);
    }
  }

  // Count how many wires touch each pin so junctions show cleanly where ≥ 2 wires share a pin.
  const pinWireDegree = new Map<string, number>();
  for (const wire of wires) {
    const sk = pinKey(wire.source);
    const tk = pinKey(wire.target);
    pinWireDegree.set(sk, (pinWireDegree.get(sk) ?? 0) + 1);
    pinWireDegree.set(tk, (pinWireDegree.get(tk) ?? 0) + 1);
  }

  // Compute live preview wire path (including any manually dropped bend waypoints & magnetic target snap).
  let previewPath: string | null = null;
  const activeTargetPin = hoveredPin ?? magneticPin;
  let snapRingPos: Position | null = null;
  if (activeWireSource && previewEnd) {
    const srcComp = components.find((c) => c.id === activeWireSource.componentId);
    const srcAnchor = srcComp ? getPinWorldAnchor(srcComp, activeWireSource.pinId) : null;
    if (srcAnchor) {
      let targetPos = previewEnd;
      let targetSide = guessEndSide(srcAnchor.position, previewEnd);
      if (activeTargetPin) {
        const dstComp = components.find((c) => c.id === activeTargetPin.componentId);
        const dstAnchor = dstComp ? getPinWorldAnchor(dstComp, activeTargetPin.pinId) : null;
        if (dstAnchor) {
          targetPos = dstAnchor.position;
          targetSide = dstAnchor.side;
          snapRingPos = dstAnchor.position;
        }
      }
      const pts = buildOrthogonalPoints(
        srcAnchor.position,
        targetPos,
        srcAnchor.side,
        targetSide,
        activeWireWaypoints.length > 0 ? activeWireWaypoints : undefined,
        bendOrientation,
      );
      previewPath = pointsToSvgPath(pts);
    }
  }

  // Precompute all placed wire polylines so unconnected crossings render jump-over arcs.
  const resolvedWires = wires
    .map((wire) => {
      const srcComp = components.find((c) => c.id === wire.source.componentId);
      const dstComp = components.find((c) => c.id === wire.target.componentId);
      if (!srcComp || !dstComp) return null;
      const srcAnchor = getPinWorldAnchor(srcComp, wire.source.pinId);
      const dstAnchor = getPinWorldAnchor(dstComp, wire.target.pinId);
      if (!srcAnchor || !dstAnchor) return null;

      const liveWaypoints =
        draggingBend && draggingBend.wireId === wire.id && wire.waypoints
          ? wire.waypoints.map((wp, idx) =>
              idx === draggingBend.index ? draggingBend.position : wp,
            )
          : wire.waypoints;

      const points = buildOrthogonalPoints(
        srcAnchor.position,
        dstAnchor.position,
        srcAnchor.side,
        dstAnchor.side,
        liveWaypoints,
      );
      return {
        wire,
        liveWaypoints,
        points,
        netKey: wire.netId ?? wire.id,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const crossoverBridges = computeCrossoverBridges(
    resolvedWires.map((rw) => ({
      wireId: rw.wire.id,
      netKey: rw.netKey,
      points: rw.points,
    })),
  );

  return (
    <g data-layer="wires">
      {resolvedWires.map(({ wire, liveWaypoints, points }) => {
        const d = pointsToSvgPathWithBridges(points, crossoverBridges.get(wire.id), 6);
        const isSelected = selectedWireSet.has(wire.id);
        const isSameNet = !isSelected && wire.netId !== undefined && selectedNetIds.has(wire.netId);
        const isConflicted = wire.netId !== undefined && conflictSet.has(wire.netId);
        const simNetVal = wire.netId !== undefined ? netValues?.[wire.netId] : undefined;
        const strokeColor = isSelected
          ? "#38BDF8"
          : isConflicted
            ? "#F43F5E"
            : simNetVal !== undefined
              ? NET_LOGIC_COLOR[simNetVal]
              : isSameNet
                ? "#60A5FA"
                : wire.color ?? "#7C8EA8";
        const labelAnchor = wire.label ? polylineLabelAnchor(points) : null;
        const showGlow = isSelected || isConflicted || simNetVal === 1 || isSameNet;

        return (
          <g key={wire.id} data-wire-id={wire.id}>
            {/* Subtle luminous glow for live HIGH, selected, or conflicted wires */}
            {showGlow && (
              <path
                d={d}
                fill="none"
                stroke={strokeColor}
                strokeOpacity={isSelected ? 0.34 : 0.22}
                strokeWidth={isSelected ? 8 : 6}
                strokeLinejoin="round"
                strokeLinecap="round"
                pointerEvents="none"
              />
            )}
            {/* Dark separation halo so crossing wires remain crisp */}
            <path
              d={d}
              fill="none"
              stroke="#0C1220"
              strokeWidth={isSelected ? 5.8 : 4.4}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
            {/* Visible orthogonal wire stroke */}
            <path
              d={d}
              fill="none"
              stroke={strokeColor}
              strokeWidth={isSelected ? 2.8 : isSameNet || isConflicted ? 2.4 : 2.1}
              strokeDasharray={isConflicted ? "5 3" : simNetVal === "Z" ? "3 3" : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
            {/* Wide invisible hit target for easy click selection & double-click bend insertion */}
            <path
              d={d}
              fill="none"
              stroke="transparent"
              strokeWidth="13"
              strokeLinejoin="round"
              strokeLinecap="round"
              className="cursor-pointer"
              onClick={(e) => onWireClick(e, wire.id)}
              onDoubleClick={(e) => onWireDoubleClick?.(e, wire.id)}
            >
              <title>
                {wire.label ? `${wire.label} — ` : ""}Click to select · Double-click to add a bend
              </title>
            </path>
            {/* Draggable bend waypoint handles on selected wires */}
            {isSelected &&
              liveWaypoints &&
              liveWaypoints.map((wp, idx) => (
                <circle
                  key={`${wire.id}-bend-${idx}`}
                  data-bend-handle={`${wire.id}:${idx}`}
                  cx={wp.x}
                  cy={wp.y}
                  r="5.2"
                  fill="#0C1220"
                  stroke="#38BDF8"
                  strokeWidth="2"
                  className="cursor-move"
                  onMouseDown={(e) => onBendMouseDown?.(e, wire.id, idx)}
                  onDoubleClick={(e) => onBendRemove?.(e, wire.id, idx)}
                  onContextMenu={(e) => onBendRemove?.(e, wire.id, idx)}
                >
                  <title>Drag to move bend #{idx + 1} · Double-click or right-click to remove</title>
                </circle>
              ))}
            {wire.label && labelAnchor && (
              <g pointerEvents="none">
                <rect
                  x={labelAnchor.x - wire.label.length * 3.1 - 5}
                  y={labelAnchor.y - 8}
                  width={wire.label.length * 6.2 + 10}
                  height="15"
                  rx="3"
                  fill="#0C1220"
                  stroke={isSelected ? "#38BDF8" : "#2B3B55"}
                  strokeWidth="1"
                />
                <text
                  x={labelAnchor.x}
                  y={labelAnchor.y + 2.5}
                  textAnchor="middle"
                  fill={isSelected ? "#7DD3FC" : "#E2E8F0"}
                  fontSize="8.5"
                  fontFamily="ui-monospace, monospace"
                >
                  {wire.label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Junction Dots at Multi-Wire Pins */}
      {[...pinWireDegree.entries()]
        .filter(([, degree]) => degree >= 2)
        .map(([key]) => {
          const [componentId, pinId] = key.split(":");
          const comp = components.find((c) => c.id === componentId);
          if (!comp) return null;
          const anchor = getPinWorldAnchor(comp, pinId);
          if (!anchor) return null;
          return (
            <circle
              key={`j-${key}`}
              cx={anchor.position.x}
              cy={anchor.position.y}
              r="4.4"
              fill="#38BDF8"
              stroke="#0C1220"
              strokeWidth="1.2"
              pointerEvents="none"
            />
          );
        })}

      {/* Active Wire Drawing Preview + Dropped Bend Waypoints */}
      {previewPath && (
        <g pointerEvents="none">
          <path
            d={previewPath}
            fill="none"
            stroke={previewInvalid ? "#F43F5E" : "#38BDF8"}
            strokeOpacity="0.28"
            strokeWidth="6"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d={previewPath}
            fill="none"
            stroke={previewInvalid ? "#F43F5E" : "#38BDF8"}
            strokeWidth="2.2"
            strokeDasharray="6 4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {activeWireWaypoints.map((wp, idx) => (
            <g key={`active-bend-${idx}`}>
              <circle cx={wp.x} cy={wp.y} r="4.5" fill="#0C1220" stroke="#38BDF8" strokeWidth="1.8" />
              <circle cx={wp.x} cy={wp.y} r="1.8" fill="#7DD3FC" />
            </g>
          ))}
          {snapRingPos && !previewInvalid && (
            <circle
              cx={snapRingPos.x}
              cy={snapRingPos.y}
              r="11"
              fill="rgba(16,185,129,0.14)"
              stroke="#10B981"
              strokeWidth="1.6"
              strokeDasharray="3 2"
            />
          )}
          {!snapRingPos && previewEnd && (
            <circle
              cx={previewEnd.x}
              cy={previewEnd.y}
              r="3.2"
              fill="rgba(56,189,248,0.35)"
              stroke="#7DD3FC"
              strokeWidth="1.2"
            />
          )}
        </g>
      )}
    </g>
  );
}
