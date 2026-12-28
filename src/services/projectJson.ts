import type {
  CircuitComponent,
  CircuitProject,
  EditorMode,
  ExportedCircuitProject,
  Net,
  Pin,
  PinDirection,
  PinReference,
  Position,
  ProjectSettings,
  Rotation,
  Wire,
} from "../types";
import type {
  BreadboardComponentPlacement,
  BreadboardConfig,
  BreadboardJumper,
  BreadboardLayoutState,
  BreadboardRailSegmentation,
  BreadboardTerminalRow,
} from "../features/breadboard/breadboardTypes";
import {
  ALL_TERMINAL_ROWS,
  HALF_SIZE_CONTINUOUS_CONFIG,
  createDefaultBreadboardLayout,
} from "../features/breadboard/breadboardTopology";
import { rebuildNets } from "../features/workspace/netModel";
import { createId } from "../utils/id";

export const PROJECT_SCHEMA_VERSION = "1.2.0";
const SUPPORTED_LEGACY_VERSIONS = new Set(["1.0.0", "1.1.0", "1.2.0"]);
export const VALID_GRID_SIZES = [10, 16, 20, 24, 32] as const;

export interface ImportValidationResult {
  ok: true;
  project: CircuitProject;
  migratedFrom?: string;
  warning?: string;
}

export interface ImportValidationError {
  ok: false;
  error: string;
}

export type ProjectImportResult = ImportValidationResult | ImportValidationError;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isEditorMode(value: unknown): value is EditorMode {
  return value === "schematic" || value === "breadboard";
}

function isRotation(value: unknown): value is Rotation {
  return value === 0 || value === 90 || value === 180 || value === 270;
}

function isPinDirection(value: unknown): value is PinDirection {
  return (
    value === "input" ||
    value === "output" ||
    value === "bidirectional" ||
    value === "power" ||
    value === "ground" ||
    value === "passive"
  );
}

function isPosition(value: unknown): value is Position {
  return isRecord(value) && isFiniteNumber(value.x) && isFiniteNumber(value.y);
}

function isPinReference(value: unknown): value is PinReference {
  return (
    isRecord(value) &&
    typeof value.componentId === "string" &&
    value.componentId.trim().length > 0 &&
    typeof value.pinId === "string" &&
    value.pinId.trim().length > 0
  );
}

function parsePin(raw: unknown, componentId: string): Pin | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id.trim()) return null;
  if (!isFiniteNumber(raw.number)) return null;
  if (typeof raw.name !== "string" || !raw.name.trim()) return null;
  if (!isPinDirection(raw.direction)) return null;

  const description = typeof raw.description === "string" ? raw.description : "";
  const activeLow = typeof raw.activeLow === "boolean" ? raw.activeLow : undefined;
  const unit = typeof raw.unit === "string" ? raw.unit : undefined;
  const netId = typeof raw.netId === "string" ? raw.netId : null;

  return {
    id: raw.id,
    componentId,
    number: raw.number,
    name: raw.name,
    direction: raw.direction,
    description,
    ...(activeLow !== undefined ? { activeLow } : {}),
    ...(unit !== undefined ? { unit } : {}),
    netId,
    // Milestone 2 does not restore simulated signal values.
    value: "X",
  };
}

function parseProperties(raw: unknown): Record<string, string | number | boolean> {
  if (!isRecord(raw)) return {};
  const result: Record<string, string | number | boolean> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
      result[key] = val;
    }
  }
  return result;
}

function parseComponent(raw: unknown): CircuitComponent | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id.trim()) return null;
  if (typeof raw.type !== "string" || !raw.type.trim()) return null;
  if (typeof raw.name !== "string" || !raw.name.trim()) return null;
  if (!isPosition(raw.position)) return null;
  if (!Array.isArray(raw.pins)) return null;

  const rotation: Rotation = isRotation(raw.rotation) ? raw.rotation : 0;
  const pins: Pin[] = [];
  for (const rawPin of raw.pins) {
    const parsedPin = parsePin(rawPin, raw.id);
    if (!parsedPin) return null;
    pins.push(parsedPin);
  }

  const rawLayout = isRecord(raw.layout) ? raw.layout : null;
  const schematicPos = rawLayout && isPosition(rawLayout.schematic) ? rawLayout.schematic : raw.position;
  const breadboardPos = rawLayout && isPosition(rawLayout.breadboard) ? rawLayout.breadboard : raw.position;

  return {
    id: raw.id,
    type: raw.type,
    name: raw.name,
    position: { x: raw.position.x, y: raw.position.y },
    rotation,
    pins,
    properties: parseProperties(raw.properties),
    layout: {
      schematic: { x: schematicPos.x, y: schematicPos.y },
      breadboard: { x: breadboardPos.x, y: breadboardPos.y },
    },
  };
}

