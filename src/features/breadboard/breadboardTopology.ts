import type { CircuitComponent, ComponentDefinition, ValidationIssue } from "../../types";
import { getComponentDefinition } from "../components/ComponentRegistry";
import { getIcDefinition } from "../ics";
import {
  BREADBOARD_MARGIN_X,
  BREADBOARD_MARGIN_Y,
  BREADBOARD_PITCH,
  getOffBoardCardSize,
} from "./breadboardCoordinates";
import type { Position } from "../../types";
import type {
  BreadboardComponentPlacement,
  BreadboardConfig,
  BreadboardHole,
  BreadboardLayoutState,
  BreadboardRailPolarity,
  BreadboardRailSide,
  BreadboardStrip,
  BreadboardTerminalRow,
  BreadboardTopology,
} from "./breadboardTypes";

export const UPPER_ROWS: readonly BreadboardTerminalRow[] = ["a", "b", "c", "d", "e"];
export const LOWER_ROWS: readonly BreadboardTerminalRow[] = ["f", "g", "h", "i", "j"];
export const ALL_TERMINAL_ROWS: readonly BreadboardTerminalRow[] = [...UPPER_ROWS, ...LOWER_ROWS];

export const HALF_SIZE_CONTINUOUS_CONFIG: BreadboardConfig = {
  id: "half-30-continuous",
  name: "Half-Size 400pt (Continuous Rails)",
  columns: 30,
  railSegmentation: "continuous",
  includeTopRail: true,
  includeBottomRail: true,
};

export const HALF_SIZE_SPLIT_CONFIG: BreadboardConfig = {
  id: "half-30-split",
  name: "Half-Size 400pt (Split-Half Rails)",
  columns: 30,
  railSegmentation: "split-half",
  includeTopRail: true,
  includeBottomRail: true,
};

export const BREADBOARD_PRESETS: readonly BreadboardConfig[] = [
  HALF_SIZE_CONTINUOUS_CONFIG,
  HALF_SIZE_SPLIT_CONFIG,
];

export function createDefaultBreadboardLayout(
  config: BreadboardConfig = HALF_SIZE_CONTINUOUS_CONFIG,
): BreadboardLayoutState {
  return {
    config: { ...config },
    jumpers: [],
    placements: {},
  };
}

export function makeTerminalHoleId(col: number, row: BreadboardTerminalRow): string {
  return `T-${col}-${row}`;
}

export function makeRailHoleId(
  side: BreadboardRailSide,
  polarity: BreadboardRailPolarity,
  col: number,
): string {
  return `R-${side}-${polarity}-${col}`;
}

/**
 * Construct exact physical coordinates, hole IDs, and electrically connected strips
 * for the given breadboard topology configuration.
 *
 * Rules:
 * - Each terminal column has TWO electrically isolated 5-hole strips:
 *     upper strip (rows a..e) and lower strip (rows f..j), separated by the central ravine.
 * - Power rails are either one continuous strip per polarity or split cleanly at the midpoint
 *   (`split-half` leaves columns 1..half electrically isolated from half+1..columns).
 */
