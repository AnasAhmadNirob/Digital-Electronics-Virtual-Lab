import type { LogicValue } from "../../../types";
import { normalizeGateInput } from "../logic/fourStateLogic";
import { isActiveClockEdge, type TriggerMode } from "./flipFlops";

export interface RegisterState {
  bits: LogicValue[];
  prevClk: LogicValue;
}

export interface RegisterStepResult {
  state: RegisterState;
  serialOut?: LogicValue;
  changed: boolean;
}

export function createInitialRegisterState(width: number): RegisterState {
  const safeWidth = Math.max(1, Math.floor(width));
  return {
    bits: Array.from({ length: safeWidth }, () => "X" as LogicValue),
    prevClk: "X",
  };
}

function bitsEqual(a: readonly LogicValue[], b: readonly LogicValue[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Configurable-width parallel-load storage register (index 0 = LSB Q0).
 * Active-HIGH synchronous/asynchronous reset `clr = 1` clears all stages to 0.
 */
export function stepParallelRegister(
  prev: RegisterState,
  dataBits: readonly LogicValue[],
  load: LogicValue,
  clr: LogicValue,
  clk: LogicValue,
  trigger: TriggerMode = "rising",
): RegisterStepResult {
  const width = prev.bits.length;
  const nClr = normalizeGateInput(clr);

  if (nClr === 1) {
    const nextBits: LogicValue[] = Array.from({ length: width }, () => 0);
    return {
      state: { bits: nextBits, prevClk: clk },
      changed: !bitsEqual(prev.bits, nextBits) || prev.prevClk !== clk,
    };
  }
  if (nClr === "X") {
    const nextBits: LogicValue[] = Array.from({ length: width }, () => "X");
    return {
      state: { bits: nextBits, prevClk: clk },
      changed: !bitsEqual(prev.bits, nextBits) || prev.prevClk !== clk,
    };
  }

  if (!isActiveClockEdge(prev.prevClk, clk, trigger)) {
    return {
      state: { bits: [...prev.bits], prevClk: clk },
      changed: prev.prevClk !== clk,
    };
  }

  const nLoad = normalizeGateInput(load);
  if (nLoad === 0) {
    return {
      state: { bits: [...prev.bits], prevClk: clk },
      changed: prev.prevClk !== clk,
    };
  }
  if (nLoad === "X") {
    const nextBits: LogicValue[] = Array.from({ length: width }, () => "X");
    return {
      state: { bits: nextBits, prevClk: clk },
      changed: !bitsEqual(prev.bits, nextBits) || prev.prevClk !== clk,
    };
  }

  const nextBits: LogicValue[] = Array.from({ length: width }, (_, idx) =>
    normalizeGateInput(dataBits[idx] ?? "X"),
  );
  return {
    state: { bits: nextBits, prevClk: clk },
    changed: !bitsEqual(prev.bits, nextBits) || prev.prevClk !== clk,
  };
}

/**
 * Configurable-width Serial-In / Parallel-Out (SIPO) shift register.
 * direction = "right": Q0 <- serialIn, Q(i) <- Q(i-1).
 * direction = "left" : Q(width-1) <- serialIn, Q(i) <- Q(i+1).
 */
export function stepSipoShiftRegister(
  prev: RegisterState,
  serialIn: LogicValue,
  clr: LogicValue,
  clk: LogicValue,
  direction: "right" | "left" = "right",
  trigger: TriggerMode = "rising",
): RegisterStepResult {
  const width = prev.bits.length;
  const nClr = normalizeGateInput(clr);

  if (nClr === 1) {
    const nextBits: LogicValue[] = Array.from({ length: width }, () => 0);
    return {
      state: { bits: nextBits, prevClk: clk },
      serialOut: 0,
      changed: !bitsEqual(prev.bits, nextBits) || prev.prevClk !== clk,
    };
  }
  if (nClr === "X") {
    const nextBits: LogicValue[] = Array.from({ length: width }, () => "X");
    return {
      state: { bits: nextBits, prevClk: clk },
      serialOut: "X",
      changed: !bitsEqual(prev.bits, nextBits) || prev.prevClk !== clk,
    };
  }

  if (!isActiveClockEdge(prev.prevClk, clk, trigger)) {
    const out = direction === "right" ? prev.bits[width - 1] : prev.bits[0];
    return {
      state: { bits: [...prev.bits], prevClk: clk },
      serialOut: out,
      changed: prev.prevClk !== clk,
    };
  }

  const nSin = normalizeGateInput(serialIn);
  const nextBits: LogicValue[] =
    direction === "right"
      ? [nSin, ...prev.bits.slice(0, width - 1)]
      : [...prev.bits.slice(1), nSin];
  const serialOut = direction === "right" ? nextBits[width - 1] : nextBits[0];

  return {
    state: { bits: nextBits, prevClk: clk },
    serialOut,
    changed: !bitsEqual(prev.bits, nextBits) || prev.prevClk !== clk,
  };
}

/**
 * Configurable-width Parallel-In / Serial-Out (PISO) shift register.
 * When `load = 1` on the active clock edge, captures `parallelBits`; otherwise shifts out LSB/MSB.
 */
export function stepPisoShiftRegister(
  prev: RegisterState,
  parallelBits: readonly LogicValue[],
  load: LogicValue,
  serialIn: LogicValue,
  clr: LogicValue,
  clk: LogicValue,
  trigger: TriggerMode = "rising",
): RegisterStepResult {
  const width = prev.bits.length;
  const nLoad = normalizeGateInput(load);
  if (nLoad === 1 && normalizeGateInput(clr) === 0) {
    const res = stepParallelRegister(prev, parallelBits, load, clr, clk, trigger);
    return { ...res, serialOut: res.state.bits[width - 1] };
  }
  return stepSipoShiftRegister(prev, serialIn, clr, clk, "right", trigger);
}

export type BidirectionalShiftMode = "hold" | "right" | "left" | "load";

/**
 * Configurable-width bidirectional universal shift register supporting hold, shift-right,
 * shift-left, and parallel load.
 */
export function stepBidirectionalShiftRegister(
  prev: RegisterState,
  mode: BidirectionalShiftMode,
  serialRightIn: LogicValue,
  serialLeftIn: LogicValue,
  parallelBits: readonly LogicValue[],
  clr: LogicValue,
  clk: LogicValue,
  trigger: TriggerMode = "rising",
): RegisterStepResult {
  if (normalizeGateInput(clr) !== 0 || mode === "load") {
    return stepParallelRegister(prev, parallelBits, 1, clr, clk, trigger);
  }
  if (mode === "hold") {
    return {
      state: { bits: [...prev.bits], prevClk: clk },
      changed: prev.prevClk !== clk,
    };
  }
  if (mode === "right") {
    return stepSipoShiftRegister(prev, serialRightIn, clr, clk, "right", trigger);
  }
  return stepSipoShiftRegister(prev, serialLeftIn, clr, clk, "left", trigger);
}

export interface CounterState {
  width: number;
  /** Numeric count when all bits are known binary values, otherwise null. */
  value: number | null;
  /** Bit vector where index 0 = LSB Q0. */
  bits: LogicValue[];
  prevClk: LogicValue;
  overflow: boolean;
  underflow: boolean;
}

export interface CounterStepResult {
  state: CounterState;
  changed: boolean;
}

export function createInitialCounterState(width: number): CounterState {
  const safeWidth = Math.max(1, Math.floor(width));
  return {
    width: safeWidth,
    value: null,
    bits: Array.from({ length: safeWidth }, () => "X" as LogicValue),
    prevClk: "X",
    overflow: false,
    underflow: false,
  };
}

function numberToBits(value: number, width: number): LogicValue[] {
  return Array.from({ length: width }, (_, idx) => ((value >> idx) & 1) as LogicValue);
}

/**
 * Configurable-width binary counter supporting increment/decrement, enable,
 * reset, and wrap-around overflow/underflow indicators.
 */
export function stepBinaryCounter(
  prev: CounterState,
  enable: LogicValue,
  reset: LogicValue,
  direction: "up" | "down",
  clk: LogicValue,
  trigger: TriggerMode = "rising",
): CounterStepResult {
  const width = prev.width;
  const maxVal = (1 << width) - 1;
  const nRst = normalizeGateInput(reset);

  if (nRst === 1) {
    const next: CounterState = {
      width,
      value: 0,
      bits: numberToBits(0, width),
      prevClk: clk,
      overflow: false,
      underflow: false,
    };
    return {
      state: next,
      changed:
        prev.value !== next.value ||
        prev.prevClk !== clk ||
        prev.overflow !== next.overflow ||
        prev.underflow !== next.underflow,
    };
  }

  if (nRst === "X") {
    const next: CounterState = {
      width,
      value: null,
      bits: Array.from({ length: width }, () => "X"),
      prevClk: clk,
      overflow: false,
      underflow: false,
    };
    return {
      state: next,
      changed: prev.value !== null || prev.prevClk !== clk,
    };
  }

  if (!isActiveClockEdge(prev.prevClk, clk, trigger)) {
    return {
      state: { ...prev, bits: [...prev.bits], prevClk: clk },
      changed: prev.prevClk !== clk,
    };
  }

  const nEn = normalizeGateInput(enable);
  if (nEn === 0) {
    return {
      state: { ...prev, bits: [...prev.bits], prevClk: clk, overflow: false, underflow: false },
      changed: prev.prevClk !== clk || prev.overflow || prev.underflow,
    };
  }

  if (nEn === "X" || prev.value === null) {
    const next: CounterState = {
      width,
      value: null,
      bits: Array.from({ length: width }, () => "X"),
      prevClk: clk,
      overflow: false,
      underflow: false,
    };
    return {
      state: next,
      changed: prev.value !== null || prev.prevClk !== clk,
    };
  }

  let nextVal = prev.value;
  let overflow = false;
  let underflow = false;

  if (direction === "up") {
    if (prev.value >= maxVal) {
      nextVal = 0;
      overflow = true;
    } else {
      nextVal = prev.value + 1;
    }
  } else {
    if (prev.value <= 0) {
      nextVal = maxVal;
      underflow = true;
    } else {
      nextVal = prev.value - 1;
    }
  }

  const next: CounterState = {
    width,
    value: nextVal,
    bits: numberToBits(nextVal, width),
    prevClk: clk,
    overflow,
    underflow,
  };

  return {
    state: next,
    changed:
      prev.value !== next.value ||
      prev.prevClk !== clk ||
      prev.overflow !== overflow ||
      prev.underflow !== underflow,
  };
}
