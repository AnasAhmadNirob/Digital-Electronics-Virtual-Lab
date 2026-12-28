import { describe, expect, it } from "vitest";
import {
  COMPONENT_CATEGORIES,
  COMPONENT_DEFINITIONS,
  getComponentDefinition,
  searchComponentDefinitions,
} from "../features/components/ComponentRegistry";
import {
  createDefaultProject,
  parseAndValidateProjectJson,
  serializeProject,
} from "../services/projectJson";
import { useCircuitStore } from "../store/circuitStore";

describe("ComponentRegistry", () => {
  it("contains all 9 required categories with at least one definition each", () => {
    expect(COMPONENT_CATEGORIES).toHaveLength(9);
    for (const category of COMPONENT_CATEGORIES) {
      const members = COMPONENT_DEFINITIONS.filter((d) => d.category === category.id);
      expect(members.length).toBeGreaterThan(0);
    }
  });

  it("ensures every component type key is unique", () => {
    const types = COMPONENT_DEFINITIONS.map((d) => d.type);
    expect(new Set(types).size).toBe(types.length);
  });

  it("stores datasheet-verified pinouts for TTL ICs", () => {
    const ic7400 = getComponentDefinition("ttl-7400");
    expect(ic7400?.pinDefinitions).toHaveLength(14);
    expect(ic7400?.pinDefinitions.find((p) => p.number === 7)?.name).toBe("GND");
    expect(ic7400?.pinDefinitions.find((p) => p.number === 14)?.name).toBe("VCC");

    const ic7402 = getComponentDefinition("ttl-7402");
    expect(ic7402?.pinDefinitions.find((p) => p.number === 1)?.name).toBe("1Y");
    expect(ic7402?.pinDefinitions.find((p) => p.number === 2)?.name).toBe("1A");
    expect(ic7402?.pinDefinitions.find((p) => p.number === 3)?.name).toBe("1B");

    const ic7408 = getComponentDefinition("ttl-7408");
    expect(ic7408?.internalUnits).toBe(4);
    expect(ic7408?.pinDefinitions).toHaveLength(14);

    const ic7476 = getComponentDefinition("ttl-7476");
    expect(ic7476?.packageType).toBe("DIP-16");
    expect(ic7476?.pinDefinitions).toHaveLength(16);
    expect(ic7476?.pinDefinitions.find((p) => p.number === 5)?.name).toBe("VCC");
    expect(ic7476?.pinDefinitions.find((p) => p.number === 13)?.name).toBe("GND");
  });

  it("filters components by model, name, and category", () => {
    const matches = searchComponentDefinitions("7408");
    expect(matches.some((m) => m.type === "ttl-7408")).toBe(true);
    expect(searchComponentDefinitions("nonexistent-part-xyz")).toHaveLength(0);
  });
});

describe("projectJson serialization & validation", () => {
  it("round-trips a valid serialized project", () => {
    const project = createDefaultProject({ name: "AND Gate Lab", mode: "breadboard" });
    const raw = JSON.stringify(serializeProject(project));
    const result = parseAndValidateProjectJson(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.project.name).toBe("AND Gate Lab");
      expect(result.project.mode).toBe("breadboard");
      expect(result.project.settings.gridSize).toBe(20);
    }
  });

  it("rejects corrupt JSON and invalid schemas", () => {
    expect(parseAndValidateProjectJson("{bad json").ok).toBe(false);
    expect(parseAndValidateProjectJson("{}").ok).toBe(false);
    const badMode = JSON.stringify({
      id: "c1",
      name: "Test",
      version: "1.0.0",
      mode: "invalid",
      components: [],
      wires: [],
    });
    expect(parseAndValidateProjectJson(badMode).ok).toBe(false);
  });
});

describe("circuitStore", () => {
  it("tracks undo/redo history for project metadata and grid settings", () => {
    const store = useCircuitStore.getState();
    store.newProject({ name: "Initial Lab", mode: "schematic" });

    store.setProjectName("Renamed Lab");
    store.setEditorMode("breadboard");
    store.updateSettings({ gridSize: 32, snapToGrid: false });

    expect(useCircuitStore.getState().project.name).toBe("Renamed Lab");
    expect(useCircuitStore.getState().project.mode).toBe("breadboard");
    expect(useCircuitStore.getState().project.settings.gridSize).toBe(32);

    expect(useCircuitStore.getState().undo()).toBe(true);
    expect(useCircuitStore.getState().project.settings.gridSize).toBe(20);

    expect(useCircuitStore.getState().undo()).toBe(true);
    expect(useCircuitStore.getState().project.mode).toBe("schematic");

    expect(useCircuitStore.getState().redo()).toBe(true);
    expect(useCircuitStore.getState().project.mode).toBe("breadboard");
  });
});
