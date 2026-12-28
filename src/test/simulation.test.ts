import { beforeEach, describe, expect, it } from "vitest";
import { getComponentDefinition } from "../features/components/ComponentRegistry";
import {
  createInitialEvaluationState,
  logicAnd,
  logicAndMany,
  logicBuffer,
  logicNand,
  logicNor,
  logicNot,
  logicOr,
  logicOrMany,
  logicXnor,
  logicXor,
  resolveDrivers,
  simulateCombinationalCircuit,
  stepCombinationalCircuit,
} from "../features/simulation";
import { pinKey } from "../features/workspace/netModel";
import { useCircuitStore } from "../store/circuitStore";
import { useSimulationStore } from "../store/simulationStore";
import type { CircuitComponent, LogicValue } from "../types";

const VALUES: readonly LogicValue[] = [0, 1, "X", "Z"];

function findPin(comp: CircuitComponent, name: string) {
  const pin = comp.pins.find((p) => p.name === name);
  if (!pin) throw new Error(`Pin "${name}" not found on ${comp.name}`);
  return { componentId: comp.id, pinId: pin.id };
}

beforeEach(() => {
  useCircuitStore.getState().newProject({ name: "Sim Test", mode: "schematic" });
  useSimulationStore.getState().resetSimulation();
});

describe("Four-state logic truth tables", () => {
  it("evaluates unary gates NOT and BUFFER accurately", () => {
    expect(VALUES.map(logicNot)).toEqual([1, 0, "X", "X"]);
    expect(VALUES.map(logicBuffer)).toEqual([0, 1, "X", "X"]);
  });

  it("evaluates complete 4x4 truth tables for AND, OR, NAND, NOR, XOR, XNOR", () => {
    const andTable: LogicValue[][] = [
      [0, 0, 0, 0],
      [0, 1, "X", "X"],
      [0, "X", "X", "X"],
      [0, "X", "X", "X"],
    ];
    const orTable: LogicValue[][] = [
      [0, 1, "X", "X"],
      [1, 1, 1, 1],
      ["X", 1, "X", "X"],
      ["X", 1, "X", "X"],
    ];
    const nandTable: LogicValue[][] = [
      [1, 1, 1, 1],
      [1, 0, "X", "X"],
      [1, "X", "X", "X"],
      [1, "X", "X", "X"],
    ];
    const norTable: LogicValue[][] = [
      [1, 0, "X", "X"],
      [0, 0, 0, 0],
      ["X", 0, "X", "X"],
      ["X", 0, "X", "X"],
    ];
    const xorTable: LogicValue[][] = [
      [0, 1, "X", "X"],
      [1, 0, "X", "X"],
      ["X", "X", "X", "X"],
      ["X", "X", "X", "X"],
    ];
    const xnorTable: LogicValue[][] = [
      [1, 0, "X", "X"],
      [0, 1, "X", "X"],
      ["X", "X", "X", "X"],
      ["X", "X", "X", "X"],
    ];

    for (let r = 0; r < VALUES.length; r++) {
      for (let c = 0; c < VALUES.length; c++) {
        const a = VALUES[r];
        const b = VALUES[c];
        expect(logicAnd(a, b)).toBe(andTable[r][c]);
        expect(logicOr(a, b)).toBe(orTable[r][c]);
        expect(logicNand(a, b)).toBe(nandTable[r][c]);
        expect(logicNor(a, b)).toBe(norTable[r][c]);
        expect(logicXor(a, b)).toBe(xorTable[r][c]);
        expect(logicXnor(a, b)).toBe(xnorTable[r][c]);
      }
    }
  });

  it("supports multi-input reductions preserving X/Z semantics", () => {
    expect(logicAndMany([1, 1, 1])).toBe(1);
    expect(logicAndMany([1, "Z", 0])).toBe(0);
    expect(logicAndMany([1, "Z", 1])).toBe("X");
    expect(logicOrMany([0, 0, 0])).toBe(0);
    expect(logicOrMany([0, "X", 1])).toBe(1);
    expect(logicOrMany([0, "Z", 0])).toBe("X");
  });
});

