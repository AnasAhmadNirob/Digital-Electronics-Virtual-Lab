import { beforeEach, describe, expect, it } from "vitest";
import {
  buildBreadboardTopology,
  computeComponentPlacement,
  computeDipPinHoles,
  coordToNearestHole,
  formatBreadboardEndpoint,
  formatHoleLabel,
  HALF_SIZE_CONTINUOUS_CONFIG,
  HALF_SIZE_SPLIT_CONFIG,
  holeToCoord,
  makePinEndpointId,
  makeRailHoleId,
  makeTerminalHoleId,
  validateBreadboardPlacements,
} from "../features/breadboard";
import { getComponentDefinition } from "../features/components/ComponentRegistry";
import {
  advanceOneEvent,
  createInitialSequentialRuntime,
  evaluateCircuitAtCurrentTime,
  scheduleManualClockPulse,
  simulateCombinationalCircuit,
} from "../features/simulation";
import { computeBreadboardStripNets, rebuildNets } from "../features/workspace/netModel";
import {
  parseAndValidateProjectJson,
  PROJECT_SCHEMA_VERSION,
  serializeProject,
} from "../services/projectJson";
import { useCircuitStore } from "../store/circuitStore";
import type { CircuitComponent, LogicValue } from "../types";

function pinByName(comp: CircuitComponent, name: string) {
  const pin = comp.pins.find((p) => p.name === name);
  if (!pin) throw new Error(`Missing pin "${name}" on ${comp.name}`);
  return pin;
}

function pinByNumber(comp: CircuitComponent, num: number) {
  const pin = comp.pins.find((p) => p.number === num);
  if (!pin) throw new Error(`Missing pin #${num} on ${comp.name}`);
  return pin;
}

beforeEach(() => {
  useCircuitStore.getState().newProject({ name: "Breadboard Test", mode: "breadboard" });
});

describe("Breadboard geometry and coordinate mapping", () => {
  it("maps hole IDs to coordinates and back accurately", () => {
    const topo = buildBreadboardTopology(HALF_SIZE_CONTINUOUS_CONFIG);
    const holeE10 = topo.holeById.get(makeTerminalHoleId(10, "e"));
    const holeF10 = topo.holeById.get(makeTerminalHoleId(10, "f"));
    const railPos1 = topo.holeById.get(makeRailHoleId("top", "pos", 1));

    expect(holeE10).toBeDefined();
    expect(holeF10).toBeDefined();
    expect(railPos1).toBeDefined();
    if (!holeE10 || !holeF10 || !railPos1) return;

    const coord = holeToCoord(topo, holeE10.id);
    expect(coord).toEqual(holeE10.position);

    // Ravine separates row e (negative Y) from row f (positive Y)
    expect(holeE10.position.y).toBeLessThan(0);
    expect(holeF10.position.y).toBeGreaterThan(0);
    expect(holeE10.position.x).toBeCloseTo(holeF10.position.x, 5);

    const nearest = coordToNearestHole(
      topo,
      { x: holeE10.position.x + 2, y: holeE10.position.y - 3 },
      12,
    );
    expect(nearest?.id).toBe(holeE10.id);

    // Far away point returns null
    expect(coordToNearestHole(topo, { x: 9999, y: 9999 }, 12)).toBeNull();

    // Human-readable labels
    expect(formatHoleLabel(holeE10)).toBe("e10");
    expect(formatHoleLabel(railPos1)).toBe("T+1");
  });
});

