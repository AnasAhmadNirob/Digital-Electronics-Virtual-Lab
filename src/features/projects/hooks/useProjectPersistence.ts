import { useEffect, useRef } from "react";
import { loadProjectDraft } from "../../../services/storageService";
import { useCircuitStore } from "../../../store/circuitStore";
import { useInstrumentStore } from "../../../store/instrumentStore";
import {
  computeProjectPersistDigest,
  useProjectStore,
  writeRecoveryMarker,
} from "../../../store/projectStore";
import { useSimulationStore } from "../../../store/simulationStore";
import type { ProjectInstrumentPreset } from "../types";

export const AUTOSAVE_DEBOUNCE_MS = 600;

/** Apply a persisted configuration-only instrument preset cleanly into `instrumentStore`. */
export function applyInstrumentPreset(preset: ProjectInstrumentPreset | undefined): void {
  if (!preset) return;
  const inst = useInstrumentStore.getState();
  inst.resetForNewProject();
  inst.setViewRange(preset.viewRange);
  inst.setScopeConfig(preset.scope);

  const channelMap = new Map(preset.channels.map((c) => [c.netId, c]));
  for (const ch of inst.session.channels) {
    const saved = channelMap.get(ch.netId);
    if (!saved) continue;
    inst.setChannelLabel(ch.netId, saved.label);
    inst.setChannelVisible(ch.netId, saved.visible);
    inst.setChannelColor(ch.netId, saved.color);
  }
  for (const bus of preset.busGroups) {
    inst.createBusGroup(bus.name, bus.memberNetIds, bus.format);
  }
}

/**
 * Orchestrate IndexedDB boot, legacy draft migration, debounced autosave,
 * and interrupted-session recovery without persisting transient runtime state.
 */
export function useProjectPersistence(): void {
  const project = useCircuitStore((s) => s.project);
  const initialized = useProjectStore((s) => s.initialized);
  const timerRef = useRef<number | null>(null);
  const bootStartedRef = useRef(false);

  // One-time startup load from IndexedDB (migrating any pre-M8 localStorage draft safely).
  useEffect(() => {
    if (bootStartedRef.current) return;
    bootStartedRef.current = true;

    const boot = async () => {
      const ps = useProjectStore.getState();
      if (!ps.repository.isAvailable()) {
        ps.setSaveStatus("unavailable", "IndexedDB is unavailable; export JSON backups manually.");
        ps.setInitialized(true);
        return;
      }

      const listRes = await ps.refreshProjects();
      if (!listRes.ok) {
        ps.setInitialized(true);
        return;
      }

      // If IndexedDB is empty, migrate any pre-M8 localStorage draft once.
      if (listRes.value.length === 0) {
        const draft = loadProjectDraft();
        if (draft) {
          useCircuitStore.getState().loadImportedProject(draft.project);
          await ps.saveProjectNow(draft.project, { force: true });
          useSimulationStore
            .getState()
            .appendLog("info", "STORAGE", `Migrated local draft "${draft.project.name}" into IndexedDB.`);
        } else {
          // Ensure initial blank project has a digest so idle boot does not trigger a spurious write.
          const initial = useCircuitStore.getState().project;
          ps.markDigestSaved(computeProjectPersistDigest(initial), new Date().toISOString());
        }
        ps.setInitialized(true);
        return;
      }

      // Reopen last active project if valid and user didn't already modify the default workspace.
      const lastIdRes = await ps.repository.getLastActiveProjectId();
      const targetId =
        (lastIdRes.ok && lastIdRes.value && listRes.value.some((m) => m.id === lastIdRes.value)
          ? lastIdRes.value
          : null) ?? listRes.value[0]?.id ?? null;

      if (targetId) {
        const loaded = await ps.openProjectById(targetId);
        if (loaded.ok) {
          useCircuitStore.getState().loadImportedProject(loaded.value.project);
          applyInstrumentPreset(loaded.value.instrumentPreset);
        }
      }
      ps.setInitialized(true);
    };

    void boot();
  }, []);

  // Debounced autosave of persistent CircuitProject data only.
  useEffect(() => {
    if (!initialized) return;
    const ps = useProjectStore.getState();
    if (!ps.storageAvailable) return;

    const digest = computeProjectPersistDigest(project);
    if (digest === ps.lastSavedDigest) return;

    if (ps.saveStatus !== "saving") {
      ps.setSaveStatus("dirty");
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      const latest = useCircuitStore.getState().project;
      void useProjectStore.getState().saveProjectNow(latest);
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [project, initialized]);

  // Warn on tab close with unsaved changes and record a lightweight recovery marker.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      const ps = useProjectStore.getState();
      if (ps.saveStatus === "dirty" || ps.saveStatus === "saving") {
        const current = useCircuitStore.getState().project;
        writeRecoveryMarker({
          projectId: current.id,
          name: current.name,
          timestamp: new Date().toISOString(),
          reason: "unsaved-changes",
        });
        event.preventDefault();
        event.returnValue = "";
      }
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);
}
