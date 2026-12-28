import type { MouseEvent } from "react";
import type { CircuitComponent, LogicValue, PinReference, Position, Wire } from "../../types";
import { getPinWorldAnchor } from "./componentLayout";
import { buildOrthogonalPoints, pointsToSvgPath, polylineLabelAnchor, type PinSide } from "./geometry";
import { pinKey } from "./netModel";

const NET_LOGIC_COLOR: Record<LogicValue, string> = {
  1: "#22C55E",
  0: "#64748B",
  X: "#F59E0B",
  Z: "#3B82F6",
};

export interface WireLayerProps {
  components: readonly CircuitComponent[];
  wires: readonly Wire[];
  selectedWireIds: readonly string[];
  activeWireSource: PinReference | null;
  hoveredPin: PinReference | null;
  previewEnd: Position | null;
  previewInvalid: boolean;
  netValues?: Readonly<Record<string, LogicValue>>;
  conflictedNetIds?: readonly string[];
  onWireClick: (event: MouseEvent<SVGPathElement>, wireId: string) => void;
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
  hoveredPin,
  previewEnd,
  previewInvalid,
  netValues,
  conflictedNetIds,
  onWireClick,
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

  // Compute live preview wire path when actively drawing a wire.
  let previewPath: string | null = null;
  if (activeWireSource && previewEnd) {
    const srcComp = components.find((c) => c.id === activeWireSource.componentId);
    const srcAnchor = srcComp ? getPinWorldAnchor(srcComp, activeWireSource.pinId) : null;
    if (srcAnchor) {
      let targetPos = previewEnd;
      let targetSide = guessEndSide(srcAnchor.position, previewEnd);
      if (hoveredPin) {
        const dstComp = components.find((c) => c.id === hoveredPin.componentId);
        const dstAnchor = dstComp ? getPinWorldAnchor(dstComp, hoveredPin.pinId) : null;
        if (dstAnchor) {
          targetPos = dstAnchor.position;
          targetSide = dstAnchor.side;
        }
      }
      const pts = buildOrthogonalPoints(srcAnchor.position, targetPos, srcAnchor.side, targetSide);
      previewPath = pointsToSvgPath(pts);
    }
  }

  return (
    <g data-layer="wires">
      {wires.map((wire) => {
        const srcComp = components.find((c) => c.id === wire.source.componentId);
        const dstComp = components.find((c) => c.id === wire.target.componentId);
        if (!srcComp || !dstComp) return null;

        const srcAnchor = getPinWorldAnchor(srcComp, wire.source.pinId);
        const dstAnchor = getPinWorldAnchor(dstComp, wire.target.pinId);
        if (!srcAnchor || !dstAnchor) return null;

        const points = buildOrthogonalPoints(
          srcAnchor.position,
          dstAnchor.position,
          srcAnchor.side,
          dstAnchor.side,
          wire.waypoints,
        );
        const d = pointsToSvgPath(points);
        const isSelected = selectedWireSet.has(wire.id);
        const isSameNet = !isSelected && wire.netId !== undefined && selectedNetIds.has(wire.netId);
        const isConflicted = wire.netId !== undefined && conflictSet.has(wire.netId);
        const simNetVal = wire.netId !== undefined ? netValues?.[wire.netId] : undefined;
        const strokeColor = isSelected
          ? "#3B82F6"
          : isConflicted
            ? "#EF4444"
            : simNetVal !== undefined
              ? NET_LOGIC_COLOR[simNetVal]
              : isSameNet
                ? "#60A5FA"
                : wire.color ?? "#64748B";
        const labelAnchor = wire.label ? polylineLabelAnchor(points) : null;

        return (
          <g key={wire.id} data-wire-id={wire.id}>
            {/* Dark separation halo so crossing wires remain legible */}
            <path
              d={d}
              fill="none"
              stroke="#0B0F14"
              strokeWidth={isSelected ? 6 : 4.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
            {/* Visible orthogonal wire stroke */}
            <path
              d={d}
              fill="none"
              stroke={strokeColor}
              strokeWidth={isSelected ? 2.6 : isSameNet || isConflicted ? 2.2 : 1.9}
              strokeDasharray={isConflicted ? "5 3" : simNetVal === "Z" ? "3 3" : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
            {/* Wide invisible hit target for easy click selection */}
            <path
              d={d}
              fill="none"
              stroke="transparent"
              strokeWidth="12"
              strokeLinejoin="round"
              strokeLinecap="round"
              className="cursor-pointer"
              onClick={(e) => onWireClick(e, wire.id)}
            >
              <title>
                {wire.label ? `${wire.label} — ` : ""}Wire (click to select)
              </title>
            </path>
            {wire.label && labelAnchor && (
              <g pointerEvents="none">
                <rect
                  x={labelAnchor.x - wire.label.length * 3.1 - 4}
                  y={labelAnchor.y - 8}
                  width={wire.label.length * 6.2 + 8}
                  height="14"
                  rx="2"
                  fill="#0B0F14"
                  stroke={isSelected ? "#3B82F6" : "#263342"}
                  strokeWidth="0.9"
                />
                <text
                  x={labelAnchor.x}
                  y={labelAnchor.y + 2}
                  textAnchor="middle"
                  fill={isSelected ? "#93C5FD" : "#CBD5E1"}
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
              r="4.2"
              fill="#3B82F6"
              stroke="#0B0F14"
              strokeWidth="1"
              pointerEvents="none"
            />
          );
        })}

      {/* Active Wire Drawing Preview */}
      {previewPath && (
        <path
          d={previewPath}
          fill="none"
          stroke={previewInvalid ? "#EF4444" : "#3B82F6"}
          strokeWidth="2"
          strokeDasharray="5 4"
          strokeLinejoin="round"
          strokeLinecap="round"
          pointerEvents="none"
        />
      )}
    </g>
  );
}
