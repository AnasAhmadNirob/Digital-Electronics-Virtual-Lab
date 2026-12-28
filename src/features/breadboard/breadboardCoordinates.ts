import type {
  BreadboardComponentPlacement,
  BreadboardHole,
  BreadboardTopology,
} from "./breadboardTypes";
import type { CircuitComponent, Position } from "../../types";

export const BREADBOARD_PITCH = 22;
export const BREADBOARD_MARGIN_X = 48;
export const BREADBOARD_MARGIN_Y = 24;
export const PIN_ENDPOINT_PREFIX = "PIN:";

/** Build a stable jumper endpoint ID referencing an off-board component pin. */
export function makePinEndpointId(componentId: string, pinId: string): string {
  return `${PIN_ENDPOINT_PREFIX}${componentId}:${pinId}`;
}

/** Return true if a jumper endpoint ID targets an off-board component pin rather than a hole. */
export function isPinEndpointId(endpointId: string): boolean {
  return endpointId.startsWith(PIN_ENDPOINT_PREFIX);
}

/** Parse a `"PIN:<componentId>:<pinId>"` jumper endpoint ID. */
export function parsePinEndpointId(
  endpointId: string,
): { componentId: string; pinId: string } | null {
  if (!endpointId.startsWith(PIN_ENDPOINT_PREFIX)) return null;
  const rest = endpointId.slice(PIN_ENDPOINT_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep <= 0 || sep >= rest.length - 1) return null;
  return {
    componentId: rest.slice(0, sep),
    pinId: rest.slice(sep + 1),
  };
}

/** Return true if a component naturally sits beside the breadboard (benchtop equipment/modules). */
export function isBenchtopPreferredType(type: string): boolean {
  return (
    type === "power-vcc" ||
    type === "power-gnd" ||
    type === "input-toggle" ||
    type === "input-push" ||
    type === "input-high" ||
    type === "input-low" ||
    type === "input-clock" ||
    type === "input-manual-clock" ||
    type.startsWith("output-")
  );
}

/** Card dimensions for an off-board benchtop module beside the breadboard. */
export function getOffBoardCardSize(component: CircuitComponent): { width: number; height: number } {
  if (component.type === "power-vcc" || component.type === "power-gnd") {
    return { width: 112, height: 56 };
  }
  if (component.type === "input-clock" || component.type === "input-manual-clock") {
    return { width: 116, height: 56 };
  }
  if (component.type === "input-toggle" || component.type === "input-push") {
    return { width: 112, height: 54 };
  }
  if (component.type === "output-7seg") {
    return { width: 132, height: 176 };
  }
  if (component.type.startsWith("output-")) {
    return { width: 108, height: component.pins.length > 1 ? 58 : 48 };
  }
  const rows = Math.max(1, Math.ceil(component.pins.length / 2));
  return {
    width: component.pins.length >= 8 ? 148 : 112,
    height: Math.max(52, rows * 18 + 26),
  };
}

/** Return local offset of a component pin jack relative to its off-board card center. */
export function getOffBoardPinOffset(
  component: CircuitComponent,
  pinId: string,
  orientation: 0 | 180 = 0,
): Position {
  const { width, height } = getOffBoardCardSize(component);
  const idx = Math.max(0, component.pins.findIndex((p) => p.id === pinId));
  const count = component.pins.length;

  // Single-pin benchtop supply/input/probe: jack faces the board (+X for 0°, -X for 180°).
  if (count <= 1) {
    return { x: orientation === 0 ? width / 2 + 8 : -(width / 2 + 8), y: 0 };
  }

  // Output modules (LED 2-pin, 7-Segment 8-pin): all jacks stacked on the inward edge facing the board.
  if (component.type === "output-7seg" || (count === 2 && component.type.startsWith("output-"))) {
    const x = orientation === 0 ? -(width / 2 + 8) : width / 2 + 8;
    const step = count === 2 ? 24 : 18;
    const yStart = -((count - 1) * step) / 2;
    return { x, y: yStart + idx * step };
  }

  // General multi-pin component: left half on one side, right half on the other.
  const half = Math.ceil(count / 2);
  const isFirstSide = idx < half;
  const sideIdx = isFirstSide ? idx : idx - half;
  const sideTotal = isFirstSide ? half : Math.max(1, count - half);
  const yStart = -((sideTotal - 1) * 16) / 2;
  const xSign = isFirstSide ? -1 : 1;
  const flipped = orientation === 180 ? -xSign : xSign;
  return {
    x: flipped * (width / 2 + 8),
    y: Math.min(height / 2 - 8, Math.max(-(height / 2 - 8), yStart + sideIdx * 16)),
  };
}

