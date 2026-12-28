import type { LogicValue } from "../../../types";
import { logicNot, normalizeGateInput } from "../logic/fourStateLogic";

export type TriggerMode = "rising" | "falling" | "master-slave";

export interface FlipFlopState {
  q: LogicValue;
  qBar: LogicValue;
  prevClk: LogicValue;
  /** Used by pulse-triggered master-slave SN7476 (1's-catching while CLK is HIGH). */
  masterLatchedSet?: boolean;
  masterLatchedReset?: boolean;
  masterLatchedUnknown?: boolean;
}

export interface FlipFlopStepResult {
  state: FlipFlopState;
  changed: boolean;
  invalid: boolean;
}

/** Initial power-up flip-flop state is explicitly unknown ("X") — never fabricated. */
export function createInitialFlipFlopState(initialClk: LogicValue = "X"): FlipFlopState {
  return {
    q: "X",
    qBar: "X",
    prevClk: initialClk,
  };
}

/** Detect an active clock transition matching the requested trigger mode. */
export function isActiveClockEdge(
  prevClk: LogicValue,
  nextClk: LogicValue,
  trigger: TriggerMode,
): boolean {
  if (trigger === "rising") {
    return prevClk === 0 && nextClk === 1;
  }
  // Both negative-edge-triggered (SN74LS76A) and pulse-triggered master-slave (SN7476)
  // transfer the next output state on the high-to-low (1 -> 0) clock transition.
  return prevClk === 1 && nextClk === 0;
}

/**
 * Evaluate active-LOW asynchronous Preset (PRE') and Clear (CLR') controls.
 *
 * Function table (TI SDLS119 SN7474 / SDLS121 SN7476):
 *   PRE' | CLR' | Result
 *   0    | 1    | Q = 1, Q' = 0  (Async Set)
 *   1    | 0    | Q = 0, Q' = 1  (Async Clear)
 *   0    | 0    | Q = 1, Q' = 1  (Non-stable / Invalid)
 *   1    | 1    | Clocked operation allowed (override = false)
 *   X/Z  | 0    | Q = X, Q' = 1
 *   0    | X/Z  | Q = 1, Q' = X
 *   X/Z  | 1/X/Z| Q = X, Q' = X  (Cannot verify async override is inactive)
 */
export function evaluateAsyncPreClr(
  preBar: LogicValue,
  clrBar: LogicValue,
):
  | { override: false }
  | { override: true; q: LogicValue; qBar: LogicValue; invalid: boolean } {
  const pre = normalizeGateInput(preBar);
  const clr = normalizeGateInput(clrBar);

  if (pre === 1 && clr === 1) {
    return { override: false };
  }
  if (pre === 0 && clr === 1) {
    return { override: true, q: 1, qBar: 0, invalid: false };
  }
  if (pre === 1 && clr === 0) {
    return { override: true, q: 0, qBar: 1, invalid: false };
  }
  if (pre === 0 && clr === 0) {
    return { override: true, q: 1, qBar: 1, invalid: true };
  }
  if (pre === 0) {
    return { override: true, q: 1, qBar: "X", invalid: false };
  }
  if (clr === 0) {
    return { override: true, q: "X", qBar: 1, invalid: false };
  }
  return { override: true, q: "X", qBar: "X", invalid: false };
}

function finalizeResult(
  prev: FlipFlopState,
  next: FlipFlopState,
  invalid: boolean,
): FlipFlopStepResult {
  const changed =
    prev.q !== next.q ||
    prev.qBar !== next.qBar ||
    prev.prevClk !== next.prevClk ||
    prev.masterLatchedSet !== next.masterLatchedSet ||
    prev.masterLatchedReset !== next.masterLatchedReset ||
    prev.masterLatchedUnknown !== next.masterLatchedUnknown;
  return { state: next, changed, invalid };
}

/**
 * SR Flip-Flop (edge-triggered synchronous):
 *   S | R | Next Q | Next Q' | Note
 *   0 | 0 | Q0     | Q0'     | Hold
 *   1 | 0 | 1      | 0       | Set
 *   0 | 1 | 0      | 1       | Reset
 *   1 | 1 | X      | X       | Invalid
 *   Any X/Z -> X, X
 */
