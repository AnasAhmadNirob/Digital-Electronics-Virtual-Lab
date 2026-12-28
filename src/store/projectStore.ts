import { create } from "zustand";
import type { CircuitProject } from "../types";
import { serializeProject } from "../services/projectJson";
import {
  defaultProjectRepository,
  type ProjectRepository,
} from "../features/projects/storage/projectRepository";
import type {
  LoadedProjectRecord,
  PersistenceResult,
  ProjectInstrumentPreset,
  ProjectMetadata,
  RecoveryMarker,
  SaveStatus,
} from "../features/projects/types";
import type { AcquisitionSession, ScopeState, TimeRange } from "../features/instruments";

export const RECOVERY_MARKER_KEY = "devl:recovery-marker:v1";

export function writeRecoveryMarker(marker: RecoveryMarker | null): void {
  try {
    if (typeof window === "undefined") return;
    if (!marker) {
      window.localStorage.removeItem(RECOVERY_MARKER_KEY);
    } else {
      window.localStorage.setItem(RECOVERY_MARKER_KEY, JSON.stringify(marker));
    }
  } catch {
    // Ignore storage errors for the lightweight recovery hint.
  }
}

export function readRecoveryMarker(): RecoveryMarker | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(RECOVERY_MARKER_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "projectId" in parsed &&
      typeof parsed.projectId === "string" &&
      "name" in parsed &&
      typeof parsed.name === "string" &&
      "timestamp" in parsed &&
      typeof parsed.timestamp === "string" &&
      "reason" in parsed &&
      (parsed.reason === "unsaved-changes" || parsed.reason === "save-failed")
    ) {
      return {
        projectId: parsed.projectId,
        name: parsed.name,
        timestamp: parsed.timestamp,
        reason: parsed.reason,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/** Extract configuration-only instrument preset (never buffers, history, event queues, or cursors). */
export function extractInstrumentPreset(
  session: AcquisitionSession,
  scope: ScopeState,
  viewRange: TimeRange,
): ProjectInstrumentPreset {
  return {
    channels: session.channels.map((ch) => ({
      netId: ch.netId,
      label: ch.label,
      visible: ch.visible,
      color: ch.color,
    })),
    busGroups: session.busGroups.map((g) => ({
      id: g.id,
      name: g.name,
      memberNetIds: [...g.memberNetIds],
      format: g.format,
    })),
    scope: {
      timebaseUs: scope.config.timebaseUs,
      triggerChannelNetId: scope.config.triggerChannelNetId,
      triggerEdge: scope.config.triggerEdge,
      triggerPositionPercent: scope.config.triggerPositionPercent,
      visibleNetIds: [...scope.config.visibleNetIds],
    },
    viewRange: {
      startUs: Math.round(viewRange.startUs),
      endUs: Math.round(viewRange.endUs),
    },
  };
}

/** Deterministic JSON digest covering ONLY persistent project data (never runtime or buffers). */
export function computeProjectPersistDigest(project: CircuitProject): string {
  return JSON.stringify(serializeProject(project));
}

interface ProjectStoreState {
  repository: ProjectRepository;
  initialized: boolean;
  storageAvailable: boolean;
  projects: ProjectMetadata[];
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  lastError: string | null;
  lastSavedDigest: string | null;
  recoveryMarker: RecoveryMarker | null;
  presetEnabled: boolean;

  setRepository: (repo: ProjectRepository) => void;
  setInitialized: (ready: boolean) => void;
  setSaveStatus: (status: SaveStatus, error?: string | null) => void;
  setPresetEnabled: (enabled: boolean) => void;
  dismissRecovery: () => void;

  refreshProjects: () => Promise<PersistenceResult<ProjectMetadata[]>>;
  saveProjectNow: (
    project: CircuitProject,
    options?: { instrumentPreset?: ProjectInstrumentPreset; force?: boolean },
  ) => Promise<PersistenceResult<ProjectMetadata>>;
  openProjectById: (id: string) => Promise<PersistenceResult<LoadedProjectRecord>>;
  renameStoredProject: (id: string, name: string) => Promise<PersistenceResult<ProjectMetadata>>;
  duplicateStoredProject: (
    id: string,
    nameOverride?: string,
  ) => Promise<PersistenceResult<LoadedProjectRecord>>;
  deleteStoredProject: (id: string) => Promise<PersistenceResult<void>>;
  markDigestSaved: (digest: string, savedAt: string) => void;
}

let inFlightSave: Promise<PersistenceResult<ProjectMetadata>> | null = null;

export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  repository: defaultProjectRepository,
  initialized: false,
  storageAvailable: defaultProjectRepository.isAvailable(),
  projects: [],
  saveStatus: defaultProjectRepository.isAvailable() ? "idle" : "unavailable",
  lastSavedAt: null,
  lastError: null,
  lastSavedDigest: null,
  recoveryMarker: readRecoveryMarker(),
  presetEnabled: true,

  setRepository: (repository) =>
    set({
      repository,
      storageAvailable: repository.isAvailable(),
      saveStatus: repository.isAvailable() ? "idle" : "unavailable",
    }),

  setInitialized: (initialized) => set({ initialized }),

  setSaveStatus: (saveStatus, error = null) => set({ saveStatus, lastError: error }),

  setPresetEnabled: (presetEnabled) => set({ presetEnabled }),

  dismissRecovery: () => {
    writeRecoveryMarker(null);
    set({ recoveryMarker: null });
  },

  refreshProjects: async () => {
    const repo = get().repository;
    if (!repo.isAvailable()) {
      set({ storageAvailable: false, saveStatus: "unavailable" });
      return {
        ok: false,
        code: "UNAVAILABLE",
        error: "IndexedDB is unavailable in this browser context.",
      };
    }
    const res = await repo.listProjects();
    if (res.ok) {
      set({ projects: res.value, storageAvailable: true });
    } else if (res.code === "UNAVAILABLE") {
      set({ storageAvailable: false, saveStatus: "unavailable", lastError: res.error });
    } else {
      set({ lastError: res.error });
    }
    return res;
  },

  saveProjectNow: async (project, options) => {
    const state = get();
    const repo = state.repository;
    if (!repo.isAvailable()) {
      set({
        storageAvailable: false,
        saveStatus: "unavailable",
        lastError: "IndexedDB is unavailable; use JSON Export to back up your circuit.",
      });
      return {
        ok: false,
        code: "UNAVAILABLE",
        error: "IndexedDB is unavailable in this browser context.",
      };
    }

    const digest = computeProjectPersistDigest(project);
    if (!options?.force && !options?.instrumentPreset && state.lastSavedDigest === digest && state.saveStatus === "saved") {
      const existing = state.projects.find((p) => p.id === project.id);
      if (existing) {
        return { ok: true, value: existing };
      }
    }

    // Serialize concurrent saves so the latest snapshot always finishes cleanly.
    if (inFlightSave) {
      await inFlightSave.catch(() => undefined);
    }

    set({ saveStatus: "saving", lastError: null });

    const run = repo.saveProject(project, options?.instrumentPreset ? { instrumentPreset: options.instrumentPreset } : undefined);
    inFlightSave = run;
    const res = await run;
    inFlightSave = null;

    if (res.ok) {
      writeRecoveryMarker(null);
      const nextList = [
        res.value,
        ...get().projects.filter((p) => p.id !== res.value.id),
      ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

      set({
        projects: nextList,
        saveStatus: "saved",
        lastSavedAt: res.value.updatedAt,
        lastSavedDigest: digest,
        lastError: null,
        recoveryMarker: null,
      });
    } else {
      writeRecoveryMarker({
        projectId: project.id,
        name: project.name,
        timestamp: new Date().toISOString(),
        reason: "save-failed",
      });
      set({
        saveStatus: res.code === "UNAVAILABLE" ? "unavailable" : "error",
        lastError: res.error,
        recoveryMarker: readRecoveryMarker(),
      });
    }

    return res;
  },

  openProjectById: async (id) => {
    const repo = get().repository;
    const res = await repo.getProject(id);
    if (res.ok) {
      await repo.setLastActiveProjectId(id);
      const digest = computeProjectPersistDigest(res.value.project);
      set({
        lastSavedDigest: digest,
        lastSavedAt: res.value.meta.updatedAt,
        saveStatus: "saved",
        lastError: null,
      });
    } else {
      set({ lastError: res.error });
    }
    return res;
  },

  renameStoredProject: async (id, name) => {
    const res = await get().repository.renameProject(id, name);
    if (res.ok) {
      await get().refreshProjects();
    } else {
      set({ lastError: res.error });
    }
    return res;
  },

  duplicateStoredProject: async (id, nameOverride) => {
    const res = await get().repository.duplicateProject(id, nameOverride);
    if (res.ok) {
      await get().refreshProjects();
    } else {
      set({ lastError: res.error });
    }
    return res;
  },

  deleteStoredProject: async (id) => {
    const res = await get().repository.deleteProject(id);
    if (res.ok) {
      set((state) => ({
        projects: state.projects.filter((p) => p.id !== id),
      }));
    } else {
      set({ lastError: res.error });
    }
    return res;
  },

  markDigestSaved: (digest, savedAt) =>
    set({
      lastSavedDigest: digest,
      lastSavedAt: savedAt,
      saveStatus: "saved",
      lastError: null,
    }),
}));