describe("Five-hole strip connectivity, ravine isolation, and power rail segmentation", () => {
  it("connects a..e together, f..j together, and isolates across the central ravine", () => {
    const topo = buildBreadboardTopology(HALF_SIZE_CONTINUOUS_CONFIG);
    const upperIds = (["a", "b", "c", "d", "e"] as const).map((r) => makeTerminalHoleId(10, r));
    const lowerIds = (["f", "g", "h", "i", "j"] as const).map((r) => makeTerminalHoleId(10, r));

    const upperStrips = new Set(upperIds.map((id) => topo.holeById.get(id)?.stripId));
    const lowerStrips = new Set(lowerIds.map((id) => topo.holeById.get(id)?.stripId));
    expect(upperStrips.size).toBe(1);
    expect(lowerStrips.size).toBe(1);
    expect([...upperStrips][0]).not.toBe([...lowerStrips][0]);

    // Adjacent columns are isolated
    expect(topo.holeById.get(makeTerminalHoleId(10, "a"))?.stripId).not.toBe(
      topo.holeById.get(makeTerminalHoleId(11, "a"))?.stripId,
    );
  });

  it("supports continuous vs split-half power rail segmentation", () => {
    const contTopo = buildBreadboardTopology(HALF_SIZE_CONTINUOUS_CONFIG);
    expect(contTopo.holeById.get(makeRailHoleId("top", "pos", 1))?.stripId).toBe(
      contTopo.holeById.get(makeRailHoleId("top", "pos", 30))?.stripId,
    );
    expect(contTopo.holeById.get(makeRailHoleId("top", "pos", 15))?.stripId).toBe(
      contTopo.holeById.get(makeRailHoleId("top", "pos", 16))?.stripId,
    );

    const splitTopo = buildBreadboardTopology(HALF_SIZE_SPLIT_CONFIG);
    expect(splitTopo.holeById.get(makeRailHoleId("top", "pos", 1))?.stripId).toBe(
      splitTopo.holeById.get(makeRailHoleId("top", "pos", 15))?.stripId,
    );
    expect(splitTopo.holeById.get(makeRailHoleId("top", "pos", 16))?.stripId).toBe(
      splitTopo.holeById.get(makeRailHoleId("top", "pos", 30))?.stripId,
    );
    expect(splitTopo.holeById.get(makeRailHoleId("top", "pos", 15))?.stripId).not.toBe(
      splitTopo.holeById.get(makeRailHoleId("top", "pos", 16))?.stripId,
    );
  });

  it("verifies electrical isolation across split-half rails and ravine in the shared Net Model", () => {
    const store = useCircuitStore.getState();
    store.setBreadboardConfig(HALF_SIZE_SPLIT_CONFIG);

    const vcc = store.addAndPlaceOnBreadboard("power-vcc", makeRailHoleId("top", "pos", 2));
    const probeLeft = store.addAndPlaceOnBreadboard(
      "output-probe",
      makeRailHoleId("top", "pos", 14),
    );
    const probeRight = store.addAndPlaceOnBreadboard(
      "output-probe",
      makeRailHoleId("top", "pos", 17),
    );
    expect(vcc.ok && probeLeft.ok && probeRight.ok).toBe(true);
    if (!vcc.component || !probeLeft.component || !probeRight.component) return;

    // Left probe shares split segment 1..15 with VCC => connected net!
    // Right probe sits in split segment 16..30 => isolated!
    const afterSplit = useCircuitStore.getState().project;
    const netLeft = afterSplit.components.find((c) => c.id === probeLeft.component!.id)?.pins[0]
      .netId;
    const netVcc = afterSplit.components.find((c) => c.id === vcc.component!.id)?.pins[0].netId;
    const netRight = afterSplit.components.find((c) => c.id === probeRight.component!.id)?.pins[0]
      .netId;
    expect(netLeft).not.toBeNull();
    expect(netLeft).toBe(netVcc);
    expect(netRight).toBeNull();

    // Switching to Continuous merges all three into one shared power net!
    store.setBreadboardConfig(HALF_SIZE_CONTINUOUS_CONFIG);
    const afterCont = useCircuitStore.getState().project;
    const netRightCont = afterCont.components.find((c) => c.id === probeRight.component!.id)
      ?.pins[0].netId;
    expect(netRightCont).toBe(
      afterCont.components.find((c) => c.id === vcc.component!.id)?.pins[0].netId,
    );
  });
});

