import type { CircuitComponent, LogicValue, ValidationIssue } from "../../../types";
import { getIcDefinition } from "../../ics";
import { pinKey, rebuildNets } from "../../workspace/netModel";
import { readInputSourceValue } from "../devices/deviceModels";
import { simulateCombinationalCircuit } from "../engine/combinationalEngine";
import type {
  CircuitSnapshot,
  DefinitionLookup,
  ExternalInputMap,
  SimulationResult,
} from "../engine/types";
import {
  createClockGeneratorState,
  enqueueEvent,
  popNextEvent,
  type ClockGeneratorState,
  type ScheduledEvent,
  type SignalTransitionRecord,
  type SimulationTimeUs,
} from "./clockScheduler";
import {
  createInitialFlipFlopState,
  stepDFlipFlop,
  stepJKFlipFlop,
  stepSRFlipFlop,
  stepTFlipFlop,
  type FlipFlopState,
  type TriggerMode,
} from "./flipFlops";
import {
  createInitialCounterState,
  stepBinaryCounter,
  stepParallelRegister,
  stepSipoShiftRegister,
  createInitialRegisterState,
  type CounterState,
  type RegisterState,
} from "./registersAndCounters";

export const MAX_SIGNAL_HISTORY = 256;
export const MAX_DELTA_ITERATIONS = 16;
export const DEFAULT_MANUAL_PULSE_US = 500;

export interface SequentialRuntimeState {
  timeUs: SimulationTimeUs;
  eventCount: number;
  seqCounter: number;
  flipFlops: Record<string, FlipFlopState>;
  registers: Record<string, RegisterState>;
  counters: Record<string, CounterState>;
  clocks: Record<string, ClockGeneratorState>;
  manualPulseLevels: Record<string, 0 | 1>;
  pendingEvents: ScheduledEvent[];
  signalHistory: SignalTransitionRecord[];
  prevNetValues: Record<string, LogicValue>;
}

export interface SequentialStepOutcome {
  runtime: SequentialRuntimeState;
  result: SimulationResult;
  processedEvent: ScheduledEvent | null;
}

/** Return true if a circuit contains any sequential elements or clocks. */
export function hasSequentialElements(components: readonly CircuitComponent[]): boolean {
  return components.some((c) => isSequentialType(c.type));
}

export function isSequentialType(type: string): boolean {
  return (
    type === "input-clock" ||
    type === "input-manual-clock" ||
    type === "ff-sr" ||
    type === "ff-d" ||
    type === "ff-jk" ||
    type === "ff-t" ||
    type === "reg-binary-counter" ||
    type === "reg-parallel" ||
    type === "reg-shift" ||
    type === "ttl-7474" ||
    type === "ttl-7476"
  );
}

/** Create a clean initial sequential runtime state (time = 0 µs, flip-flops unknown "X"). */
export function createInitialSequentialRuntime(): SequentialRuntimeState {
  return {
    timeUs: 0,
    eventCount: 0,
    seqCounter: 1,
    flipFlops: {},
    registers: {},
    counters: {},
    clocks: {},
    manualPulseLevels: {},
    pendingEvents: [],
    signalHistory: [],
    prevNetValues: {},
  };
}

function getTriggerMode(comp: CircuitComponent, fallback: TriggerMode): TriggerMode {
  if (comp.type === "ttl-7474") return "rising";
  if (comp.type === "ttl-7476") {
    return comp.properties.variant === "SN74LS76AN" ? "falling" : "master-slave";
  }
  const prop = comp.properties.edgeTrigger;
  if (prop === "rising" || prop === "falling" || prop === "master-slave") return prop;
  return fallback;
}

/**
 * Synchronize runtime state containers with the current circuit snapshot
 * without discarding existing state for surviving components or mutating project data.
 */
