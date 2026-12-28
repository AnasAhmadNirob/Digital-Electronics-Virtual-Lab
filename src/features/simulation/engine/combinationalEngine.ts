import type { CircuitComponent, LogicValue, ValidationIssue } from "../../../types";
import { analyzeIcInstance, getIcDefinition } from "../../ics";
import { pinKey, rebuildNets } from "../../workspace/netModel";
import {
  evaluateDevice,
  isCombinationalSupported,
  isComponentDriverPin,
  readInputSourceValue,
} from "../devices/deviceModels";
import { resolveAllNets } from "./netResolver";
import {
  DEFAULT_SIMULATION_CONFIG,
  type CircuitSnapshot,
  type DefinitionLookup,
  type EvaluationState,
  type ExternalInputMap,
  type LedEvaluation,
  type SimulationConfig,
  type SimulationResult,
} from "./types";

function isLedType(type: string): boolean {
  return (
    type === "output-led" ||
    type === "output-led-red" ||
    type === "output-led-green" ||
    type === "output-led-blue"
  );
}

function isSourceType(type: string): boolean {
  return (
    type === "power-vcc" ||
    type === "power-gnd" ||
    type === "input-high" ||
    type === "input-low" ||
    type === "input-toggle" ||
    type === "input-push"
  );
}

/** Build a clean empty driver map for a fresh simulation reset. */
export function createInitialEvaluationState(): EvaluationState {
  return { cycle: 0, driverValues: {} };
}

function seedExternalDrivers(
  components: readonly CircuitComponent[],
  externalInputs: ExternalInputMap,
  prevDrivers: Readonly<Record<string, LogicValue>>,
  driverOverrides?: Readonly<Record<string, LogicValue>>,
): Record<string, LogicValue> {
  const nextDrivers: Record<string, LogicValue> = {};

  for (const comp of components) {
    for (const pin of comp.pins) {
      if (!isComponentDriverPin(comp, pin)) continue;
      const key = pinKey({ componentId: comp.id, pinId: pin.id });
      if (driverOverrides && key in driverOverrides) {
        nextDrivers[key] = driverOverrides[key];
      } else if (isSourceType(comp.type)) {
        nextDrivers[key] = readInputSourceValue(comp, externalInputs);
      } else {
        // Combinational outputs start at previous driver value (or "X" on initial run).
        nextDrivers[key] = prevDrivers[key] ?? "X";
      }
    }
  }

  return nextDrivers;
}