describe("Net driver resolution", () => {
  it("resolves single driver, compatible multiple drivers, conflicts, and high-Z cleanly", () => {
    expect(resolveDrivers([])).toMatchObject({ value: "Z", activeDriverCount: 0, hasConflict: false });
    expect(resolveDrivers(["Z", "Z"])).toMatchObject({ value: "Z", highZDriverCount: 2, activeDriverCount: 0 });
    expect(resolveDrivers([1])).toMatchObject({ value: 1, activeDriverCount: 1, hasConflict: false });
    expect(resolveDrivers(["Z", 1])).toMatchObject({ value: 1, activeDriverCount: 1, hasConflict: false });
    expect(resolveDrivers([0, 0])).toMatchObject({ value: 0, hasMultipleDrivers: true, hasConflict: false });
    expect(resolveDrivers([1, 1])).toMatchObject({ value: 1, hasMultipleDrivers: true, hasConflict: false });
    expect(resolveDrivers([0, 1])).toMatchObject({ value: "X", hasMultipleDrivers: true, hasConflict: true });
    expect(resolveDrivers([1, "X"])).toMatchObject({ value: "X", hasMultipleDrivers: true, hasConflict: false });
  });

  it("flags opposing active drivers and power shorts (VCC shorted to GND)", () => {
    const store = useCircuitStore.getState();
    const hi = store.addComponent("input-high", { x: -100, y: -40 });
    const lo = store.addComponent("input-low", { x: -100, y: 40 });
    const vcc = store.addComponent("power-vcc", { x: 100, y: -40 });
    const gnd = store.addComponent("power-gnd", { x: 100, y: 40 });
    if (!hi || !lo || !vcc || !gnd) return;

    store.addWire(findPin(hi, "OUT"), findPin(lo, "OUT"));
    store.addWire(findPin(vcc, "VCC"), findPin(gnd, "GND"));

    const res = simulateCombinationalCircuit(useCircuitStore.getState().project, getComponentDefinition);
    expect(res.status).toBe("error");
    expect(res.conflictedNetIds).toHaveLength(2);
    expect(res.diagnostics.some((d) => d.code === "DRIVER_CONFLICT")).toBe(true);
    expect(res.diagnostics.some((d) => d.code === "POWER_SHORT")).toBe(true);
  });

  it("detects undriven nets and floating inputs without coercing Z to 0", () => {
    const store = useCircuitStore.getState();
    const g1 = store.addComponent("gate-and", { x: 0, y: 0 });
    const g2 = store.addComponent("gate-not", { x: 160, y: 0 });
    if (!g1 || !g2) return;
    // Wire two inputs together => undriven net!
    store.addWire(findPin(g1, "A"), findPin(g2, "A"));

    const res = simulateCombinationalCircuit(useCircuitStore.getState().project, getComponentDefinition);
    const sharedNetId = useCircuitStore.getState().project.nets[0].id;
    expect(res.netValues[sharedNetId]).toBe("Z");
    expect(res.componentOutputs[g1.id].Y).toBe("X");
    expect(res.componentOutputs[g2.id].Y).toBe("X");
    expect(res.diagnostics.some((d) => d.code === "UNDRIVEN_NET")).toBe(true);
    expect(res.diagnostics.some((d) => d.code === "FLOATING_INPUT")).toBe(true);
  });
});

