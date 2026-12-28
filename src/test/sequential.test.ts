import { beforeEach, describe, expect, it } from "vitest";
import { getComponentDefinition } from "../features/components/ComponentRegistry";
import {
  advanceOneEvent,
  compareEvents,
  computeClockHalfPeriodsUs,
  createClockGeneratorState,
  createInitialCounterState,
  createInitialFlipFlopState,
  createInitialRegisterState,
  createInitialSequentialRuntime,
  evaluateAsyncPreClr,
  evaluateCircuitAtCurrentTime,
  scheduleManualClockPulse,
  setClockRuntimeEnabled,
  stepBidirectionalShiftRegister,
  stepBinaryCounter,
  stepDFlipFlop,
  stepJKFlipFlop,
  stepParallelRegister,
  stepPisoShiftRegister,
  stepSRFlipFlop,
  stepSipoShiftRegister,
  stepTFlipFlop,
  type FlipFlopState,
  type ScheduledEvent,
} from "../features/simulation";
import { useCircuitStore } from "../store/circuitStore";
import { useSimulationStore } from "../store/simulationStore";
import type { CircuitComponent } from "../types";

function findPin(comp: CircuitComponent, name: string) {
  const pin = comp.pins.find((p) => p.name === name);
  if (!pin) throw new Error(`Pin "${name}" not found on ${comp.name}`);
  return { componentId: comp.id, pinId: pin.id };
}

beforeEach(() => {
  useCircuitStore.getState().newProject({ name: "Seq Test", mode: "schematic" });
  useSimulationStore.getState().resetSimulation();
});

