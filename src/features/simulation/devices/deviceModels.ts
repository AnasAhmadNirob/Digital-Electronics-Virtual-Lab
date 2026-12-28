import type {
  CircuitComponent,
  ComponentDefinition,
  LogicValue,
  Pin,
  ValidationIssue,
} from "../../../types";
import { evaluateIcPowerStatus, getIcDefinition } from "../../ics";
import type { IcInternalUnit, IcUnitFunction } from "../../ics";
import {
  logicAnd,
  logicBuffer,
  logicNand,
  logicNor,
  logicNot,
  logicOr,
  logicXor,
  logicXnor,
} from "../logic/fourStateLogic";
import type { ExternalInputMap } from "../engine/types";

export interface DeviceEvaluationContext {
  component: CircuitComponent;
  definition: ComponentDefinition;
  externalInputs: ExternalInputMap;
  getPinValue: (pinName: string) => LogicValue;
  getPinValueByNumber?: (pinNumber: number) => LogicValue;
  isPinConnected: (pinName: string) => boolean;
}

export interface DeviceEvaluationOutput {
  /** Driven pin values keyed by Pin.name (e.g., "Y", "OUT", "1Y", "VCC"). */
  drivers: Record<string, LogicValue>;
  diagnostics: ValidationIssue[];
}

type BinaryGateFn = (a: LogicValue, b: LogicValue) => LogicValue;
type UnaryGateFn = (a: LogicValue) => LogicValue;

function makeIssue(
  id: string,
  severity: "warning" | "error",
  code: string,
  message: string,
  componentId?: string,
  pinId?: string,
): ValidationIssue {
  return {
    id,
    severity,
    code,
    message,
    ...(componentId ? { componentId } : {}),
    ...(pinId ? { pinId } : {}),
  };
}

/** Return true if this component pin is an active electrical driver/source. */
export function isComponentDriverPin(component: CircuitComponent, pin: Pin): boolean {
  // Power rails drive only from explicit supply source components, NOT IC VCC/GND consumer pins.
  if (component.type === "power-vcc" || component.type === "power-gnd") {
    return true;
  }
  if (
    component.type === "input-high" ||
    component.type === "input-low" ||
    component.type === "input-toggle" ||
    component.type === "input-push"
  ) {
    return pin.direction === "output";
  }
  if (component.type.startsWith("gate-")) {
    return pin.direction === "output";
  }
  const icDef = getIcDefinition(component.type);
  if (icDef) {
    return pin.direction === "output";
  }
  if (
    component.type === "input-clock" ||
    component.type === "input-manual-clock" ||
    component.type === "ff-sr" ||
    component.type === "ff-d" ||
    component.type === "ff-jk" ||
    component.type === "ff-t" ||
    component.type === "reg-binary-counter" ||
    component.type === "reg-parallel" ||
    component.type === "reg-shift"
  ) {
    return pin.direction === "output";
  }
  return false;
}

/** Return true if this component type has real combinational simulation support. */
export function isCombinationalSupported(type: string): boolean {
  const icDef = getIcDefinition(type);
  if (icDef) return true;

  return (
    type === "power-vcc" ||
    type === "power-gnd" ||
    type === "input-high" ||
    type === "input-low" ||
    type === "input-toggle" ||
    type === "input-push" ||
    type === "input-clock" ||
    type === "input-manual-clock" ||
    type === "gate-and" ||
    type === "gate-or" ||
    type === "gate-not" ||
    type === "gate-nand" ||
    type === "gate-nor" ||
    type === "gate-xor" ||
    type === "gate-xnor" ||
    type === "gate-buffer" ||
    type === "ff-sr" ||
    type === "ff-d" ||
    type === "ff-jk" ||
    type === "ff-t" ||
    type === "reg-binary-counter" ||
    type === "reg-parallel" ||
    type === "reg-shift" ||
    type === "output-led" ||
    type === "output-led-red" ||
    type === "output-led-green" ||
    type === "output-led-blue" ||
    type === "output-probe"
  );
}

/** Resolve the current driven value for a switch or constant source without mutating saved state. */
export function readInputSourceValue(
  component: CircuitComponent,
  externalInputs: ExternalInputMap,
): LogicValue {
  if (component.type === "power-vcc" || component.type === "input-high") return 1;
  if (component.type === "power-gnd" || component.type === "input-low") return 0;

  if (component.type === "input-toggle") {
    const override = externalInputs[component.id];
    if (override !== undefined) return override;
    const saved = component.properties.state;
    return saved === 1 || saved === true ? 1 : 0;
  }

  if (component.type === "input-push") {
    const activeHigh = component.properties.activeHigh !== false;
    const pressed = externalInputs[component.id];
    if (pressed === "X" || pressed === "Z") return pressed;
    const isPressed = pressed === 1;
    if (activeHigh) return isPressed ? 1 : 0;
    return isPressed ? 0 : 1;
  }

  return "X";
}

function evalBinaryGate(ctx: DeviceEvaluationContext, fn: BinaryGateFn): DeviceEvaluationOutput {
  return {
    drivers: { Y: fn(ctx.getPinValue("A"), ctx.getPinValue("B")) },
    diagnostics: [],
  };
}

function evalUnaryGate(ctx: DeviceEvaluationContext, fn: UnaryGateFn): DeviceEvaluationOutput {
  return {
    drivers: { Y: fn(ctx.getPinValue("A")) },
    diagnostics: [],
  };
}

const BINARY_UNIT_FN: Partial<Record<IcUnitFunction, BinaryGateFn>> = {
  NAND: logicNand,
  NOR: logicNor,
  AND: logicAnd,
  OR: logicOr,
  XOR: logicXor,
};