describe("DIP IC placement and pin-to-hole mapping", () => {
  it.each([
    { type: "ttl-7400", pinCount: 14, vcc: 14, gnd: 7 },
    { type: "ttl-7404", pinCount: 14, vcc: 14, gnd: 7 },
    { type: "ttl-7474", pinCount: 14, vcc: 14, gnd: 7 },
    { type: "ttl-7476", pinCount: 16, vcc: 5, gnd: 13 },
  ])("maps %s pins cleanly across the central ravine with 0° and 180° orientations", ({
    type,
    pinCount,
    vcc,
    gnd,
  }) => {
    const topo = buildBreadboardTopology(HALF_SIZE_CONTINUOUS_CONFIG);
    const def = getComponentDefinition(type);
    expect(def).toBeDefined();
    if (!def) return;

    const half = pinCount / 2;
    const map0 = computeDipPinHoles(topo, def, 5, 0);
    expect(map0.ok).toBe(true);
    if (!map0.ok) return;

    // Distinct tie points equal to exact pin count
    const uniqueHoles0 = new Set(Object.values(map0.pinNumbersToHole));
    expect(uniqueHoles0.size).toBe(pinCount);

    // Orientation 0°: pin 1 at f5, pin half at f(5+half-1), pin half+1 at e(5+half-1), pin N at e5
    expect(map0.pinNumbersToHole[1]).toBe(makeTerminalHoleId(5, "f"));
    expect(map0.pinNumbersToHole[half]).toBe(makeTerminalHoleId(5 + half - 1, "f"));
    expect(map0.pinNumbersToHole[half + 1]).toBe(makeTerminalHoleId(5 + half - 1, "e"));
    expect(map0.pinNumbersToHole[pinCount]).toBe(makeTerminalHoleId(5, "e"));
    expect(map0.pinNumbersToHole[vcc]).not.toBe(map0.pinNumbersToHole[gnd]);

    // Orientation 180° flips pin 1 to top-right e(5+half-1) and pin N to bottom-right f(5+half-1)
    const map180 = computeDipPinHoles(topo, def, 5, 180);
    expect(map180.ok).toBe(true);
    if (!map180.ok) return;
    expect(map180.pinNumbersToHole[1]).toBe(makeTerminalHoleId(5 + half - 1, "e"));
    expect(map180.pinNumbersToHole[pinCount]).toBe(makeTerminalHoleId(5 + half - 1, "f"));

    // Out-of-bounds rejected
    expect(computeDipPinHoles(topo, def, 28, 0).ok).toBe(false);
    expect(computeDipPinHoles(topo, def, 0, 0).ok).toBe(false);
  });

  it("rejects overlapping breadboard placements and creates zero unintended connections", () => {
    const store = useCircuitStore.getState();
    const ic1 = store.addAndPlaceOnBreadboard("ttl-7400", makeTerminalHoleId(5, "f"));
    expect(ic1.ok).toBe(true);
    if (!ic1.component) return;

    // Placing a single IC creates zero unintended nets
    expect(useCircuitStore.getState().project.nets).toHaveLength(0);

    // Overlapping second DIP rejected
    const ic2 = store.addAndPlaceOnBreadboard("ttl-7404", makeTerminalHoleId(7, "f"));
    expect(ic2.ok).toBe(false);

    // Direct validation helper also flags artificial collisions
    const topo = buildBreadboardTopology(HALF_SIZE_CONTINUOUS_CONFIG);
    const dummyRes = computeComponentPlacement(topo, ic1.component, topo.holeById.get(makeTerminalHoleId(5, "f"))!, {});
    expect(dummyRes.ok).toBe(true);
    if (dummyRes.ok) {
      const issues = validateBreadboardPlacements(topo, [ic1.component, { ...ic1.component, id: "dup", name: "U2" }], {
        [ic1.component.id]: dummyRes.placement,
        dup: { ...dummyRes.placement, componentId: "dup" },
      });
      expect(issues.some((i) => i.code === "BREADBOARD_HOLE_COLLISION")).toBe(true);
    }
  });
});