function parseWire(raw: unknown): Wire | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id.trim()) return null;
  if (!isPinReference(raw.source) || !isPinReference(raw.target)) return null;

  const waypoints: Position[] | undefined = Array.isArray(raw.waypoints)
    ? raw.waypoints.filter(isPosition).map((p) => ({ x: p.x, y: p.y }))
    : undefined;

  return {
    id: raw.id,
    source: { componentId: raw.source.componentId, pinId: raw.source.pinId },
    target: { componentId: raw.target.componentId, pinId: raw.target.pinId },
    ...(typeof raw.netId === "string" ? { netId: raw.netId } : {}),
    ...(waypoints && waypoints.length > 0 ? { waypoints } : {}),
    ...(typeof raw.color === "string" ? { color: raw.color } : {}),
    ...(typeof raw.label === "string" ? { label: raw.label } : {}),
  };
}

function parseNet(raw: unknown): Net | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id.trim()) return null;
  if (typeof raw.name !== "string" || !raw.name.trim()) return null;
  if (!Array.isArray(raw.pins)) return null;

  const pins = raw.pins
    .filter(isPinReference)
    .map((p) => ({ componentId: p.componentId, pinId: p.pinId }));

  return {
    id: raw.id,
    name: raw.name,
    pins,
    value: "X",
    ...(typeof raw.isPowerRail === "boolean" ? { isPowerRail: raw.isPowerRail } : {}),
    ...(raw.railType === "VCC" || raw.railType === "GND" ? { railType: raw.railType } : {}),
  };
}

function sanitizeGridSize(value: unknown): number | null {
  if (!isFiniteNumber(value)) return null;
  if (value < 8 || value > 64) return null;
  return Math.round(value);
}

function parseBreadboardLayout(raw: unknown): BreadboardLayoutState {
  if (!isRecord(raw)) return createDefaultBreadboardLayout();

  let config: BreadboardConfig = { ...HALF_SIZE_CONTINUOUS_CONFIG };
  if (isRecord(raw.config)) {
    const seg: BreadboardRailSegmentation =
      raw.config.railSegmentation === "split-half" ? "split-half" : "continuous";
    const cols =
      isFiniteNumber(raw.config.columns) && raw.config.columns >= 10 && raw.config.columns <= 63
        ? Math.floor(raw.config.columns)
        : HALF_SIZE_CONTINUOUS_CONFIG.columns;
    config = {
      id: typeof raw.config.id === "string" && raw.config.id.trim() ? raw.config.id : HALF_SIZE_CONTINUOUS_CONFIG.id,
      name:
        typeof raw.config.name === "string" && raw.config.name.trim()
          ? raw.config.name
          : seg === "split-half"
            ? "Half-Size 400pt (Split-Half Rails)"
            : HALF_SIZE_CONTINUOUS_CONFIG.name,
      columns: cols,
      railSegmentation: seg,
      includeTopRail: typeof raw.config.includeTopRail === "boolean" ? raw.config.includeTopRail : true,
      includeBottomRail:
        typeof raw.config.includeBottomRail === "boolean" ? raw.config.includeBottomRail : true,
    };
  }

  const jumpers: BreadboardJumper[] = [];
  if (Array.isArray(raw.jumpers)) {
    for (const item of raw.jumpers) {
      if (!isRecord(item)) continue;
      if (
        typeof item.id !== "string" ||
        !item.id.trim() ||
        typeof item.fromHoleId !== "string" ||
        !item.fromHoleId.trim() ||
        typeof item.toHoleId !== "string" ||
        !item.toHoleId.trim()
      ) {
        continue;
      }
      jumpers.push({
        id: item.id,
        fromHoleId: item.fromHoleId,
        toHoleId: item.toHoleId,
        ...(typeof item.color === "string" ? { color: item.color } : {}),
        ...(typeof item.label === "string" ? { label: item.label } : {}),
      });
    }
  }

  const placements: Record<string, BreadboardComponentPlacement> = {};
  if (isRecord(raw.placements)) {
    for (const [key, item] of Object.entries(raw.placements)) {
      if (!isRecord(item)) continue;
      if (typeof item.componentId !== "string" || !item.componentId.trim()) continue;
      if (!isFiniteNumber(item.anchorCol)) continue;
      const pinHoles: Record<string, string> = {};
      if (isRecord(item.pinHoles)) {
        for (const [pId, hId] of Object.entries(item.pinHoles)) {
          if (typeof hId === "string" && hId.trim()) {
            pinHoles[pId] = hId;
          }
        }
      }
      const row =
        typeof item.anchorRow === "string" &&
        ALL_TERMINAL_ROWS.includes(item.anchorRow as BreadboardTerminalRow)
          ? (item.anchorRow as BreadboardTerminalRow)
          : undefined;
      const kind = item.kind === "offboard" ? "offboard" : item.kind === "onboard" ? "onboard" : undefined;
      const position = isPosition(item.position) ? { x: item.position.x, y: item.position.y } : undefined;
      placements[key] = {
        componentId: item.componentId,
        ...(kind ? { kind } : {}),
        anchorCol: Math.floor(item.anchorCol),
        ...(row ? { anchorRow: row } : {}),
        orientation: item.orientation === 180 ? 180 : 0,
        ...(position ? { position } : {}),
        pinHoles,
      };
    }
  }

  return { config, jumpers, placements };
}