export function syncSequentialRuntime(
  runtime: SequentialRuntimeState,
  components: readonly CircuitComponent[],
): SequentialRuntimeState {
  const flipFlops: Record<string, FlipFlopState> = {};
  const registers: Record<string, RegisterState> = {};
  const counters: Record<string, CounterState> = {};
  const clocks: Record<string, ClockGeneratorState> = {};
  const manualPulseLevels: Record<string, 0 | 1> = {};
  const validIds = new Set(components.map((c) => c.id));
  let seqCounter = runtime.seqCounter;
  let pendingEvents = runtime.pendingEvents.filter((e) => validIds.has(e.componentId));

  for (const comp of components) {
    if (comp.type === "input-clock") {
      const freq = typeof comp.properties.frequencyHz === "number" ? comp.properties.frequencyHz : 1;
      const duty =
        typeof comp.properties.dutyCyclePercent === "number"
          ? comp.properties.dutyCyclePercent
          : 50;
      const initLvl: 0 | 1 = comp.properties.initialLevel === 1 ? 1 : 0;
      const enabled = comp.properties.enabled !== false;
      const existing = runtime.clocks[comp.id];

      if (
        existing &&
        existing.frequencyHz === freq &&
        existing.dutyCyclePercent === duty &&
        existing.initialLevel === initLvl &&
        existing.enabled === enabled
      ) {
        clocks[comp.id] = existing;
      } else {
        const fresh = createClockGeneratorState(comp.id, {
          enabled,
          frequencyHz: freq,
          dutyCyclePercent: duty,
          initialLevel: existing ? existing.currentLevel : initLvl,
          startTimeUs: runtime.timeUs,
        });
        clocks[comp.id] = fresh;
        pendingEvents = pendingEvents.filter(
          (e) => !(e.componentId === comp.id && e.type === "clock-edge"),
        );
        if (fresh.enabled && fresh.nextEdgeTimeUs !== null) {
          pendingEvents = enqueueEvent(pendingEvents, {
            id: `evt-${seqCounter}`,
            seq: seqCounter,
            timeUs: fresh.nextEdgeTimeUs,
            type: "clock-edge",
            componentId: comp.id,
            nextValue: fresh.currentLevel === 1 ? 0 : 1,
            description: `${comp.name} edge`,
          });
          seqCounter += 1;
        }
      }
    } else if (comp.type === "input-manual-clock") {
      manualPulseLevels[comp.id] = runtime.manualPulseLevels[comp.id] ?? 0;
    } else if (
      comp.type === "ff-sr" ||
      comp.type === "ff-d" ||
      comp.type === "ff-jk" ||
      comp.type === "ff-t"
    ) {
      flipFlops[comp.id] = runtime.flipFlops[comp.id] ?? createInitialFlipFlopState();
    } else if (comp.type === "ttl-7474" || comp.type === "ttl-7476") {
      const icDef = getIcDefinition(comp.type);
      if (icDef) {
        for (const unit of icDef.units) {
          const key = `${comp.id}:${unit.id}`;
          flipFlops[key] = runtime.flipFlops[key] ?? createInitialFlipFlopState();
        }
      }
    } else if (comp.type === "reg-parallel" || comp.type === "reg-shift") {
      const bits = typeof comp.properties.bits === "number" ? Math.max(1, comp.properties.bits) : 4;
      const existing = runtime.registers[comp.id];
      registers[comp.id] =
        existing && existing.bits.length === bits ? existing : createInitialRegisterState(bits);
    } else if (comp.type === "reg-binary-counter") {
      const bits = typeof comp.properties.bits === "number" ? Math.max(1, comp.properties.bits) : 4;
      const existing = runtime.counters[comp.id];
      counters[comp.id] =
        existing && existing.width === bits ? existing : createInitialCounterState(bits);
    }
  }

  return {
    ...runtime,
    seqCounter,
    flipFlops,
    registers,
    counters,
    clocks,
    manualPulseLevels,
    pendingEvents,
  };
}