function collectOutputsAndDiagnostics(
  components: readonly CircuitComponent[],
  nets: CircuitSnapshot["nets"],
  getDefinition: DefinitionLookup,
  pinValues: Readonly<Record<string, LogicValue>>,
  componentOutputs: Readonly<Record<string, Record<string, LogicValue>>>,
  externalInputs: ExternalInputMap,
  baseDiagnostics: ValidationIssue[],
): {
  ledStates: Record<string, LedEvaluation>;
  probeValues: Record<string, LogicValue>;
  inputValues: Record<string, LogicValue>;
  diagnostics: ValidationIssue[];
} {
  const ledStates: Record<string, LedEvaluation> = {};
  const probeValues: Record<string, LogicValue> = {};
  const inputValues: Record<string, LogicValue> = {};
  const diagnostics: ValidationIssue[] = [...baseDiagnostics];

  const netById = new Map(nets.map((n) => [n.id, n]));

  for (const comp of components) {
    const def = getDefinition(comp.type);
    if (!def) continue;

    if (isSourceType(comp.type)) {
      inputValues[comp.id] = readInputSourceValue(comp, externalInputs);
      continue;
    }

    if (isLedType(comp.type)) {
      const anodePin = comp.pins.find((p) => p.name === "A");
      const cathodePin = comp.pins.find((p) => p.name === "K");
      const anodeValue: LogicValue = anodePin
        ? (pinValues[pinKey({ componentId: comp.id, pinId: anodePin.id })] ?? "Z")
        : "Z";
      const cathodeConnected = cathodePin !== undefined && cathodePin.netId !== null;
      const cathodeValue: LogicValue | null =
        cathodePin && cathodeConnected
          ? (pinValues[pinKey({ componentId: comp.id, pinId: cathodePin.id })] ?? "Z")
          : null;

      if (!anodePin || anodePin.netId === null) {
        diagnostics.push({
          id: `float-led-a-${comp.id}`,
          severity: "warning",
          code: "FLOATING_INPUT",
          message: `${comp.name} anode (A) is unconnected.`,
          componentId: comp.id,
          pinId: anodePin?.id,
        });
      }

      let returnPathValid = false;
      if (!cathodeConnected) {
        diagnostics.push({
          id: `led-k-open-${comp.id}`,
          severity: "warning",
          code: "LED_OPEN_CATHODE",
          message: `${comp.name} cathode (K) is unconnected; connect K to GND for a valid return path.`,
          componentId: comp.id,
          pinId: cathodePin?.id,
        });
      } else if (cathodeValue === 0) {
        returnPathValid = true;
      } else if (cathodeValue === 1) {
        diagnostics.push({
          id: `led-rev-${comp.id}`,
          severity: "warning",
          code: "LED_NO_FORWARD_BIAS",
          message: `${comp.name} cathode (K) is HIGH (1); LED cannot illuminate without a LOW return path.`,
          componentId: comp.id,
          pinId: cathodePin?.id,
        });
      } else {
        diagnostics.push({
          id: `led-k-unk-${comp.id}`,
          severity: "warning",
          code: "LED_INVALID_RETURN",
          message: `${comp.name} cathode (K) is ${cathodeValue}; expected GND (0).`,
          componentId: comp.id,
          pinId: cathodePin?.id,
        });
      }

      let status: LedEvaluation["status"] = "off";
      if (!returnPathValid) {
        status = anodeValue === "Z" ? "high-z" : anodeValue === "X" ? "unknown" : "off";
      } else if (anodeValue === 1) {
        status = "on";
      } else if (anodeValue === 0) {
        status = "off";
      } else if (anodeValue === "Z") {
        status = "high-z";
      } else {
        status = "unknown";
      }

      ledStates[comp.id] = { status, anodeValue, cathodeValue, returnPathValid };
      continue;
    }

    if (comp.type === "output-probe") {
      const inPin = comp.pins.find((p) => p.name === "IN");
      const val: LogicValue = inPin
        ? (pinValues[pinKey({ componentId: comp.id, pinId: inPin.id })] ?? "Z")
        : "Z";
      probeValues[comp.id] = val;

      if (!inPin || inPin.netId === null) {
        diagnostics.push({
          id: `float-prb-${comp.id}`,
          severity: "warning",
          code: "FLOATING_INPUT",
          message: `${comp.name} sense pin (IN) is unconnected (reading Z).`,
          componentId: comp.id,
          pinId: inPin?.id,
        });
      }
      continue;
    }

    if (!isCombinationalSupported(comp.type) && !getIcDefinition(comp.type)) {
      continue;
    }

    // Check floating input pins on standalone gates and active units of TTL ICs.
    if (comp.type.startsWith("gate-")) {
      for (const pin of comp.pins) {
        if (pin.direction !== "input") continue;
        const val = pinValues[pinKey({ componentId: comp.id, pinId: pin.id })];
        if (pin.netId === null) {
          diagnostics.push({
            id: `float-${comp.id}-${pin.id}`,
            severity: "warning",
            code: "FLOATING_INPUT",
            message: `${comp.name}.${pin.name} is unconnected (floating at Z, treated as X).`,
            componentId: comp.id,
            pinId: pin.id,
          });
        } else if (val === "Z") {
          const net = netById.get(pin.netId);
          diagnostics.push({
            id: `float-z-${comp.id}-${pin.id}`,
            severity: "warning",
            code: "FLOATING_INPUT",
            message: `${comp.name}.${pin.name} reads high-impedance (Z) on net ${net?.name ?? pin.netId}.`,
            componentId: comp.id,
            pinId: pin.id,
          });
        }
      }
    } else if (getIcDefinition(comp.type)) {
      // Reuse centralized IC package intelligence so engine & inspector agree identically.
      // Power & sequential notices are already emitted during evaluateDevice, so deduplicate by code+pin.
      const existingIds = new Set(diagnostics.map((d) => d.id));
      const analysis = analyzeIcInstance(comp, pinValues);
      if (analysis) {
        for (const issue of analysis.validationIssues) {
          if (!existingIds.has(issue.id)) {
            diagnostics.push(issue);
            existingIds.add(issue.id);
          }
        }
      }
    }

    // Ensure non-source components preserve any computed output map.
    void componentOutputs;
  }

  return { ledStates, probeValues, inputValues, diagnostics };
}