describe("Four-state flip-flop kernels", () => {
  it("evaluates SR flip-flop set, reset, hold, invalid, and X/Z inputs", () => {
    const init = createInitialFlipFlopState(0);
    // Set on rising edge (S=1, R=0)
    const s1 = stepSRFlipFlop(init, 1, 0, 1, "rising");
    expect(s1.state.q).toBe(1);
    expect(s1.state.qBar).toBe(0);
    // Hold when clock stays high (even if inputs change)
    const s2 = stepSRFlipFlop(s1.state, 0, 1, 1, "rising");
    expect(s2.state.q).toBe(1);
    // Falling edge ignored for rising-edge FF
    const s3 = stepSRFlipFlop(s2.state, 0, 1, 0, "rising");
    expect(s3.state.q).toBe(1);
    // Reset on next rising edge
    const s4 = stepSRFlipFlop(s3.state, 0, 1, 1, "rising");
    expect(s4.state.q).toBe(0);
    expect(s4.state.qBar).toBe(1);
    // Hold (S=0, R=0)
    const s5 = stepSRFlipFlop(stepSRFlipFlop(s4.state, 0, 0, 0, "rising").state, 0, 0, 1, "rising");
    expect(s5.state.q).toBe(0);
    // Invalid (S=1, R=1)
    const s6 = stepSRFlipFlop(stepSRFlipFlop(s5.state, 1, 1, 0, "rising").state, 1, 1, 1, "rising");
    expect(s6.invalid).toBe(true);
    expect(s6.state.q).toBe("X");
    // High-Z input -> X (never coerced to 0)
    const s7 = stepSRFlipFlop(createInitialFlipFlopState(0), "Z", 0, 1, "rising");
    expect(s7.state.q).toBe("X");
  });

  it("evaluates D flip-flop capture, hold, rising/falling edges, and async PRE'/CLR'", () => {
    const pre = evaluateAsyncPreClr(0, 1);
    expect(pre).toEqual({ override: true, q: 1, qBar: 0, invalid: false });
    const clr = evaluateAsyncPreClr(1, 0);
    expect(clr).toEqual({ override: true, q: 0, qBar: 1, invalid: false });
    const both = evaluateAsyncPreClr(0, 0);
    expect(both).toEqual({ override: true, q: 1, qBar: 1, invalid: true });
    expect(evaluateAsyncPreClr("Z", 1)).toEqual({ override: true, q: "X", qBar: "X", invalid: false });

    const r0 = createInitialFlipFlopState(0);
    const r1 = stepDFlipFlop(r0, 1, 1, "rising", 1, 1);
    expect(r1.state).toMatchObject({ q: 1, qBar: 0 });
    // Hold between edges even as D flips to 0
    const r2 = stepDFlipFlop(r1.state, 0, 1, "rising", 1, 1);
    expect(r2.state.q).toBe(1);
    // Falling-edge D FF ignores rising edge and captures on 1 -> 0
    const f0 = createInitialFlipFlopState(0);
    const f1 = stepDFlipFlop(f0, 1, 1, "falling", 1, 1);
    expect(f1.state.q).toBe("X");
    const f2 = stepDFlipFlop(f1.state, 0, 0, "falling", 1, 1);
    expect(f2.state).toMatchObject({ q: 0, qBar: 1 });
    // Async clear overrides clock immediately
    const ac = stepDFlipFlop(r1.state, 1, 1, "rising", 1, 0);
    expect(ac.state).toMatchObject({ q: 0, qBar: 1 });
  });

  it("evaluates JK flip-flop edge-triggered (SN74LS76A) vs master-slave 1's-catching (SN7476)", () => {
    // Edge-triggered falling (SN74LS76A): ignores glitch J=1 while CLK=1 if J returns to 0 before falling edge.
    let edgeState: FlipFlopState = { ...createInitialFlipFlopState(0), q: 0, qBar: 1 };
    edgeState = stepJKFlipFlop(edgeState, 1, 0, 1, "falling", 1, 1).state; // rising + J=1
    edgeState = stepJKFlipFlop(edgeState, 0, 0, 1, "falling", 1, 1).state; // J returns to 0 while CLK=1
    edgeState = stepJKFlipFlop(edgeState, 0, 0, 0, "falling", 1, 1).state; // falling edge sees J=0,K=0 => HOLD 0
    expect(edgeState.q).toBe(0);

    // Master-slave (SN7476): catches J=1 glitch while CLK=1 and transfers Q=1 on falling edge!
    let msState: FlipFlopState = { ...createInitialFlipFlopState(0), q: 0, qBar: 1 };
    msState = stepJKFlipFlop(msState, 1, 0, 1, "master-slave", 1, 1).state; // catches set while CLK=1
    msState = stepJKFlipFlop(msState, 0, 0, 1, "master-slave", 1, 1).state; // J returns to 0
    msState = stepJKFlipFlop(msState, 0, 0, 0, "master-slave", 1, 1).state; // falling edge commits Q=1!
    expect(msState.q).toBe(1);
    expect(msState.qBar).toBe(0);

    // Toggle mode (J=1, K=1)
    let tog = stepJKFlipFlop(edgeState, 1, 1, 1, "falling", 1, 1).state;
    tog = stepJKFlipFlop(tog, 1, 1, 0, "falling", 1, 1).state;
    expect(tog.q).toBe(1);
    tog = stepJKFlipFlop(tog, 1, 1, 1, "falling", 1, 1).state;
    tog = stepJKFlipFlop(tog, 1, 1, 0, "falling", 1, 1).state;
    expect(tog.q).toBe(0);
  });

  it("evaluates T flip-flop hold, toggle, unknown preservation, and async CLR'", () => {
    let st = createInitialFlipFlopState(0);
    // Toggle from unknown stays unknown!
    expect(stepTFlipFlop(st, 1, 1, "rising", 1).state.q).toBe("X");
    // Async clear initializes to 0
    st = stepTFlipFlop(st, 0, 0, "rising", 0).state;
    expect(st.q).toBe(0);
    // Hold when T=0
    st = stepTFlipFlop(st, 0, 1, "rising", 1).state;
    expect(st.q).toBe(0);
    // Toggle when T=1
    st = stepTFlipFlop(st, 1, 0, "rising", 1).state;
    st = stepTFlipFlop(st, 1, 1, "rising", 1).state;
    expect(st.q).toBe(1);
    st = stepTFlipFlop(st, 1, 0, "rising", 1).state;
    st = stepTFlipFlop(st, 1, 1, "rising", 1).state;
    expect(st.q).toBe(0);
  });
});