/** Collect all driven pin values emitted by current sequential component states. */
function buildSequentialDriverMap(
  components: readonly CircuitComponent[],
  runtime: SequentialRuntimeState,
): Record<string, LogicValue> {
  const map: Record<string, LogicValue> = {};

  const setPin = (comp: CircuitComponent, pinName: string, value: LogicValue) => {
    const pin = comp.pins.find((p) => p.name === pinName);
    if (!pin) return;
    map[pinKey({ componentId: comp.id, pinId: pin.id })] = value;
  };

  for (const comp of components) {
    if (comp.type === "input-clock") {
      const clk = runtime.clocks[comp.id];
      if (clk) setPin(comp, "CLK", clk.currentLevel);
    } else if (comp.type === "input-manual-clock") {
      setPin(comp, "CLK", runtime.manualPulseLevels[comp.id] ?? 0);
    } else if (
      comp.type === "ff-sr" ||
      comp.type === "ff-d" ||
      comp.type === "ff-jk" ||
      comp.type === "ff-t"
    ) {
      const st = runtime.flipFlops[comp.id];
      if (st) {
        setPin(comp, "Q", st.q);
        setPin(comp, "Q'", st.qBar);
      }
    } else if (comp.type === "ttl-7474" || comp.type === "ttl-7476") {
      const icDef = getIcDefinition(comp.type);
      if (!icDef) continue;
      for (const unit of icDef.units) {
        const st = runtime.flipFlops[`${comp.id}:${unit.id}`];
        if (!st) continue;
        const qDef = icDef.pins.find((p) => p.number === unit.outputPinNumbers[0]);
        const qBarDef = icDef.pins.find((p) => p.number === unit.outputPinNumbers[1]);
        if (qDef) setPin(comp, qDef.name, st.q);
        if (qBarDef) setPin(comp, qBarDef.name, st.qBar);
      }
    } else if (comp.type === "reg-parallel" || comp.type === "reg-shift") {
      const st = runtime.registers[comp.id];
      if (!st) continue;
      st.bits.forEach((bit, idx) => {
        setPin(comp, `Q${idx}`, bit);
      });
    } else if (comp.type === "reg-binary-counter") {
      const st = runtime.counters[comp.id];
      if (!st) continue;
      st.bits.forEach((bit, idx) => {
        setPin(comp, `Q${idx}`, bit);
      });
    }
  }

  return map;
}

