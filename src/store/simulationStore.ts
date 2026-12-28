import { create } from "zustand";
import { getComponentDefinition } from "../features/components/ComponentRegistry";
import {
  advanceOneEvent,
  createInitialEvaluationState,
  createInitialSequentialRuntime,
  evaluateCircuitAtCurrentTime,
  hasSequentialElements,
  scheduleManualClockPulse,
  setClockRuntimeEnabled,
  simulateCombinationalCircuit,
  stepCombinationalCircuit,
  type CircuitSnapshot,
  type EvaluationState,
  type ExternalInputMap,
  type SequentialRuntimeState,
  type SimulationResult,
} from "../features/simulation";
import type {
  LogicValue,
  LogLevel,
  SimulationLogEntry,
  SimulationStatus,
  ValidationIssue,
} from "../types";
import { createId } from "../utils/id";

function formatClock(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

const INITIAL_LOGS: SimulationLogEntry[] = [
  {
    id: "sys-init-1",
    timestamp: "--:--:--",
    level: "sys",
    source: "SHELL",
    message: "DEVL combinational + sequential simulator ready (Milestone 5: Discrete-Event Engine).",
  },
  {
    id: "sys-init-2",
    timestamp: "--:--:--",
    level: "info",
    source: "ENGINE",
    message: "Virtual simulation time uses integer microseconds (µs), independent of browser frame rate.",
  },
  {
    id: "sys-init-3",
    timestamp: "--:--:--",
    level: "info",
    source: "ENGINE",
    message: "Click Run to evaluate continuously, or Step to advance one cycle / discrete event.",
  },
];

export const SPEED_MULTIPLIERS = [0.5, 1, 2, 5, 10] as const;

interface SimulationStoreState {
  status: SimulationStatus;
  autoEvaluate: boolean;
  engineAvailable: boolean;
  cycle: number;
  timeMs: number | null;
  speedMultiplier: number;
  selectedSignalIds: string[];

  externalInputs: Record<string, LogicValue>;
  result: SimulationResult | null;
  internalState: EvaluationState;
  runtime: SequentialRuntimeState;

  validationIssues: ValidationIssue[];
  logs: SimulationLogEntry[];

  runSimulation: (snapshot: CircuitSnapshot) => SimulationResult;
  pauseSimulation: () => void;
  stepSimulation: (snapshot: CircuitSnapshot) => SimulationResult;
  advanceNextEvent: (snapshot: CircuitSnapshot) => SimulationResult;
  stopSimulation: () => void;
  resetSimulation: () => void;
  setSpeedMultiplier: (speed: number) => void;
  syncOnCircuitChange: (snapshot: CircuitSnapshot) => void;
  setInputValue: (componentId: string, value: LogicValue, snapshot?: CircuitSnapshot) => void;
  toggleSwitchValue: (componentId: string, snapshot: CircuitSnapshot) => void;
  pulseManualClock: (componentId: string, snapshot: CircuitSnapshot) => void;
  toggleClockEnabled: (componentId: string, snapshot: CircuitSnapshot) => void;
  clearStaleResults: () => void;

  appendLog: (level: LogLevel, source: string, message: string) => void;
  clearLogs: () => void;
}

function summarizeRun(res: SimulationResult, isSeq: boolean, timeUs: number): string {
  const errors = res.diagnostics.filter((d) => d.severity === "error").length;
  const warnings = res.diagnostics.filter((d) => d.severity === "warning").length;
  if (res.loopDetected) {
    return `Combinational loop detected after ${res.iterations} cycle(s) (${errors} error(s), ${warnings} warning(s)).`;
  }
  if (isSeq) {
    return `Evaluated sequential circuit at t=${timeUs} µs (${errors} error(s), ${warnings} warning(s)).`;
  }
  return `Evaluated in ${res.iterations} cycle(s) — ${res.converged ? "stable" : "unstable"} (${errors} error(s), ${warnings} warning(s)).`;
}

export const useSimulationStore = create<SimulationStoreState>((set, get) => ({
  status: "idle",
  autoEvaluate: false,
  engineAvailable: true,
  cycle: 0,
  timeMs: null,
  speedMultiplier: 1,
  selectedSignalIds: [],

  externalInputs: {},
  result: null,
  internalState: createInitialEvaluationState(),
  runtime: createInitialSequentialRuntime(),

  validationIssues: [],
  logs: INITIAL_LOGS,

  runSimulation: (snapshot) => {
    const { externalInputs, runtime } = get();
    const isSeq = hasSequentialElements(snapshot.components);

    if (isSeq) {
      const outcome = evaluateCircuitAtCurrentTime(
        snapshot,
        getComponentDefinition,
        externalInputs,
        runtime,
      );
      const hasErrors = outcome.result.status === "error";
      set((state) => ({
        status: hasErrors ? "error" : "running",
        autoEvaluate: true,
        cycle: outcome.runtime.eventCount,
        timeMs: outcome.runtime.timeUs / 1000,
        result: outcome.result,
        internalState: outcome.result.internalState,
        runtime: outcome.runtime,
        validationIssues: outcome.result.diagnostics,
        logs: [
          ...state.logs.slice(-99),
          {
            id: createId("log"),
            timestamp: formatClock(new Date()),
            level: hasErrors ? "error" : "info",
            source: "ENGINE",
            message: summarizeRun(outcome.result, true, outcome.runtime.timeUs),
          },
        ],
      }));
      return outcome.result;
    }

    const res = simulateCombinationalCircuit(snapshot, getComponentDefinition, externalInputs);
    const hasErrors = res.status === "error";
    set((state) => ({
      status: hasErrors ? "error" : "running",
      autoEvaluate: true,
      cycle: res.cycle,
      timeMs: 0,
      result: res,
      internalState: res.internalState,
      validationIssues: res.diagnostics,
      logs: [
        ...state.logs.slice(-99),
        {
          id: createId("log"),
          timestamp: formatClock(new Date()),
          level: hasErrors ? "error" : "info",
          source: "ENGINE",
          message: summarizeRun(res, false, 0),
        },
      ],
    }));
    return res;
  },

  pauseSimulation: () => {
    const { status } = get();
    if (status === "idle" || status === "paused" || status === "stopped") return;
    set((state) => ({
      status: "paused",
      autoEvaluate: false,
      logs: [
        ...state.logs.slice(-99),
        {
          id: createId("log"),
          timestamp: formatClock(new Date()),
          level: "info",
          source: "ENGINE",
          message: "Simulation paused — virtual clock and automatic updates halted.",
        },
      ],
    }));
  },

  stepSimulation: (snapshot) => {
    const { externalInputs, internalState, runtime } = get();
    const isSeq = hasSequentialElements(snapshot.components);

    if (isSeq) {
      const outcome =
        runtime.pendingEvents.length > 0
          ? advanceOneEvent(snapshot, getComponentDefinition, externalInputs, runtime)
          : evaluateCircuitAtCurrentTime(snapshot, getComponentDefinition, externalInputs, runtime);
      const nextStatus: SimulationStatus = outcome.result.status === "error" ? "error" : "paused";
      set((state) => ({
        status: nextStatus,
        autoEvaluate: false,
        cycle: outcome.runtime.eventCount,
        timeMs: outcome.runtime.timeUs / 1000,
        result: outcome.result,
        internalState: outcome.result.internalState,
        runtime: outcome.runtime,
        validationIssues: outcome.result.diagnostics,
        logs: [
          ...state.logs.slice(-99),
          {
            id: createId("log"),
            timestamp: formatClock(new Date()),
            level: outcome.result.status === "error" ? "error" : "info",
            source: "STEP",
            message: outcome.processedEvent
              ? `Event #${outcome.runtime.eventCount} (${outcome.processedEvent.type}) at t=${outcome.runtime.timeUs} µs.`
              : `Settled sequential state at t=${outcome.runtime.timeUs} µs.`,
          },
        ],
      }));
      return outcome.result;
    }

    const res = stepCombinationalCircuit(
      snapshot,
      getComponentDefinition,
      externalInputs,
      internalState,
    );
    const nextStatus: SimulationStatus = res.status === "error" ? "error" : "paused";
    set((state) => ({
      status: nextStatus,
      autoEvaluate: false,
      cycle: res.cycle,
      timeMs: 0,
      result: res,
      internalState: res.internalState,
      validationIssues: res.diagnostics,
      logs: [
        ...state.logs.slice(-99),
        {
          id: createId("log"),
          timestamp: formatClock(new Date()),
          level: res.status === "error" ? "error" : "info",
          source: "STEP",
          message: `Cycle ${res.cycle}: ${res.converged ? "settled" : "propagating"} (${Object.keys(res.netValues).length} net(s)).`,
        },
      ],
    }));
    return res;
  },

  advanceNextEvent: (snapshot) => {
    const { externalInputs, runtime } = get();
    const outcome = advanceOneEvent(snapshot, getComponentDefinition, externalInputs, runtime);
    set({
      status: outcome.result.status === "error" ? "error" : get().autoEvaluate ? "running" : "paused",
      cycle: outcome.runtime.eventCount,
      timeMs: outcome.runtime.timeUs / 1000,
      result: outcome.result,
      internalState: outcome.result.internalState,
      runtime: outcome.runtime,
      validationIssues: outcome.result.diagnostics,
    });
    return outcome.result;
  },

  stopSimulation: () => {
    set((state) => ({
      status: "stopped",
      autoEvaluate: false,
      logs: [
        ...state.logs.slice(-99),
        {
          id: createId("log"),
          timestamp: formatClock(new Date()),
          level: "info",
          source: "ENGINE",
          message: "Simulation stopped. Last evaluated states remain visible until Reset.",
        },
      ],
    }));
  },

  resetSimulation: () => {
    set((state) => ({
      status: "idle",
      autoEvaluate: false,
      cycle: 0,
      timeMs: null,
      externalInputs: {},
      result: null,
      internalState: createInitialEvaluationState(),
      runtime: createInitialSequentialRuntime(),
      validationIssues: [],
      logs: [
        ...state.logs.slice(-99),
        {
          id: createId("log"),
          timestamp: formatClock(new Date()),
          level: "sys",
          source: "ENGINE",
          message: "Simulation reset. Cleared virtual time (0 µs), sequential states, and input overrides.",
        },
      ],
    }));
  },

  setSpeedMultiplier: (speed) => {
    if (!Number.isFinite(speed) || speed <= 0) return;
    set({ speedMultiplier: speed });
  },

  syncOnCircuitChange: (snapshot) => {
    const { autoEvaluate, externalInputs, runtime } = get();
    if (!autoEvaluate) return;

    if (hasSequentialElements(snapshot.components)) {
      const outcome = evaluateCircuitAtCurrentTime(
        snapshot,
        getComponentDefinition,
        externalInputs,
        runtime,
      );
      set({
        status: outcome.result.status === "error" ? "error" : "running",
        cycle: outcome.runtime.eventCount,
        timeMs: outcome.runtime.timeUs / 1000,
        result: outcome.result,
        internalState: outcome.result.internalState,
        runtime: outcome.runtime,
        validationIssues: outcome.result.diagnostics,
      });
      return;
    }

    const res = simulateCombinationalCircuit(snapshot, getComponentDefinition, externalInputs);
    set({
      status: res.status === "error" ? "error" : "running",
      cycle: res.cycle,
      result: res,
      internalState: res.internalState,
      validationIssues: res.diagnostics,
    });
  },

  setInputValue: (componentId, value, snapshot) => {
    const nextInputs: ExternalInputMap = {
      ...get().externalInputs,
      [componentId]: value,
    };
    const { autoEvaluate, runtime } = get();
    if (autoEvaluate && snapshot) {
      if (hasSequentialElements(snapshot.components)) {
        const outcome = evaluateCircuitAtCurrentTime(
          snapshot,
          getComponentDefinition,
          nextInputs,
          runtime,
        );
        set({
          externalInputs: { ...nextInputs },
          status: outcome.result.status === "error" ? "error" : "running",
          cycle: outcome.runtime.eventCount,
          timeMs: outcome.runtime.timeUs / 1000,
          result: outcome.result,
          internalState: outcome.result.internalState,
          runtime: outcome.runtime,
          validationIssues: outcome.result.diagnostics,
        });
      } else {
        const res = simulateCombinationalCircuit(snapshot, getComponentDefinition, nextInputs);
        set({
          externalInputs: { ...nextInputs },
          status: res.status === "error" ? "error" : "running",
          cycle: res.cycle,
          result: res,
          internalState: res.internalState,
          validationIssues: res.diagnostics,
        });
      }
    } else {
      set({ externalInputs: { ...nextInputs } });
    }
  },

  toggleSwitchValue: (componentId, snapshot) => {
    const comp = snapshot.components.find((c) => c.id === componentId);
    if (!comp) return;
    const currentOverride = get().externalInputs[componentId];
    const currentVal: LogicValue =
      currentOverride !== undefined
        ? currentOverride
        : comp.properties.state === 1 || comp.properties.state === true
          ? 1
          : 0;
    const nextVal: LogicValue = currentVal === 1 ? 0 : 1;
    get().setInputValue(componentId, nextVal, snapshot);
    get().appendLog("info", "INPUT", `Set ${comp.name} runtime state to ${nextVal}.`);
  },

  pulseManualClock: (componentId, snapshot) => {
    const comp = snapshot.components.find((c) => c.id === componentId);
    const pulseWidthMs =
      typeof comp?.properties.pulseWidthMs === "number" ? comp.properties.pulseWidthMs : 0.5;
    const pulseWidthUs = Math.max(1, Math.round(pulseWidthMs * 1000));

    let nextRuntime = scheduleManualClockPulse(get().runtime, componentId, pulseWidthUs);
    // Process rising edge immediately in virtual time; leave falling edge queued for Step or auto-run.
    const risingOutcome = advanceOneEvent(
      snapshot,
      getComponentDefinition,
      get().externalInputs,
      nextRuntime,
    );
    nextRuntime = risingOutcome.runtime;

    if (get().autoEvaluate) {
      // Complete falling edge deterministically at t + pulseWidthUs when continuously running.
      const fallingOutcome = advanceOneEvent(
        snapshot,
        getComponentDefinition,
        get().externalInputs,
        nextRuntime,
      );
      set({
        status: fallingOutcome.result.status === "error" ? "error" : "running",
        cycle: fallingOutcome.runtime.eventCount,
        timeMs: fallingOutcome.runtime.timeUs / 1000,
        result: fallingOutcome.result,
        internalState: fallingOutcome.result.internalState,
        runtime: fallingOutcome.runtime,
        validationIssues: fallingOutcome.result.diagnostics,
      });
      get().appendLog(
        "info",
        "CLOCK",
        `Manual pulse on ${comp?.name ?? componentId} completed at t=${fallingOutcome.runtime.timeUs} µs.`,
      );
      return;
    }

    set({
      status: risingOutcome.result.status === "error" ? "error" : "paused",
      cycle: nextRuntime.eventCount,
      timeMs: nextRuntime.timeUs / 1000,
      result: risingOutcome.result,
      internalState: risingOutcome.result.internalState,
      runtime: nextRuntime,
      validationIssues: risingOutcome.result.diagnostics,
    });
    get().appendLog(
      "info",
      "CLOCK",
      `Manual pulse rising edge on ${comp?.name ?? componentId} at t=${nextRuntime.timeUs} µs (falling edge queued).`,
    );
  },

  toggleClockEnabled: (componentId, snapshot) => {
    const existing = get().runtime.clocks[componentId];
    if (!existing) {
      const outcome = evaluateCircuitAtCurrentTime(
        snapshot,
        getComponentDefinition,
        get().externalInputs,
        get().runtime,
      );
      const toggled = setClockRuntimeEnabled(outcome.runtime, componentId, false);
      set({ runtime: toggled });
      return;
    }
    const nextEnabled = !existing.enabled;
    const updated = setClockRuntimeEnabled(get().runtime, componentId, nextEnabled);
    set({ runtime: updated });
    get().appendLog(
      "info",
      "CLOCK",
      `Clock ${componentId} ${nextEnabled ? "enabled" : "disabled"} at t=${updated.timeUs} µs.`,
    );
  },

  clearStaleResults: () => {
    set({
      status: "idle",
      autoEvaluate: false,
      cycle: 0,
      timeMs: null,
      externalInputs: {},
      result: null,
      internalState: createInitialEvaluationState(),
      runtime: createInitialSequentialRuntime(),
      validationIssues: [],
    });
  },

  appendLog: (level, source, message) => {
    const entry: SimulationLogEntry = {
      id: createId("log"),
      timestamp: formatClock(new Date()),
      level,
      source,
      message,
    };
    set((state) => ({
      logs: [...state.logs.slice(-99), entry],
    }));
  },

  clearLogs: () => {
    set({
      logs: [
        {
          id: createId("log"),
          timestamp: formatClock(new Date()),
          level: "sys",
          source: "SHELL",
          message: "Console cleared.",
        },
      ],
    });
  },
}));
