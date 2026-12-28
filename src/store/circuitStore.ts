import { create } from "zustand";
import type {
  CircuitComponent,
  CircuitProject,
  EditorMode,
  Net,
  PinReference,
  Position,
  ProjectSettings,
  Rotation,
  Wire,
} from "../types";
import {
  buildBreadboardTopology,
  computeComponentPlacement,
  findAvailableBenchSlot,
  findAvailablePlacement,
  isBenchtopPreferredType,
  parsePinEndpointId,
  type BreadboardComponentPlacement,
  type BreadboardConfig,
  type BreadboardJumper,
  type BreadboardLayoutState,
} from "../features/breadboard";
import { cloneComponents, createComponentInstance } from "../features/components/ComponentFactory";
import { getComponentDefinition } from "../features/components/ComponentRegistry";
import { rotateStep, snapPosition } from "../features/workspace/geometry";
import {
  canConnectPins,
  cloneNets,
  cloneWires,
  rebuildNets,
} from "../features/workspace/netModel";
import { createDefaultProject } from "../services/projectJson";
import { loadProjectDraft, saveProjectDraft } from "../services/storageService";
import { createId } from "../utils/id";

export interface ProjectSnapshot {
  name: string;
  mode: EditorMode;
  settings: ProjectSettings;
  components: CircuitComponent[];
  wires: Wire[];
  nets: Net[];
  breadboard: BreadboardLayoutState;
}

const MAX_HISTORY = 60;

function cloneBreadboard(bb: BreadboardLayoutState): BreadboardLayoutState {
  const placements: Record<string, BreadboardComponentPlacement> = {};
  for (const [k, v] of Object.entries(bb.placements)) {
    placements[k] = {
      ...v,
      ...(v.position ? { position: { ...v.position } } : {}),
      pinHoles: { ...v.pinHoles },
    };
  }
  return {
    config: { ...bb.config },
    jumpers: bb.jumpers.map((j) => ({ ...j })),
    placements,
  };
}

export function takeProjectSnapshot(project: CircuitProject): ProjectSnapshot {
  return {
    name: project.name,
    mode: project.mode,
    settings: { ...project.settings },
    components: cloneComponents(project.components),
    wires: cloneWires(project.wires),
    nets: cloneNets(project.nets),
    breadboard: cloneBreadboard(project.breadboard),
  };
}

function applySnapshot(project: CircuitProject, snap: ProjectSnapshot): CircuitProject {
  return {
    ...project,
    name: snap.name,
    mode: snap.mode,
    settings: { ...snap.settings },
    components: cloneComponents(snap.components),
    wires: cloneWires(snap.wires),
    nets: cloneNets(snap.nets),
    breadboard: cloneBreadboard(snap.breadboard),
  };
}

function settingsEqual(a: ProjectSettings, b: ProjectSettings): boolean {
  return (
    a.gridSize === b.gridSize &&
    a.snapToGrid === b.snapToGrid &&
    a.showGrid === b.showGrid &&
    a.showOriginGuides === b.showOriginGuides
  );
}

/** Shift bent wire waypoints smoothly along with moving components. */
function translateWireWaypoints(
  wires: Wire[],
  deltas: Record<string, Position>,
): Wire[] {
  let anyChanged = false;
  const next = wires.map((wire) => {
    if (!wire.waypoints || wire.waypoints.length === 0) return wire;
    const srcDelta = deltas[wire.source.componentId];
    const dstDelta = deltas[wire.target.componentId];
    if (!srcDelta && !dstDelta) return wire;

    anyChanged = true;
    if (srcDelta && dstDelta) {
      return {
        ...wire,
        waypoints: wire.waypoints.map((wp) => ({
          x: Math.round(wp.x + srcDelta.x),
          y: Math.round(wp.y + srcDelta.y),
        })),
      };
    }

    const lastIdx = wire.waypoints.length - 1;
    return {
      ...wire,
      waypoints: wire.waypoints.map((wp, idx) => {
        if (srcDelta && idx === 0) {
          return { x: Math.round(wp.x + srcDelta.x), y: Math.round(wp.y + srcDelta.y) };
        }
        if (dstDelta && idx === lastIdx) {
          return { x: Math.round(wp.x + dstDelta.x), y: Math.round(wp.y + dstDelta.y) };
        }
        return wp;
      }),
    };
  });
  return anyChanged ? next : wires;
}