/** Update every sequential element from resolved pin values (ordered: async -> edge -> commit). */
function updateSequentialStatesFromPins(
  components: readonly CircuitComponent[],
  runtime: SequentialRuntimeState,
  pinValues: Readonly<Record<string, LogicValue>>,
): {
  flipFlops: Record<string, FlipFlopState>;
  registers: Record<string, RegisterState>;
  counters: Record<string, CounterState>;
  diagnostics: ValidationIssue[];
  changed: boolean;
} {
  const flipFlops: Record<string, FlipFlopState> = { ...runtime.flipFlops };
  const registers: Record<string, RegisterState> = { ...runtime.registers };
  const counters: Record<string, CounterState> = { ...runtime.counters };
  const diagnostics: ValidationIssue[] = [];
  let changed = false;

  const readPin = (comp: CircuitComponent, name: string): LogicValue => {
    const pin = comp.pins.find((p) => p.name === name);
    if (!pin) return "Z";
    return pinValues[pinKey({ componentId: comp.id, pinId: pin.id })] ?? "Z";
  };
  const readPinNum = (comp: CircuitComponent, num: number): LogicValue => {
    const pin = comp.pins.find((p) => p.number === num);
    if (!pin) return "Z";
    return pinValues[pinKey({ componentId: comp.id, pinId: pin.id })] ?? "Z";
  };

  for (const comp of components) {
    if (comp.type === "ff-sr") {
      const prev = flipFlops[comp.id] ?? createInitialFlipFlopState();
      const res = stepSRFlipFlop(
        prev,
        readPin(comp, "S"),
        readPin(comp, "R"),
        readPin(comp, "CLK"),
        getTriggerMode(comp, "rising"),
      );
      flipFlops[comp.id] = res.state;
      if (res.changed) changed = true;
      if (res.invalid) {
        diagnostics.push({
          id: `sr-inv-${comp.id}`,
          severity: "warning",
          code: "INVALID_SR_STATE",
          message: `${comp.name}: SR flip-flop received S=1 and R=1 simultaneously (indeterminate X).`,
          componentId: comp.id,
        });
      }
    } else if (comp.type === "ff-d") {
      const prev = flipFlops[comp.id] ?? createInitialFlipFlopState();
      const res = stepDFlipFlop(
        prev,
        readPin(comp, "D"),
        readPin(comp, "CLK"),
        getTriggerMode(comp, "rising"),
        readPin(comp, "PRE"),
        readPin(comp, "CLR"),
      );
      flipFlops[comp.id] = res.state;
      if (res.changed) changed = true;
      if (res.invalid) {
        diagnostics.push({
          id: `d-inv-${comp.id}`,
          severity: "warning",
          code: "INVALID_ASYNC_PRE_CLR",
          message: `${comp.name}: Simultaneous active-LOW PRE' and CLR' asserted (non-stable Q=Q'=1).`,
          componentId: comp.id,
        });
      }
    } else if (comp.type === "ff-jk") {
      const prev = flipFlops[comp.id] ?? createInitialFlipFlopState();
      const res = stepJKFlipFlop(
        prev,
        readPin(comp, "J"),
        readPin(comp, "K"),
        readPin(comp, "CLK"),
        getTriggerMode(comp, "falling"),
        readPin(comp, "PRE"),
        readPin(comp, "CLR"),
      );
      flipFlops[comp.id] = res.state;
      if (res.changed) changed = true;
      if (res.invalid) {
        diagnostics.push({
          id: `jk-inv-${comp.id}`,
          severity: "warning",
          code: "INVALID_ASYNC_PRE_CLR",
          message: `${comp.name}: Simultaneous active-LOW PRE' and CLR' asserted (non-stable Q=Q'=1).`,
          componentId: comp.id,
        });
      }
    } else if (comp.type === "ff-t") {
      const prev = flipFlops[comp.id] ?? createInitialFlipFlopState();
      const res = stepTFlipFlop(
        prev,
        readPin(comp, "T"),
        readPin(comp, "CLK"),
        getTriggerMode(comp, "rising"),
        readPin(comp, "CLR"),
      );
      flipFlops[comp.id] = res.state;
      if (res.changed) changed = true;
    } else if (comp.type === "ttl-7474" || comp.type === "ttl-7476") {
      const icDef = getIcDefinition(comp.type);
      if (!icDef) continue;

      const vccVal = readPinNum(comp, icDef.vccPin);
      const gndVal = readPinNum(comp, icDef.gndPin);
      const powered = vccVal === 1 && gndVal === 0;
      const trigger = getTriggerMode(comp, comp.type === "ttl-7474" ? "rising" : "master-slave");

      for (const unit of icDef.units) {
        const key = `${comp.id}:${unit.id}`;
        const prev = flipFlops[key] ?? createInitialFlipFlopState();

        if (!powered) {
          const clkVal = unit.clockPinNumber !== undefined ? readPinNum(comp, unit.clockPinNumber) : "Z";
          const next: FlipFlopState = { q: "X", qBar: "X", prevClk: clkVal };
          if (prev.q !== "X" || prev.qBar !== "X" || prev.prevClk !== clkVal) changed = true;
          flipFlops[key] = next;
          continue;
        }

        if (comp.type === "ttl-7474") {
          const [clrNum, clkNum, preNum] = unit.controlPinNumbers ?? [];
          const dNum = unit.inputPinNumbers[0];
          const res = stepDFlipFlop(
            prev,
            readPinNum(comp, dNum),
            readPinNum(comp, clkNum),
            trigger,
            readPinNum(comp, preNum),
            readPinNum(comp, clrNum),
          );
          flipFlops[key] = res.state;
          if (res.changed) changed = true;
          if (res.invalid) {
            diagnostics.push({
              id: `7474-inv-${key}`,
              severity: "warning",
              code: "INVALID_ASYNC_PRE_CLR",
              message: `${comp.name} ${unit.label}: PRE' and CLR' both LOW (non-stable Q=Q'=1).`,
              componentId: comp.id,
            });
          }
        } else {
          const [clkNum, preNum, clrNum] = unit.controlPinNumbers ?? [];
          const [jNum, kNum] = unit.inputPinNumbers;
          const res = stepJKFlipFlop(
            prev,
            readPinNum(comp, jNum),
            readPinNum(comp, kNum),
            readPinNum(comp, clkNum),
            trigger,
            readPinNum(comp, preNum),
            readPinNum(comp, clrNum),
          );
          flipFlops[key] = res.state;
          if (res.changed) changed = true;
          if (res.invalid) {
            diagnostics.push({
              id: `7476-inv-${key}`,
              severity: "warning",
              code: "INVALID_ASYNC_PRE_CLR",
              message: `${comp.name} ${unit.label}: PRE' and CLR' both LOW (non-stable Q=Q'=1).`,
              componentId: comp.id,
            });
          }
        }
      }
    } else if (comp.type === "reg-parallel") {
      const prev = registers[comp.id] ?? createInitialRegisterState(4);
      const data = prev.bits.map((_, idx) => readPin(comp, `D${idx}`));
      const res = stepParallelRegister(
        prev,
        data,
        readPin(comp, "LOAD"),
        readPin(comp, "CLR"),
        readPin(comp, "CLK"),
        getTriggerMode(comp, "rising"),
      );
      registers[comp.id] = res.state;
      if (res.changed) changed = true;
    } else if (comp.type === "reg-shift") {
      const prev = registers[comp.id] ?? createInitialRegisterState(4);
      const dir = comp.properties.direction === "left" ? "left" : "right";
      const res = stepSipoShiftRegister(
        prev,
        readPin(comp, "SIN"),
        readPin(comp, "CLR"),
        readPin(comp, "CLK"),
        dir,
        getTriggerMode(comp, "rising"),
      );
      registers[comp.id] = res.state;
      if (res.changed) changed = true;
    } else if (comp.type === "reg-binary-counter") {
      const prev = counters[comp.id] ?? createInitialCounterState(4);
      const dir = comp.properties.direction === "down" ? "down" : "up";
      const res = stepBinaryCounter(
        prev,
        readPin(comp, "EN"),
        readPin(comp, "RST"),
        dir,
        readPin(comp, "CLK"),
        getTriggerMode(comp, "rising"),
      );
      counters[comp.id] = res.state;
      if (res.changed) changed = true;
    }
  }

  return { flipFlops, registers, counters, diagnostics, changed };
}