/** World position of an off-board component pin jack. */
export function getOffBoardPinPosition(
  component: CircuitComponent,
  placement: BreadboardComponentPlacement,
  pinId: string,
): Position | null {
  if (placement.kind !== "offboard" || !placement.position) return null;
  const offset = getOffBoardPinOffset(component, pinId, placement.orientation);
  return {
    x: placement.position.x + offset.x,
    y: placement.position.y + offset.y,
  };
}

/** Look up the logical SVG position of a breadboard hole by ID. */
export function holeToCoord(topology: BreadboardTopology, holeId: string): Position | null {
  const hole = topology.holeById.get(holeId);
  return hole ? { x: hole.position.x, y: hole.position.y } : null;
}

/** Resolve the world SVG position of either a breadboard hole ID or an off-board pin endpoint ID. */
export function resolveBreadboardEndpointPosition(
  topology: BreadboardTopology,
  components: readonly CircuitComponent[],
  placements: Readonly<Record<string, BreadboardComponentPlacement>>,
  endpointId: string,
): Position | null {
  const parsed = parsePinEndpointId(endpointId);
  if (!parsed) {
    return holeToCoord(topology, endpointId);
  }
  const comp = components.find((c) => c.id === parsed.componentId);
  const placement = placements[parsed.componentId];
  if (!comp || !placement) return null;
  return getOffBoardPinPosition(comp, placement, parsed.pinId);
}

/** Find the nearest breadboard hole within `maxRadius` logical pixels of a world coordinate. */
export function coordToNearestHole(
  topology: BreadboardTopology,
  worldPos: Position,
  maxRadius = 11,
): BreadboardHole | null {
  let best: BreadboardHole | null = null;
  let bestDistSq = maxRadius * maxRadius;

  for (const hole of topology.holes) {
    const dx = worldPos.x - hole.position.x;
    const dy = worldPos.y - hole.position.y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= bestDistSq) {
      bestDistSq = distSq;
      best = hole;
    }
  }
  return best;
}

/** Build a compact human-readable label for a hole (e.g., "e10", "f10", "T+5", "B-12"). */
export function formatHoleLabel(hole: BreadboardHole): string {
  if (hole.kind === "terminal" && hole.row) {
    return `${hole.row}${hole.col}`;
  }
  const side = hole.railSide === "top" ? "T" : "B";
  const pol = hole.polarity === "pos" ? "+" : "-";
  return `${side}${pol}${hole.col}`;
}

/** Human-readable label for either a breadboard hole ID or an off-board component pin endpoint ID. */
export function formatBreadboardEndpoint(
  topology: BreadboardTopology,
  components: readonly CircuitComponent[],
  endpointId: string,
): string {
  const parsed = parsePinEndpointId(endpointId);
  if (!parsed) {
    const hole = topology.holeById.get(endpointId);
    return hole ? formatHoleLabel(hole) : endpointId;
  }
  const comp = components.find((c) => c.id === parsed.componentId);
  const pin = comp?.pins.find((p) => p.id === parsed.pinId);
  if (!comp) return endpointId;
  return `${comp.name}.${pin?.name ?? parsed.pinId}`;
}