/** Build a clean default empty circuit project. */
export function createDefaultProject(
  overrides?: Partial<Pick<CircuitProject, "name" | "mode">>,
): CircuitProject {
  return {
    id: createId("circuit"),
    name: overrides?.name?.trim() || "Untitled Circuit",
    version: PROJECT_SCHEMA_VERSION,
    mode: overrides?.mode ?? "schematic",
    components: [],
    wires: [],
    nets: [],
    breadboard: createDefaultBreadboardLayout(),
    settings: {
      gridSize: 20,
      snapToGrid: true,
      showGrid: true,
      showOriginGuides: true,
    },
  };
}

/** Convert runtime CircuitProject into serializable JSON (compatible with v1.0.0–v1.2.0). */
export function serializeProject(project: CircuitProject): ExportedCircuitProject {
  return {
    ...(project.extensions ? project.extensions : {}),
    id: project.id,
    name: project.name,
    version: PROJECT_SCHEMA_VERSION,
    mode: project.mode,
    components: project.components,
    wires: project.wires,
    nets: project.nets,
    breadboard: project.breadboard,
    settings: {
      gridSize: project.settings.gridSize,
      snapToGrid: project.settings.snapToGrid,
      showGrid: project.settings.showGrid,
      showOriginGuides: project.settings.showOriginGuides,
    },
  };
}

/**
 * Validate, migrate (v1.0.0 → v1.1.0), and parse an imported JSON string into a CircuitProject.
 * Rebuilds electrical nets deterministically from validated components and wires.
 */
