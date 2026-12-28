import type { Position, Rotation } from "../../types";

export interface ViewportTransform {
  zoom: number;
  pan: Position;
}

export interface BoundsRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type PinSide = "left" | "right" | "top" | "bottom";
export type BendOrientation = "horizontal" | "vertical";

/** Convert client (screen) coordinates into logical circuit world coordinates. */
export function screenToWorld(
  clientX: number,
  clientY: number,
  rect: ViewportRect,
  viewport: ViewportTransform,
): Position {
  const scale = viewport.zoom / 100;
  return {
    x: (clientX - rect.left - rect.width / 2 - viewport.pan.x) / scale,
    y: (clientY - rect.top - rect.height / 2 - viewport.pan.y) / scale,
  };
}

/** Convert logical circuit world coordinates into coordinates relative to the viewport rect. */
export function worldToScreen(
  worldPos: Position,
  rect: ViewportRect,
  viewport: ViewportTransform,
): Position {
  const scale = viewport.zoom / 100;
  return {
    x: worldPos.x * scale + rect.width / 2 + viewport.pan.x,
    y: worldPos.y * scale + rect.height / 2 + viewport.pan.y,
  };
}

/**
 * Compute new pan offset when zooming so the circuit point directly beneath
 * `(localX, localY)` (relative to viewport top-left) remains fixed on screen.
 */
export function zoomAroundCursor(
  viewport: ViewportTransform,
  localX: number,
  localY: number,
  rect: Pick<ViewportRect, "width" | "height">,
  nextZoom: number,
): ViewportTransform {
  const oldScale = viewport.zoom / 100;
  const newScale = nextZoom / 100;
  const offsetX = localX - rect.width / 2;
  const offsetY = localY - rect.height / 2;
  const worldX = (offsetX - viewport.pan.x) / oldScale;
  const worldY = (offsetY - viewport.pan.y) / oldScale;

  return {
    zoom: nextZoom,
    pan: {
      x: offsetX - worldX * newScale,
      y: offsetY - worldY * newScale,
    },
  };
}

/** Snap a scalar coordinate value to grid increments. */
export function snapValue(value: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 0) return Math.round(value);
  return Math.round(value / gridSize) * gridSize;
}

/** Snap a 2D position to the active circuit grid. */
export function snapPosition(pos: Position, gridSize: number, enabled: boolean): Position {
  return {
    x: snapValue(pos.x, gridSize, enabled),
    y: snapValue(pos.y, gridSize, enabled),
  };
}

/** Rotate a relative 2D offset clockwise by 0, 90, 180, or 270 degrees (SVG Y-down coords). */
export function rotateOffset(offset: Position, rotation: Rotation): Position {
  switch (rotation) {
    case 0:
      return { x: offset.x, y: offset.y };
    case 90:
      return { x: -offset.y, y: offset.x };
    case 180:
      return { x: -offset.x, y: -offset.y };
    case 270:
      return { x: offset.y, y: -offset.x };
  }
}

/** Step a rotation value clockwise (+1) or counterclockwise (-1) by 90 degrees. */
export function rotateStep(rotation: Rotation, direction: "cw" | "ccw" = "cw"): Rotation {
  const delta = direction === "cw" ? 90 : 270;
  return (((rotation + delta) % 360) as Rotation);
}

/** Rotate a pin outward facing direction clockwise by component rotation. */
export function rotatePinSide(side: PinSide, rotation: Rotation): PinSide {
  const order: readonly PinSide[] = ["right", "bottom", "left", "top"];
  const steps = rotation / 90;
  const idx = order.indexOf(side);
  return order[(idx + steps) % 4];
}

/** Normalize two drag corner points into a positive-size bounding rectangle. */
export function normalizeRect(a: Position, b: Position): BoundsRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

/** Return true if two axis-aligned bounding boxes overlap. */
export function rectsIntersect(a: BoundsRect, b: BoundsRect): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

function unitVector(side: PinSide): Position {
  switch (side) {
    case "left":
      return { x: -1, y: 0 };
    case "right":
      return { x: 1, y: 0 };
    case "top":
      return { x: 0, y: -1 };
    case "bottom":
      return { x: 0, y: 1 };
  }
}

/**
 * Compute crisp orthogonal (Manhattan) points between two pins with short outward stubs.
 * Returned polyline can be rendered directly as SVG path or tested geometrically.
 */
