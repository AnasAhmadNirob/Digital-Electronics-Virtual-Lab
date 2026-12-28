import { beforeEach, describe, expect, it } from "vitest";
import { getComponentDefinition } from "../features/components/ComponentRegistry";
import {
  IC_DEFINITIONS,
  analyzeIcInstance,
  buildIcPinUnitMaps,
  getIcDefinition,
  isSequentialIc,
} from "../features/ics";
import { simulateCombinationalCircuit } from "../features/simulation";
import { getComponentGeometry } from "../features/workspace/componentLayout";
import { useCircuitStore } from "../store/circuitStore";
import type { CircuitComponent } from "../types";

function findPin(comp: CircuitComponent, name: string) {
  const pin = comp.pins.find((p) => p.name === name);
  if (!pin) throw new Error(`Pin "${name}" not found on ${comp.name}`);
  return { componentId: comp.id, pinId: pin.id };
}

beforeEach(() => {
  useCircuitStore.getState().newProject({ name: "IC Intelligence Test", mode: "schematic" });
});

describe("Central IC definitions & datasheet integrity", () => {
  it("keeps ComponentRegistry pinDefinitions strictly synchronized with IC_DEFINITIONS", () => {
    expect(IC_DEFINITIONS).toHaveLength(8);
    for (const ic of IC_DEFINITIONS) {
      const regDef = getComponentDefinition(ic.type);
      expect(regDef).toBeDefined();
      // Exact reference equality proves zero duplicated pin arrays.
      expect(regDef?.pinDefinitions).toBe(ic.pins);
      expect(ic.pins).toHaveLength(ic.pinCount);
      expect(ic.datasheet.manufacturer).toBe("Texas Instruments");
      expect(ic.datasheet.sourceUrl).toMatch(/^https:\/\/www\.ti\.com\//);
    }
  });

  it("enforces counterclockwise top-view DIP-14 and DIP-16 pin numbering in geometry", () => {
    for (const ic of IC_DEFINITIONS) {
      const regDef = getComponentDefinition(ic.type);
      expect(regDef).toBeDefined();
      if (!regDef) continue;

      const geo = getComponentGeometry(regDef);
      expect(geo.pins).toHaveLength(ic.pinCount);
      const half = ic.pinCount / 2;

      // Left column: 1..half ascending downward (y increases).
      const left = geo.pins.filter((p) => p.side === "left");
      expect(left.map((p) => p.number)).toEqual(Array.from({ length: half }, (_, i) => i + 1));
      for (let i = 1; i < left.length; i++) {
        expect(left[i].offset.y).toBeGreaterThan(left[i - 1].offset.y);
      }

      // Right column: half+1..N ascending upward (y decreases => counterclockwise around chip).
      const right = geo.pins.filter((p) => p.side === "right");
      expect(right.map((p) => p.number)).toEqual(
        Array.from({ length: half }, (_, i) => half + 1 + i),
      );
      for (let i = 1; i < right.length; i++) {
        expect(right[i].offset.y).toBeLessThan(right[i - 1].offset.y);
      }
    }
  });

  it("records verified internal mappings and sequential classification for 7474 & 7476", () => {
    expect(isSequentialIc("ttl-7474")).toBe(true);
    expect(isSequentialIc("ttl-7476")).toBe(true);
    expect(isSequentialIc("ttl-7408")).toBe(false);

    const ic7474 = getIcDefinition("ttl-7474");
    expect(ic7474?.vccPin).toBe(14);
    expect(ic7474?.gndPin).toBe(7);
    expect(ic7474?.units).toHaveLength(2);
    expect(ic7474?.plannedMilestone).toBe("M5");

    const ic7476 = getIcDefinition("ttl-7476");
    expect(ic7476?.packageType).toBe("DIP-16");
    expect(ic7476?.vccPin).toBe(5);
    expect(ic7476?.gndPin).toBe(13);
    expect(ic7476?.units).toHaveLength(2);
    expect(ic7476?.plannedMilestone).toBe("M5");

    // Do not guess unverified SDLS doc numbers on 7402/7432.
    expect(getIcDefinition("ttl-7402")?.datasheet.documentId).toBeNull();
    expect(getIcDefinition("ttl-7432")?.datasheet.documentId).toBeNull();
    expect(getIcDefinition("ttl-7486")?.datasheet.documentId).toBe("SDLS124");
  });

  it("maps every unit pin back to its owning internal unit bidirectionally", () => {
    const ic7402 = getIcDefinition("ttl-7402");
    expect(ic7402).toBeDefined();
    if (!ic7402) return;
    const maps = buildIcPinUnitMaps(ic7402);
    expect(maps.unitToPinsMap["gate-1"]).toEqual([2, 3, 1]);
    expect(maps.pinToUnitMap[1].label).toBe("Gate 1");
    expect(maps.pinToUnitMap[2].label).toBe("Gate 1");
    expect(maps.pinToUnitMap[3].label).toBe("Gate 1");
    expect(maps.pinToUnitMap[7]).toBeUndefined();
    expect(maps.pinToUnitMap[14]).toBeUndefined();
  });
});

describe("IC power validation, unused gates, and combinational simulation", () => {
  it("distinguishes unused gates from improperly floating active inputs and unconnected outputs", () => {
    const store = useCircuitStore.getState();
    const vcc = store.addComponent("power-vcc", { x: -200, y: -120 });
    const gnd = store.addComponent("power-gnd", { x: -200, y: 120 });
    const hi = store.addComponent("input-high", { x: -200, y: 0 });
    const ic = store.addComponent("ttl-7408", { x: 0, y: 0 });
    if (!vcc || !gnd || !hi || !ic) return;

    store.addWire(findPin(vcc, "VCC"), findPin(ic, "VCC"));
    store.addWire(findPin(gnd, "GND"), findPin(ic, "GND"));
    // Wire ONLY Gate 1 pin 1A; leave 1B floating and 1Y unconnected; Gates 2-4 completely unused.
    store.addWire(findPin(hi, "OUT"), findPin(ic, "1A"));

    const proj = useCircuitStore.getState().project;
    const sim = simulateCombinationalCircuit(proj, getComponentDefinition);
    const updatedIc = proj.components.find((c) => c.id === ic.id);
    expect(updatedIc).toBeDefined();
    if (!updatedIc) return;

    const analysis = analyzeIcInstance(updatedIc, sim.pinValues);
    expect(analysis).not.toBeNull();
    if (!analysis) return;

    expect(analysis.power.status).toBe("ok");
    expect(analysis.activeUnitCount).toBe(1);
    expect(analysis.unusedUnitCount).toBe(3);
    expect(analysis.floatingInputCount).toBe(1);
    expect(analysis.unconnectedOutputCount).toBe(1);

    expect(analysis.unitStates[0].isUnused).toBe(false);
    expect(analysis.unitStates[0].hasFloatingInputs).toBe(true);
    expect(analysis.unitStates[0].floatingInputPins).toEqual([2]);
    expect(analysis.unitStates[0].unconnectedOutputPins).toEqual([3]);
    expect(analysis.unitStates[1].isUnused).toBe(true);
    expect(analysis.unitStates[1].hasFloatingInputs).toBe(false);

    expect(analysis.validationIssues.some((i) => i.code === "FLOATING_INPUT")).toBe(true);
    expect(analysis.validationIssues.some((i) => i.code === "UNCONNECTED_OUTPUT")).toBe(true);
    expect(analysis.validationIssues.filter((i) => i.code === "UNUSED_UNIT_INPUTS")).toHaveLength(3);
  });

  it("simulates all 6 combinational TTL ICs (7400, 7402, 7404, 7408, 7432, 7486) via central definitions", () => {
    const cases: Array<{ type: string; a: "1A"; b: "1B" | null; y: "1Y"; inA: 0 | 1; inB: 0 | 1; expected: 0 | 1 }> = [
      { type: "ttl-7400", a: "1A", b: "1B", y: "1Y", inA: 1, inB: 1, expected: 0 },
      { type: "ttl-7402", a: "1A", b: "1B", y: "1Y", inA: 0, inB: 0, expected: 1 },
      { type: "ttl-7404", a: "1A", b: null, y: "1Y", inA: 1, inB: 0, expected: 0 },
      { type: "ttl-7408", a: "1A", b: "1B", y: "1Y", inA: 1, inB: 1, expected: 1 },
      { type: "ttl-7432", a: "1A", b: "1B", y: "1Y", inA: 0, inB: 1, expected: 1 },
      { type: "ttl-7486", a: "1A", b: "1B", y: "1Y", inA: 1, inB: 1, expected: 0 },
    ];

    for (const tc of cases) {
      const store = useCircuitStore.getState();
      store.newProject({ name: tc.type, mode: "schematic" });
      const vcc = store.addComponent("power-vcc", { x: -200, y: -120 });
      const gnd = store.addComponent("power-gnd", { x: -200, y: 120 });
      const srcA = store.addComponent(tc.inA === 1 ? "input-high" : "input-low", { x: -200, y: -40 });
      const srcB = store.addComponent(tc.inB === 1 ? "input-high" : "input-low", { x: -200, y: 40 });
      const ic = store.addComponent(tc.type, { x: 0, y: 0 });
      const prb = store.addComponent("output-probe", { x: 200, y: 0 });
      if (!vcc || !gnd || !srcA || !srcB || !ic || !prb) continue;

      store.addWire(findPin(vcc, "VCC"), findPin(ic, "VCC"));
      store.addWire(findPin(gnd, "GND"), findPin(ic, "GND"));
      store.addWire(findPin(srcA, "OUT"), findPin(ic, tc.a));
      if (tc.b) store.addWire(findPin(srcB, "OUT"), findPin(ic, tc.b));
      store.addWire(findPin(ic, tc.y), findPin(prb, "IN"));

      const res = simulateCombinationalCircuit(useCircuitStore.getState().project, getComponentDefinition);
      expect(res.probeValues[prb.id]).toBe(tc.expected);
      expect(res.diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
    }
  });

  it("flags invalid power polarity (VCC=0, GND=1) as INVALID_VCC / INVALID_GND", () => {
    const store = useCircuitStore.getState();
    const lo = store.addComponent("input-low", { x: -200, y: -80 });
    const hi = store.addComponent("input-high", { x: -200, y: 80 });
    const ic = store.addComponent("ttl-7408", { x: 0, y: 0 });
    if (!lo || !hi || !ic) return;
    store.addWire(findPin(lo, "OUT"), findPin(ic, "VCC"));
    store.addWire(findPin(hi, "OUT"), findPin(ic, "GND"));

    const res = simulateCombinationalCircuit(useCircuitStore.getState().project, getComponentDefinition);
    expect(res.componentOutputs[ic.id]["1Y"]).toBe("X");
    expect(res.diagnostics.some((d) => d.code === "INVALID_VCC")).toBe(true);
    expect(res.diagnostics.some((d) => d.code === "INVALID_GND")).toBe(true);
  });

  it("validates non-standard 7476 power pins (VCC=5, GND=13) cleanly", () => {
    const store = useCircuitStore.getState();
    const ic7476 = store.addComponent("ttl-7476", { x: 0, y: 0 });
    if (!ic7476) return;
    const analysis = analyzeIcInstance(ic7476);
    expect(analysis?.power.vccPin).toBe(5);
    expect(analysis?.power.gndPin).toBe(13);
    expect(analysis?.power.status).toBe("missing");
    expect(analysis?.validationIssues.some((i) => i.code === "MISSING_VCC")).toBe(true);
    expect(analysis?.validationIssues.some((i) => i.code === "MISSING_GND")).toBe(true);
  });
});