function runCycle(
  components: readonly CircuitComponent[],
  nets: CircuitSnapshot["nets"],
  getDefinition: DefinitionLookup,
  externalInputs: ExternalInputMap,
  currentDrivers: Record<string, LogicValue>,
  emitDiagnostics: boolean,
  driverOverrides?: Readonly<Record<string, LogicValue>>,
): {
  nextDrivers: Record<string, LogicValue>;
  netValues: Record<string, LogicValue>;
  pinValues: Record<string, LogicValue>;
  conflictedNetIds: string[];
  componentOutputs: Record<string, Record<string, LogicValue>>;
  diagnostics: ValidationIssue[];
  changed: boolean;
} {
  const netRes = resolveAllNets(components, nets, currentDrivers, emitDiagnostics);
  const nextDrivers: Record<string, LogicValue> = { ...currentDrivers };
  const componentOutputs: Record<string, Record<string, LogicValue>> = {};
  const diagnostics: ValidationIssue[] = [...netRes.diagnostics];
  let changed = false;

  for (const comp of components) {
    const def = getDefinition(comp.type);
    if (!def) continue;

    const evalOut = evaluateDevice({
      component: comp,
      definition: def,
      externalInputs,
      getPinValue: (pinName) => {
        const pin = comp.pins.find((p) => p.name === pinName);
        if (!pin) return "X";
        return netRes.pinValues[pinKey({ componentId: comp.id, pinId: pin.id })] ?? "Z";
      },
      getPinValueByNumber: (pinNumber) => {
        const pin = comp.pins.find((p) => p.number === pinNumber);
        if (!pin) return "X";
        return netRes.pinValues[pinKey({ componentId: comp.id, pinId: pin.id })] ?? "Z";
      },
      isPinConnected: (pinName) => {
        const pin = comp.pins.find((p) => p.name === pinName);
        return pin !== undefined && pin.netId !== null;
      },
    });

    if (emitDiagnostics) {
      diagnostics.push(...evalOut.diagnostics);
    }

    if (Object.keys(evalOut.drivers).length > 0) {
      componentOutputs[comp.id] = evalOut.drivers;
    }

    for (const [pinName, value] of Object.entries(evalOut.drivers)) {
      const pin = comp.pins.find((p) => p.name === pinName);
      if (!pin || !isComponentDriverPin(comp, pin)) continue;
      const key = pinKey({ componentId: comp.id, pinId: pin.id });
      if (driverOverrides && key in driverOverrides) continue;
      if (nextDrivers[key] !== value) {
        nextDrivers[key] = value;
        changed = true;
      }
    }
  }

  return {
    nextDrivers,
    netValues: netRes.netValues,
    pinValues: netRes.pinValues,
    conflictedNetIds: netRes.conflictedNetIds,
    componentOutputs,
    diagnostics,
    changed,
  };
}