export function buildBreadboardTopology(config: BreadboardConfig): BreadboardTopology {
  const columns = Math.max(10, Math.min(63, Math.floor(config.columns)));
  const halfCol = Math.floor(columns / 2);

  // Vertical layout rows relative to center (0, 0).
  // Total rows: top rails (2) + upper terminal (5) + ravine + lower terminal (5) + bottom rails (2).
  const width = (columns - 1) * BREADBOARD_PITCH + BREADBOARD_MARGIN_X * 2;
  const height = 16 * BREADBOARD_PITCH + BREADBOARD_MARGIN_Y * 2;
  const startX = -((columns - 1) * BREADBOARD_PITCH) / 2;

  // Ravine centered at y = 0; row 'e' is at -BREADBOARD_PITCH, row 'f' is at +BREADBOARD_PITCH.
  const rowY: Record<BreadboardTerminalRow, number> = {
    e: -BREADBOARD_PITCH,
    d: -BREADBOARD_PITCH * 2,
    c: -BREADBOARD_PITCH * 3,
    b: -BREADBOARD_PITCH * 4,
    a: -BREADBOARD_PITCH * 5,
    f: BREADBOARD_PITCH,
    g: BREADBOARD_PITCH * 2,
    h: BREADBOARD_PITCH * 3,
    i: BREADBOARD_PITCH * 4,
    j: BREADBOARD_PITCH * 5,
  };

  const railY: Record<BreadboardRailSide, Record<BreadboardRailPolarity, number>> = {
    top: {
      pos: -BREADBOARD_PITCH * 7.4,
      neg: -BREADBOARD_PITCH * 6.4,
    },
    bottom: {
      pos: BREADBOARD_PITCH * 6.4,
      neg: BREADBOARD_PITCH * 7.4,
    },
  };

  const holes: BreadboardHole[] = [];
  const holeById = new Map<string, BreadboardHole>();
  const strips: BreadboardStrip[] = [];
  const stripById = new Map<string, BreadboardStrip>();

  const registerHole = (hole: BreadboardHole) => {
    holes.push(hole);
    holeById.set(hole.id, hole);
  };

  const registerStrip = (strip: BreadboardStrip) => {
    strips.push(strip);
    stripById.set(strip.id, strip);
  };

  // Terminal strips (5-hole connected groups isolated by central ravine).
  for (let col = 1; col <= columns; col++) {
    const x = startX + (col - 1) * BREADBOARD_PITCH;
    const upperStripId = `STRIP-TOP-${col}`;
    const upperHoleIds: string[] = [];

    for (const row of UPPER_ROWS) {
      const id = makeTerminalHoleId(col, row);
      upperHoleIds.push(id);
      registerHole({
        id,
        stripId: upperStripId,
        kind: "terminal",
        col,
        row,
        position: { x, y: rowY[row] },
      });
    }
    registerStrip({
      id: upperStripId,
      kind: "terminal",
      label: `Col ${col} (a–e)`,
      holeIds: upperHoleIds,
      col,
      side: "upper",
    });

    const lowerStripId = `STRIP-BOT-${col}`;
    const lowerHoleIds: string[] = [];

    for (const row of LOWER_ROWS) {
      const id = makeTerminalHoleId(col, row);
      lowerHoleIds.push(id);
      registerHole({
        id,
        stripId: lowerStripId,
        kind: "terminal",
        col,
        row,
        position: { x, y: rowY[row] },
      });
    }
    registerStrip({
      id: lowerStripId,
      kind: "terminal",
      label: `Col ${col} (f–j)`,
      holeIds: lowerHoleIds,
      col,
      side: "lower",
    });
  }

  // Power rails (configurable continuous vs split-half segmentation).
  const railSides: BreadboardRailSide[] = [];
  if (config.includeTopRail) railSides.push("top");
  if (config.includeBottomRail) railSides.push("bottom");

  for (const side of railSides) {
    for (const polarity of ["pos", "neg"] as const) {
      const y = railY[side][polarity];
      const segments: Array<{ idx: number; from: number; to: number }> =
        config.railSegmentation === "split-half"
          ? [
              { idx: 0, from: 1, to: halfCol },
              { idx: 1, from: halfCol + 1, to: columns },
            ]
          : [{ idx: 0, from: 1, to: columns }];

      for (const seg of segments) {
        const stripId = `RAIL-${side}-${polarity}-${seg.idx}`;
        const holeIds: string[] = [];
        for (let col = seg.from; col <= seg.to; col++) {
          const id = makeRailHoleId(side, polarity, col);
          holeIds.push(id);
          registerHole({
            id,
            stripId,
            kind: "rail",
            col,
            railSide: side,
            polarity,
            position: { x: startX + (col - 1) * BREADBOARD_PITCH, y },
          });
        }
        const sideLabel = side === "top" ? "Top" : "Bottom";
        const polLabel = polarity === "pos" ? "+" : "-";
        const segSuffix =
          config.railSegmentation === "split-half" ? ` [${seg.from}–${seg.to}]` : "";
        registerStrip({
          id: stripId,
          kind: "rail",
          label: `${sideLabel} ${polLabel} Rail${segSuffix}`,
          holeIds,
          railSide: side,
          polarity,
          segmentIndex: seg.idx,
        });
      }
    }
  }

  return {
    config: { ...config, columns },
    holes,
    holeById,
    strips,
    stripById,
    bounds: { width, height },
  };
}