export interface AddWireResult {
  ok: boolean;
  wire?: Wire;
  net?: Net;
  error?: string;
}

interface CircuitStoreState {
  project: CircuitProject;
  isDirty: boolean;
  lastSavedAt: string | null;
  past: ProjectSnapshot[];
  future: ProjectSnapshot[];

  // Metadata & settings
  setProjectName: (name: string) => void;
  setEditorMode: (mode: EditorMode) => void;
  updateSettings: (patch: Partial<ProjectSettings>) => void;
  newProject: (options?: { name?: string; mode?: EditorMode }) => void;
  loadImportedProject: (project: CircuitProject) => void;
  saveDraft: () => { ok: boolean; savedAt?: string; error?: string };

  // Component editing
  addComponent: (definitionType: string, rawPosition: Position) => CircuitComponent | null;
  moveComponentsLive: (positions: Record<string, Position>) => void;
  commitSnapshotIfChanged: (beforeSnapshot: ProjectSnapshot) => boolean;
  moveComponentsByDelta: (ids: readonly string[], delta: Position) => boolean;
  rotateComponents: (ids: readonly string[], direction?: "cw" | "ccw") => boolean;
  setComponentRotation: (id: string, rotation: Rotation) => void;
  updateComponentName: (id: string, name: string) => void;
  updateComponentProperty: (
    id: string,
    key: string,
    value: string | number | boolean,
  ) => void;

  // Wiring & nets
  addWire: (source: PinReference, target: PinReference, waypoints?: Position[]) => AddWireResult;
  updateWire: (
    id: string,
    patch: { label?: string; color?: string; waypoints?: Position[] | null },
  ) => void;
  deleteWire: (id: string) => boolean;
  deleteNet: (netId: string) => boolean;
  renameNet: (netId: string, name: string) => void;

  // Bulk deletion
  deleteElements: (componentIds: readonly string[], wireIds: readonly string[]) => {
    removedComponents: number;
    removedWires: number;
  };

  // Breadboard physical layout (shares the exact same components, pins & Nets)
  setBreadboardConfig: (config: BreadboardConfig) => void;
  placeComponentOnBreadboard: (
    componentId: string,
    anchorHoleId: string,
    orientation?: 0 | 180,
  ) => { ok: boolean; error?: string };
  addAndPlaceOnBreadboard: (
    definitionType: string,
    anchorHoleId: string,
  ) => { ok: boolean; component?: CircuitComponent; error?: string };
  placeComponentOffBoard: (
    componentId: string,
    position: Position,
    orientation?: 0 | 180,
  ) => { ok: boolean; error?: string };
  addAndPlaceOffBoard: (
    definitionType: string,
    position: Position,
    orientation?: 0 | 180,
  ) => { ok: boolean; component?: CircuitComponent; error?: string };
  moveOffBoardLive: (componentId: string, position: Position) => void;
  rotateBreadboardPlacement: (componentId: string) => { ok: boolean; error?: string };
  removeComponentFromBreadboard: (componentId: string) => boolean;
  autoPlaceUnplacedOnBreadboard: () => number;
  addBreadboardJumper: (
    fromHoleId: string,
    toHoleId: string,
    color?: string,
  ) => { ok: boolean; jumper?: BreadboardJumper; error?: string };
  updateBreadboardJumper: (id: string, patch: { color?: string; label?: string }) => void;
  deleteBreadboardJumper: (id: string) => boolean;

  // History
  undo: () => boolean;
  redo: () => boolean;
}

const initialDraft = typeof window !== "undefined" ? loadProjectDraft() : null;

