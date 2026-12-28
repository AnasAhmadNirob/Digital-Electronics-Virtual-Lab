import { beforeEach, describe, expect, it } from "vitest";
import { getComponentDefinition } from "../features/components/ComponentRegistry";
import {
  getComponentWorldBounds,
  getPinWorldAnchor,
} from "../features/workspace/componentLayout";
import {
  buildOrthogonalPoints,
  computeCrossoverBridges,
  insertWaypointInOrder,
  pointsToSvgPathWithBridges,
  rotateOffset,
  screenToWorld,
  snapPosition,
  worldToScreen,
  zoomAroundCursor,
} from "../features/workspace/geometry";
import { canConnectPins, rebuildNets } from "../features/workspace/netModel";
import {
  PROJECT_SCHEMA_VERSION,
  parseAndValidateProjectJson,
  serializeProject,
} from "../services/projectJson";
import { takeProjectSnapshot, useCircuitStore } from "../store/circuitStore";

beforeEach(() => {
  useCircuitStore.getState().newProject({ name: "Workspace Test", mode: "schematic" });
});

describe("Coordinate conversion & grid snapping", () => {
  it("round-trips screen and world coordinates accurately across pan and zoom", () => {
    const rect = { left: 100, top: 50, width: 800, height: 600 };
    const viewport = { zoom: 150, pan: { x: 40, y: -30 } };
    const world = screenToWorld(620, 410, rect, viewport);
    const back = worldToScreen(world, rect, viewport);
    expect(back.x).toBeCloseTo(620 - rect.left, 5);
    expect(back.y).toBeCloseTo(410 - rect.top, 5);
  });

  it("keeps the world point beneath the cursor anchored when zooming", () => {
    const rect = { left: 0, top: 0, width: 800, height: 600 };
    const initial = { zoom: 100, pan: { x: 20, y: -10 } };
    const cursorX = 550;
    const cursorY = 180;
    const before = screenToWorld(cursorX, cursorY, rect, initial);
    const updated = zoomAroundCursor(initial, cursorX, cursorY, rect, 140);
    const after = screenToWorld(cursorX, cursorY, rect, updated);
    expect(after.x).toBeCloseTo(before.x, 5);
    expect(after.y).toBeCloseTo(before.y, 5);
  });

  it("snaps coordinates only when snap-to-grid is enabled", () => {
    expect(snapPosition({ x: 31, y: -29 }, 20, true)).toEqual({ x: 40, y: -20 });
    expect(snapPosition({ x: 31.4, y: -29.6 }, 20, false)).toEqual({ x: 31, y: -30 });
  });
});