export function stepSRFlipFlop(
  prev: FlipFlopState,
  s: LogicValue,
  r: LogicValue,
  clk: LogicValue,
  trigger: TriggerMode = "rising",
): FlipFlopStepResult {
  const edge = isActiveClockEdge(prev.prevClk, clk, trigger);
  if (!edge) {
    return finalizeResult(prev, { ...prev, prevClk: clk }, false);
  }

  const ns = normalizeGateInput(s);
  const nr = normalizeGateInput(r);

  if (ns === "X" || nr === "X") {
    return finalizeResult(prev, { q: "X", qBar: "X", prevClk: clk }, false);
  }
  if (ns === 0 && nr === 0) {
    return finalizeResult(prev, { ...prev, prevClk: clk }, false);
  }
  if (ns === 1 && nr === 0) {
    return finalizeResult(prev, { q: 1, qBar: 0, prevClk: clk }, false);
  }
  if (ns === 0 && nr === 1) {
    return finalizeResult(prev, { q: 0, qBar: 1, prevClk: clk }, false);
  }
  // S = 1, R = 1 -> invalid / indeterminate
  return finalizeResult(prev, { q: "X", qBar: "X", prevClk: clk }, true);
}

/**
 * D Flip-Flop with optional active-LOW async PRE' and CLR':
 *   PRE' | CLR' | CLK  | D   | Q  | Q'
 *   0    | 1    | X    | X   | 1  | 0
 *   1    | 0    | X    | X   | 0  | 1
 *   0    | 0    | X    | X   | 1  | 1  (non-stable/invalid)
 *   1    | 1    | edge | 0   | 0  | 1
 *   1    | 1    | edge | 1   | 1  | 0
 *   1    | 1    | edge | X/Z | X  | X
 *   1    | 1    | hold | X   | Q0 | Q0'
 */
export function stepDFlipFlop(
  prev: FlipFlopState,
  d: LogicValue,
  clk: LogicValue,
  trigger: TriggerMode = "rising",
  preBar: LogicValue = 1,
  clrBar: LogicValue = 1,
): FlipFlopStepResult {
  const asyncRes = evaluateAsyncPreClr(preBar, clrBar);
  if (asyncRes.override) {
    return finalizeResult(
      prev,
      { q: asyncRes.q, qBar: asyncRes.qBar, prevClk: clk },
      asyncRes.invalid,
    );
  }

  if (!isActiveClockEdge(prev.prevClk, clk, trigger)) {
    return finalizeResult(prev, { ...prev, prevClk: clk }, false);
  }

  const nd = normalizeGateInput(d);
  if (nd === "X") {
    return finalizeResult(prev, { q: "X", qBar: "X", prevClk: clk }, false);
  }
  return finalizeResult(
    prev,
    { q: nd, qBar: logicNot(nd), prevClk: clk },
    false,
  );
}

/**
 * JK Flip-Flop supporting both edge-triggered (e.g., SN74LS76A falling edge)
 * and pulse-triggered master-slave (e.g., standard SN7476 with 1's-catching while CLK=1).
 *
 *   J | K | Next Q | Next Q' | Operation
 *   0 | 0 | Q0     | Q0'     | Hold
 *   1 | 0 | 1      | 0       | Set
 *   0 | 1 | 0      | 1       | Reset
 *   1 | 1 | Q0'    | Q0      | Toggle
 *   Any X/Z -> X, X
 */