describe("Clock generator & deterministic event ordering", () => {
  it("computes integer microsecond half-periods for frequency and duty cycle", () => {
    expect(computeClockHalfPeriodsUs(1000, 25)).toEqual({
      halfHighUs: 250,
      halfLowUs: 750,
      periodUs: 1000,
    });
    const clk = createClockGeneratorState("clk1", {
      frequencyHz: 1000,
      dutyCyclePercent: 40,
      initialLevel: 1,
      startTimeUs: 100,
    });
    expect(clk.nextEdgeTimeUs).toBe(500); // 100 + 400 µs high phase
  });

  it("sorts concurrent events stably by time, priority, and insertion sequence", () => {
    const events: ScheduledEvent[] = [
      { id: "e3", seq: 3, timeUs: 500, type: "clock-edge", componentId: "c1" },
      { id: "e1", seq: 1, timeUs: 500, type: "input-change", componentId: "s1" },
      { id: "e2", seq: 2, timeUs: 500, type: "manual-pulse", componentId: "m1" },
      { id: "e0", seq: 0, timeUs: 100, type: "state-update", componentId: "f1" },
    ];
    events.sort(compareEvents);
    expect(events.map((e) => e.id)).toEqual(["e0", "e1", "e2", "e3"]);
  });

  it("schedules deterministic manual pulses and clock pause/resume", () => {
    let rt = createInitialSequentialRuntime();
    rt = scheduleManualClockPulse(rt, "m1", 250);
    expect(rt.pendingEvents).toHaveLength(2);
    expect(rt.pendingEvents[0]).toMatchObject({ timeUs: 0, nextValue: 1 });
    expect(rt.pendingEvents[1]).toMatchObject({ timeUs: 250, nextValue: 0 });

    rt = { ...rt, clocks: { c1: createClockGeneratorState("c1", { frequencyHz: 1000 }) } };
    rt = setClockRuntimeEnabled(rt, "c1", false);
    expect(rt.clocks.c1.enabled).toBe(false);
    expect(rt.clocks.c1.nextEdgeTimeUs).toBeNull();
    rt = setClockRuntimeEnabled(rt, "c1", true);
    expect(rt.clocks.c1.enabled).toBe(true);
    expect(rt.clocks.c1.nextEdgeTimeUs).toBe(500);
  });
});