describe("Rotation & pin positioning", () => {
  it("rotates offsets and updates exact pin world anchors for 0/90/180/270 degrees", () => {
    expect(rotateOffset({ x: 40, y: 0 }, 90)).toEqual({ x: -0, y: 40 });
    expect(rotateOffset({ x: 40, y: 0 }, 180)).toEqual({ x: -40, y: -0 });
    expect(rotateOffset({ x: 40, y: 0 }, 270)).toEqual({ x: 0, y: -40 });

    const store = useCircuitStore.getState();
    const gate = store.addComponent("gate-and", { x: 100, y: 100 });
    expect(gate).not.toBeNull();
    if (!gate) return;

    const outputPin = gate.pins.find((p) => p.name === "Y");
    expect(outputPin).toBeDefined();
    if (!outputPin) return;

    const anchor0 = getPinWorldAnchor(useCircuitStore.getState().project.components[0], outputPin.id);
    expect(anchor0?.position).toEqual({ x: 140, y: 100 });
    expect(anchor0?.side).toBe("right");

    const bounds0 = getComponentWorldBounds(useCircuitStore.getState().project.components[0]);
    expect(bounds0.width).toBe(80);
    expect(bounds0.height).toBe(60);

    store.rotateComponents([gate.id], "cw");
    const rotated = useCircuitStore.getState().project.components[0];
    const anchor90 = getPinWorldAnchor(rotated, outputPin.id);
    expect(anchor90?.position).toEqual({ x: 100, y: 140 });
    expect(anchor90?.side).toBe("bottom");

    const bounds90 = getComponentWorldBounds(rotated);
    expect(bounds90.width).toBe(60);
    expect(bounds90.height).toBe(80);
  });

  it("generates orthogonal wire routes with collinear deduping", () => {
    const pts = buildOrthogonalPoints({ x: 0, y: 0 }, { x: 100, y: 40 }, "right", "left");
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[pts.length - 1]).toEqual({ x: 100, y: 40 });
    for (let i = 0; i < pts.length - 1; i++) {
      const horiz = Math.abs(pts[i].y - pts[i + 1].y) < 0.01;
      const vert = Math.abs(pts[i].x - pts[i + 1].x) < 0.01;
      expect(horiz || vert).toBe(true);
    }
  });

  it("routes manual bend waypoints orthogonally and persists/clears them cleanly", () => {
    const pts = buildOrthogonalPoints(
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      "right",
      "left",
      [
        { x: 60, y: -80 },
        { x: 140, y: -80 },
      ],
    );
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[pts.length - 1]).toEqual({ x: 200, y: 0 });
    expect(pts.some((p) => p.x === 60 && p.y === -80)).toBe(true);
    // Collinear point (140, -80) simplifies cleanly into the horizontal bridge ending at (200, -80).
    expect(pts.some((p) => p.x === 200 && p.y === -80)).toBe(true);
    for (let i = 0; i < pts.length - 1; i++) {
      const horiz = Math.abs(pts[i].y - pts[i + 1].y) < 0.01;
      const vert = Math.abs(pts[i].x - pts[i + 1].x) < 0.01;
      expect(horiz || vert).toBe(true);
    }

    const store = useCircuitStore.getState();
    const sw = store.addComponent("input-toggle", { x: -120, y: 0 });
    const gate = store.addComponent("gate-not", { x: 120, y: 0 });
    if (!sw || !gate) return;

    const added = store.addWire(
      { componentId: sw.id, pinId: sw.pins[0].id },
      { componentId: gate.id, pinId: gate.pins[0].id },
      [{ x: 0, y: -60 }],
    );
    expect(added.ok).toBe(true);
    expect(added.wire?.waypoints).toEqual([{ x: 0, y: -60 }]);

    if (added.wire) {
      store.updateWire(added.wire.id, { waypoints: null });
      const cleared = useCircuitStore.getState().project.wires.find((w) => w.id === added.wire!.id);
      expect(cleared?.waypoints).toBeUndefined();
    }

    // Verify smart segment-ordered bend insertion & vertical bend orientation
    const inserted = insertWaypointInOrder(
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      [{ x: 200, y: -40 }],
      { x: 80, y: -20 },
    );
    expect(inserted).toEqual([
      { x: 80, y: -20 },
      { x: 200, y: -40 },
    ]);

    const verticalFirst = buildOrthogonalPoints(
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      "right",
      "left",
      [{ x: 60, y: 80 }],
      "vertical",
    );
    expect(verticalFirst[1]).toEqual({ x: 0, y: 80 });

    // Crossover bridges: generate arc only when different nets cross orthogonally
    const diffBridges = computeCrossoverBridges([
      { wireId: "w1", netKey: "n1", points: [{ x: 0, y: 50 }, { x: 100, y: 50 }] },
      { wireId: "w2", netKey: "n2", points: [{ x: 50, y: 0 }, { x: 50, y: 100 }] },
    ]);
    expect(diffBridges.get("w1")).toEqual([{ x: 50, y: 50 }]);
    const arcPath = pointsToSvgPathWithBridges(
      [{ x: 0, y: 50 }, { x: 100, y: 50 }],
      diffBridges.get("w1"),
      6,
    );
    expect(arcPath).toContain("A 6 6 0 0 1 56 50");

    // Same-net crossings stay flat (no bridge arc)
    const sameBridges = computeCrossoverBridges([
      { wireId: "w1", netKey: "n1", points: [{ x: 0, y: 50 }, { x: 100, y: 50 }] },
      { wireId: "w2", netKey: "n1", points: [{ x: 50, y: 0 }, { x: 50, y: 100 }] },
    ]);
    expect(sameBridges.size).toBe(0);

    // Moving connected components moves attached manual wire bends along with them!
    if (added.wire) {
      store.updateWire(added.wire.id, {
        waypoints: [
          { x: -40, y: -60 },
          { x: 40, y: -60 },
        ],
      });
      store.moveComponentsByDelta([sw.id], { x: 0, y: 40 });
      const afterSingleMove = useCircuitStore.getState().project.wires.find(
        (w) => w.id === added.wire!.id,
      );
      expect(afterSingleMove?.waypoints).toEqual([
        { x: -40, y: -20 },
        { x: 40, y: -60 },
      ]);
      store.moveComponentsByDelta([sw.id, gate.id], { x: 20, y: 20 });
      const afterBothMove = useCircuitStore.getState().project.wires.find(
        (w) => w.id === added.wire!.id,
      );
      expect(afterBothMove?.waypoints).toEqual([
        { x: -20, y: 0 },
        { x: 60, y: -40 },
      ]);
    }
  });
});