function evalCombinationalUnit(
  unit: IcInternalUnit,
  readPinNum: (pinNumber: number) => LogicValue,
): LogicValue {
  if (unit.fn === "NOT") {
    const aNum = unit.inputPinNumbers[0];
    return aNum !== undefined ? logicNot(readPinNum(aNum)) : "X";
  }
  const binary = BINARY_UNIT_FN[unit.fn];
  if (binary && unit.inputPinNumbers.length >= 2) {
    return binary(readPinNum(unit.inputPinNumbers[0]), readPinNum(unit.inputPinNumbers[1]));
  }
  return "X";
}

/**
 * Evaluate a combinational TTL IC directly from its authoritative `IcDefinition`
 * (zero hardcoded pin numbers or duplicated unit maps).
 */
function evalTtlIcFromDefinition(ctx: DeviceEvaluationContext): DeviceEvaluationOutput {
  const icDef = getIcDefinition(ctx.component.type);
  if (!icDef) {
    return { drivers: {}, diagnostics: [] };
  }

  if (icDef.classification === "sequential") {
    // Sequential IC outputs are driven by sequentialEngine; validate VCC/GND here.
    const readByNum = (pinNumber: number): LogicValue => {
      if (ctx.getPinValueByNumber) return ctx.getPinValueByNumber(pinNumber);
      const pinDef = icDef.pins.find((p) => p.number === pinNumber);
      return pinDef ? ctx.getPinValue(pinDef.name) : "X";
    };
    const pinValues: Record<string, LogicValue> = {};
    for (const pin of ctx.component.pins) {
      pinValues[`${ctx.component.id}:${pin.id}`] = readByNum(pin.number);
    }
    const power = evaluateIcPowerStatus(ctx.component, icDef, pinValues);
    return { drivers: {}, diagnostics: power.issues };
  }

  const readByNumber = (pinNumber: number): LogicValue => {
    if (ctx.getPinValueByNumber) return ctx.getPinValueByNumber(pinNumber);
    const pinDef = icDef.pins.find((p) => p.number === pinNumber);
    return pinDef ? ctx.getPinValue(pinDef.name) : "X";
  };

  // Assemble pinValues map solely for VCC/GND checking via shared icIntelligence helper.
  const pinValues: Record<string, LogicValue> = {};
  for (const pin of ctx.component.pins) {
    pinValues[`${ctx.component.id}:${pin.id}`] = readByNumber(pin.number);
  }
  const power = evaluateIcPowerStatus(ctx.component, icDef, pinValues);
  const drivers: Record<string, LogicValue> = {};

  for (const unit of icDef.units) {
    const outPinNum = unit.outputPinNumbers[0];
    const outPinDef = icDef.pins.find((p) => p.number === outPinNum);
    if (!outPinDef) continue;
    drivers[outPinDef.name] = power.status === "ok" ? evalCombinationalUnit(unit, readByNumber) : "X";
  }

  return { drivers, diagnostics: power.issues };
}

/**
 * Evaluate a single combinational device instance.
 * Pure function — reads inputs via context callbacks and returns driven outputs + diagnostics.
 */
export function evaluateDevice(ctx: DeviceEvaluationContext): DeviceEvaluationOutput {
  const { type } = ctx.component;

  switch (type) {
    case "power-vcc":
      return { drivers: { VCC: 1 }, diagnostics: [] };
    case "power-gnd":
      return { drivers: { GND: 0 }, diagnostics: [] };
    case "input-high":
      return { drivers: { OUT: 1 }, diagnostics: [] };
    case "input-low":
      return { drivers: { OUT: 0 }, diagnostics: [] };
    case "input-toggle":
    case "input-push":
      return {
        drivers: { OUT: readInputSourceValue(ctx.component, ctx.externalInputs) },
        diagnostics: [],
      };

    case "gate-and":
      return evalBinaryGate(ctx, logicAnd);
    case "gate-or":
      return evalBinaryGate(ctx, logicOr);
    case "gate-nand":
      return evalBinaryGate(ctx, logicNand);
    case "gate-nor":
      return evalBinaryGate(ctx, logicNor);
    case "gate-xor":
      return evalBinaryGate(ctx, logicXor);
    case "gate-xnor":
      return evalBinaryGate(ctx, logicXnor);
    case "gate-not":
      return evalUnaryGate(ctx, logicNot);
    case "gate-buffer":
      return evalUnaryGate(ctx, logicBuffer);

    case "input-clock":
    case "input-manual-clock":
    case "ff-sr":
    case "ff-d":
    case "ff-jk":
    case "ff-t":
    case "reg-binary-counter":
    case "reg-parallel":
    case "reg-shift":
      // Outputs are driven by sequentialEngine overrides during event-driven runs.
      return { drivers: {}, diagnostics: [] };

    case "output-led":
    case "output-led-red":
    case "output-led-green":
    case "output-led-blue":
    case "output-probe":
      return { drivers: {}, diagnostics: [] };

    default: {
      if (getIcDefinition(type)) {
        return evalTtlIcFromDefinition(ctx);
      }
      return {
        drivers: {},
        diagnostics: [
          makeIssue(
            `unsup-${ctx.component.id}`,
            "warning",
            "UNSUPPORTED_COMPONENT",
            `${ctx.component.name} (${ctx.definition.model}) is not yet simulated by the combinational engine (scheduled for ${ctx.definition.plannedMilestone}).`,
            ctx.component.id,
          ),
        ],
      };
    }
  }
}