describe("Configurable-width registers, shift registers & binary counters", () => {
  it("loads, holds, and clears an 8-bit parallel register", () => {
    let reg = createInitialRegisterState(8);
    expect(reg.bits).toHaveLength(8);
    reg = stepParallelRegister(reg, [], 0, 1, 0).state;
    expect(reg.bits.every((b) => b === 0)).toBe(true);
    const word = [1, 0, 1, 1, 0, 0, 1, 0] as const;
    reg = stepParallelRegister(reg, word, 1, 0, 1).state;
    expect(reg.bits).toEqual([...word]);
    // Hold when LOAD=0
    reg = stepParallelRegister(reg, [0, 0, 0, 0, 0, 0, 0, 0], 0, 0, 0).state;
    reg = stepParallelRegister(reg, [0, 0, 0, 0, 0, 0, 0, 0], 0, 0, 1).state;
    expect(reg.bits).toEqual([...word]);
  });

  it("shifts bits cleanly across SIPO, PISO, and bidirectional shift registers", () => {
    let sipo = stepSipoShiftRegister(createInitialRegisterState(4), 0, 1, 0).state;
    sipo = stepSipoShiftRegister(sipo, 1, 0, 1, "right").state;
    expect(sipo.bits).toEqual([1, 0, 0, 0]);
    sipo = stepSipoShiftRegister(sipo, 0, 0, 0, "right").state;
    sipo = stepSipoShiftRegister(sipo, 0, 0, 1, "right").state;
    expect(sipo.bits).toEqual([0, 1, 0, 0]);

    let piso = stepPisoShiftRegister(
      { ...createInitialRegisterState(3), prevClk: 0 },
      [1, 0, 1],
      1,
      0,
      0,
      1,
    ).state;
    expect(piso.bits).toEqual([1, 0, 1]);
    const shifted = stepPisoShiftRegister(
      stepPisoShiftRegister(piso, [0, 0, 0], 0, 0, 0, 0).state,
      [0, 0, 0],
      0,
      0,
      0,
      1,
    );
    expect(shifted.state.bits).toEqual([0, 1, 0]);
    expect(shifted.serialOut).toBe(0);

    let bi = stepBidirectionalShiftRegister(
      { ...createInitialRegisterState(4), prevClk: 0 },
      "load",
      0,
      0,
      [1, 0, 0, 0],
      0,
      1,
    ).state;
    bi = stepBidirectionalShiftRegister(bi, "hold", 1, 1, [], 0, 0).state;
    bi = stepBidirectionalShiftRegister(bi, "right", 1, 0, [], 0, 1).state;
    expect(bi.bits).toEqual([1, 1, 0, 0]);
    bi = stepBidirectionalShiftRegister(bi, "left", 0, 1, [], 0, 0).state;
    bi = stepBidirectionalShiftRegister(bi, "left", 0, 1, [], 0, 1).state;
    expect(bi.bits).toEqual([1, 0, 0, 1]);
  });

  it("counts up/down with reset, enable, overflow, and underflow across configurable widths", () => {
    // 2-bit counter (0..3) verifies wrap quickly.
    let ctr = stepBinaryCounter(createInitialCounterState(2), 1, 1, "up", 0).state;
    expect(ctr.value).toBe(0);
    for (let step = 1; step <= 3; step++) {
      ctr = stepBinaryCounter(ctr, 1, 0, "up", 1).state;
      expect(ctr.value).toBe(step);
      expect(ctr.overflow).toBe(false);
      ctr = stepBinaryCounter(ctr, 1, 0, "up", 0).state;
    }
    // Overflow 3 -> 0
    ctr = stepBinaryCounter(ctr, 1, 0, "up", 1).state;
    expect(ctr.value).toBe(0);
    expect(ctr.overflow).toBe(true);
    // Down underflow 0 -> 3
    ctr = stepBinaryCounter(ctr, 1, 0, "down", 0).state;
    ctr = stepBinaryCounter(ctr, 1, 0, "down", 1).state;
    expect(ctr.value).toBe(3);
    expect(ctr.underflow).toBe(true);
    // Disabled holds value
    ctr = stepBinaryCounter(ctr, 0, 0, "up", 0).state;
    ctr = stepBinaryCounter(ctr, 0, 0, "up", 1).state;
    expect(ctr.value).toBe(3);
  });
});