describe("Placement, mutation isolation, and deletion", () => {
  it("creates independent component instances without mutating registry definitions", () => {
    const def = getComponentDefinition("passive-resistor");
    expect(def).toBeDefined();
    const store = useCircuitStore.getState();
    const r1 = store.addComponent("passive-resistor", { x: 11, y: 19 });
    const r2 = store.addComponent("passive-resistor", { x: 120, y: 20 });
    expect(r1?.name).toBe("R1");
    expect(r2?.name).toBe("R2");
    expect(r1?.position).toEqual({ x: 20, y: 20 });

    if (r1) {
      store.updateComponentProperty(r1.id, "resistanceOhms", 1000);
    }
    expect(getComponentDefinition("passive-resistor")?.defaultProperties.resistanceOhms).toBe(330);
    expect(useCircuitStore.getState().project.components[1].properties.resistanceOhms).toBe(330);
  });

  it("cascades incident wire removal and cleans up nets when deleting a component", () => {
    const store = useCircuitStore.getState();
    const sw = store.addComponent("input-toggle", { x: -120, y: 0 });
    const gate = store.addComponent("gate-not", { x: 0, y: 0 });
    expect(sw && gate).toBeTruthy();
    if (!sw || !gate) return;

    const wired = store.addWire(
      { componentId: sw.id, pinId: sw.pins[0].id },
      { componentId: gate.id, pinId: gate.pins[0].id },
    );
    expect(wired.ok).toBe(true);
    expect(useCircuitStore.getState().project.nets).toHaveLength(1);

    const removed = store.deleteElements([sw.id], []);
    expect(removed).toEqual({ removedComponents: 1, removedWires: 1 });
    expect(useCircuitStore.getState().project.components).toHaveLength(1);
    expect(useCircuitStore.getState().project.wires).toHaveLength(0);
    expect(useCircuitStore.getState().project.nets).toHaveLength(0);
    expect(useCircuitStore.getState().project.components[0].pins[0].netId).toBeNull();
  });
});

describe("Wiring & Net connectivity", () => {
  it("merges multi-pin fan-out wires into one shared electrical net and splits on deletion", () => {
    const store = useCircuitStore.getState();
    const vcc = store.addComponent("power-vcc", { x: -160, y: -80 });
    const g1 = store.addComponent("gate-and", { x: 0, y: -40 });
    const g2 = store.addComponent("gate-or", { x: 0, y: 80 });
    if (!vcc || !g1 || !g2) return;

    // Self-connection rejected
    const self = canConnectPins(
      useCircuitStore.getState().project.components,
      [],
      { componentId: vcc.id, pinId: vcc.pins[0].id },
      { componentId: vcc.id, pinId: vcc.pins[0].id },
    );
    expect(self.ok).toBe(false);

    // Connect VCC -> G1.A and G1.A -> G2.A => single net with 3 pins & railType VCC
    const w1 = store.addWire(
      { componentId: vcc.id, pinId: vcc.pins[0].id },
      { componentId: g1.id, pinId: g1.pins[0].id },
    );
    const w2 = store.addWire(
      { componentId: g1.id, pinId: g1.pins[0].id },
      { componentId: g2.id, pinId: g2.pins[0].id },
    );
    expect(w1.ok && w2.ok).toBe(true);

    // Duplicate wire rejected (reverse direction too)
    const dup = store.addWire(
      { componentId: g1.id, pinId: g1.pins[0].id },
      { componentId: vcc.id, pinId: vcc.pins[0].id },
    );
    expect(dup.ok).toBe(false);

    const state = useCircuitStore.getState().project;
    expect(state.nets).toHaveLength(1);
    expect(state.nets[0].pins).toHaveLength(3);
    expect(state.nets[0].isPowerRail).toBe(true);
    expect(state.nets[0].railType).toBe("VCC");
    expect(state.nets[0].name).toBe("VCC");

    // Delete w2 => net drops back to 2 pins (VCC & G1.A); G2.A becomes unconnected
    if (w2.wire) {
      store.deleteWire(w2.wire.id);
    }
    const after = useCircuitStore.getState().project;
    expect(after.nets).toHaveLength(1);
    expect(after.nets[0].pins).toHaveLength(2);
    const g2Updated = after.components.find((c) => c.id === g2.id);
    expect(g2Updated?.pins[0].netId).toBeNull();
  });

  it("rebuilds nets deterministically when invoked directly", () => {
    const store = useCircuitStore.getState();
    const a = store.addComponent("gate-not", { x: -100, y: 0 });
    const b = store.addComponent("gate-not", { x: 100, y: 0 });
    if (!a || !b) return;
    const rebuilt = rebuildNets(
      [a, b],
      [
        {
          id: "w-manual",
          source: { componentId: a.id, pinId: a.pins[1].id },
          target: { componentId: b.id, pinId: b.pins[0].id },
        },
      ],
    );
    expect(rebuilt.nets).toHaveLength(1);
    expect(rebuilt.wires[0].netId).toBe(rebuilt.nets[0].id);
  });
});