/**
 * Execute exactly ONE deterministic evaluation cycle from `prevState`.
 * Used by the toolbar's Step control so users can watch multi-stage propagation cycle by cycle.
 */
export function stepCombinationalCircuit(
  snapshot: CircuitSnapshot,
  getDefinition: DefinitionLookup,
  externalInputs: ExternalInputMap = {},
  prevState: EvaluationState = createInitialEvaluationState(),
): SimulationResult {
  // Always derive fresh net connectivity from wires & breadboard so callers never pass stale nets.
  const connectivity = rebuildNets(
    snapshot.components,
    snapshot.wires,
    snapshot.nets,
    snapshot.breadboard,
  );
  const { components, nets } = connectivity;

  const seededDrivers = seedExternalDrivers(components, externalInputs, prevState.driverValues);
  const cycleOut = runCycle(components, nets, getDefinition, externalInputs, seededDrivers, true);

  // Re-resolve nets after the single gate pass so pins/outputs reflect the newly computed drivers.
  const settledRes = resolveAllNets(components, nets, cycleOut.nextDrivers, false);
  const enriched = collectOutputsAndDiagnostics(
    components,
    nets,
    getDefinition,
    settledRes.pinValues,
    cycleOut.componentOutputs,
    externalInputs,
    cycleOut.diagnostics,
  );

  const hasError = enriched.diagnostics.some((d) => d.severity === "error");
  const converged = !cycleOut.changed;

  return {
    status: hasError ? "error" : converged ? "stable" : "unstable",
    cycle: prevState.cycle + 1,
    iterations: 1,
    converged,
    loopDetected: false,
    netValues: settledRes.netValues,
    pinValues: settledRes.pinValues,
    componentOutputs: cycleOut.componentOutputs,
    conflictedNetIds: settledRes.conflictedNetIds,
    ledStates: enriched.ledStates,
    probeValues: enriched.probeValues,
    inputValues: enriched.inputValues,
    diagnostics: enriched.diagnostics,
    internalState: {
      cycle: prevState.cycle + 1,
      driverValues: cycleOut.nextDrivers,
    },
  };
}

/**
 * Detect structural combinational feedback cycles (output -> net -> input -> ... -> output)
 * using DFS over combinational components so loops are reported even when "X" is a fixed point.
 */