/**
 * Compute authoritative DIP-14 / DIP-16 pin-to-hole mapping straddling the central ravine.
 *
 * Orientation 0° (notch facing LEFT, viewed from top, counterclockwise pin numbering):
 *   Row 'f' (lower, left->right): pins 1 .. half
 *   Row 'e' (upper, right->left): pins half+1 .. N
 *
 * Orientation 180° (notch facing RIGHT):
 *   Row 'e' (upper, right->left): pins 1 .. half
 *   Row 'f' (lower, left->right): pins half+1 .. N
 */
export function computeDipPinHoles(
  topology: BreadboardTopology,
  definition: ComponentDefinition,
  anchorCol: number,
  orientation: 0 | 180 = 0,
): { ok: true; pinNumbersToHole: Record<number, string> } | { ok: false; reason: string } {
  const icDef = getIcDefinition(definition.type);
  const pinCount = icDef?.pinCount ?? definition.pinDefinitions.length;
  if (pinCount !== 14 && pinCount !== 16) {
    return { ok: false, reason: `${definition.model} is not a DIP-14 or DIP-16 package.` };
  }

  const half = pinCount / 2;
  const startCol = Math.round(anchorCol);
  if (startCol < 1 || startCol + half - 1 > topology.config.columns) {
    return {
      ok: false,
      reason: `DIP-${pinCount} does not fit at column ${startCol} (needs columns ${startCol}–${startCol + half - 1}).`,
    };
  }

  const map: Record<number, string> = {};
  for (let i = 0; i < half; i++) {
    const lowPin = i + 1; // 1..half
    const highPin = pinCount - i; // N..half+1 (aligned directly opposite lowPin!)
    if (orientation === 0) {
      map[lowPin] = makeTerminalHoleId(startCol + i, "f");
      map[highPin] = makeTerminalHoleId(startCol + i, "e");
    } else {
      map[lowPin] = makeTerminalHoleId(startCol + half - 1 - i, "e");
      map[highPin] = makeTerminalHoleId(startCol + half - 1 - i, "f");
    }
  }

  return { ok: true, pinNumbersToHole: map };
}

/** Collect every hole ID currently occupied by placed components (optionally ignoring one component). */
export function getOccupiedHoleMap(
  placements: Readonly<Record<string, BreadboardComponentPlacement>>,
  ignoreComponentId?: string,
): Map<string, { componentId: string; pinId: string }> {
  const occupied = new Map<string, { componentId: string; pinId: string }>();
  for (const placement of Object.values(placements)) {
    if (placement.componentId === ignoreComponentId) continue;
    for (const [pinId, holeId] of Object.entries(placement.pinHoles)) {
      occupied.set(holeId, { componentId: placement.componentId, pinId });
    }
  }
  return occupied;
}

/**
 * Compute a valid distinct-hole breadboard placement for ANY component (DIP IC, gate, switch,
 * LED, probe, passive, power terminal, sequential block).
 */