describe("End-to-end sequential circuit & TTL integration", () => {
  it("simulates SN7474 both D flip-flop units with power validation and feedback divide-by-2", () => {
    const store = useCircuitStore.getState();
    const vcc = store.addComponent("power-vcc", { x: -240, y: -120 });
    const gnd = store.addComponent("power-gnd", { x: -240, y: 120 });
    const clk = store.addComponent("input-manual-clock", { x: -240, y: 0 });
    const pre = store.addComponent("input-high", { x: -240, y: -60 });
    const clr = store.addComponent("input-toggle", { x: -240, y: 60 });
    const ic = store.addComponent("ttl-7474", { x: 0, y: 0 });
    const prb1 = store.addComponent("output-probe", { x: 220, y: -40 });
    const prb2 = store.addComponent("output-probe", { x: 220, y: 40 });
    if (!vcc || !gnd || !clk || !pre || !clr || !ic || !prb1 || !prb2) return;

    store.addWire(findPin(vcc, "VCC"), findPin(ic, "VCC"));
    store.addWire(findPin(gnd, "GND"), findPin(ic, "GND"));
    // FF 1 wired as divide-by-2 toggle (1Q' -> 1D) — must NOT trigger COMBINATIONAL_LOOP!
    store.addWire(findPin(ic, "1Q'"), findPin(ic, "1D"));
    store.addWire(findPin(clk, "CLK"), findPin(ic, "1CLK"));
    store.addWire(findPin(pre, "OUT"), findPin(ic, "1PRE"));
    store.addWire(findPin(clr, "OUT"), findPin(ic, "1CLR"));
    store.addWire(findPin(ic, "1Q"), findPin(prb1, "IN"));

    // FF 2 wired with 2D=1, 2PRE=1, 2CLR=clr, 2CLK=clk
    store.addWire(findPin(pre, "OUT"), findPin(ic, "2D"));
    store.addWire(findPin(clk, "CLK"), findPin(ic, "2CLK"));
    store.addWire(findPin(pre, "OUT"), findPin(ic, "2PRE"));
    store.addWire(findPin(clr, "OUT"), findPin(ic, "2CLR"));
    store.addWire(findPin(ic, "2Q"), findPin(prb2, "IN"));

    const beforeJson = JSON.stringify(useCircuitStore.getState().project);

    // Clear both FFs with CLR'=0
    let rt = createInitialSequentialRuntime();
    let out = evaluateCircuitAtCurrentTime(
      useCircuitStore.getState().project,
      getComponentDefinition,
      { [clr.id]: 0 },
      rt,
    );
    expect(out.result.loopDetected).toBe(false);
    expect(out.result.probeValues[prb1.id]).toBe(0);
    expect(out.result.probeValues[prb2.id]).toBe(0);

    // Release CLR'=1 and pulse clock once => FF1 toggles 0->1, FF2 captures 2D=1
    rt = scheduleManualClockPulse(out.runtime, clk.id, 100);
    out = advanceOneEvent(useCircuitStore.getState().project, getComponentDefinition, { [clr.id]: 1 }, rt);
    expect(out.result.probeValues[prb1.id]).toBe(1);
    expect(out.result.probeValues[prb2.id]).toBe(1);
    // Falling edge returns CLK to 0
    out = advanceOneEvent(useCircuitStore.getState().project, getComponentDefinition, { [clr.id]: 1 }, out.runtime);
    expect(out.result.probeValues[prb1.id]).toBe(1);
    // Second rising edge toggles FF1 1->0 while FF2 holds 1!
    rt = scheduleManualClockPulse(out.runtime, clk.id, 100);
    out = advanceOneEvent(useCircuitStore.getState().project, getComponentDefinition, { [clr.id]: 1 }, rt);
    expect(out.result.probeValues[prb1.id]).toBe(0);
    expect(out.result.probeValues[prb2.id]).toBe(1);
    expect(out.runtime.signalHistory.length).toBeGreaterThan(0);

    // Saved project JSON remains strictly immutable.
    expect(JSON.stringify(useCircuitStore.getState().project)).toBe(beforeJson);
  });

  it("simulates SN7476 on non-standard pins (VCC=5, GND=13) with variant-specific trigger mode", () => {
    const store = useCircuitStore.getState();
    const vcc = store.addComponent("power-vcc", { x: -240, y: -120 });
    const gnd = store.addComponent("power-gnd", { x: -240, y: 120 });
    const clk = store.addComponent("input-manual-clock", { x: -240, y: 0 });
    const hi = store.addComponent("input-high", { x: -240, y: -60 });
    const clr = store.addComponent("input-toggle", { x: -240, y: 60 });
    const ic = store.addComponent("ttl-7476", { x: 0, y: 0 });
    const prb = store.addComponent("output-probe", { x: 220, y: 0 });
    if (!vcc || !gnd || !clk || !hi || !clr || !ic || !prb) return;

    store.addWire(findPin(vcc, "VCC"), findPin(ic, "VCC"));
    store.addWire(findPin(gnd, "GND"), findPin(ic, "GND"));
    store.addWire(findPin(hi, "OUT"), findPin(ic, "1J"));
    store.addWire(findPin(hi, "OUT"), findPin(ic, "1K"));
    store.addWire(findPin(hi, "OUT"), findPin(ic, "1PRE"));
    store.addWire(findPin(clr, "OUT"), findPin(ic, "1CLR"));
    store.addWire(findPin(clk, "CLK"), findPin(ic, "1CLK"));
    store.addWire(findPin(ic, "1Q"), findPin(prb, "IN"));

    // Reset with CLR'=0
    let out = evaluateCircuitAtCurrentTime(
      useCircuitStore.getState().project,
      getComponentDefinition,
      { [clr.id]: 0 },
      createInitialSequentialRuntime(),
    );
    expect(out.result.probeValues[prb.id]).toBe(0);

    // Switch to SN74LS76AN negative-edge-triggered variant
    store.updateComponentProperty(ic.id, "variant", "SN74LS76AN");
    let rt = scheduleManualClockPulse(out.runtime, clk.id, 100);
    // Rising edge: negative-edge FF holds 0
    out = advanceOneEvent(useCircuitStore.getState().project, getComponentDefinition, { [clr.id]: 1 }, rt);
    expect(out.result.probeValues[prb.id]).toBe(0);
    // Falling edge: toggles 0 -> 1
    out = advanceOneEvent(useCircuitStore.getState().project, getComponentDefinition, { [clr.id]: 1 }, out.runtime);
    expect(out.result.probeValues[prb.id]).toBe(1);
  });

  it("drives a Switch -> D-FF -> LED circuit from a scheduled Clock Generator with reset", () => {
    const store = useCircuitStore.getState();
    const clk = store.addComponent("input-clock", { x: -240, y: -60 });
    const swD = store.addComponent("input-toggle", { x: -240, y: 0 });
    const hi = store.addComponent("input-high", { x: -240, y: 60 });
    const gnd = store.addComponent("power-gnd", { x: 260, y: 60 });
    const ff = store.addComponent("ff-d", { x: 0, y: 0 });
    const led = store.addComponent("output-led-green", { x: 180, y: 0 });
    if (!clk || !swD || !hi || !gnd || !ff || !led) return;

    store.updateComponentProperty(clk.id, "frequencyHz", 1000);
    store.addWire(findPin(clk, "CLK"), findPin(ff, "CLK"));
    store.addWire(findPin(swD, "OUT"), findPin(ff, "D"));
    store.addWire(findPin(hi, "OUT"), findPin(ff, "PRE"));
    store.addWire(findPin(hi, "OUT"), findPin(ff, "CLR"));
    store.addWire(findPin(ff, "Q"), findPin(led, "A"));
    store.addWire(findPin(led, "K"), findPin(gnd, "GND"));

    const sim = useSimulationStore.getState();
    sim.setInputValue(swD.id, 1);
    sim.runSimulation(useCircuitStore.getState().project);
    // Initially CLK=0, FF Q=X -> LED unknown
    expect(useSimulationStore.getState().result?.ledStates[led.id].status).toBe("unknown");

    // Step to first scheduled clock edge at t=500 µs (rising edge 0->1) => captures D=1 => LED ON!
    sim.stepSimulation(useCircuitStore.getState().project);
    expect(useSimulationStore.getState().runtime.timeUs).toBe(500);
    expect(useSimulationStore.getState().result?.ledStates[led.id].status).toBe("on");

    // Reset clears virtual time and runtime state
    sim.resetSimulation();
    expect(useSimulationStore.getState().runtime.timeUs).toBe(0);
    expect(useSimulationStore.getState().result).toBeNull();
  });
});