export function buildOrthogonalPoints(
  start: Position,
  end: Position,
  startSide: PinSide = "right",
  endSide: PinSide = "left",
  waypoints?: readonly Position[],
  bendOrientation: BendOrientation = "horizontal",
): Position[] {
  if (waypoints && waypoints.length > 0) {
    const pts: Position[] = [start];
    for (const wp of waypoints) {
      const prev = pts[pts.length - 1];
      if (Math.abs(prev.x - wp.x) > 0.01 && Math.abs(prev.y - wp.y) > 0.01) {
        pts.push(
          bendOrientation === "horizontal"
            ? { x: wp.x, y: prev.y }
            : { x: prev.x, y: wp.y },
        );
      }
      pts.push(wp);
    }
    const last = pts[pts.length - 1];
    if (Math.abs(last.x - end.x) > 0.01 && Math.abs(last.y - end.y) > 0.01) {
      pts.push(
        bendOrientation === "horizontal"
          ? { x: end.x, y: last.y }
          : { x: last.x, y: end.y },
      );
    }
    pts.push(end);
    return dedupeCollinearPoints(pts);
  }

  const stubLength = 16;
  const sVec = unitVector(startSide);
  const eVec = unitVector(endSide);
  const sStub: Position = {
    x: start.x + sVec.x * stubLength,
    y: start.y + sVec.y * stubLength,
  };
  const eStub: Position = {
    x: end.x + eVec.x * stubLength,
    y: end.y + eVec.y * stubLength,
  };

  const sHoriz = startSide === "left" || startSide === "right";
  const eHoriz = endSide === "left" || endSide === "right";

  if (Math.abs(start.y - end.y) < 1 && sHoriz && eHoriz && (end.x - start.x) * sVec.x > 0) {
    return [start, end];
  }

  if (Math.abs(start.x - end.x) < 1 && !sHoriz && !eHoriz && (end.y - start.y) * sVec.y > 0) {
    return [start, end];
  }

  const points: Position[] = [start, sStub];

  if (sHoriz && eHoriz) {
    const movingForward = (eStub.x - sStub.x) * sVec.x >= 0 && (sStub.x - eStub.x) * eVec.x >= 0;
    if (movingForward) {
      const midX = (sStub.x + eStub.x) / 2;
      points.push({ x: midX, y: sStub.y }, { x: midX, y: eStub.y });
    } else {
      const midY = (sStub.y + eStub.y) / 2;
      points.push({ x: sStub.x, y: midY }, { x: eStub.x, y: midY });
    }
  } else if (!sHoriz && !eHoriz) {
    const midY = (sStub.y + eStub.y) / 2;
    points.push({ x: sStub.x, y: midY }, { x: eStub.x, y: midY });
  } else if (sHoriz) {
    points.push({ x: eStub.x, y: sStub.y });
  } else {
    points.push({ x: sStub.x, y: eStub.y });
  }

  points.push(eStub, end);
  return dedupeCollinearPoints(points);
}

/** Distance from point `p` to line segment `a -> b`. */
function pointToSegmentDist(p: Position, a: Position, b: Position): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.001) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Insert a new bend waypoint between the two existing control points whose straight span
 * is closest to `newPoint` so reshaping existing wires never creates unintended zigzags.
 */
export function insertWaypointInOrder(
  start: Position,
  end: Position,
  existingWaypoints: readonly Position[] | undefined,
  newPoint: Position,
): Position[] {
  const wps = existingWaypoints ? [...existingWaypoints] : [];
  if (wps.length === 0) return [newPoint];

  const chain: Position[] = [start, ...wps, end];
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < chain.length - 1; i++) {
    const d = pointToSegmentDist(newPoint, chain[i], chain[i + 1]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  wps.splice(bestIdx, 0, newPoint);
  return wps;
}

/** Remove redundant zero-length or collinear consecutive points. */
export function dedupeCollinearPoints(points: Position[]): Position[] {
  const result: Position[] = [];
  for (const pt of points) {
    const prev = result[result.length - 1];
    if (prev && Math.abs(prev.x - pt.x) < 0.01 && Math.abs(prev.y - pt.y) < 0.01) {
      continue;
    }
    result.push(pt);
    while (result.length >= 3) {
      const a = result[result.length - 3];
      const b = result[result.length - 2];
      const c = result[result.length - 1];
      const sameX = Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - c.x) < 0.01;
      const sameY = Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - c.y) < 0.01;
      if (sameX || sameY) {
        result.splice(result.length - 2, 1);
      } else {
        break;
      }
    }
  }
  return result;
}