export function computeComponentPlacement(
  topology: BreadboardTopology,
  component: CircuitComponent,
  anchorHole: BreadboardHole,
  existingPlacements: Readonly<Record<string, BreadboardComponentPlacement>>,
  orientation: 0 | 180 = 0,
): { ok: true; placement: BreadboardComponentPlacement } | { ok: false; reason: string } {
  const definition = getComponentDefinition(component.type);
  if (!definition) {
    return { ok: false, reason: `Unknown component type "${component.type}".` };
  }

  const occupied = getOccupiedHoleMap(existingPlacements, component.id);
  const pinHoles: Record<string, string> = {};

  // DIP-14 / DIP-16 packages always straddle the central ravine (rows e / f).
  if (definition.packageType === "DIP-14" || definition.packageType === "DIP-16") {
    const dipRes = computeDipPinHoles(topology, definition, anchorHole.col, orientation);
    if (!dipRes.ok) return dipRes;

    for (const pin of component.pins) {
      const holeId = dipRes.pinNumbersToHole[pin.number];
      if (!holeId || !topology.holeById.has(holeId)) {
        return { ok: false, reason: `Pin ${pin.number} falls outside the breadboard.` };
      }
      if (occupied.has(holeId)) {
        return { ok: false, reason: `Hole ${holeId} is already occupied by another pin.` };
      }
      pinHoles[pin.id] = holeId;
    }

    return {
      ok: true,
      placement: {
        componentId: component.id,
        anchorCol: anchorHole.col,
        anchorRow: orientation === 0 ? "f" : "e",
        orientation,
        pinHoles,
      },
    };
  }

  // Single-pin component (VCC, GND, Toggle, Push, HIGH, LOW, Clock, Probe)
  if (component.pins.length === 1) {
    if (occupied.has(anchorHole.id)) {
      return { ok: false, reason: `Hole ${anchorHole.id} is already occupied.` };
    }
    pinHoles[component.pins[0].id] = anchorHole.id;
    return {
      ok: true,
      placement: {
        componentId: component.id,
        anchorCol: anchorHole.col,
        anchorRow: anchorHole.row,
        orientation: 0,
        pinHoles,
      },
    };
  }

  // Non-DIP multi-pin component: place pins across consecutive columns on the target row
  // (using a 2-column span for 2-pin discrete components so LEDs/resistors span separate strips).
  const row: BreadboardTerminalRow = anchorHole.row ?? "c";
  const step = component.pins.length === 2 ? 2 : 1;
  const maxCol = anchorHole.col + (component.pins.length - 1) * step;
  if (maxCol > topology.config.columns) {
    return {
      ok: false,
      reason: `${component.name} does not fit starting at ${row}${anchorHole.col}.`,
    };
  }

  for (let i = 0; i < component.pins.length; i++) {
    const pin = component.pins[i];
    const col = orientation === 0 ? anchorHole.col + i * step : maxCol - i * step;
    const holeId = makeTerminalHoleId(col, row);
    if (!topology.holeById.has(holeId)) {
      return { ok: false, reason: `Hole ${holeId} is outside the breadboard.` };
    }
    if (occupied.has(holeId)) {
      return { ok: false, reason: `Hole ${holeId} is already occupied.` };
    }
    pinHoles[pin.id] = holeId;
  }

  return {
    ok: true,
    placement: {
      componentId: component.id,
      anchorCol: anchorHole.col,
      anchorRow: row,
      orientation,
      pinHoles,
    },
  };
}

/** Auto-place an unplaced component into the first non-overlapping valid position on the board. */
export function findAvailablePlacement(
  topology: BreadboardTopology,
  component: CircuitComponent,
  existingPlacements: Readonly<Record<string, BreadboardComponentPlacement>>,
): BreadboardComponentPlacement | null {
  const definition = getComponentDefinition(component.type);
  if (!definition) return null;

  if (definition.packageType === "DIP-14" || definition.packageType === "DIP-16") {
    for (let col = 2; col <= topology.config.columns; col++) {
      const anchor = topology.holeById.get(makeTerminalHoleId(col, "f"));
      if (!anchor) continue;
      const attempt = computeComponentPlacement(topology, component, anchor, existingPlacements, 0);
      if (attempt.ok) return attempt.placement;
    }
    return null;
  }

  const preferredRows: BreadboardTerminalRow[] =
    component.type === "power-vcc"
      ? ["a"]
      : component.type === "power-gnd"
        ? ["j"]
        : ["c", "h", "b", "i", "a", "j", "d", "g"];

  for (const row of preferredRows) {
    for (let col = 2; col <= topology.config.columns; col += 2) {
      const anchor = topology.holeById.get(makeTerminalHoleId(col, row));
      if (!anchor) continue;
      const attempt = computeComponentPlacement(topology, component, anchor, existingPlacements, 0);
      if (attempt.ok) return attempt.placement;
    }
  }
  return null;
}

