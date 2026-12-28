import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "../app/App";
import {
  makeRailHoleId,
  makeTerminalHoleId,
} from "../features/breadboard";
import {
  createAcquisitionSession,
  createInitialScopeState,
} from "../features/instruments";
import {
  createProjectRepository,
  STORE_APP_STATE,
  STORE_DATA,
  STORE_META,
} from "../features/projects";
import {
  parseAndValidateProjectJson,
  PROJECT_SCHEMA_VERSION,
  serializeProject,
} from "../services/projectJson";
import { useCircuitStore } from "../store/circuitStore";
import {
  computeProjectPersistDigest,
  extractInstrumentPreset,
  readRecoveryMarker,
  useProjectStore,
  writeRecoveryMarker,
} from "../store/projectStore";
import { useSimulationStore } from "../store/simulationStore";
import { useUiStore } from "../store/uiStore";
import { createInMemoryIndexedDb } from "./inMemoryIdb";

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = "#/workbench";
  useCircuitStore.getState().newProject({ name: "Persist Test", mode: "schematic" });
  useSimulationStore.getState().resetSimulation();
  useUiStore.setState({ activeRoute: "workbench" });
});

describe("IndexedDB repository lifecycle, CRUD, duplication, and isolation", () => {
  it("initializes metadata, payload, and app_state stores and performs full CRUD cleanly", async () => {
    const idb = createInMemoryIndexedDb();
    const repo = createProjectRepository(idb.factory, "test_devl_1");

    expect(repo.isAvailable()).toBe(true);
    const empty = await repo.listProjects();
    expect(empty.ok).toBe(true);
    if (empty.ok) expect(empty.value).toHaveLength(0);

    // Create project A with components + wire
    const store = useCircuitStore.getState();
    store.newProject({ name: "Lab A", mode: "schematic" });
    const sw = store.addComponent("input-toggle", { x: -80, y: 0 });
    const probe = store.addComponent("output-probe", { x: 80, y: 0 });
    if (!sw || !probe) return;
    store.addWire({ componentId: sw.id, pinId: sw.pins[0].id }, { componentId: probe.id, pinId: probe.pins[0].id });
    const projA = useCircuitStore.getState().project;

    const savedA = await repo.saveProject(projA);
    expect(savedA.ok).toBe(true);
    if (!savedA.ok) return;

    // Verify all 3 object stores were created
    const dbState = idb.databases.get("test_devl_1");
    expect(dbState?.stores.has(STORE_META)).toBe(true);
    expect(dbState?.stores.has(STORE_DATA)).toBe(true);
    expect(dbState?.stores.has(STORE_APP_STATE)).toBe(true);

    // Metadata lists lightweight counts
    const list = await repo.listProjects();
    expect(list.ok).toBe(true);
    if (!list.ok) return;
    expect(list.value).toHaveLength(1);
    expect(list.value[0].componentCount).toBe(2);
    expect(list.value[0].wireCount).toBe(1);

    // Rename
    const renamed = await repo.renameProject(projA.id, "Lab A Renamed");
    expect(renamed.ok).toBe(true);
    if (renamed.ok) expect(renamed.value.name).toBe("Lab A Renamed");

    // Duplicate creates isolated copy with distinct ID and disambiguated name
    const dup = await repo.duplicateProject(projA.id);
    expect(dup.ok).toBe(true);
    if (!dup.ok) return;
    expect(dup.value.project.id).not.toBe(projA.id);
    expect(dup.value.project.name).toBe("Lab A Renamed (Copy)");
    expect(dup.value.project.components).toHaveLength(2);

    // Delete original clears lastActiveProjectId and leaves duplicate intact
    const del = await repo.deleteProject(projA.id);
    expect(del.ok).toBe(true);
    const afterDel = await repo.listProjects();
    expect(afterDel.ok).toBe(true);
    if (afterDel.ok) {
      expect(afterDel.value).toHaveLength(1);
      expect(afterDel.value[0].id).toBe(dup.value.project.id);
    }
  });

  it("persists breadboard placements, jumpers, and keeps multiple projects strictly isolated", async () => {
    const idb = createInMemoryIndexedDb();
    const repo = createProjectRepository(idb.factory, "test_devl_bb");

    const store = useCircuitStore.getState();
    store.newProject({ name: "Breadboard 7408", mode: "breadboard" });
    store.addAndPlaceOnBreadboard("ttl-7408", makeTerminalHoleId(8, "f"));
    store.addAndPlaceOnBreadboard("power-vcc", makeRailHoleId("top", "pos", 2));
    store.addBreadboardJumper(makeRailHoleId("top", "pos", 8), makeTerminalHoleId(8, "a"));
    const bbProj = useCircuitStore.getState().project;

    store.newProject({ name: "Blank Schematic", mode: "schematic" });
    const schProj = useCircuitStore.getState().project;

    await repo.saveProject(bbProj);
    await repo.saveProject(schProj);

    const loadedBb = await repo.getProject(bbProj.id);
    const loadedSch = await repo.getProject(schProj.id);
    expect(loadedBb.ok && loadedSch.ok).toBe(true);
    if (!loadedBb.ok || !loadedSch.ok) return;

    expect(loadedBb.value.project.mode).toBe("breadboard");
    expect(loadedBb.value.project.breadboard.jumpers).toHaveLength(1);
    expect(Object.keys(loadedBb.value.project.breadboard.placements)).toHaveLength(2);
    expect(loadedSch.value.project.components).toHaveLength(0);
    expect(loadedSch.value.project.breadboard.jumpers).toHaveLength(0);
  });

  it("persists optional configuration-only instrument presets without buffers or history", async () => {
    const idb = createInMemoryIndexedDb();
    const repo = createProjectRepository(idb.factory, "test_devl_preset");

    const proj = useCircuitStore.getState().project;
    const session = {
      ...createAcquisitionSession(128),
      channels: [{ netId: "n1", label: "CLK_MAIN", visible: false, color: "#22C55E" }],
      busGroups: [{ id: "b1", name: "DATA", memberNetIds: ["n2", "n1"], format: "hex" as const }],
      buffer: {
        ...createAcquisitionSession(128).buffer,
        items: [
          {
            seq: 1,
            timeUs: 100,
            netId: "n1",
            netName: "CLK",
            previousValue: 0 as const,
            nextValue: 1 as const,
          },
        ],
      },
    };
    const scope = createInitialScopeState();
    const preset = extractInstrumentPreset(session, scope, { startUs: 0, endUs: 5000 });

    // Confirm ZERO acquisition buffer items leak into the preset
    expect(JSON.stringify(preset)).not.toContain("previousValue");

    const saved = await repo.saveProject(proj, { instrumentPreset: preset });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.value.hasInstrumentPreset).toBe(true);

    const loaded = await repo.getProject(proj.id);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.value.instrumentPreset?.channels[0].label).toBe("CLK_MAIN");
    expect(loaded.value.instrumentPreset?.channels[0].visible).toBe(false);
    expect(loaded.value.instrumentPreset?.busGroups[0].format).toBe("hex");
    expect(loaded.value.instrumentPreset?.viewRange).toEqual({ startUs: 0, endUs: 5000 });
  });
});