describe("Jumper wire connectivity, removal, and net rebuilding", () => {
  it("connects strips via jumpers, rejects self/duplicate jumpers, and rebuilds nets on removal", () => {
    const store = useCircuitStore.getState();
    const sw = store.addAndPlaceOnBreadboard("input-toggle", makeTerminalHoleId(2, "a"));
    const probe = store.addAndPlaceOnBreadboard("output-probe", makeTerminalHoleId(12, "j"));
    expect(sw.ok && probe.ok).toBe(true);
    if (!sw.component || !probe.component) return;

    // Self & duplicate jumper rejection
    expect(
      store.addBreadboardJumper(makeTerminalHoleId(2, "b"), makeTerminalHoleId(2, "b")).ok,
    ).toBe(false);

    // Connect strip col 2 (row c) -> strip col 12 (row g); pins sit at a2 and j12!
    const jmp = store.addBreadboardJumper(makeTerminalHoleId(2, "c"), makeTerminalHoleId(12, "g"));
    expect(jmp.ok).toBe(true);
    if (!jmp.jumper) return;

    // Reverse duplicate rejected
    expect(
      store.addBreadboardJumper(makeTerminalHoleId(12, "g"), makeTerminalHoleId(2, "c")).ok,
    ).toBe(false);

    const project = useCircuitStore.getState().project;
    expect(project.nets).toHaveLength(1);
    expect(project.nets[0].pins).toHaveLength(2);

    const stripToNet = computeBreadboardStripNets(
      buildBreadboardTopology(project.breadboard.config),
      project.components,
      project.breadboard,
    );
    expect(stripToNet.get("STRIP-TOP-2")).toBe(project.nets[0].id);
    expect(stripToNet.get("STRIP-BOT-12")).toBe(project.nets[0].id);

    // Remove jumper => net dissolves immediately
    expect(store.deleteBreadboardJumper(jmp.jumper.id)).toBe(true);
    expect(useCircuitStore.getState().project.nets).toHaveLength(0);

    // Re-add jumper and remove component from breadboard => net dissolves
    const jmp2 = store.addBreadboardJumper(makeTerminalHoleId(2, "c"), makeTerminalHoleId(12, "g"));
    expect(jmp2.ok).toBe(true);
    expect(useCircuitStore.getState().project.nets).toHaveLength(1);
    expect(store.removeComponentFromBreadboard(sw.component.id)).toBe(true);
    expect(useCircuitStore.getState().project.nets).toHaveLength(0);
    // Component still exists in shared circuit for schematic view!
    expect(useCircuitStore.getState().project.components).toHaveLength(2);
  });
});

describe("Dual-mode editing and JSON schema v1.2.0 persistence", () => {
  it("preserves schematic coordinates, wires, breadboard placements, and jumpers across mode switches", () => {
    const store = useCircuitStore.getState();
    store.setEditorMode("schematic");
    const sw = store.addComponent("input-toggle", { x: -120, y: 40 });
    const probe = store.addComponent("output-probe", { x: 120, y: 40 });
    if (!sw || !probe) return;

    store.addWire(
      { componentId: sw.id, pinId: sw.pins[0].id },
      { componentId: probe.id, pinId: probe.pins[0].id },
    );
    store.setEditorMode("breadboard");
    expect(store.placeComponentOnBreadboard(sw.id, makeTerminalHoleId(4, "b")).ok).toBe(true);
    expect(store.placeComponentOnBreadboard(probe.id, makeTerminalHoleId(20, "i")).ok).toBe(true);
    expect(store.addBreadboardJumper(makeTerminalHoleId(4, "d"), makeTerminalHoleId(20, "g")).ok).toBe(true);

    // Switch back to schematic: schematic positions and wires untouched
    store.setEditorMode("schematic");
    const proj = useCircuitStore.getState().project;
    expect(proj.components.find((c) => c.id === sw.id)?.layout?.schematic).toEqual({
      x: -120,
      y: 40,
    });
    expect(proj.wires).toHaveLength(1);
    expect(proj.breadboard.jumpers).toHaveLength(1);
    expect(Object.keys(proj.breadboard.placements)).toHaveLength(2);

    // Round-trip JSON schema v1.2.0
    const exported = serializeProject(proj);
    expect(exported.version).toBe(PROJECT_SCHEMA_VERSION);
    const imported = parseAndValidateProjectJson(JSON.stringify(exported));
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.project.breadboard.jumpers).toHaveLength(1);
    expect(Object.keys(imported.project.breadboard.placements)).toHaveLength(2);
    expect(imported.project.nets).toHaveLength(1);

    // Safe migration from v1.1.0 project (no breadboard field)
    const legacyV110 = JSON.stringify({
      id: "legacy-110",
      name: "Legacy M5",
      version: "1.1.0",
      mode: "schematic",
      components: [],
      wires: [],
      nets: [],
      settings: { gridSize: 20, snapToGrid: true },
    });
    const migrated = parseAndValidateProjectJson(legacyV110);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.project.version).toBe(PROJECT_SCHEMA_VERSION);
      expect(migrated.project.breadboard.config.railSegmentation).toBe("continuous");
      expect(migrated.project.breadboard.jumpers).toEqual([]);
      expect(migrated.project.breadboard.placements).toEqual({});
    }
  });
});