/** Return true when a world coordinate lies inside (or tightly along) the breadboard chassis. */
export function isPointInsideBreadboard(
  topology: BreadboardTopology,
  point: Position,
  padding = 0,
): boolean {
  const halfW = topology.bounds.width / 2 + padding;
  const halfH = topology.bounds.height / 2 + padding;
  return (
    point.x >= -halfW &&
    point.x <= halfW &&
    point.y >= -halfH &&
    point.y <= halfH
  );
}

/**
 * Pick a neat, non-overlapping benchtop slot beside the breadboard:
 * - Power supplies, inputs, and clocks sit neatly on the LEFT side (jack facing right).
 * - Outputs (LEDs, probes) sit neatly on the RIGHT side (jack facing left).
 */
export function findAvailableBenchSlot(
  topology: BreadboardTopology,
  component: CircuitComponent,
  existingPlacements: Readonly<Record<string, BreadboardComponentPlacement>>,
): { position: Position; orientation: 0 | 180 } {
  const isRightSide = component.type.startsWith("output-");
  const card = getOffBoardCardSize(component);
  const gap = 36;
  const colX = isRightSide
    ? Math.round(topology.bounds.width / 2 + gap + card.width / 2)
    : -Math.round(topology.bounds.width / 2 + gap + card.width / 2);

  const takenBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const p of Object.values(existingPlacements)) {
    if (p.kind !== "offboard" || !p.position) continue;
    takenBoxes.push({ x: p.position.x, y: p.position.y, w: 124, h: 64 });
  }

  const startY =
    component.type === "power-vcc"
      ? -150
      : component.type === "power-gnd"
        ? -80
        : component.type === "output-7seg"
          ? 0
          : -140;
  const rowStep = 74;
  const colStep = 138;

  for (let lane = 0; lane < 4; lane++) {
    const x = isRightSide ? colX + lane * colStep : colX - lane * colStep;
    for (let slot = 0; slot < 8; slot++) {
      const y = startY + slot * rowStep;
      const overlaps = takenBoxes.some(
        (b) => Math.abs(b.x - x) < (b.w + card.width) / 2 && Math.abs(b.y - y) < (b.h + card.height) / 2,
      );
      if (!overlaps) {
        return {
          position: { x: Math.round(x / 20) * 20, y: Math.round(y / 20) * 20 },
          orientation: component.type.startsWith("output-") && component.pins.length === 1 ? 180 : 0,
        };
      }
    }
  }

  return {
    position: { x: Math.round(colX / 20) * 20, y: 0 },
    orientation: component.type.startsWith("output-") && component.pins.length === 1 ? 180 : 0,
  };
}

/** Validate physical placements (no duplicate occupied holes, valid hole IDs). */
export function validateBreadboardPlacements(
  topology: BreadboardTopology,
  components: readonly CircuitComponent[],
  placements: Readonly<Record<string, BreadboardComponentPlacement>>,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Map<string, string>();
  const compById = new Map(components.map((c) => [c.id, c]));

  for (const [compId, placement] of Object.entries(placements)) {
    if (placement.kind === "offboard") continue;
    const comp = compById.get(compId);
    if (!comp) continue;

    for (const [pinId, holeId] of Object.entries(placement.pinHoles)) {
      if (!topology.holeById.has(holeId)) {
        issues.push({
          id: `bb-oob-${compId}-${pinId}`,
          severity: "error",
          code: "INVALID_BREADBOARD_HOLE",
          message: `${comp.name} pin references missing breadboard hole ${holeId}.`,
          componentId: compId,
          pinId,
        });
        continue;
      }

      const prevOwner = seen.get(holeId);
      if (prevOwner) {
        issues.push({
          id: `bb-dup-${holeId}-${compId}`,
          severity: "error",
          code: "BREADBOARD_HOLE_COLLISION",
          message: `Hole ${holeId} is occupied by both ${prevOwner} and ${comp.name}.`,
          componentId: compId,
          pinId,
        });
      } else {
        seen.set(holeId, comp.name);
      }
    }
  }

  return issues;
}
