import type { LogicValue } from "../../../types";

/**
 * IEEE-1164-inspired four-state combinational logic algebra.
 *
 * Input normalization rule:
 *   High-impedance ("Z") entering a logic gate is treated as unknown ("X")
 *   rather than silently coercing to Logic LOW (0).
 *
 * Dominant controlling values:
 *   AND / NAND: 0 dominates X and Z (0 & X = 0, 0 & Z = 0).
 *   OR  / NOR : 1 dominates X and Z (1 | X = 1, 1 | Z = 1).
 *   XOR / XNOR: no controlling value (any X or Z yields X).
 */

/** Normalize a gate input so high-impedance Z becomes unknown X. */
export function normalizeGateInput(value: LogicValue): 0 | 1 | "X" {
  return value === "Z" ? "X" : value;
}

/**
 * Four-state NOT (inverter) truth table:
 *   0 -> 1 | 1 -> 0 | X -> X | Z -> X
 */
export function logicNot(a: LogicValue): LogicValue {
  const na = normalizeGateInput(a);
  if (na === 0) return 1;
  if (na === 1) return 0;
  return "X";
}

/**
 * Four-state non-inverting BUFFER truth table:
 *   0 -> 0 | 1 -> 1 | X -> X | Z -> X
 */
export function logicBuffer(a: LogicValue): LogicValue {
  return normalizeGateInput(a);
}

/**
 * Four-state 2-input AND truth table:
 *   A\B | 0 1 X Z
 *   0   | 0 0 0 0
 *   1   | 0 1 X X
 *   X   | 0 X X X
 *   Z   | 0 X X X
 */
export function logicAnd(a: LogicValue, b: LogicValue): LogicValue {
  const na = normalizeGateInput(a);
  const nb = normalizeGateInput(b);
  if (na === 0 || nb === 0) return 0;
  if (na === 1 && nb === 1) return 1;
  return "X";
}

/**
 * Four-state 2-input OR truth table:
 *   A\B | 0 1 X Z
 *   0   | 0 1 X X
 *   1   | 1 1 1 1
 *   X   | X 1 X X
 *   Z   | X 1 X X
 */
export function logicOr(a: LogicValue, b: LogicValue): LogicValue {
  const na = normalizeGateInput(a);
  const nb = normalizeGateInput(b);
  if (na === 1 || nb === 1) return 1;
  if (na === 0 && nb === 0) return 0;
  return "X";
}

/**
 * Four-state 2-input NAND truth table: NOT(AND(A, B)).
 *   A\B | 0 1 X Z
 *   0   | 1 1 1 1
 *   1   | 1 0 X X
 *   X   | 1 X X X
 *   Z   | 1 X X X
 */
export function logicNand(a: LogicValue, b: LogicValue): LogicValue {
  return logicNot(logicAnd(a, b));
}

/**
 * Four-state 2-input NOR truth table: NOT(OR(A, B)).
 *   A\B | 0 1 X Z
 *   0   | 1 0 X X
 *   1   | 0 0 0 0
 *   X   | X 0 X X
 *   Z   | X 0 X X
 */
export function logicNor(a: LogicValue, b: LogicValue): LogicValue {
  return logicNot(logicOr(a, b));
}

/**
 * Four-state 2-input XOR truth table:
 *   A\B | 0 1 X Z
 *   0   | 0 1 X X
 *   1   | 1 0 X X
 *   X   | X X X X
 *   Z   | X X X X
 */
export function logicXor(a: LogicValue, b: LogicValue): LogicValue {
  const na = normalizeGateInput(a);
  const nb = normalizeGateInput(b);
  if (na === "X" || nb === "X") return "X";
  return na === nb ? 0 : 1;
}

/**
 * Four-state 2-input XNOR truth table: NOT(XOR(A, B)).
 *   A\B | 0 1 X Z
 *   0   | 1 0 X X
 *   1   | 0 1 X X
 *   X   | X X X X
 *   Z   | X X X X
 */
export function logicXnor(a: LogicValue, b: LogicValue): LogicValue {
  return logicNot(logicXor(a, b));
}

/** Multi-input AND reduction. */
export function logicAndMany(inputs: readonly LogicValue[]): LogicValue {
  if (inputs.length === 0) return "X";
  return inputs.reduce<LogicValue>((acc, val) => logicAnd(acc, val), 1);
}

/** Multi-input OR reduction. */
export function logicOrMany(inputs: readonly LogicValue[]): LogicValue {
  if (inputs.length === 0) return "X";
  return inputs.reduce<LogicValue>((acc, val) => logicOr(acc, val), 0);
}

/** Multi-input NAND reduction. */
export function logicNandMany(inputs: readonly LogicValue[]): LogicValue {
  return logicNot(logicAndMany(inputs));
}

/** Multi-input NOR reduction. */
export function logicNorMany(inputs: readonly LogicValue[]): LogicValue {
  return logicNot(logicOrMany(inputs));
}

/** Multi-input odd-parity XOR reduction. */
export function logicXorMany(inputs: readonly LogicValue[]): LogicValue {
  if (inputs.length === 0) return "X";
  return inputs.reduce<LogicValue>((acc, val) => logicXor(acc, val), 0);
}

/** Multi-input XNOR reduction. */
export function logicXnorMany(inputs: readonly LogicValue[]): LogicValue {
  return logicNot(logicXorMany(inputs));
}

export interface DriverResolution {
  value: LogicValue;
  activeDriverCount: number;
  highZDriverCount: number;
  hasConflict: boolean;
  hasMultipleDrivers: boolean;
}

/**
 * Resolve multiple driver values placed onto a single electrical net:
 * - Zero drivers or only "Z" drivers -> "Z" (never coerced to 0).
 * - One active (0 | 1 | "X") driver -> that exact value.
 * - Multiple identical binary drivers (all 0 or all 1) -> that value, flagged as multiple drivers.
 * - Opposing binary drivers (0 vs 1) -> "X" with `hasConflict = true`.
 * - Unknown "X" combined with another active driver -> "X" with `hasMultipleDrivers = true`.
 */
export function resolveDrivers(values: readonly LogicValue[]): DriverResolution {
  const active: Array<0 | 1 | "X"> = [];
  let highZDriverCount = 0;

  for (const val of values) {
    if (val === "Z") {
      highZDriverCount += 1;
    } else {
      active.push(val);
    }
  }

  if (active.length === 0) {
    return {
      value: "Z",
      activeDriverCount: 0,
      highZDriverCount,
      hasConflict: false,
      hasMultipleDrivers: false,
    };
  }

  if (active.length === 1) {
    return {
      value: active[0],
      activeDriverCount: 1,
      highZDriverCount,
      hasConflict: false,
      hasMultipleDrivers: false,
    };
  }

  const hasZero = active.includes(0);
  const hasOne = active.includes(1);
  const hasUnknown = active.includes("X");

  if (hasZero && hasOne) {
    return {
      value: "X",
      activeDriverCount: active.length,
      highZDriverCount,
      hasConflict: true,
      hasMultipleDrivers: true,
    };
  }

  if (hasUnknown) {
    return {
      value: "X",
      activeDriverCount: active.length,
      highZDriverCount,
      hasConflict: false,
      hasMultipleDrivers: true,
    };
  }

  return {
    value: hasOne ? 1 : 0,
    activeDriverCount: active.length,
    highZDriverCount,
    hasConflict: false,
    hasMultipleDrivers: true,
  };
}
