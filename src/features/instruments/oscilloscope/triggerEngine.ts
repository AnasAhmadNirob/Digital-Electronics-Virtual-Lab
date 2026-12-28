import type { LogicValue } from "../../../types";
import type { AcquiredTransition, ScopeTriggerEdge } from "../types";

/**
 * Strict four-state digital edge detector.
 * Only genuine binary transitions (`0 -> 1` or `1 -> 0`) trigger the digital scope;
 * unknown (`X`) or high-impedance (`Z`) transitions do not fabricate edges.
 */
export function matchesTriggerEdge(
  previousValue: LogicValue,
  nextValue: LogicValue,
  edge: ScopeTriggerEdge,
): boolean {
  if (edge === "rising") {
    return previousValue === 0 && nextValue === 1;
  }
  return previousValue === 1 && nextValue === 0;
}

/** Find the earliest matching trigger transition with `seq > afterSeq`. */
export function findNextTriggerTransition(
  transitions: readonly AcquiredTransition[],
  channelNetId: string | null,
  edge: ScopeTriggerEdge,
  afterSeq: number,
): AcquiredTransition | null {
  if (!channelNetId) return null;
  for (const t of transitions) {
    if (t.seq <= afterSeq) continue;
    if (t.netId !== channelNetId) continue;
    if (matchesTriggerEdge(t.previousValue, t.nextValue, edge)) {
      return t;
    }
  }
  return null;
}

/** Compute exact integer pre-trigger and post-trigger capture window bounds. */
export function computeTriggerWindow(
  triggerTimeUs: number,
  timebaseUs: number,
  triggerPositionPercent: number,
): { windowStartUs: number; windowEndUs: number; preTriggerUs: number; postTriggerUs: number } {
  const safeSpan = Math.max(10, Math.round(timebaseUs));
  const safePos = Math.max(0, Math.min(100, triggerPositionPercent));
  const preTriggerUs = Math.round((safeSpan * safePos) / 100);
  const postTriggerUs = safeSpan - preTriggerUs;
  return {
    windowStartUs: Math.round(triggerTimeUs) - preTriggerUs,
    windowEndUs: Math.round(triggerTimeUs) + postTriggerUs,
    preTriggerUs,
    postTriggerUs,
  };
}