export function stepJKFlipFlop(
  prev: FlipFlopState,
  j: LogicValue,
  k: LogicValue,
  clk: LogicValue,
  trigger: TriggerMode = "falling",
  preBar: LogicValue = 1,
  clrBar: LogicValue = 1,
): FlipFlopStepResult {
  const asyncRes = evaluateAsyncPreClr(preBar, clrBar);
  if (asyncRes.override) {
    return finalizeResult(
      prev,
      {
        q: asyncRes.q,
        qBar: asyncRes.qBar,
        prevClk: clk,
        masterLatchedSet: false,
        masterLatchedReset: false,
        masterLatchedUnknown: false,
      },
      asyncRes.invalid,
    );
  }

  const nj = normalizeGateInput(j);
  const nk = normalizeGateInput(k);

  if (trigger === "master-slave") {
    let caughtSet = prev.masterLatchedSet ?? false;
    let caughtReset = prev.masterLatchedReset ?? false;
    let caughtUnknown = prev.masterLatchedUnknown ?? false;

    // While clock is HIGH, master latch captures J/K transitions (1's-catching behavior).
    if (clk === 1) {
      if (nj === "X" || nk === "X") {
        caughtUnknown = true;
      } else {
        if (nj === 1) caughtSet = true;
        if (nk === 1) caughtReset = true;
      }
      return finalizeResult(
        prev,
        {
          ...prev,
          prevClk: clk,
          masterLatchedSet: caughtSet,
          masterLatchedReset: caughtReset,
          masterLatchedUnknown: caughtUnknown,
        },
        false,
      );
    }

    // On high-to-low transition, transfer master decision to slave outputs Q/Q'.
    if (prev.prevClk === 1 && clk === 0) {
      // Include final sampled J/K values at the falling edge if nothing was caught earlier.
      const effUnknown = caughtUnknown;
      const effSet = caughtSet;
      const effReset = caughtReset;

      if (effUnknown) {
        return finalizeResult(
          prev,
          {
            q: "X",
            qBar: "X",
            prevClk: clk,
            masterLatchedSet: false,
            masterLatchedReset: false,
            masterLatchedUnknown: false,
          },
          false,
        );
      }

      let nextQ: LogicValue = prev.q;
      let nextQBar: LogicValue = prev.qBar;
      if (effSet && effReset) {
        if (prev.q === 0 || prev.q === 1) {
          nextQ = logicNot(prev.q);
          nextQBar = prev.q;
        } else {
          nextQ = "X";
          nextQBar = "X";
        }
      } else if (effSet) {
        nextQ = 1;
        nextQBar = 0;
      } else if (effReset) {
        nextQ = 0;
        nextQBar = 1;
      }

      return finalizeResult(
        prev,
        {
          q: nextQ,
          qBar: nextQBar,
          prevClk: clk,
          masterLatchedSet: false,
          masterLatchedReset: false,
          masterLatchedUnknown: false,
        },
        false,
      );
    }

    return finalizeResult(prev, { ...prev, prevClk: clk }, false);
  }

  // Standard edge-triggered JK (e.g., SN74LS76A negative-edge-triggered).
  if (!isActiveClockEdge(prev.prevClk, clk, trigger)) {
    return finalizeResult(prev, { ...prev, prevClk: clk }, false);
  }

  if (nj === "X" || nk === "X") {
    return finalizeResult(prev, { q: "X", qBar: "X", prevClk: clk }, false);
  }
  if (nj === 0 && nk === 0) {
    return finalizeResult(prev, { ...prev, prevClk: clk }, false);
  }
  if (nj === 1 && nk === 0) {
    return finalizeResult(prev, { q: 1, qBar: 0, prevClk: clk }, false);
  }
  if (nj === 0 && nk === 1) {
    return finalizeResult(prev, { q: 0, qBar: 1, prevClk: clk }, false);
  }
  // Toggle (J = 1, K = 1)
  if (prev.q === 0 || prev.q === 1) {
    const nextQ = logicNot(prev.q);
    return finalizeResult(prev, { q: nextQ, qBar: prev.q, prevClk: clk }, false);
  }
  return finalizeResult(prev, { q: "X", qBar: "X", prevClk: clk }, false);
}

/**
 * T Flip-Flop with optional active-LOW async CLR':
 *   CLR' | CLK  | T   | Next Q | Next Q'
 *   0    | X    | X   | 0      | 1
 *   1    | edge | 0   | Q0     | Q0'
 *   1    | edge | 1   | Q0'    | Q0
 *   1    | edge | X/Z | X      | X
 */
export function stepTFlipFlop(
  prev: FlipFlopState,
  t: LogicValue,
  clk: LogicValue,
  trigger: TriggerMode = "rising",
  clrBar: LogicValue = 1,
): FlipFlopStepResult {
  const asyncRes = evaluateAsyncPreClr(1, clrBar);
  if (asyncRes.override) {
    return finalizeResult(
      prev,
      { q: asyncRes.q, qBar: asyncRes.qBar, prevClk: clk },
      asyncRes.invalid,
    );
  }

  if (!isActiveClockEdge(prev.prevClk, clk, trigger)) {
    return finalizeResult(prev, { ...prev, prevClk: clk }, false);
  }

  const nt = normalizeGateInput(t);
  if (nt === "X") {
    return finalizeResult(prev, { q: "X", qBar: "X", prevClk: clk }, false);
  }
  if (nt === 0) {
    return finalizeResult(prev, { ...prev, prevClk: clk }, false);
  }
  if (prev.q === 0 || prev.q === 1) {
    return finalizeResult(prev, { q: logicNot(prev.q), qBar: prev.q, prevClk: clk }, false);
  }
  return finalizeResult(prev, { q: "X", qBar: "X", prevClk: clk }, false);
}