function recordNetTransitions(
  runtime: SequentialRuntimeState,
  nets: CircuitSnapshot["nets"],
  nextNetValues: Readonly<Record<string, LogicValue>>,
): SignalTransitionRecord[] {
  const history = [...runtime.signalHistory];
  for (const net of nets) {
    const prevVal = runtime.prevNetValues[net.id];
    const nextVal = nextNetValues[net.id];
    if (nextVal !== undefined && prevVal !== undefined && prevVal !== nextVal) {
      history.push({
        timeUs: runtime.timeUs,
        netId: net.id,
        netName: net.name,
        previousValue: prevVal,
        nextValue: nextVal,
      });
    }
  }
  return history.length > MAX_SIGNAL_HISTORY
    ? history.slice(history.length - MAX_SIGNAL_HISTORY)
    : history;
}

/**
 * Evaluate the circuit at the current virtual simulation time (`runtime.timeUs`),
 * running combinational convergence and updating sequential states in bounded delta cycles.
 */
export function evaluateCircuitAtCurrentTime(
  snapshot: CircuitSnapshot,
  getDefinition: DefinitionLookup,
  externalInputs: ExternalInputMap,
  baseRuntime: SequentialRuntimeState,
): SequentialStepOutcome {
  let runtime = syncSequentialRuntime(baseRuntime, snapshot.components);
  const connectivity = rebuildNets(
    snapshot.components,
    snapshot.wires,
    snapshot.nets,
    snapshot.breadboard,
  );
  const { components, nets } = connectivity;

  let seqDiagnostics: ValidationIssue[] = [];
  let lastResult: SimulationResult | null = null;

  const simSnapshot: CircuitSnapshot = {
    ...connectivity,
    ...(snapshot.breadboard ? { breadboard: snapshot.breadboard } : {}),
  };

  for (let delta = 0; delta < MAX_DELTA_ITERATIONS; delta++) {
    const seqDrivers = buildSequentialDriverMap(components, runtime);
    const sim = simulateCombinationalCircuit(
      simSnapshot,
      getDefinition,
      externalInputs,
      { externalDriverOverrides: seqDrivers },
    );
    const seqUpdate = updateSequentialStatesFromPins(components, runtime, sim.pinValues);
    runtime = {
      ...runtime,
      flipFlops: seqUpdate.flipFlops,
      registers: seqUpdate.registers,
      counters: seqUpdate.counters,
    };
    seqDiagnostics = seqUpdate.diagnostics;
    lastResult = sim;
    if (!seqUpdate.changed) break;
  }

  // Final settled combinational readout with committed sequential outputs.
  const finalDrivers = buildSequentialDriverMap(components, runtime);
  const finalSim = simulateCombinationalCircuit(
    simSnapshot,
    getDefinition,
    externalInputs,
    { externalDriverOverrides: finalDrivers },
  );

  // Merge runtime source values into inputValues for clock indicators.
  const inputValues: Record<string, LogicValue> = { ...finalSim.inputValues };
  for (const comp of components) {
    if (comp.type === "input-clock") {
      inputValues[comp.id] = runtime.clocks[comp.id]?.currentLevel ?? 0;
    } else if (comp.type === "input-manual-clock") {
      inputValues[comp.id] = runtime.manualPulseLevels[comp.id] ?? 0;
    } else if (comp.type === "input-toggle" || comp.type === "input-push") {
      inputValues[comp.id] = readInputSourceValue(comp, externalInputs);
    }
  }

  const signalHistory = recordNetTransitions(runtime, nets, finalSim.netValues);
  runtime = {
    ...runtime,
    signalHistory,
    prevNetValues: { ...finalSim.netValues },
  };

  const mergedDiagnostics = [...finalSim.diagnostics, ...seqDiagnostics];
  const hasError = mergedDiagnostics.some((d) => d.severity === "error");

  return {
    runtime,
    processedEvent: null,
    result: {
      ...(lastResult ?? finalSim),
      ...finalSim,
      inputValues,
      diagnostics: mergedDiagnostics,
      status: hasError ? "error" : "stable",
    },
  };
}