export function parseAndValidateProjectJson(rawText: string): ProjectImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: "File is not valid JSON." };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: "Project root must be a JSON object." };
  }

  const id = typeof parsed.id === "string" && parsed.id.trim() ? parsed.id.trim() : "";
  if (!id) {
    return { ok: false, error: "Missing or invalid string field: 'id'." };
  }

  const name = typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim() : "";
  if (!name) {
    return { ok: false, error: "Missing or invalid string field: 'name'." };
  }

  const rawVersion =
    typeof parsed.version === "string" && parsed.version.trim()
      ? parsed.version.trim()
      : "";
  if (!rawVersion) {
    return { ok: false, error: "Missing or invalid string field: 'version'." };
  }

  if (!isEditorMode(parsed.mode)) {
    return {
      ok: false,
      error: 'Field \'mode\' must be either "schematic" or "breadboard".',
    };
  }

  if (!Array.isArray(parsed.components)) {
    return { ok: false, error: "Field 'components' must be an array." };
  }

  if (!Array.isArray(parsed.wires)) {
    return { ok: false, error: "Field 'wires' must be an array." };
  }

  const components: CircuitComponent[] = [];
  for (let i = 0; i < parsed.components.length; i++) {
    const comp = parseComponent(parsed.components[i]);
    if (!comp) {
      return { ok: false, error: `Invalid component entry at index ${i}.` };
    }
    components.push(comp);
  }

  const wires: Wire[] = [];
  for (let i = 0; i < parsed.wires.length; i++) {
    const wire = parseWire(parsed.wires[i]);
    if (!wire) {
      return { ok: false, error: `Invalid wire entry at index ${i}.` };
    }
    wires.push(wire);
  }

  const existingNets: Net[] = [];
  if (Array.isArray(parsed.nets)) {
    for (const rawNet of parsed.nets) {
      const net = parseNet(rawNet);
      if (net) existingNets.push(net);
    }
  }

  const defaultSettings: ProjectSettings = {
    gridSize: 20,
    snapToGrid: true,
    showGrid: true,
    showOriginGuides: true,
  };

  let settings: ProjectSettings = defaultSettings;
  if (parsed.settings !== undefined) {
    if (!isRecord(parsed.settings)) {
      return { ok: false, error: "Field 'settings' must be an object when provided." };
    }
    const gridSize =
      parsed.settings.gridSize !== undefined
        ? sanitizeGridSize(parsed.settings.gridSize)
        : defaultSettings.gridSize;
    if (gridSize === null) {
      return {
        ok: false,
        error: "Field 'settings.gridSize' must be a number between 8 and 64.",
      };
    }
    settings = {
      gridSize,
      snapToGrid:
        typeof parsed.settings.snapToGrid === "boolean"
          ? parsed.settings.snapToGrid
          : defaultSettings.snapToGrid,
      showGrid:
        typeof parsed.settings.showGrid === "boolean"
          ? parsed.settings.showGrid
          : defaultSettings.showGrid,
      showOriginGuides:
        typeof parsed.settings.showOriginGuides === "boolean"
          ? parsed.settings.showOriginGuides
          : defaultSettings.showOriginGuides,
    };
  }

  const breadboard = parseBreadboardLayout(parsed.breadboard);
  const connectivity = rebuildNets(components, wires, existingNets, breadboard);
  const droppedWires = wires.length - connectivity.wires.length;
  const migratedFrom = rawVersion !== PROJECT_SCHEMA_VERSION ? rawVersion : undefined;

  const warnings: string[] = [];
  if (!SUPPORTED_LEGACY_VERSIONS.has(rawVersion)) {
    warnings.push(`Imported schema v${rawVersion}; migrated cautiously to v${PROJECT_SCHEMA_VERSION}.`);
  } else if (migratedFrom) {
    warnings.push(`Migrated project from schema v${migratedFrom} to v${PROJECT_SCHEMA_VERSION}.`);
  }
  if (droppedWires > 0) {
    warnings.push(`Ignored ${droppedWires} dangling wire reference(s) with missing pins.`);
  }

  const KNOWN_KEYS = new Set([
    "id",
    "name",
    "version",
    "mode",
    "components",
    "wires",
    "nets",
    "breadboard",
    "settings",
  ]);
  const extensions: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(parsed)) {
    if (!KNOWN_KEYS.has(key)) {
      extensions[key] = val;
    }
  }
  const hasExtensions = Object.keys(extensions).length > 0;

  const project: CircuitProject = {
    id,
    name,
    version: PROJECT_SCHEMA_VERSION,
    mode: parsed.mode,
    components: connectivity.components,
    wires: connectivity.wires,
    nets: connectivity.nets,
    breadboard,
    settings,
    ...(hasExtensions ? { extensions } : {}),
  };

  return {
    ok: true,
    project,
    ...(migratedFrom ? { migratedFrom } : {}),
    ...(warnings.length > 0 ? { warning: warnings.join(" ") } : {}),
  };
}

/** Generate a safe download filename from a project name. */
export function buildProjectFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "devl-circuit"}.devl.json`;
}

/** Trigger a client-side JSON download of the active project. */
export function downloadProjectJson(project: CircuitProject): void {
  const payload = JSON.stringify(serializeProject(project), null, 2);
  const blob = new Blob([payload], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = buildProjectFilename(project.name);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
