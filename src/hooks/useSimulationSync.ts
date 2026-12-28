import { useEffect, useRef } from "react";
import { hasSequentialElements } from "../features/simulation";
import { useCircuitStore } from "../store/circuitStore";
import { useInstrumentStore } from "../store/instrumentStore";
import { useSimulationStore } from "../store/simulationStore";

/**
 * Reactively re-evaluate when `circuitStore.project` changes while Run is active,
 * reset stale snapshots on project switch, and pace discrete scheduled events
 * deterministically without tying simulation correctness to browser FPS.
 */
export function useSimulationSync(): void {
  const project = useCircuitStore((s) => s.project);
  const autoEvaluate = useSimulationStore((s) => s.autoEvaluate);
  const speedMultiplier = useSimulationStore((s) => s.speedMultiplier);
  const pendingCount = useSimulationStore((s) => s.runtime.pendingEvents.length);
  const eventCount = useSimulationStore((s) => s.runtime.eventCount);
  const simResult = useSimulationStore((s) => s.result);
  const simTimeUs = useSimulationStore((s) => s.runtime.timeUs);
  const signalHistory = useSimulationStore((s) => s.runtime.signalHistory);
  const prevProjectIdRef = useRef(project.id);

  useEffect(() => {
    if (prevProjectIdRef.current !== project.id) {
      prevProjectIdRef.current = project.id;
      useSimulationStore.getState().clearStaleResults();
      useInstrumentStore.getState().resetForNewProject();
      return;
    }

    useSimulationStore.getState().syncOnCircuitChange({
      components: project.components,
      wires: project.wires,
      nets: project.nets,
      breadboard: project.breadboard,
    });
  }, [project]);

  // Feed live simulation outputs and transition history into the headless acquisition session.
  // Works identically in both Schematic and Breadboard modes without mutating CircuitProject.
  useEffect(() => {
    useInstrumentStore.getState().ingestSnapshot({
      timeUs: simTimeUs,
      nets: project.nets,
      netValues: simResult?.netValues ?? {},
      signalHistory,
    });
  }, [project.nets, simResult, simTimeUs, signalHistory]);

  // UI pacing timer only pops the next deterministic virtual-time event.
  // Simulation logic and timestamps remain strictly integer µs inside sequentialEngine.
  useEffect(() => {
    if (!autoEvaluate) return;
    if (!hasSequentialElements(project.components)) return;
    if (pendingCount === 0) return;

    const delayMs = Math.max(50, Math.round(500 / speedMultiplier));
    const timer = window.setTimeout(() => {
      const currentProj = useCircuitStore.getState().project;
      useSimulationStore.getState().advanceNextEvent({
        components: currentProj.components,
        wires: currentProj.wires,
        nets: currentProj.nets,
        breadboard: currentProj.breadboard,
      });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [autoEvaluate, speedMultiplier, pendingCount, eventCount, project.components]);
}