/**
 * Pop and process the next scheduled discrete event (advancing virtual simulation time).
 * Re-schedules subsequent clock edges deterministically.
 */
export function advanceOneEvent(
  snapshot: CircuitSnapshot,
  getDefinition: DefinitionLookup,
  externalInputs: ExternalInputMap,
  baseRuntime: SequentialRuntimeState,
): SequentialStepOutcome {
  let runtime = syncSequentialRuntime(baseRuntime, snapshot.components);
  const { event, rest } = popNextEvent(runtime.pendingEvents);

  if (!event) {
    return evaluateCircuitAtCurrentTime(snapshot, getDefinition, externalInputs, runtime);
  }

  runtime = {
    ...runtime,
    timeUs: event.timeUs,
    eventCount: runtime.eventCount + 1,
    pendingEvents: rest,
  };

  if (event.type === "clock-edge") {
    const clk = runtime.clocks[event.componentId];
    if (clk && clk.enabled) {
      const nextLevel: 0 | 1 = clk.currentLevel === 1 ? 0 : 1;
      const phaseDuration = nextLevel === 1 ? clk.halfHighUs : clk.halfLowUs;
      const nextEdgeTimeUs = event.timeUs + phaseDuration;
      runtime = {
        ...runtime,
        clocks: {
          ...runtime.clocks,
          [clk.componentId]: {
            ...clk,
            currentLevel: nextLevel,
            nextEdgeTimeUs,
          },
        },
        pendingEvents: enqueueEvent(runtime.pendingEvents, {
          id: `evt-${runtime.seqCounter}`,
          seq: runtime.seqCounter,
          timeUs: nextEdgeTimeUs,
          type: "clock-edge",
          componentId: clk.componentId,
          nextValue: nextLevel === 1 ? 0 : 1,
          description: event.description,
        }),
        seqCounter: runtime.seqCounter + 1,
      };
    }
  } else if (event.type === "manual-pulse") {
    const nextLvl: 0 | 1 = event.nextValue === 1 ? 1 : 0;
    runtime = {
      ...runtime,
      manualPulseLevels: {
        ...runtime.manualPulseLevels,
        [event.componentId]: nextLvl,
      },
    };
  }

  const outcome = evaluateCircuitAtCurrentTime(snapshot, getDefinition, externalInputs, runtime);
  return { ...outcome, processedEvent: event };
}