function hasCombinationalCycle(
  components: readonly CircuitComponent[],
  nets: CircuitSnapshot["nets"],
): boolean {
  const driversByNet = new Map<string, string[]>();
  const inputsByNet = new Map<string, string[]>();

  for (const comp of components) {
    // Only traverse pure combinational gates and combinational TTL ICs;
    // feedback through flip-flops (e.g., 7474 Q' -> D) is valid sequential logic.
    const icDef = getIcDefinition(comp.type);
    const isComb =
      comp.type.startsWith("gate-") || (icDef !== undefined && icDef.classification === "combinational");
    if (!isComb) continue;
    for (const pin of comp.pins) {
      if (!pin.netId) continue;
      if (isComponentDriverPin(comp, pin)) {
        const list = driversByNet.get(pin.netId) ?? [];
        if (!list.includes(comp.id)) list.push(comp.id);
        driversByNet.set(pin.netId, list);
      } else if (pin.direction === "input") {
        const list = inputsByNet.get(pin.netId) ?? [];
        if (!list.includes(comp.id)) list.push(comp.id);
        inputsByNet.set(pin.netId, list);
      }
    }
  }

  const adj = new Map<string, Set<string>>();
  for (const [netId, sources] of driversByNet.entries()) {
    const targets = inputsByNet.get(netId);
    if (!targets) continue;
    for (const srcId of sources) {
      let neighbors = adj.get(srcId);
      if (!neighbors) {
        neighbors = new Set<string>();
        adj.set(srcId, neighbors);
      }
      for (const dstId of targets) {
        neighbors.add(dstId);
      }
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();

  const dfs = (nodeId: string): boolean => {
    if (visiting.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;
    visiting.add(nodeId);
    const neighbors = adj.get(nodeId);
    if (neighbors) {
      for (const nextId of neighbors) {
        if (dfs(nextId)) return true;
      }
    }
    visiting.delete(nodeId);
    visited.add(nodeId);
    return false;
  };

  // Ensure nets parameter is checked (only cycle if nets exist).
  if (nets.length === 0) return false;
  for (const compId of adj.keys()) {
    if (dfs(compId)) return true;
  }
  return false;
}

/**
 * Evaluate a combinational circuit deterministically until convergence or iteration limit.
 * Independent of React, Zustand, SVG, and browser APIs.
 */
export function simulateCombinationalCircuit(
  snapshot: CircuitSnapshot,
  getDefinition: DefinitionLookup,
  externalInputs: ExternalInputMap = {},
  config: Partial<SimulationConfig> = {},
): SimulationResult {
  const maxIterations = Math.max(1, config.maxIterations ?? DEFAULT_SIMULATION_CONFIG.maxIterations);
  const overrides = config.externalDriverOverrides;
  const connectivity = rebuildNets(
    snapshot.components,
    snapshot.wires,
    snapshot.nets,
    snapshot.breadboard,
  );
  const { components, nets } = connectivity;

  let currentDrivers = seedExternalDrivers(components, externalInputs, {}, overrides);
  const seenStates = new Set<string>();
  let iterations = 0;
  let converged = false;
  let loopDetected = hasCombinationalCycle(components, nets);
  let lastCycle = runCycle(components, nets, getDefinition, externalInputs, currentDrivers, false, overrides);

  for (let i = 0; i < maxIterations; i++) {
    iterations += 1;
    const stateSignature = Object.keys(currentDrivers)
      .sort()
      .map((k) => `${k}=${currentDrivers[k]}`)
      .join("|");

    lastCycle = runCycle(components, nets, getDefinition, externalInputs, currentDrivers, false, overrides);
    currentDrivers = lastCycle.nextDrivers;

    if (!lastCycle.changed) {
      converged = true;
      break;
    }

    const nextSignature = Object.keys(currentDrivers)
      .sort()
      .map((k) => `${k}=${currentDrivers[k]}`)
      .join("|");

    if (seenStates.has(nextSignature)) {
      loopDetected = true;
      break;
    }
    seenStates.add(stateSignature);
  }

  // Final diagnostic pass on stabilized (or stopped) driver values.
  const finalPass = runCycle(components, nets, getDefinition, externalInputs, currentDrivers, true, overrides);
  const enriched = collectOutputsAndDiagnostics(
    components,
    nets,
    getDefinition,
    finalPass.pinValues,
    finalPass.componentOutputs,
    externalInputs,
    finalPass.diagnostics,
  );

  if (loopDetected || !converged) {
    enriched.diagnostics.unshift({
      id: "comb-loop",
      severity: "error",
      code: "COMBINATIONAL_LOOP",
      message: loopDetected
        ? "Combinational feedback loop detected; pure combinational circuits cannot contain output-to-input feedback paths."
        : `Simulation did not stabilize within ${maxIterations} iteration(s); possible combinational loop.`,
    });
  }

  const hasError = enriched.diagnostics.some((d) => d.severity === "error");

  return {
    status: loopDetected || !converged || hasError ? "error" : "stable",
    cycle: iterations,
    iterations,
    converged: converged && !loopDetected,
    loopDetected,
    netValues: finalPass.netValues,
    pinValues: finalPass.pinValues,
    componentOutputs: finalPass.componentOutputs,
    conflictedNetIds: finalPass.conflictedNetIds,
    ledStates: enriched.ledStates,
    probeValues: enriched.probeValues,
    inputValues: enriched.inputValues,
    diagnostics: enriched.diagnostics,
    internalState: {
      cycle: iterations,
      driverValues: currentDrivers,
    },
  };
}