/** Convert a sequence of points into an SVG path `d` string. */
export function pointsToSvgPath(points: readonly Position[]): string {
  if (points.length === 0) return "";
  return points
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
    .join(" ");
}

export interface WirePolylineEntry {
  wireId: string;
  netKey: string;
  points: readonly Position[];
}

/**
 * Compute orthogonal crossover bridge positions where a horizontal segment of one wire
 * passes strictly over a vertical segment belonging to a DIFFERENT electrical net.
 * Shared-net crossings and pin endpoints are excluded so real junctions stay flat.
 */
export function computeCrossoverBridges(
  entries: readonly WirePolylineEntry[],
  margin = 8,
): Map<string, Position[]> {
  const bridgesByWire = new Map<string, Position[]>();

  for (let i = 0; i < entries.length; i++) {
    const hWire = entries[i];
    for (let s1 = 0; s1 < hWire.points.length - 1; s1++) {
      const a = hWire.points[s1];
      const b = hWire.points[s1 + 1];
      // Only horizontal segments render jump-over arcs for clean, consistent schematics.
      if (Math.abs(a.y - b.y) > 0.5) continue;
      const hY = a.y;
      const hMinX = Math.min(a.x, b.x);
      const hMaxX = Math.max(a.x, b.x);

      for (let j = 0; j < entries.length; j++) {
        if (i === j) continue;
        const vWire = entries[j];
        if (hWire.netKey === vWire.netKey) continue;

        for (let s2 = 0; s2 < vWire.points.length - 1; s2++) {
          const c = vWire.points[s2];
          const d = vWire.points[s2 + 1];
          if (Math.abs(c.x - d.x) > 0.5) continue;
          const vX = c.x;
          const vMinY = Math.min(c.y, d.y);
          const vMaxY = Math.max(c.y, d.y);

          if (
            vX > hMinX + margin &&
            vX < hMaxX - margin &&
            hY > vMinY + margin &&
            hY < vMaxY - margin
          ) {
            let list = bridgesByWire.get(hWire.wireId);
            if (!list) {
              list = [];
              bridgesByWire.set(hWire.wireId, list);
            }
            if (!list.some((p) => Math.abs(p.x - vX) < 4 && Math.abs(p.y - hY) < 4)) {
              list.push({ x: vX, y: hY });
            }
          }
        }
      }
    }
  }

  return bridgesByWire;
}

/**
 * Convert an orthogonal polyline into an SVG path string with smooth semicircular
 * jump-over bridge arcs at unconnected crossover points along horizontal segments.
 */
export function pointsToSvgPathWithBridges(
  points: readonly Position[],
  bridges: readonly Position[] | undefined,
  radius = 6,
): string {
  if (!bridges || bridges.length === 0) return pointsToSvgPath(points);
  if (points.length === 0) return "";

  const parts: string[] = [`M ${points[0].x} ${points[0].y}`];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (Math.abs(a.y - b.y) <= 0.5) {
      const goingRight = b.x >= a.x;
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      const segBridges = bridges
        .filter((p) => Math.abs(p.y - a.y) <= 0.5 && p.x > minX + radius && p.x < maxX - radius)
        .sort((p1, p2) => (goingRight ? p1.x - p2.x : p2.x - p1.x));

      for (const cross of segBridges) {
        const enterX = goingRight ? cross.x - radius : cross.x + radius;
        const exitX = goingRight ? cross.x + radius : cross.x - radius;
        // Sweep flag 1 when going right arches upward; 0 when going left arches upward.
        const sweep = goingRight ? 1 : 0;
        parts.push(`L ${enterX} ${a.y}`);
        parts.push(`A ${radius} ${radius} 0 0 ${sweep} ${exitX} ${a.y}`);
      }
    }
    parts.push(`L ${b.x} ${b.y}`);
  }
  return parts.join(" ");
}

/** Return the midpoint along the longest segment of a polyline (for wire label placement). */
export function polylineLabelAnchor(points: readonly Position[]): Position {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  let bestLen = -1;
  let bestMid: Position = points[0];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > bestLen) {
      bestLen = len;
      bestMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  }
  return bestMid;
}