describe("Undo/Redo history", () => {
  it("supports undo/redo for placement, batched live move, rotation, wiring, and deletion", () => {
    const store = useCircuitStore.getState();
    const g1 = store.addComponent("gate-and", { x: 0, y: 0 });
    const g2 = store.addComponent("gate-not", { x: 160, y: 0 });
    if (!g1 || !g2) return;

    // Simulate many pointermove updates followed by a single commit on pointerup
    const beforeMove = takeProjectSnapshot(useCircuitStore.getState().project);
    const historyLenBefore = useCircuitStore.getState().past.length;
    store.moveComponentsLive({ [g1.id]: { x: 20, y: 0 } });
    store.moveComponentsLive({ [g1.id]: { x: 40, y: 20 } });
    store.moveComponentsLive({ [g1.id]: { x: 60, y: 40 } });
    expect(useCircuitStore.getState().past.length).toBe(historyLenBefore);
    expect(store.commitSnapshotIfChanged(beforeMove)).toBe(true);
    expect(useCircuitStore.getState().past.length).toBe(historyLenBefore + 1);

    // Rotate + Wire + Delete
    store.rotateComponents([g1.id], "cw");
    const wireRes = store.addWire(
      { componentId: g1.id, pinId: g1.pins[2].id },
      { componentId: g2.id, pinId: g2.pins[0].id },
    );
    expect(wireRes.ok).toBe(true);
    store.deleteElements([g2.id], []);
    expect(useCircuitStore.getState().project.components).toHaveLength(1);
    expect(useCircuitStore.getState().project.wires).toHaveLength(0);

    // Undo deletion => g2 and wire return
    expect(store.undo()).toBe(true);
    expect(useCircuitStore.getState().project.components).toHaveLength(2);
    expect(useCircuitStore.getState().project.wires).toHaveLength(1);

    // Undo wiring
    expect(store.undo()).toBe(true);
    expect(useCircuitStore.getState().project.wires).toHaveLength(0);

    // Undo rotation
    expect(store.undo()).toBe(true);
    expect(useCircuitStore.getState().project.components[0].rotation).toBe(0);

    // Undo entire batched move in one step
    expect(store.undo()).toBe(true);
    expect(useCircuitStore.getState().project.components[0].position).toEqual({ x: 0, y: 0 });

    // Redo move
    expect(store.redo()).toBe(true);
    expect(useCircuitStore.getState().project.components[0].position).toEqual({ x: 60, y: 40 });
  });
});

describe("JSON schema v1.1.0 compatibility & migration", () => {
  it("exports and re-imports components, wires, and nets cleanly", () => {
    const store = useCircuitStore.getState();
    const sw = store.addComponent("input-toggle", { x: -120, y: 0 });
    const led = store.addComponent("output-led", { x: 120, y: 0 });
    if (!sw || !led) return;
    store.addWire(
      { componentId: sw.id, pinId: sw.pins[0].id },
      { componentId: led.id, pinId: led.pins[0].id },
    );

    const exported = serializeProject(useCircuitStore.getState().project);
    expect(exported.version).toBe(PROJECT_SCHEMA_VERSION);
    const parsed = parseAndValidateProjectJson(JSON.stringify(exported));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.project.components).toHaveLength(2);
    expect(parsed.project.wires).toHaveLength(1);
    expect(parsed.project.nets).toHaveLength(1);
    expect(parsed.project.components[0].pins[0].netId).toBe(parsed.project.nets[0].id);
  });

  it("migrates legacy v1.0.0 project JSON safely and rejects malformed component entries", () => {
    const legacy = JSON.stringify({
      id: "legacy-1",
      name: "Old Lab",
      version: "1.0.0",
      mode: "schematic",
      components: [],
      wires: [],
      settings: { gridSize: 20, snapToGrid: true },
    });
    const migrated = parseAndValidateProjectJson(legacy);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.migratedFrom).toBe("1.0.0");
      expect(migrated.project.version).toBe(PROJECT_SCHEMA_VERSION);
      expect(migrated.project.nets).toEqual([]);
    }

    const badComponent = JSON.stringify({
      id: "bad-1",
      name: "Broken",
      version: "1.1.0",
      mode: "schematic",
      components: [{ id: "c1" }],
      wires: [],
    });
    expect(parseAndValidateProjectJson(badComponent).ok).toBe(false);
  });
});