describe("Equivalent simulation results between Schematic and Breadboard", () => {
  it("evaluates an SN7408 AND gate circuit identically in Breadboard and Schematic modes", () => {
    // 1. Build schematic circuit using wires only
    const store = useCircuitStore.getState();
    store.newProject({ name: "Sch 7408", mode: "schematic" });
    const sVcc = store.addComponent("power-vcc", { x: -200, y: -80 });
    const sGnd = store.addComponent("power-gnd", { x: -200, y: 80 });
    const sA = store.addComponent("input-toggle", { x: -160, y: -20 });
    const sB = store.addComponent("input-toggle", { x: -160, y: 20 });
    const sIc = store.addComponent("ttl-7408", { x: 0, y: 0 });
    const sProbe = store.addComponent("output-probe", { x: 180, y: 0 });
    if (!sVcc || !sGnd || !sA || !sB || !sIc || !sProbe) return;

    store.addWire({ componentId: sVcc.id, pinId: sVcc.pins[0].id }, { componentId: sIc.id, pinId: pinByNumber(sIc, 14).id });
    store.addWire({ componentId: sGnd.id, pinId: sGnd.pins[0].id }, { componentId: sIc.id, pinId: pinByNumber(sIc, 7).id });
    store.addWire({ componentId: sA.id, pinId: sA.pins[0].id }, { componentId: sIc.id, pinId: pinByName(sIc, "1A").id });
    store.addWire({ componentId: sB.id, pinId: sB.pins[0].id }, { componentId: sIc.id, pinId: pinByName(sIc, "1B").id });
    store.addWire({ componentId: sIc.id, pinId: pinByName(sIc, "1Y").id }, { componentId: sProbe.id, pinId: sProbe.pins[0].id });
    const schProj = useCircuitStore.getState().project;

    // 2. Build equivalent breadboard circuit using strips + power rails + jumpers ONLY (zero schematic wires!)
    store.newProject({ name: "BB 7408", mode: "breadboard" });
    const bIc = store.addAndPlaceOnBreadboard("ttl-7408", makeTerminalHoleId(8, "f")); // pins 1..7 on f8..f14, pins 8..14 on e14..e8
    const bVcc = store.addAndPlaceOnBreadboard("power-vcc", makeRailHoleId("top", "pos", 2));
    const bGnd = store.addAndPlaceOnBreadboard("power-gnd", makeRailHoleId("bottom", "neg", 2));
    const bA = store.addAndPlaceOnBreadboard("input-toggle", makeTerminalHoleId(2, "a"));
    const bB = store.addAndPlaceOnBreadboard("input-toggle", makeTerminalHoleId(4, "a"));
    const bProbe = store.addAndPlaceOnBreadboard("output-probe", makeTerminalHoleId(20, "j"));
    if (!bIc.component || !bVcc.component || !bGnd.component || !bA.component || !bB.component || !bProbe.component) return;

    // Wire VCC (top + rail -> e8 = pin 14) and GND (bottom - rail -> f14 = pin 7)
    expect(store.addBreadboardJumper(makeRailHoleId("top", "pos", 8), makeTerminalHoleId(8, "a")).ok).toBe(true);
    expect(store.addBreadboardJumper(makeRailHoleId("bottom", "neg", 14), makeTerminalHoleId(14, "j")).ok).toBe(true);
    // Wire SW_A (col 2 -> f8 = pin 1 / 1A), SW_B (col 4 -> f9 = pin 2 / 1B), Probe (f10 = pin 3 / 1Y -> col 20)
    expect(store.addBreadboardJumper(makeTerminalHoleId(2, "d"), makeTerminalHoleId(8, "j")).ok).toBe(true);
    expect(store.addBreadboardJumper(makeTerminalHoleId(4, "d"), makeTerminalHoleId(9, "j")).ok).toBe(true);
    expect(store.addBreadboardJumper(makeTerminalHoleId(10, "i"), makeTerminalHoleId(20, "g")).ok).toBe(true);
    const bbProj = useCircuitStore.getState().project;
    expect(bbProj.wires).toHaveLength(0);

    const cases: Array<[LogicValue, LogicValue, LogicValue]> = [
      [0, 0, 0],
      [0, 1, 0],
      [1, 0, 0],
      [1, 1, 1],
    ];
    for (const [a, b, expected] of cases) {
      const schRes = simulateCombinationalCircuit(
        { components: schProj.components, wires: schProj.wires, nets: schProj.nets },
        getComponentDefinition,
        { [sA.id]: a, [sB.id]: b },
      );
      const bbRes = simulateCombinationalCircuit(
        {
          components: bbProj.components,
          wires: bbProj.wires,
          nets: bbProj.nets,
          breadboard: bbProj.breadboard,
        },
        getComponentDefinition,
        { [bA.component.id]: a, [bB.component.id]: b },
      );
      expect(schRes.probeValues[sProbe.id]).toBe(expected);
      expect(bbRes.probeValues[bProbe.component.id]).toBe(expected);
    }

    // Power error parity: unplug GND jumper on breadboard => missing GND error flagged by shared engine
    const gndJumper = bbProj.breadboard.jumpers.find((j) => j.fromHoleId === makeRailHoleId("bottom", "neg", 14));
    expect(gndJumper).toBeDefined();
    if (gndJumper) {
      store.deleteBreadboardJumper(gndJumper.id);
      const unpowered = useCircuitStore.getState().project;
      const errRes = simulateCombinationalCircuit(
        {
          components: unpowered.components,
          wires: unpowered.wires,
          nets: unpowered.nets,
          breadboard: unpowered.breadboard,
        },
        getComponentDefinition,
      );
      expect(
        errRes.diagnostics.some(
          (d) =>
            d.severity === "error" &&
            (d.code.includes("GND") || d.code.includes("POWER")),
        ),
      ).toBe(true);
    }
  });

  it("detects short-circuit driver conflicts and simulates sequential SN7474N on the breadboard", () => {
    const store = useCircuitStore.getState();

    // Short-circuit test: VCC & GND bridged onto same breadboard strip
    store.newProject({ name: "BB Short", mode: "breadboard" });
    store.addAndPlaceOnBreadboard("power-vcc", makeTerminalHoleId(5, "a"));
    store.addAndPlaceOnBreadboard("power-gnd", makeTerminalHoleId(5, "e"));
    const shortProj = useCircuitStore.getState().project;
    const shortRes = simulateCombinationalCircuit(
      {
        components: shortProj.components,
        wires: shortProj.wires,
        nets: shortProj.nets,
        breadboard: shortProj.breadboard,
      },
      getComponentDefinition,
    );
    expect(shortRes.conflictedNetIds.length).toBeGreaterThan(0);

    // Sequential SN7474N on breadboard via jumpers (no schematic wires!)
    store.newProject({ name: "BB 7474", mode: "breadboard" });
    const ic = store.addAndPlaceOnBreadboard("ttl-7474", makeTerminalHoleId(10, "f")); // 1..7 -> f10..f16; 8..14 -> e16..e10
    const vcc = store.addAndPlaceOnBreadboard("power-vcc", makeRailHoleId("top", "pos", 2));
    const gnd = store.addAndPlaceOnBreadboard("power-gnd", makeRailHoleId("bottom", "neg", 2));
    const swD = store.addAndPlaceOnBreadboard("input-toggle", makeTerminalHoleId(3, "a"));
    const pulse = store.addAndPlaceOnBreadboard("input-manual-clock", makeTerminalHoleId(5, "a"));
    const probeQ = store.addAndPlaceOnBreadboard("output-probe", makeTerminalHoleId(22, "j"));
    if (!ic.component || !vcc.component || !gnd.component || !swD.component || !pulse.component || !probeQ.component) return;

    // Power pins: VCC (#14 -> e10), GND (#7 -> f16), PRE' (#4 -> f13) & CLR' (#1 -> f10) tied to VCC
    store.addBreadboardJumper(makeRailHoleId("top", "pos", 10), makeTerminalHoleId(10, "a"));
    store.addBreadboardJumper(makeRailHoleId("bottom", "neg", 16), makeTerminalHoleId(16, "j"));
    store.addBreadboardJumper(makeRailHoleId("top", "pos", 13), makeTerminalHoleId(13, "g")); // PRE' = 1
    store.addBreadboardJumper(makeRailHoleId("top", "pos", 10), makeTerminalHoleId(10, "g")); // CLR' = 1
    // D (#2 -> f11), CLK (#3 -> f12), Q (#5 -> f14)
    store.addBreadboardJumper(makeTerminalHoleId(3, "c"), makeTerminalHoleId(11, "i"));
    store.addBreadboardJumper(makeTerminalHoleId(5, "c"), makeTerminalHoleId(12, "i"));
    store.addBreadboardJumper(makeTerminalHoleId(14, "h"), makeTerminalHoleId(22, "g"));

    const proj = useCircuitStore.getState().project;
    const rebuilt = rebuildNets(proj.components, proj.wires, proj.nets, proj.breadboard);
    const snapshot = {
      components: rebuilt.components,
      wires: rebuilt.wires,
      nets: rebuilt.nets,
      breadboard: proj.breadboard,
    };

    const inputs: Record<string, LogicValue> = { [swD.component.id]: 1 };
    // Prime runtime at t=0 so prevClk is established at 0 before the rising manual pulse edge.
    let rt = evaluateCircuitAtCurrentTime(
      snapshot,
      getComponentDefinition,
      inputs,
      createInitialSequentialRuntime(),
    ).runtime;
    rt = scheduleManualClockPulse(rt, pulse.component.id);

    // Pop rising edge -> captures D=1 -> Q=1
    let step = advanceOneEvent(snapshot, getComponentDefinition, inputs, rt);
    rt = step.runtime;
    // Pop falling edge -> holds Q=1
    step = advanceOneEvent(snapshot, getComponentDefinition, inputs, rt);
    expect(step.result.probeValues[probeQ.component.id]).toBe(1);
  });

  it("places power supply, switch, and probe beside the breadboard and powers rails via jumpers", () => {
    const store = useCircuitStore.getState();
    store.newProject({ name: "Benchtop Supply", mode: "breadboard" });

    // Place off-board benchtop modules beside the breadboard (zero breadboard holes occupied!)
    const vcc = store.addAndPlaceOffBoard("power-vcc", { x: -460, y: -140 }, 0);
    const probe = store.addAndPlaceOffBoard("output-probe", { x: 460, y: -140 }, 180);
    expect(vcc.ok && probe.ok).toBe(true);
    if (!vcc.component || !probe.component) return;

    const proj0 = useCircuitStore.getState().project;
    expect(proj0.breadboard.placements[vcc.component.id]?.kind).toBe("offboard");
    expect(proj0.breadboard.placements[vcc.component.id]?.pinHoles).toEqual({});
    expect(validateBreadboardPlacements(buildBreadboardTopology(proj0.breadboard.config), proj0.components, proj0.breadboard.placements)).toEqual([]);

    // Connect VCC bench supply terminal jack -> Top + rail (T+1), and T+28 -> Probe terminal jack
    const vccEp = makePinEndpointId(vcc.component.id, vcc.component.pins[0].id);
    const probeEp = makePinEndpointId(probe.component.id, probe.component.pins[0].id);
    expect(store.addBreadboardJumper(vccEp, makeRailHoleId("top", "pos", 1)).ok).toBe(true);
    expect(store.addBreadboardJumper(makeRailHoleId("top", "pos", 28), probeEp).ok).toBe(true);

    // Human-readable endpoint formatting
    const topo = buildBreadboardTopology(proj0.breadboard.config);
    expect(formatBreadboardEndpoint(topo, proj0.components, vccEp)).toBe(
      `${vcc.component.name}.${vcc.component.pins[0].name}`,
    );

    // Shared Net model electrifies the entire rail and evaluates Probe = 1!
    const proj1 = useCircuitStore.getState().project;
    const stripNets = computeBreadboardStripNets(topo, proj1.components, proj1.breadboard);
    expect(stripNets.get("RAIL-top-pos-0")).toBeDefined();
    const sim = simulateCombinationalCircuit(
      { components: proj1.components, wires: proj1.wires, nets: proj1.nets, breadboard: proj1.breadboard },
      getComponentDefinition,
      {},
    );
    expect(sim.probeValues[probe.component.id]).toBe(1);

    // JSON round-trip preserves off-board benchtop placements and pin jumpers
    const exported = serializeProject(proj1);
    const reimported = parseAndValidateProjectJson(JSON.stringify(exported));
    expect(reimported.ok).toBe(true);
    if (reimported.ok) {
      expect(reimported.project.breadboard.placements[vcc.component.id]?.kind).toBe("offboard");
      expect(reimported.project.breadboard.placements[vcc.component.id]?.position).toEqual({ x: -460, y: -140 });
      expect(reimported.project.breadboard.jumpers).toHaveLength(2);
    }

    // Deleting the benchtop VCC cleanly removes its attached PIN: jumper
    store.deleteElements([vcc.component.id], []);
    expect(useCircuitStore.getState().project.breadboard.jumpers).toHaveLength(1);
  });
});