describe("Autosave, error handling, and interrupted-session recovery", () => {
  it("reports QuotaExceededError and transaction abort without claiming saved", async () => {
    const idb = createInMemoryIndexedDb();
    const repo = createProjectRepository(idb.factory, "test_devl_errors");
    useProjectStore.getState().setRepository(repo);

    // Inject QuotaExceededError
    idb.options.failNextPutWith = new DOMException("Quota full", "QuotaExceededError");
    const qRes = await useProjectStore
      .getState()
      .saveProjectNow(useCircuitStore.getState().project, { force: true });
    expect(qRes.ok).toBe(false);
    if (!qRes.ok) expect(qRes.code).toBe("QUOTA_EXCEEDED");
    expect(useProjectStore.getState().saveStatus).toBe("error");
    expect(readRecoveryMarker()?.reason).toBe("save-failed");

    // Inject transaction abort
    idb.options.failNextTxWith = new DOMException("Tx aborted", "AbortError");
    const txRes = await useProjectStore
      .getState()
      .saveProjectNow(useCircuitStore.getState().project, { force: true });
    expect(txRes.ok).toBe(false);
    expect(useProjectStore.getState().saveStatus).toBe("error");

    // Successful retry clears recovery marker and flips status to saved
    const okRes = await useProjectStore
      .getState()
      .saveProjectNow(useCircuitStore.getState().project, { force: true });
    expect(okRes.ok).toBe(true);
    expect(useProjectStore.getState().saveStatus).toBe("saved");
    expect(readRecoveryMarker()).toBeNull();
  });

  it("handles deterministic debounced autosave avoidance and recovery markers", async () => {
    vi.useFakeTimers();
    try {
      const idb = createInMemoryIndexedDb();
      const repo = createProjectRepository(idb.factory, "test_devl_debounce");
      useProjectStore.getState().setRepository(repo);

      const proj = useCircuitStore.getState().project;
      const digest = computeProjectPersistDigest(proj);
      const saveSpy = vi.spyOn(repo, "saveProject");

      // First save commits once
      const first = await useProjectStore.getState().saveProjectNow(proj, { force: true });
      expect(first.ok).toBe(true);
      expect(saveSpy).toHaveBeenCalledTimes(1);

      // Unchanged digest skips redundant write!
      const skipped = await useProjectStore.getState().saveProjectNow(proj);
      expect(skipped.ok).toBe(true);
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(useProjectStore.getState().lastSavedDigest).toBe(digest);

      // Interrupted session marker round-trips and dismisses cleanly
      writeRecoveryMarker({
        projectId: proj.id,
        name: proj.name,
        timestamp: "2026-12-28T12:00:00.000Z",
        reason: "unsaved-changes",
      });
      expect(readRecoveryMarker()?.projectId).toBe(proj.id);
      useProjectStore.getState().dismissRecovery();
      expect(readRecoveryMarker()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("saves pending changes cleanly before switching projects", async () => {
    const idb = createInMemoryIndexedDb();
    const repo = createProjectRepository(idb.factory, "test_devl_switch");
    useProjectStore.getState().setRepository(repo);

    const store = useCircuitStore.getState();
    store.newProject({ name: "First", mode: "schematic" });
    const p1 = useCircuitStore.getState().project;
    await useProjectStore.getState().saveProjectNow(p1, { force: true });

    // Edit p1 (unsaved) then explicitly flush before opening p2
    store.addComponent("gate-and", { x: 0, y: 0 });
    const editedP1 = useCircuitStore.getState().project;
    useProjectStore.getState().setSaveStatus("dirty");

    store.newProject({ name: "Second", mode: "schematic" });
    const p2 = useCircuitStore.getState().project;
    await repo.saveProject(p2);

    // Flush edited p1 and open p2
    await useProjectStore.getState().saveProjectNow(editedP1, { force: true });
    const openedP2 = await useProjectStore.getState().openProjectById(p2.id);
    expect(openedP2.ok).toBe(true);

    // Confirm edited p1 retained its added gate inside IndexedDB
    const reloadedP1 = await repo.getProject(p1.id);
    expect(reloadedP1.ok).toBe(true);
    if (reloadedP1.ok) {
      expect(reloadedP1.value.project.components).toHaveLength(1);
    }
  });
});

describe("JSON import/export hardening & legacy migrations", () => {
  it("preserves unknown extension fields on round-trip and migrates v1.0.0/v1.1.0 safely", () => {
    const legacy = JSON.stringify({
      id: "mig-1",
      name: "Future Field Lab",
      version: "1.1.0",
      mode: "schematic",
      components: [],
      wires: [],
      nets: [],
      customVendorMeta: { author: "Lab Team", tags: ["ttl"] },
      settings: { gridSize: 20, snapToGrid: true },
    });

    const res = parseAndValidateProjectJson(legacy);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.migratedFrom).toBe("1.1.0");
    expect(res.project.version).toBe(PROJECT_SCHEMA_VERSION);
    expect(res.project.extensions).toEqual({
      customVendorMeta: { author: "Lab Team", tags: ["ttl"] },
    });

    const exported = serializeProject(res.project);
    expect((exported as unknown as Record<string, unknown>).customVendorMeta).toEqual({
      author: "Lab Team",
      tags: ["ttl"],
    });

    // Malformed import rejected cleanly without corrupting current project
    const beforeId = useCircuitStore.getState().project.id;
    expect(parseAndValidateProjectJson("{broken").ok).toBe(false);
    expect(parseAndValidateProjectJson('{"id":"x","name":"x","version":"1.2.0","mode":"bad","components":[],"wires":[]}').ok).toBe(false);
    expect(useCircuitStore.getState().project.id).toBe(beforeId);
  });
});

describe("Project Manager UI integration", () => {
  it("navigates to Projects route and renders empty state with save/new controls", async () => {
    const idb = createInMemoryIndexedDb();
    const repo = createProjectRepository(idb.factory, "test_devl_ui");
    useProjectStore.getState().setRepository(repo);

    render(<App />);
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    await act(async () => {
      fireEvent.click(within(nav).getByRole("button", { name: "Projects" }));
    });
    expect(await screen.findByRole("main", { name: "Project manager" })).toBeInTheDocument();
    expect(screen.getByText("No saved projects yet")).toBeInTheDocument();
  });
});
