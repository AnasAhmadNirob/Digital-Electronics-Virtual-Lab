import type { BreadboardHole, BreadboardTopology } from "./breadboardTypes";
import type { Position } from "../../types";

export const BREADBOARD_PITCH = 22;
export const BREADBOARD_MARGIN_X = 48;
export const BREADBOARD_MARGIN_Y = 24;

/** Look up the logical SVG position of a breadboard hole by ID. */
export function holeToCoord(topology: BreadboardTopology, holeId: string): Position | null {
  const hole = topology.holeById.get(holeId);
  return hole ? { x: hole.position.x, y: hole.position.y } : null;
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