export const useCircuitStore = create<CircuitStoreState>((set, get) => ({
  project: initialDraft?.project ?? createDefaultProject(),
  isDirty: false,
  lastSavedAt: initialDraft?.savedAt ?? null,
  past: [],
  future: [],

  setProjectName: (rawName) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const { project, past } = get();
    if (project.name === trimmed) return;
    const prev = takeProjectSnapshot(project);
    set({
      project: { ...project, name: trimmed },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
  },

  setEditorMode: (mode) => {
    const { project, past } = get();
    if (project.mode === mode) return;
    const prev = takeProjectSnapshot(project);
    set({
      project: { ...project, mode },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
  },

  updateSettings: (patch) => {
    const { project, past } = get();
    const nextSettings: ProjectSettings = { ...project.settings, ...patch };
    if (settingsEqual(project.settings, nextSettings)) return;
    const prev = takeProjectSnapshot(project);
    set({
      project: { ...project, settings: nextSettings },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
  },

  newProject: (options) => {
    const fresh = createDefaultProject(options);
    set({
      project: fresh,
      isDirty: false,
      lastSavedAt: null,
      past: [],
      future: [],
    });
  },

  loadImportedProject: (project) => {
    set({
      project,
      isDirty: true,
      past: [],
      future: [],
    });
  },

  saveDraft: () => {
    const result = saveProjectDraft(get().project);
    if (result.ok && result.savedAt) {
      set({ isDirty: false, lastSavedAt: result.savedAt });
    }
    return result;
  },

  addComponent: (definitionType, rawPosition) => {
    const definition = getComponentDefinition(definitionType);
    if (!definition) return null;
    const { project, past } = get();
    const snapped = snapPosition(
      rawPosition,
      project.settings.gridSize,
      project.settings.snapToGrid,
    );
    const instance = createComponentInstance(definition, snapped, project.components);
    const prev = takeProjectSnapshot(project);
    set({
      project: {
        ...project,
        components: [...project.components, instance],
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
    return instance;
  },

  // Live position update during pointer drag — intentionally skips undo history.
  moveComponentsLive: (positions) => {
    const { project } = get();
    let changed = false;
    const deltas: Record<string, Position> = {};
    const nextComponents = project.components.map((comp) => {
      const target = positions[comp.id];
      if (!target) return comp;
      const dx = target.x - comp.position.x;
      const dy = target.y - comp.position.y;
      if (dx === 0 && dy === 0) return comp;
      changed = true;
      deltas[comp.id] = { x: dx, y: dy };
      return {
        ...comp,
        position: { x: target.x, y: target.y },
        layout: {
          ...comp.layout,
          [project.mode]: { x: target.x, y: target.y },
        },
      };
    });
    if (!changed) return;
    set({
      project: {
        ...project,
        components: nextComponents,
        wires: translateWireWaypoints(project.wires, deltas),
      },
      isDirty: true,
    });
  },

  // Commit a pre-drag snapshot once pointer movement finishes.
  commitSnapshotIfChanged: (beforeSnapshot) => {
    const { project, past } = get();
    const moved = project.components.some((comp) => {
      const before = beforeSnapshot.components.find((c) => c.id === comp.id);
      return (
        !before ||
        before.position.x !== comp.position.x ||
        before.position.y !== comp.position.y
      );
    });
    if (!moved) return false;
    set({
      past: [...past.slice(-(MAX_HISTORY - 1)), beforeSnapshot],
      future: [],
      isDirty: true,
    });
    return true;
  },

  moveComponentsByDelta: (ids, delta) => {
    if (ids.length === 0 || (delta.x === 0 && delta.y === 0)) return false;
    const idSet = new Set(ids);
    const { project, past } = get();
    if (!project.components.some((c) => idSet.has(c.id))) return false;
    const prev = takeProjectSnapshot(project);
    const deltas: Record<string, Position> = {};
    const nextComponents = project.components.map((comp) => {
      if (!idSet.has(comp.id)) return comp;
      deltas[comp.id] = delta;
      const nextPos = {
        x: comp.position.x + delta.x,
        y: comp.position.y + delta.y,
      };
      return {
        ...comp,
        position: nextPos,
        layout: { ...comp.layout, [project.mode]: { ...nextPos } },
      };
    });
    set({
      project: {
        ...project,
        components: nextComponents,
        wires: translateWireWaypoints(project.wires, deltas),
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
    return true;
  },

  rotateComponents: (ids, direction = "cw") => {
    if (ids.length === 0) return false;
    const idSet = new Set(ids);
    const { project, past } = get();
    if (!project.components.some((c) => idSet.has(c.id))) return false;
    const prev = takeProjectSnapshot(project);
    const nextComponents = project.components.map((comp) =>
      idSet.has(comp.id)
        ? { ...comp, rotation: rotateStep(comp.rotation, direction) }
        : comp,
    );
    set({
      project: { ...project, components: nextComponents },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
    return true;
  },

  setComponentRotation: (id, rotation) => {
    const { project, past } = get();
    const target = project.components.find((c) => c.id === id);
    if (!target || target.rotation === rotation) return;
    const prev = takeProjectSnapshot(project);
    set({
      project: {
        ...project,
        components: project.components.map((c) => (c.id === id ? { ...c, rotation } : c)),
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
  },

  updateComponentName: (id, rawName) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const { project, past } = get();
    const target = project.components.find((c) => c.id === id);
    if (!target || target.name === trimmed) return;
    const prev = takeProjectSnapshot(project);
    set({
      project: {
        ...project,
        components: project.components.map((c) => (c.id === id ? { ...c, name: trimmed } : c)),
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
  },

  updateComponentProperty: (id, key, value) => {
    const { project, past } = get();
    const target = project.components.find((c) => c.id === id);
    if (!target || target.properties[key] === value) return;
    const prev = takeProjectSnapshot(project);
    set({
      project: {
        ...project,
        components: project.components.map((c) =>
          c.id === id ? { ...c, properties: { ...c.properties, [key]: value } } : c,
        ),
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
  },

  addWire: (source, target, waypoints) => {
    const { project, past } = get();
    const check = canConnectPins(project.components, project.wires, source, target);
    if (!check.ok) {
      return { ok: false, error: check.reason };
    }

    const prev = takeProjectSnapshot(project);
    const cleanedWaypoints =
      waypoints && waypoints.length > 0
        ? waypoints.map((pt) => ({ x: Math.round(pt.x), y: Math.round(pt.y) }))
        : undefined;
    const wire: Wire = {
      id: createId("wire"),
      source: { componentId: source.componentId, pinId: source.pinId },
      target: { componentId: target.componentId, pinId: target.pinId },
      ...(cleanedWaypoints ? { waypoints: cleanedWaypoints } : {}),
    };

    const connectivity = rebuildNets(
      project.components,
      [...project.wires, wire],
      project.nets,
      project.breadboard,
    );
    const savedWire = connectivity.wires.find((w) => w.id === wire.id);
    const net = savedWire?.netId
      ? connectivity.nets.find((n) => n.id === savedWire.netId)
      : undefined;

    set({
      project: {
        ...project,
        components: connectivity.components,
        wires: connectivity.wires,
        nets: connectivity.nets,
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });

    return { ok: true, wire: savedWire, net };
  },

  updateWire: (id, patch) => {
    const { project, past } = get();
    const target = project.wires.find((w) => w.id === id);
    if (!target) return;
    const nextLabel = patch.label !== undefined ? patch.label.trim() : target.label;
    const nextColor = patch.color !== undefined ? patch.color : target.color;
    const nextWaypoints =
      patch.waypoints !== undefined
        ? patch.waypoints && patch.waypoints.length > 0
          ? patch.waypoints.map((pt) => ({ x: Math.round(pt.x), y: Math.round(pt.y) }))
          : undefined
        : target.waypoints;
    const waypointsChanged =
      patch.waypoints !== undefined &&
      JSON.stringify(nextWaypoints ?? []) !== JSON.stringify(target.waypoints ?? []);
    if (nextLabel === target.label && nextColor === target.color && !waypointsChanged) return;

    const prev = takeProjectSnapshot(project);
    set({
      project: {
        ...project,
        wires: project.wires.map((w) =>
          w.id === id
            ? {
                ...w,
                ...(nextLabel ? { label: nextLabel } : { label: undefined }),
                ...(nextColor ? { color: nextColor } : { color: undefined }),
                ...(nextWaypoints ? { waypoints: nextWaypoints } : { waypoints: undefined }),
              }
            : w,
        ),
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
  },

  deleteWire: (id) => {
    const { removedWires } = get().deleteElements([], [id]);
    return removedWires > 0;
  },

  deleteNet: (netId) => {
    const { project } = get();
    const wireIds = project.wires.filter((w) => w.netId === netId).map((w) => w.id);
    if (wireIds.length === 0) return false;
    return get().deleteElements([], wireIds).removedWires > 0;
  },

  renameNet: (netId, rawName) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const { project, past } = get();
    const target = project.nets.find((n) => n.id === netId);
    if (!target || target.name === trimmed) return;
    const prev = takeProjectSnapshot(project);
    set({
      project: {
        ...project,
        nets: project.nets.map((n) => (n.id === netId ? { ...n, name: trimmed } : n)),
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
  },

  deleteElements: (componentIds, wireIds) => {
    const compSet = new Set(componentIds);
    const wireSet = new Set(wireIds);
    const { project, past } = get();

    const remainingComponents = project.components.filter((c) => !compSet.has(c.id));
    const removedComponents = project.components.length - remainingComponents.length;

    const remainingWires = project.wires.filter(
      (w) =>
        !wireSet.has(w.id) &&
        !compSet.has(w.source.componentId) &&
        !compSet.has(w.target.componentId),
    );
    const removedWires = project.wires.length - remainingWires.length;

    if (removedComponents === 0 && removedWires === 0) {
      return { removedComponents: 0, removedWires: 0 };
    }

    const nextPlacements: Record<string, BreadboardComponentPlacement> = {};
    for (const [k, v] of Object.entries(project.breadboard.placements)) {
      if (!compSet.has(k)) nextPlacements[k] = v;
    }
    const nextJumpers = project.breadboard.jumpers.filter((j) => {
      const fromPin = parsePinEndpointId(j.fromHoleId);
      const toPin = parsePinEndpointId(j.toHoleId);
      if (fromPin && compSet.has(fromPin.componentId)) return false;
      if (toPin && compSet.has(toPin.componentId)) return false;
      return true;
    });
    const nextBreadboard: BreadboardLayoutState = {
      ...project.breadboard,
      jumpers: nextJumpers,
      placements: nextPlacements,
    };

    const prev = takeProjectSnapshot(project);
    const connectivity = rebuildNets(
      remainingComponents,
      remainingWires,
      project.nets,
      nextBreadboard,
    );

    set({
      project: {
        ...project,
        components: connectivity.components,
        wires: connectivity.wires,
        nets: connectivity.nets,
        breadboard: nextBreadboard,
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });

    return { removedComponents, removedWires };
  },

  setBreadboardConfig: (config) => {
    const { project, past } = get();
    const prev = takeProjectSnapshot(project);
    const nextBreadboard: BreadboardLayoutState = {
      ...project.breadboard,
      config: { ...config },
    };
    const connectivity = rebuildNets(
      project.components,
      project.wires,
      project.nets,
      nextBreadboard,
    );
    set({
      project: {
        ...project,
        components: connectivity.components,
        wires: connectivity.wires,
        nets: connectivity.nets,
        breadboard: nextBreadboard,
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
  },

  placeComponentOnBreadboard: (componentId, anchorHoleId, orientation) => {
    const { project, past } = get();
    const comp = project.components.find((c) => c.id === componentId);
    if (!comp) return { ok: false, error: "Component not found." };

    const topology = buildBreadboardTopology(project.breadboard.config);
    const anchorHole = topology.holeById.get(anchorHoleId);
    if (!anchorHole) return { ok: false, error: `Hole ${anchorHoleId} does not exist.` };

    const existingOrientation =
      orientation ?? project.breadboard.placements[componentId]?.orientation ?? 0;
    const attempt = computeComponentPlacement(
      topology,
      comp,
      anchorHole,
      project.breadboard.placements,
      existingOrientation,
    );
    if (!attempt.ok) return { ok: false, error: attempt.reason };

    const prev = takeProjectSnapshot(project);
    // Moving an off-board module into physical holes clears any stale PIN: lead jumpers for it.
    const nextJumpers =
      project.breadboard.placements[componentId]?.kind === "offboard"
        ? project.breadboard.jumpers.filter((j) => {
            const fromPin = parsePinEndpointId(j.fromHoleId);
            const toPin = parsePinEndpointId(j.toHoleId);
            return fromPin?.componentId !== componentId && toPin?.componentId !== componentId;
          })
        : project.breadboard.jumpers;
    const nextBreadboard: BreadboardLayoutState = {
      ...project.breadboard,
      jumpers: nextJumpers,
      placements: {
        ...project.breadboard.placements,
        [componentId]: attempt.placement,
      },
    };
    const connectivity = rebuildNets(
      project.components,
      project.wires,
      project.nets,
      nextBreadboard,
    );
    set({
      project: {
        ...project,
        components: connectivity.components,
        wires: connectivity.wires,
        nets: connectivity.nets,
        breadboard: nextBreadboard,
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
    return { ok: true };
  },

  addAndPlaceOnBreadboard: (definitionType, anchorHoleId) => {
    const definition = getComponentDefinition(definitionType);
    if (!definition) return { ok: false, error: `Unknown component type "${definitionType}".` };

    const { project, past } = get();
    const topology = buildBreadboardTopology(project.breadboard.config);
    const anchorHole = topology.holeById.get(anchorHoleId);
    if (!anchorHole) return { ok: false, error: `Hole ${anchorHoleId} does not exist.` };

    const offset = (project.components.length % 6) * 20;
    const instance = createComponentInstance(
      definition,
      { x: offset, y: offset },
      project.components,
    );
    const attempt = computeComponentPlacement(
      topology,
      instance,
      anchorHole,
      project.breadboard.placements,
      0,
    );
    if (!attempt.ok) return { ok: false, error: attempt.reason };

    const prev = takeProjectSnapshot(project);
    const nextComponents = [...project.components, instance];
    const nextBreadboard: BreadboardLayoutState = {
      ...project.breadboard,
      placements: {
        ...project.breadboard.placements,
        [instance.id]: attempt.placement,
      },
    };
    const connectivity = rebuildNets(
      nextComponents,
      project.wires,
      project.nets,
      nextBreadboard,
    );
    set({
      project: {
        ...project,
        components: connectivity.components,
        wires: connectivity.wires,
        nets: connectivity.nets,
        breadboard: nextBreadboard,
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
    return { ok: true, component: instance };
  },

  placeComponentOffBoard: (componentId, position, orientation) => {
    const { project, past } = get();
    const comp = project.components.find((c) => c.id === componentId);
    if (!comp) return { ok: false, error: "Component not found." };

    const existing = project.breadboard.placements[componentId];
    const nextOrientation: 0 | 180 =
      orientation ??
      existing?.orientation ??
      (comp.type.startsWith("output-") && comp.pins.length === 1 ? 180 : 0);
    const snappedPos = { x: Math.round(position.x / 20) * 20, y: Math.round(position.y / 20) * 20 };

    const prev = takeProjectSnapshot(project);
    const nextBreadboard: BreadboardLayoutState = {
      ...project.breadboard,
      placements: {
        ...project.breadboard.placements,
        [componentId]: {
          componentId,
          kind: "offboard",
          anchorCol: 0,
          orientation: nextOrientation,
          position: snappedPos,
          pinHoles: {},
        },
      },
    };
    const connectivity = rebuildNets(
      project.components,
      project.wires,
      project.nets,
      nextBreadboard,
    );
    set({
      project: {
        ...project,
        components: connectivity.components,
        wires: connectivity.wires,
        nets: connectivity.nets,
        breadboard: nextBreadboard,
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
    return { ok: true };
  },

  addAndPlaceOffBoard: (definitionType, position, orientation) => {
    const definition = getComponentDefinition(definitionType);
    if (!definition) return { ok: false, error: `Unknown component type "${definitionType}".` };

    const { project, past } = get();
    const offset = (project.components.length % 6) * 20;
    const instance = createComponentInstance(
      definition,
      { x: offset, y: offset },
      project.components,
    );
    const nextOrientation: 0 | 180 =
      orientation ??
      (definition.type.startsWith("output-") && instance.pins.length === 1 ? 180 : 0);
    const snappedPos = { x: Math.round(position.x / 20) * 20, y: Math.round(position.y / 20) * 20 };

    const prev = takeProjectSnapshot(project);
    const nextComponents = [...project.components, instance];
    const nextBreadboard: BreadboardLayoutState = {
      ...project.breadboard,
      placements: {
        ...project.breadboard.placements,
        [instance.id]: {
          componentId: instance.id,
          kind: "offboard",
          anchorCol: 0,
          orientation: nextOrientation,
          position: snappedPos,
          pinHoles: {},
        },
      },
    };
    const connectivity = rebuildNets(
      nextComponents,
      project.wires,
      project.nets,
      nextBreadboard,
    );
    set({
      project: {
        ...project,
        components: connectivity.components,
        wires: connectivity.wires,
        nets: connectivity.nets,
        breadboard: nextBreadboard,
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
    return { ok: true, component: instance };
  },

  moveOffBoardLive: (componentId, position) => {
    const { project } = get();
    const current = project.breadboard.placements[componentId];
    if (!current || current.kind !== "offboard") return;
    const snappedPos = { x: Math.round(position.x), y: Math.round(position.y) };
    if (
      current.position &&
      current.position.x === snappedPos.x &&
      current.position.y === snappedPos.y
    ) {
      return;
    }
    set({
      project: {
        ...project,
        breadboard: {
          ...project.breadboard,
          placements: {
            ...project.breadboard.placements,
            [componentId]: {
              ...current,
              position: snappedPos,
            },
          },
        },
      },
      isDirty: true,
    });
  },

  rotateBreadboardPlacement: (componentId) => {
    const { project } = get();
    const current = project.breadboard.placements[componentId];
    if (!current) return { ok: false, error: "Component is not placed on the breadboard." };
    const nextOrientation: 0 | 180 = current.orientation === 0 ? 180 : 0;
    if (current.kind === "offboard" && current.position) {
      return get().placeComponentOffBoard(componentId, current.position, nextOrientation);
    }
    const anchorHoleId =
      current.anchorRow !== undefined
        ? `T-${current.anchorCol}-${current.anchorRow}`
        : `T-${current.anchorCol}-f`;
    return get().placeComponentOnBreadboard(componentId, anchorHoleId, nextOrientation);
  },

  removeComponentFromBreadboard: (componentId) => {
    const { project, past } = get();
    if (!project.breadboard.placements[componentId]) return false;
    const prev = takeProjectSnapshot(project);
    const nextPlacements: Record<string, BreadboardComponentPlacement> = {};
    for (const [k, v] of Object.entries(project.breadboard.placements)) {
      if (k !== componentId) nextPlacements[k] = v;
    }
    const nextBreadboard: BreadboardLayoutState = {
      ...project.breadboard,
      placements: nextPlacements,
    };
    const connectivity = rebuildNets(
      project.components,
      project.wires,
      project.nets,
      nextBreadboard,
    );
    set({
      project: {
        ...project,
        components: connectivity.components,
        wires: connectivity.wires,
        nets: connectivity.nets,
        breadboard: nextBreadboard,
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
    return true;
  },

  autoPlaceUnplacedOnBreadboard: () => {
    const { project, past } = get();
    const topology = buildBreadboardTopology(project.breadboard.config);
    const placements = { ...project.breadboard.placements };
    let placedCount = 0;

    for (const comp of project.components) {
      if (placements[comp.id]) continue;
      if (isBenchtopPreferredType(comp.type)) {
        const slot = findAvailableBenchSlot(topology, comp, placements);
        placements[comp.id] = {
          componentId: comp.id,
          kind: "offboard",
          anchorCol: 0,
          orientation: slot.orientation,
          position: slot.position,
          pinHoles: {},
        };
        placedCount += 1;
        continue;
      }
      const found = findAvailablePlacement(topology, comp, placements);
      if (found) {
        placements[comp.id] = found;
        placedCount += 1;
      }
    }

    if (placedCount === 0) return 0;

    const prev = takeProjectSnapshot(project);
    const nextBreadboard: BreadboardLayoutState = {
      ...project.breadboard,
      placements,
    };
    const connectivity = rebuildNets(
      project.components,
      project.wires,
      project.nets,
      nextBreadboard,
    );
    set({
      project: {
        ...project,
        components: connectivity.components,
        wires: connectivity.wires,
        nets: connectivity.nets,
        breadboard: nextBreadboard,
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
    return placedCount;
  },

  addBreadboardJumper: (fromHoleId, toHoleId, color = "#3B82F6") => {
    if (fromHoleId === toHoleId) {
      return { ok: false, error: "Cannot connect an endpoint to itself." };
    }
    const { project, past } = get();
    const topology = buildBreadboardTopology(project.breadboard.config);
    const isValidEndpoint = (endpointId: string): boolean => {
      if (topology.holeById.has(endpointId)) return true;
      const parsed = parsePinEndpointId(endpointId);
      if (!parsed) return false;
      const comp = project.components.find((c) => c.id === parsed.componentId);
      return Boolean(comp?.pins.some((p) => p.id === parsed.pinId));
    };
    if (!isValidEndpoint(fromHoleId) || !isValidEndpoint(toHoleId)) {
      return { ok: false, error: "Invalid breadboard hole or component pin endpoint." };
    }
    const exists = project.breadboard.jumpers.some(
      (j) =>
        (j.fromHoleId === fromHoleId && j.toHoleId === toHoleId) ||
        (j.fromHoleId === toHoleId && j.toHoleId === fromHoleId),
    );
    if (exists) {
      return { ok: false, error: "A jumper already connects these two holes." };
    }

    const prev = takeProjectSnapshot(project);
    const jumper: BreadboardJumper = {
      id: createId("jmp"),
      fromHoleId,
      toHoleId,
      color,
    };
    const nextBreadboard: BreadboardLayoutState = {
      ...project.breadboard,
      jumpers: [...project.breadboard.jumpers, jumper],
    };
    const connectivity = rebuildNets(
      project.components,
      project.wires,
      project.nets,
      nextBreadboard,
    );
    set({
      project: {
        ...project,
        components: connectivity.components,
        wires: connectivity.wires,
        nets: connectivity.nets,
        breadboard: nextBreadboard,
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
    return { ok: true, jumper };
  },

  updateBreadboardJumper: (id, patch) => {
    const { project, past } = get();
    const target = project.breadboard.jumpers.find((j) => j.id === id);
    if (!target) return;
    const prev = takeProjectSnapshot(project);
    const nextJumpers = project.breadboard.jumpers.map((j) =>
      j.id === id
        ? {
            ...j,
            ...(patch.color !== undefined ? { color: patch.color } : {}),
            ...(patch.label !== undefined
              ? patch.label.trim()
                ? { label: patch.label.trim() }
                : { label: undefined }
              : {}),
          }
        : j,
    );
    set({
      project: {
        ...project,
        breadboard: { ...project.breadboard, jumpers: nextJumpers },
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
  },

  deleteBreadboardJumper: (id) => {
    const { project, past } = get();
    const remaining = project.breadboard.jumpers.filter((j) => j.id !== id);
    if (remaining.length === project.breadboard.jumpers.length) return false;
    const prev = takeProjectSnapshot(project);
    const nextBreadboard: BreadboardLayoutState = {
      ...project.breadboard,
      jumpers: remaining,
    };
    const connectivity = rebuildNets(
      project.components,
      project.wires,
      project.nets,
      nextBreadboard,
    );
    set({
      project: {
        ...project,
        components: connectivity.components,
        wires: connectivity.wires,
        nets: connectivity.nets,
        breadboard: nextBreadboard,
      },
      isDirty: true,
      past: [...past.slice(-(MAX_HISTORY - 1)), prev],
      future: [],
    });
    return true;
  },

  undo: () => {
    const { past, future, project } = get();
    if (past.length === 0) return false;
    const previous = past[past.length - 1];
    const currentSnapshot = takeProjectSnapshot(project);
    set({
      project: applySnapshot(project, previous),
      past: past.slice(0, -1),
      future: [currentSnapshot, ...future],
      isDirty: true,
    });
    return true;
  },

  redo: () => {
    const { past, future, project } = get();
    if (future.length === 0) return false;
    const next = future[0];
    const currentSnapshot = takeProjectSnapshot(project);
    set({
      project: applySnapshot(project, next),
      past: [...past, currentSnapshot],
      future: future.slice(1),
      isDirty: true,
    });
    return true;
  },
}));
