import type { CircuitProject } from "../../../types";
import {
  PROJECT_SCHEMA_VERSION,
  parseAndValidateProjectJson,
  serializeProject,
} from "../../../services/projectJson";
import { createId } from "../../../utils/id";
import type {
  LoadedProjectRecord,
  PersistenceResult,
  ProjectInstrumentPreset,
  ProjectMetadata,
  ProjectPayloadRecord,
} from "../types";
import {
  classifyStorageError,
  openProjectDatabase,
  requestToPromise,
  resolveIndexedDb,
  waitForTransaction,
} from "./database";
import { PROJECT_DB_NAME, STORE_APP_STATE, STORE_DATA, STORE_META } from "./migrations";

const LAST_ACTIVE_KEY = "lastActiveProjectId";

export interface ProjectRepository {
  isAvailable: () => boolean;
  listProjects: () => Promise<PersistenceResult<ProjectMetadata[]>>;
  getProject: (id: string) => Promise<PersistenceResult<LoadedProjectRecord>>;
  saveProject: (
    project: CircuitProject,
    options?: { instrumentPreset?: ProjectInstrumentPreset; createdAt?: string },
  ) => Promise<PersistenceResult<ProjectMetadata>>;
  renameProject: (id: string, name: string) => Promise<PersistenceResult<ProjectMetadata>>;
  duplicateProject: (
    id: string,
    nameOverride?: string,
  ) => Promise<PersistenceResult<LoadedProjectRecord>>;
  deleteProject: (id: string) => Promise<PersistenceResult<void>>;
  getLastActiveProjectId: () => Promise<PersistenceResult<string | null>>;
  setLastActiveProjectId: (id: string | null) => Promise<PersistenceResult<void>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeInstrumentPreset(raw: unknown): ProjectInstrumentPreset | undefined {
  if (!isRecord(raw)) return undefined;
  if (!Array.isArray(raw.channels) || !isRecord(raw.scope) || !isRecord(raw.viewRange)) {
    return undefined;
  }

  const channels: ProjectInstrumentPreset["channels"] = [];
  for (const ch of raw.channels) {
    if (!isRecord(ch)) continue;
    if (
      typeof ch.netId === "string" &&
      typeof ch.label === "string" &&
      typeof ch.visible === "boolean" &&
      typeof ch.color === "string"
    ) {
      channels.push({
        netId: ch.netId,
        label: ch.label,
        visible: ch.visible,
        color: ch.color,
      });
    }
  }

  const busGroups: ProjectInstrumentPreset["busGroups"] = [];
  if (Array.isArray(raw.busGroups)) {
    for (const grp of raw.busGroups) {
      if (!isRecord(grp)) continue;
      if (
        typeof grp.id === "string" &&
        typeof grp.name === "string" &&
        Array.isArray(grp.memberNetIds) &&
        (grp.format === "hex" || grp.format === "bin" || grp.format === "dec")
      ) {
        const members = grp.memberNetIds.filter((m): m is string => typeof m === "string");
        if (members.length >= 2) {
          busGroups.push({ id: grp.id, name: grp.name, memberNetIds: members, format: grp.format });
        }
      }
    }
  }

  const scope = raw.scope;
  const triggerEdge = scope.triggerEdge === "falling" ? "falling" : "rising";
  const timebaseUs =
    typeof scope.timebaseUs === "number" && Number.isFinite(scope.timebaseUs)
      ? Math.max(10, Math.round(scope.timebaseUs))
      : 2000;
  const triggerPositionPercent =
    typeof scope.triggerPositionPercent === "number" && Number.isFinite(scope.triggerPositionPercent)
      ? Math.max(0, Math.min(100, scope.triggerPositionPercent))
      : 25;
  const visibleNetIds = Array.isArray(scope.visibleNetIds)
    ? scope.visibleNetIds.filter((v): v is string => typeof v === "string")
    : [];

  const startUs =
    typeof raw.viewRange.startUs === "number" && Number.isFinite(raw.viewRange.startUs)
      ? Math.round(raw.viewRange.startUs)
      : 0;
  const endUs =
    typeof raw.viewRange.endUs === "number" && Number.isFinite(raw.viewRange.endUs)
      ? Math.max(startUs + 10, Math.round(raw.viewRange.endUs))
      : startUs + 2000;

  return {
    channels,
    busGroups,
    scope: {
      timebaseUs,
      triggerChannelNetId:
        typeof scope.triggerChannelNetId === "string" ? scope.triggerChannelNetId : null,
      triggerEdge,
      triggerPositionPercent,
      visibleNetIds,
    },
    viewRange: { startUs, endUs },
  };
}

function buildMetadata(
  project: CircuitProject,
  createdAt: string,
  updatedAt: string,
  hasInstrumentPreset: boolean,
): ProjectMetadata {
  return {
    id: project.id,
    name: project.name,
    mode: project.mode,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    componentCount: project.components.length,
    wireCount: project.wires.length,
    netCount: project.nets.length,
    jumperCount: project.breadboard.jumpers.length,
    createdAt,
    updatedAt,
    hasInstrumentPreset,
  };
}

/** Generate a non-colliding copy name when duplicating a project. */
export function buildDuplicateName(originalName: string, existingNames: readonly string[]): string {
  const existingSet = new Set(existingNames.map((n) => n.toLowerCase()));
  const base = `${originalName} (Copy)`;
  if (!existingSet.has(base.toLowerCase())) return base;
  let counter = 2;
  while (existingSet.has(`${originalName} (Copy ${counter})`.toLowerCase())) {
    counter += 1;
  }
  return `${originalName} (Copy ${counter})`;
}

/**
 * Create a repository backed by IndexedDB with atomic metadata/payload transactions.
 * Accepts an optional `IDBFactory` for deterministic unit testing.
 */
export function createProjectRepository(
  injectedFactory?: IDBFactory | null,
  dbName: string = PROJECT_DB_NAME,
): ProjectRepository {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const getDb = async (): Promise<IDBDatabase> => {
    if (!dbPromise) {
      dbPromise = openProjectDatabase(injectedFactory, dbName).catch((err) => {
        dbPromise = null;
        throw err;
      });
    }
    return dbPromise;
  };

  const repo: ProjectRepository = {
    isAvailable: () => resolveIndexedDb(injectedFactory) !== null,

    listProjects: async () => {
      try {
        const db = await getDb();
        const tx = db.transaction(STORE_META, "readonly");
        const txDone = waitForTransaction(tx);
        const store = tx.objectStore(STORE_META);
        const all = (await requestToPromise(store.getAll())) as ProjectMetadata[];
        await txDone;
        const sorted = [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        return { ok: true, value: sorted };
      } catch (err) {
        const { code, message } = classifyStorageError(err);
        return { ok: false, code, error: message };
      }
    },

    getProject: async (id) => {
      try {
        const db = await getDb();
        const tx = db.transaction([STORE_META, STORE_DATA], "readonly");
        const txDone = waitForTransaction(tx);
        const metaRaw = await requestToPromise(tx.objectStore(STORE_META).get(id));
        const dataRaw = await requestToPromise(tx.objectStore(STORE_DATA).get(id));
        await txDone;

        if (!isRecord(dataRaw) || !("project" in dataRaw)) {
          return { ok: false, code: "NOT_FOUND", error: `Project "${id}" was not found.` };
        }

        const validation = parseAndValidateProjectJson(JSON.stringify(dataRaw.project));
        if (!validation.ok) {
          return {
            ok: false,
            code: "CORRUPT_DATA",
            error: `Stored project "${id}" failed validation: ${validation.error}`,
          };
        }

        const instrumentPreset = sanitizeInstrumentPreset(dataRaw.instrumentPreset);
        const updatedAt =
          typeof dataRaw.updatedAt === "string" ? dataRaw.updatedAt : new Date().toISOString();
        const createdAt =
          isRecord(metaRaw) && typeof metaRaw.createdAt === "string"
            ? metaRaw.createdAt
            : updatedAt;

        return {
          ok: true,
          value: {
            meta: buildMetadata(validation.project, createdAt, updatedAt, Boolean(instrumentPreset)),
            project: validation.project,
            ...(instrumentPreset ? { instrumentPreset } : {}),
          },
        };
      } catch (err) {
        const { code, message } = classifyStorageError(err);
        return { ok: false, code, error: message };
      }
    },

    saveProject: async (project, options) => {
      try {
        const db = await getDb();
        const tx = db.transaction([STORE_META, STORE_DATA, STORE_APP_STATE], "readwrite");
        const txDone = waitForTransaction(tx);
        const metaStore = tx.objectStore(STORE_META);
        const dataStore = tx.objectStore(STORE_DATA);
        const stateStore = tx.objectStore(STORE_APP_STATE);

        // Keep follow-up puts strictly inside IDB onsuccess callbacks so the transaction
        // never auto-commits across an async microtask boundary in real browsers.
        let existingMetaRaw: unknown = undefined;
        let existingDataRaw: unknown = undefined;
        let pendingReads = 2;
        let savedMeta: ProjectMetadata | null = null;

        const commitPuts = () => {
          const now = new Date().toISOString();
          const createdAt =
            options?.createdAt ??
            (isRecord(existingMetaRaw) && typeof existingMetaRaw.createdAt === "string"
              ? existingMetaRaw.createdAt
              : now);

          const preset =
            options?.instrumentPreset !== undefined
              ? options.instrumentPreset
              : isRecord(existingDataRaw)
                ? sanitizeInstrumentPreset(existingDataRaw.instrumentPreset)
                : undefined;

          savedMeta = buildMetadata(project, createdAt, now, Boolean(preset));
          const payload: ProjectPayloadRecord = {
            id: project.id,
            schemaVersion: PROJECT_SCHEMA_VERSION,
            updatedAt: now,
            project: serializeProject(project),
            ...(preset ? { instrumentPreset: preset } : {}),
          };

          metaStore.put(savedMeta);
          dataStore.put(payload);
          stateStore.put({ key: LAST_ACTIVE_KEY, value: project.id });
        };

        const metaReq = metaStore.get(project.id);
        metaReq.onsuccess = () => {
          existingMetaRaw = metaReq.result;
          pendingReads -= 1;
          if (pendingReads === 0) commitPuts();
        };

        const dataReq = dataStore.get(project.id);
        dataReq.onsuccess = () => {
          existingDataRaw = dataReq.result;
          pendingReads -= 1;
          if (pendingReads === 0) commitPuts();
        };

        await txDone;
        if (!savedMeta) {
          return {
            ok: false,
            code: "TX_FAILED",
            error: "IndexedDB save transaction completed without writing metadata.",
          };
        }
        return { ok: true, value: savedMeta };
      } catch (err) {
        const { code, message } = classifyStorageError(err);
        return { ok: false, code, error: message };
      }
    },

    renameProject: async (id, rawName) => {
      const name = rawName.trim();
      if (!name) {
        return { ok: false, code: "TX_FAILED", error: "Project name cannot be empty." };
      }
      const loaded = await repo.getProject(id);
      if (!loaded.ok) return loaded;
      const renamed: CircuitProject = { ...loaded.value.project, name };
      return repo.saveProject(renamed, {
        createdAt: loaded.value.meta.createdAt,
        instrumentPreset: loaded.value.instrumentPreset,
      });
    },

    duplicateProject: async (id, nameOverride) => {
      const loaded = await repo.getProject(id);
      if (!loaded.ok) return loaded;

      const listRes = await repo.listProjects();
      const existingNames = listRes.ok ? listRes.value.map((m) => m.name) : [];
      const copyName =
        nameOverride?.trim() || buildDuplicateName(loaded.value.project.name, existingNames);

      const copyProject: CircuitProject = {
        ...loaded.value.project,
        id: createId("circuit"),
        name: copyName,
      };
      const saved = await repo.saveProject(copyProject, {
        createdAt: new Date().toISOString(),
        ...(loaded.value.instrumentPreset ? { instrumentPreset: loaded.value.instrumentPreset } : {}),
      });
      if (!saved.ok) return saved;
      return {
        ok: true,
        value: {
          meta: saved.value,
          project: copyProject,
          ...(loaded.value.instrumentPreset ? { instrumentPreset: loaded.value.instrumentPreset } : {}),
        },
      };
    },

    deleteProject: async (id) => {
      try {
        const db = await getDb();
        const tx = db.transaction([STORE_META, STORE_DATA, STORE_APP_STATE], "readwrite");
        const txDone = waitForTransaction(tx);
        tx.objectStore(STORE_META).delete(id);
        tx.objectStore(STORE_DATA).delete(id);
        const stateStore = tx.objectStore(STORE_APP_STATE);
        const lastReq = stateStore.get(LAST_ACTIVE_KEY);
        lastReq.onsuccess = () => {
          const lastRaw: unknown = lastReq.result;
          if (isRecord(lastRaw) && lastRaw.value === id) {
            stateStore.delete(LAST_ACTIVE_KEY);
          }
        };
        await txDone;
        return { ok: true, value: undefined };
      } catch (err) {
        const { code, message } = classifyStorageError(err);
        return { ok: false, code, error: message };
      }
    },

    getLastActiveProjectId: async () => {
      try {
        const db = await getDb();
        const tx = db.transaction(STORE_APP_STATE, "readonly");
        const txDone = waitForTransaction(tx);
        const raw = await requestToPromise(tx.objectStore(STORE_APP_STATE).get(LAST_ACTIVE_KEY));
        await txDone;
        return {
          ok: true,
          value: isRecord(raw) && typeof raw.value === "string" ? raw.value : null,
        };
      } catch (err) {
        const { code, message } = classifyStorageError(err);
        return { ok: false, code, error: message };
      }
    },

    setLastActiveProjectId: async (id) => {
      try {
        const db = await getDb();
        const tx = db.transaction(STORE_APP_STATE, "readwrite");
        const txDone = waitForTransaction(tx);
        const store = tx.objectStore(STORE_APP_STATE);
        if (id === null) {
          store.delete(LAST_ACTIVE_KEY);
        } else {
          store.put({ key: LAST_ACTIVE_KEY, value: id });
        }
        await txDone;
        return { ok: true, value: undefined };
      } catch (err) {
        const { code, message } = classifyStorageError(err);
        return { ok: false, code, error: message };
      }
    },
  };
  return repo;
}

export const defaultProjectRepository = createProjectRepository();