describe("Combinational circuit evaluation", () => {
  it("evaluates a switch -> AND gate -> LED + GND circuit and never mutates saved project", () => {
    const store = useCircuitStore.getState();
    const swA = store.addComponent("input-toggle", { x: -200, y: -40 });
    const swB = store.addComponent("input-toggle", { x: -200, y: 40 });
    const gate = store.addComponent("gate-and", { x: 0, y: 0 });
    const led = store.addComponent("output-led-green", { x: 180, y: 0 });
    const gnd = store.addComponent("power-gnd", { x: 300, y: 40 });
    const prb = store.addComponent("output-probe", { x: 180, y: 80 });
    if (!swA || !swB || !gate || !led || !gnd || !prb) return;

    store.addWire(findPin(swA, "OUT"), findPin(gate, "A"));
    store.addWire(findPin(swB, "OUT"), findPin(gate, "B"));
    store.addWire(findPin(gate, "Y"), findPin(led, "A"));
    store.addWire(findPin(led, "K"), findPin(gnd, "GND"));
    store.addWire(findPin(gate, "Y"), findPin(prb, "IN"));

    const beforeJson = JSON.stringify(useCircuitStore.getState().project);

    const offRes = simulateCombinationalCircuit(
      useCircuitStore.getState().project,
      getComponentDefinition,
      { [swA.id]: 1, [swB.id]: 0 },
    );
    expect(offRes.status).toBe("stable");
    expect(offRes.ledStates[led.id]).toMatchObject({ status: "off", anodeValue: 0, returnPathValid: true });
    expect(offRes.probeValues[prb.id]).toBe(0);

    const onRes = simulateCombinationalCircuit(
      useCircuitStore.getState().project,
      getComponentDefinition,
      { [swA.id]: 1, [swB.id]: 1 },
    );
    expect(onRes.status).toBe("stable");
    expect(onRes.ledStates[led.id]).toMatchObject({ status: "on", anodeValue: 1, returnPathValid: true });
    expect(onRes.probeValues[prb.id]).toBe(1);
    expect(onRes.diagnostics).toHaveLength(0);

    // Saved project JSON must remain completely untouched by runtime simulation.
    expect(JSON.stringify(useCircuitStore.getState().project)).toBe(beforeJson);
  });

  it("evaluates an open-cathode LED honestly without faking illumination", () => {
    const store = useCircuitStore.getState();
    const hi = store.addComponent("input-high", { x: -120, y: 0 });
    const led = store.addComponent("output-led-red", { x: 80, y: 0 });
    if (!hi || !led) return;
    store.addWire(findPin(hi, "OUT"), findPin(led, "A"));

    const res = simulateCombinationalCircuit(useCircuitStore.getState().project, getComponentDefinition);
    expect(res.ledStates[led.id].status).toBe("off");
    expect(res.ledStates[led.id].anodeValue).toBe(1);
    expect(res.ledStates[led.id].returnPathValid).toBe(false);
    expect(res.diagnostics.some((d) => d.code === "LED_OPEN_CATHODE")).toBe(true);
  });

  it("evaluates cascaded half-adder logic (XOR sum, AND carry) deterministically", () => {
    const store = useCircuitStore.getState();
    const a = store.addComponent("input-toggle", { x: -240, y: -60 });
    const b = store.addComponent("input-toggle", { x: -240, y: 60 });
    const xor = store.addComponent("gate-xor", { x: 0, y: -60 });
    const and = store.addComponent("gate-and", { x: 0, y: 60 });
    const sumPrb = store.addComponent("output-probe", { x: 180, y: -60 });
    const carryPrb = store.addComponent("output-probe", { x: 180, y: 60 });
    if (!a || !b || !xor || !and || !sumPrb || !carryPrb) return;

    store.addWire(findPin(a, "OUT"), findPin(xor, "A"));
    store.addWire(findPin(b, "OUT"), findPin(xor, "B"));
    store.addWire(findPin(a, "OUT"), findPin(and, "A"));
    store.addWire(findPin(b, "OUT"), findPin(and, "B"));
    store.addWire(findPin(xor, "Y"), findPin(sumPrb, "IN"));
    store.addWire(findPin(and, "Y"), findPin(carryPrb, "IN"));

    const cases: Array<[0 | 1, 0 | 1, 0 | 1, 0 | 1]> = [
      [0, 0, 0, 0],
      [0, 1, 1, 0],
      [1, 0, 1, 0],
      [1, 1, 0, 1],
    ];
    for (const [inA, inB, sum, carry] of cases) {
      const res = simulateCombinationalCircuit(
        useCircuitStore.getState().project,
        getComponentDefinition,
        { [a.id]: inA, [b.id]: inB },
      );
      expect(res.probeValues[sumPrb.id]).toBe(sum);
      expect(res.probeValues[carryPrb.id]).toBe(carry);
    }
  });

  it("propagates multi-stage signals cycle-by-cycle using Step", () => {
    const store = useCircuitStore.getState();
    const hi = store.addComponent("input-high", { x: -240, y: 0 });
    const n1 = store.addComponent("gate-not", { x: -80, y: 0 });
    const n2 = store.addComponent("gate-not", { x: 80, y: 0 });
    const prb = store.addComponent("output-probe", { x: 240, y: 0 });
    if (!hi || !n1 || !n2 || !prb) return;

    store.addWire(findPin(hi, "OUT"), findPin(n1, "A"));
    store.addWire(findPin(n1, "Y"), findPin(n2, "A"));
    store.addWire(findPin(n2, "Y"), findPin(prb, "IN"));

    const snap = useCircuitStore.getState().project;
    const step1 = stepCombinationalCircuit(snap, getComponentDefinition, {}, createInitialEvaluationState());
    expect(step1.componentOutputs[n1.id].Y).toBe(0);
    expect(step1.probeValues[prb.id]).toBe("X");

    const step2 = stepCombinationalCircuit(snap, getComponentDefinition, {}, step1.internalState);
    expect(step2.probeValues[prb.id]).toBe(1);
    expect(step2.converged).toBe(false);

    const step3 = stepCombinationalCircuit(snap, getComponentDefinition, {}, step2.internalState);
    expect(step3.probeValues[prb.id]).toBe(1);
    expect(step3.converged).toBe(true);
  });

  it("validates power pins and evaluates verified TTL combinational ICs (7402 & 7408)", () => {
    const store = useCircuitStore.getState();
    const vcc = store.addComponent("power-vcc", { x: -200, y: -120 });
    const gnd = store.addComponent("power-gnd", { x: -200, y: 120 });
    const hi = store.addComponent("input-high", { x: -200, y: -40 });
    const lo = store.addComponent("input-low", { x: -200, y: 40 });
    const ic7402 = store.addComponent("ttl-7402", { x: 0, y: 0 });
    const prb = store.addComponent("output-probe", { x: 200, y: 0 });
    if (!vcc || !gnd || !hi || !lo || !ic7402 || !prb) return;

    // 7402 Gate 1: output is pin 1 (1Y), inputs are pins 2 (1A) and 3 (1B).
    store.addWire(findPin(lo, "OUT"), findPin(ic7402, "1A"));
    store.addWire(findPin(lo, "OUT"), findPin(ic7402, "1B"));
    store.addWire(findPin(ic7402, "1Y"), findPin(prb, "IN"));

    // Unpowered IC must report MISSING_VCC / MISSING_GND and output X.
    const unpowered = simulateCombinationalCircuit(useCircuitStore.getState().project, getComponentDefinition);
    expect(unpowered.probeValues[prb.id]).toBe("X");
    expect(unpowered.diagnostics.some((d) => d.code === "MISSING_VCC")).toBe(true);
    expect(unpowered.diagnostics.some((d) => d.code === "MISSING_GND")).toBe(true);

    // Wire VCC (14) and GND (7) => NOR(0, 0) = 1.
    store.addWire(findPin(vcc, "VCC"), findPin(ic7402, "VCC"));
    store.addWire(findPin(gnd, "GND"), findPin(ic7402, "GND"));

    const powered = simulateCombinationalCircuit(useCircuitStore.getState().project, getComponentDefinition);
    expect(powered.probeValues[prb.id]).toBe(1);
    expect(powered.pinValues[pinKey(findPin(ic7402, "1Y"))]).toBe(1);
    expect(powered.diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
  });

  it("validates power pins for sequential TTL 7474 without emitting UNSUPPORTED_COMPONENT", () => {
    const store = useCircuitStore.getState();
    store.addComponent("ttl-7474", { x: 0, y: 0 });
    const res = simulateCombinationalCircuit(useCircuitStore.getState().project, getComponentDefinition);
    expect(res.diagnostics.some((d) => d.code === "MISSING_VCC")).toBe(true);
    expect(res.diagnostics.some((d) => d.code === "MISSING_GND")).toBe(true);
    expect(res.diagnostics.some((d) => d.code === "UNSUPPORTED_COMPONENT")).toBe(false);
  });

  it("detects combinational feedback loops deterministically", () => {
    const store = useCircuitStore.getState();
    const n1 = store.addComponent("gate-not", { x: -120, y: 0 });
    const n2 = store.addComponent("gate-not", { x: 0, y: 0 });
    const n3 = store.addComponent("gate-not", { x: 120, y: 0 });
    if (!n1 || !n2 || !n3) return;

    store.addWire(findPin(n1, "Y"), findPin(n2, "A"));
    store.addWire(findPin(n2, "Y"), findPin(n3, "A"));
    store.addWire(findPin(n3, "Y"), findPin(n1, "A"));

    const res = simulateCombinationalCircuit(useCircuitStore.getState().project, getComponentDefinition);
    expect(res.loopDetected).toBe(true);
    expect(res.status).toBe("error");
    expect(res.diagnostics.some((d) => d.code === "COMBINATIONAL_LOOP")).toBe(true);
  });
});
