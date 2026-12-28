import type { LogicValue } from "../../../types";
import type { AcquisitionBufferState, ScopeConfig, ScopeState } from "../types";
import { computeTriggerWindow, findNextTriggerTransition } from "./triggerEngine";

export const SCOPE_TIMEBASE_PRESETS_US = [
  100,
  500,
  1_000,
  2_000,
  5_000,
  10_000,
  50_000,
  200_000,
  1_000_000,
] as const;

export function createDefaultScopeConfig(): ScopeConfig {
  return {
    mode: "run",
    timebaseUs: 2_000,
    triggerChannelNetId: null,
    triggerEdge: "rising",
    triggerPositionPercent: 25,
    visibleNetIds: [],
  };
}

export function createInitialScopeState(
  config: ScopeConfig = createDefaultScopeConfig(),
): ScopeState {
  return {
    status: "idle",
    config: { ...config, visibleNetIds: [...config.visibleNetIds] },
    triggerTimeUs: null,
    windowStartUs: null,
    windowEndUs: null,
    capturedTransitions: [],
    initialValues: {},
    lastScannedSeq: 0,
  };
}

function sliceBufferWindow(
  buffer: AcquisitionBufferState,
  windowStartUs: number,
  windowEndUs: number,
): {
  capturedTransitions: ScopeState["capturedTransitions"];
  initialValues: Record<string, LogicValue>;
} {
  const initialValues: Record<string, LogicValue> = { ...buffer.initialValues };
  const capturedTransitions = [];

  for (const t of buffer.items) {
    if (t.timeUs <= windowStartUs) {
      initialValues[t.netId] = t.nextValue;
    } else if (t.timeUs <= windowEndUs) {
      capturedTransitions.push(t);
    } else {
      break;
    }
  }

  return { capturedTransitions, initialValues };
}

/** Arm the digital scope in `"run"` or `"single"` mode, ignoring previously seen transitions. */
export function armScope(
  scope: ScopeState,
  mode: "run" | "single",
  currentBuffer: AcquisitionBufferState,
): ScopeState {
  const latestSeq =
    currentBuffer.items.length > 0
      ? currentBuffer.items[currentBuffer.items.length - 1].seq
      : 0;
  return {
    ...scope,
    status: "armed",
    config: { ...scope.config, mode },
    triggerTimeUs: null,
    windowStartUs: null,
    windowEndUs: null,
    capturedTransitions: [],
    initialValues: {},
    lastScannedSeq: latestSeq,
  };
}

export function stopScope(scope: ScopeState): ScopeState {
  return {
    ...scope,
    config: { ...scope.config, mode: "stopped" },
    status: scope.status === "armed" ? "idle" : scope.status,
  };
}

export function clearScopeCapture(scope: ScopeState, currentBuffer: AcquisitionBufferState): ScopeState {
  const latestSeq =
    currentBuffer.items.length > 0
      ? currentBuffer.items[currentBuffer.items.length - 1].seq
      : 0;
  return {
    ...scope,
    status: scope.config.mode === "stopped" ? "idle" : "armed",
    triggerTimeUs: null,
    windowStartUs: null,
    windowEndUs: null,
    capturedTransitions: [],
    initialValues: {},
    lastScannedSeq: latestSeq,
  };
}

/**
 * Evaluate the digital oscilloscope state machine deterministically against the acquisition buffer.
 * - `single`: arms, locks onto the first matching trigger edge, retains pre-trigger history,
 *   waits until `latestTimeUs >= windowEndUs` (post-trigger filled), then freezes at `"complete"`.
 * - `run`: captures matching triggers continuously while keeping pre- and post-trigger data.
 */
export function updateScopeFromBuffer(
  scope: ScopeState,
  buffer: AcquisitionBufferState,
): ScopeState {
  if (scope.config.mode === "stopped") return scope;

  const latestTime = buffer.latestTimeUs;
  const latestSeq =
    buffer.items.length > 0 ? buffer.items[buffer.items.length - 1].seq : scope.lastScannedSeq;

  // Single mode: once complete, remain frozen until explicitly re-armed or cleared.
  if (scope.config.mode === "single" && scope.status === "complete") {
    return scope;
  }

  // Waiting for post-trigger window to fill.
  if (scope.status === "waiting-post" && scope.windowStartUs !== null && scope.windowEndUs !== null) {
    const sliced = sliceBufferWindow(buffer, scope.windowStartUs, scope.windowEndUs);
    const done = latestTime !== null && latestTime >= scope.windowEndUs;
    if (scope.config.mode === "single") {
      return {
        ...scope,
        status: done ? "complete" : "waiting-post",
        config: done ? { ...scope.config, mode: "stopped" } : scope.config,
        capturedTransitions: sliced.capturedTransitions,
        initialValues: sliced.initialValues,
        lastScannedSeq: Math.max(scope.lastScannedSeq, latestSeq),
      };
    }
    return {
      ...scope,
      status: done ? "triggered" : "waiting-post",
      capturedTransitions: sliced.capturedTransitions,
      initialValues: sliced.initialValues,
      lastScannedSeq: Math.max(scope.lastScannedSeq, latestSeq),
    };
  }

  // Search for a new trigger event.
  const trigger = findNextTriggerTransition(
    buffer.items,
    scope.config.triggerChannelNetId,
    scope.config.triggerEdge,
    scope.lastScannedSeq,
  );

  if (trigger) {
    const { windowStartUs, windowEndUs } = computeTriggerWindow(
      trigger.timeUs,
      scope.config.timebaseUs,
      scope.config.triggerPositionPercent,
    );
    const sliced = sliceBufferWindow(buffer, windowStartUs, windowEndUs);
    const postFilled = latestTime !== null && latestTime >= windowEndUs;

    if (scope.config.mode === "single") {
      return {
        ...scope,
        status: postFilled ? "complete" : "waiting-post",
        config: postFilled ? { ...scope.config, mode: "stopped" } : scope.config,
        triggerTimeUs: trigger.timeUs,
        windowStartUs,
        windowEndUs,
        capturedTransitions: sliced.capturedTransitions,
        initialValues: sliced.initialValues,
        lastScannedSeq: trigger.seq,
      };
    }

    return {
      ...scope,
      status: postFilled ? "triggered" : "waiting-post",
      triggerTimeUs: trigger.timeUs,
      windowStartUs,
      windowEndUs,
      capturedTransitions: sliced.capturedTransitions,
      initialValues: sliced.initialValues,
      lastScannedSeq: trigger.seq,
    };
  }

  // Refresh already-triggered live view window in `run` mode as more post-trigger samples arrive.
  if (
    scope.config.mode === "run" &&
    scope.status === "triggered" &&
    scope.windowStartUs !== null &&
    scope.windowEndUs !== null
  ) {
    const sliced = sliceBufferWindow(buffer, scope.windowStartUs, scope.windowEndUs);
    return {
      ...scope,
      capturedTransitions: sliced.capturedTransitions,
      initialValues: sliced.initialValues,
    };
  }

  if (scope.status === "idle" && scope.config.triggerChannelNetId) {
    return { ...scope, status: "armed" };
  }

  return scope;
}