/**
 * Schedule a deterministic manual clock pulse (0 -> 1 -> 0) into virtual simulation time.
 */
export function scheduleManualClockPulse(
  runtime: SequentialRuntimeState,
  componentId: string,
  pulseWidthUs: SimulationTimeUs = DEFAULT_MANUAL_PULSE_US,
): SequentialRuntimeState {
  const startUs = runtime.timeUs;
  const endUs = startUs + Math.max(1, Math.round(pulseWidthUs));
  let seq = runtime.seqCounter;
  let queue = runtime.pendingEvents;

  queue = enqueueEvent(queue, {
    id: `evt-${seq}`,
    seq,
    timeUs: startUs,
    type: "manual-pulse",
    componentId,
    nextValue: 1,
    description: "Manual pulse rising edge",
  });
  seq += 1;

  queue = enqueueEvent(queue, {
    id: `evt-${seq}`,
    seq,
    timeUs: endUs,
    type: "manual-pulse",
    componentId,
    nextValue: 0,
    description: "Manual pulse falling edge",
  });
  seq += 1;

  return { ...runtime, pendingEvents: queue, seqCounter: seq };
}

/** Toggle a clock generator's enabled state at runtime without mutating saved project data. */
export function setClockRuntimeEnabled(
  runtime: SequentialRuntimeState,
  componentId: string,
  enabled: boolean,
): SequentialRuntimeState {
  const clk = runtime.clocks[componentId];
  if (!clk) return runtime;
  let pending = runtime.pendingEvents.filter(
    (e) => !(e.componentId === componentId && e.type === "clock-edge"),
  );
  let seq = runtime.seqCounter;
  let nextEdgeTimeUs: SimulationTimeUs | null = null;

  if (enabled) {
    const phase = clk.currentLevel === 1 ? clk.halfHighUs : clk.halfLowUs;
    nextEdgeTimeUs = runtime.timeUs + phase;
    pending = enqueueEvent(pending, {
      id: `evt-${seq}`,
      seq,
      timeUs: nextEdgeTimeUs,
      type: "clock-edge",
      componentId,
      nextValue: clk.currentLevel === 1 ? 0 : 1,
      description: `${componentId} edge`,
    });
    seq += 1;
  }

  return {
    ...runtime,
    seqCounter: seq,
    pendingEvents: pending,
    clocks: {
      ...runtime.clocks,
      [componentId]: { ...clk, enabled, nextEdgeTimeUs },
    },
  };
}
