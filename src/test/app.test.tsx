import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "../app/App";
import { useCircuitStore } from "../store/circuitStore";
import { useSimulationStore } from "../store/simulationStore";
import { useUiStore } from "../store/uiStore";

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = "#/workbench";
  useCircuitStore.getState().newProject({ name: "Untitled Circuit", mode: "schematic" });
  useSimulationStore.getState().resetSimulation();
  useUiStore.setState({
    activeRoute: "workbench",
    leftSidebarOpen: true,
    rightSidebarOpen: true,
    bottomPanelOpen: true,
    activeBottomTab: "console",
    librarySearch: "",
    selectedCatalogType: null,
    selectedComponentIds: [],
    selectedWireIds: [],
    activeWireSource: null,
    hoveredPin: null,
    inspectedPin: null,
    highlightedUnit: null,
    zoom: 100,
    activeTool: "select",
    userGuideOpen: false,
  });
});

describe("DEVL Milestone 1 Dashboard", () => {
  it("renders all primary engineering dashboard regions", () => {
    render(<App />);
    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Component library" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Circuit workspace" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Properties inspector" })).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Simulation toolbar and panel" }),
    ).toBeInTheDocument();
  });

  it("enables simulation toolbar controls and runs a live Switch -> NOT -> Probe circuit", () => {
    render(<App />);
    const simDock = screen.getByRole("region", { name: "Simulation toolbar and panel" });
    expect(within(simDock).getByRole("button", { name: "Run simulation" })).toBeEnabled();
    expect(within(simDock).getByRole("button", { name: "Step simulation" })).toBeEnabled();
    expect(within(simDock).getByText(/Engine Idle/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Place Toggle Switch" }));
    fireEvent.click(screen.getByRole("button", { name: "Place NOT Gate" }));
    fireEvent.click(screen.getByRole("button", { name: "Place Logic Probe" }));

    const [sw, gate, probe] = useCircuitStore.getState().project.components;
    act(() => {
      useCircuitStore.getState().addWire(
        { componentId: sw.id, pinId: sw.pins[0].id },
        { componentId: gate.id, pinId: gate.pins[0].id },
      );
      useCircuitStore.getState().addWire(
        { componentId: gate.id, pinId: gate.pins[1].id },
        { componentId: probe.id, pinId: probe.pins[0].id },
      );
    });

    // Run simulation: default SW=0 -> NOT(0)=1 -> Probe=1
    fireEvent.click(within(simDock).getByRole("button", { name: "Run simulation" }));
    expect(useSimulationStore.getState().result?.probeValues[probe.id]).toBe(1);
    expect(within(simDock).getByText(/Running/i)).toBeInTheDocument();

    // Toggle switch runtime input -> NOT(1)=0 -> Probe=0
    const swToggle = screen.getByTestId(`switch-toggle-${sw.id}`);
    fireEvent.click(swToggle);
    expect(useSimulationStore.getState().result?.probeValues[probe.id]).toBe(0);

    // Open Signals & Nets tab to inspect live values (both the output net and probe show 0 (LOW))
    fireEvent.click(within(simDock).getByRole("tab", { name: "Signals & Nets" }));
    expect(within(simDock).getAllByText("0 (LOW)").length).toBeGreaterThanOrEqual(2);

    // Reset clears runtime snapshot
    fireEvent.click(within(simDock).getByRole("button", { name: "Reset simulation" }));
    expect(useSimulationStore.getState().result).toBeNull();
    expect(within(simDock).getByText(/Engine Idle/i)).toBeInTheDocument();
  });

  it("searches components and inspects 7476 pinout in the Properties Inspector", () => {
    render(<App />);
    const searchInput = screen.getByRole("textbox", { name: "Search components" });
    fireEvent.change(searchInput, { target: { value: "7476" } });

    const icButton = screen.getByRole("button", { name: /^7476 Dual JK FF/i });
    fireEvent.click(icButton);

    const inspector = screen.getByRole("complementary", { name: "Properties inspector" });
    expect(within(inspector).getByText("DIP-16 TOP VIEW")).toBeInTheDocument();
    expect(within(inspector).getByText(/VCC = 5, GND = 13/)).toBeInTheDocument();
  });

  it("switches between Schematic and Breadboard modes cleanly", () => {
    render(<App />);
    const breadboardBtn = screen.getByRole("button", { name: "Breadboard" });
    fireEvent.click(breadboardBtn);

    expect(screen.getByText(/Breadboard Workspace/i)).toBeInTheDocument();
    expect(useCircuitStore.getState().project.mode).toBe("breadboard");
  });

  it("navigates to Catalog and Roadmap views via primary navigation", async () => {
    render(<App />);
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    fireEvent.click(within(nav).getByRole("button", { name: "Catalog" }));
    expect(await screen.findByRole("heading", { name: "Component Catalog" })).toBeInTheDocument();

    fireEvent.click(within(nav).getByRole("button", { name: "Roadmap" }));
    expect(
      await screen.findByRole("heading", { name: /Development Roadmap/i }),
    ).toBeInTheDocument();
  });

  it("places a component from the library, rotates it, updates inspector, and deletes it", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Place AND Gate" }));

    expect(useCircuitStore.getState().project.components).toHaveLength(1);
    const inspector = screen.getByRole("complementary", { name: "Properties inspector" });
    expect(within(inspector).getByText("Component Instance")).toBeInTheDocument();
    expect(within(inspector).getByDisplayValue("G1")).toBeInTheDocument();

    fireEvent.click(within(inspector).getByRole("button", { name: "Rotate component 90 degrees" }));
    expect(useCircuitStore.getState().project.components[0].rotation).toBe(90);

    fireEvent.click(within(inspector).getByRole("button", { name: "Delete Component" }));
    expect(useCircuitStore.getState().project.components).toHaveLength(0);
    expect(within(inspector).getByText("Properties Inspector")).toBeInTheDocument();
  });

  it("wires two placed components by clicking pins on the SVG canvas and shows net info", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Place Toggle Switch" }));
    fireEvent.click(screen.getByRole("button", { name: "Place NOT Gate" }));

    const [sw, gate] = useCircuitStore.getState().project.components;
    const svg = screen.getByTestId("schematic-svg");
    const srcHit = svg.querySelector(`[data-pin-id="${sw.pins[0].id}"] circle.cursor-crosshair`);
    const dstHit = svg.querySelector(`[data-pin-id="${gate.pins[0].id}"] circle.cursor-crosshair`);
    expect(srcHit && dstHit).toBeTruthy();

    if (srcHit && dstHit) {
      fireEvent.click(srcHit);
      fireEvent.click(dstHit);
    }

    const state = useCircuitStore.getState().project;
    expect(state.wires).toHaveLength(1);
    expect(state.nets).toHaveLength(1);
    const inspector = screen.getByRole("complementary", { name: "Properties inspector" });
    expect(within(inspector).getByText("Wire & Net")).toBeInTheDocument();
    expect(within(inspector).getByText("2 connected pins")).toBeInTheDocument();
  });

  it("opens dedicated TTL IC Inspector and highlights pins when clicking an internal unit or pin", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Place 7408 Quad AND" }));

    const inspector = screen.getByRole("complementary", { name: "Properties inspector" });
    expect(within(inspector).getByText("TTL IC Inspector")).toBeInTheDocument();
    expect(within(inspector).getAllByText(/SDLS033/).length).toBeGreaterThanOrEqual(1);
    expect(within(inspector).getByText(/VCC 14 · GND 7/)).toBeInTheDocument();

    // Click internal Gate 1 card => highlights its pins on state
    fireEvent.click(within(inspector).getByRole("button", { name: /Gate 1/i }));
    const ic = useCircuitStore.getState().project.components[0];
    expect(useUiStore.getState().highlightedUnit).toEqual({
      componentId: ic.id,
      unitId: "gate-1",
    });

    // Click physical pin row #6 (2Y) inside pin configuration table => identifies owning unit Gate 2
    const table = within(inspector).getByRole("table");
    const pin6Row = within(table).getByText("2Y").closest("tr");
    expect(pin6Row).not.toBeNull();
    if (pin6Row) fireEvent.click(pin6Row);
    expect(useUiStore.getState().inspectedPin).toEqual({
      componentId: ic.id,
      pinNumber: 6,
    });
    expect(useUiStore.getState().highlightedUnit).toEqual({
      componentId: ic.id,
      unitId: "gate-2",
    });
    expect(within(inspector).getByText(/Belongs to Gate 2/)).toBeInTheDocument();
  });

  it("toggles between Dark and Light mode and shows About the Interface on startup", () => {
    render(<App />);
    const inspector = screen.getByRole("complementary", { name: "Properties inspector" });
    expect(within(inspector).getByText("About the Interface")).toBeInTheDocument();
    expect(screen.queryByText(/Schematic Workspace · Empty/i)).not.toBeInTheDocument();

    const lightBtn = screen.getByRole("button", { name: "Switch to Light Mode" });
    fireEvent.click(lightBtn);
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");

    const darkBtn = screen.getByRole("button", { name: "Switch to Dark Mode" });
    fireEvent.click(darkBtn);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("stops wire drawing cleanly on double-click without spawning a Logic Probe", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Place Toggle Switch" }));
    const [sw] = useCircuitStore.getState().project.components;
    const svg = screen.getByTestId("schematic-svg");
    const srcHit = svg.querySelector(`[data-pin-id="${sw.pins[0].id}"] circle.cursor-crosshair`);
    expect(srcHit).toBeTruthy();
    if (srcHit) fireEvent.click(srcHit);
    expect(useUiStore.getState().activeWireSource).not.toBeNull();

    const viewport = screen.getByTestId("workspace-viewport");
    fireEvent.doubleClick(viewport, { clientX: 400, clientY: 260 });

    expect(useUiStore.getState().activeWireSource).toBeNull();
    expect(useCircuitStore.getState().project.components).toHaveLength(1);
    expect(
      useCircuitStore.getState().project.components.some((c) => c.type === "output-probe"),
    ).toBe(false);
    expect(screen.getByRole("status")).toHaveTextContent(/Wire stopped/i);
  });

  it("opens the User Guide from the top bar and ? shortcut and switches tabs", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Open User Guide" }));
    const dialog = screen.getByRole("dialog", { name: "DEVL User Guide" });
    expect(dialog).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("tab", { name: "Wiring & Editing" }));
    expect(within(dialog).getByText(/No stray probes are automatically spawned/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("tab", { name: "Shortcuts & Tips" }));
    expect(within(dialog).getByText(/Stop active wire drawing cleanly/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog", { name: "DEVL User Guide" })).not.toBeInTheDocument();

    // Reopen via keyboard shortcut "?"
    fireEvent.keyDown(window, { key: "?" });
    expect(screen.getByRole("dialog", { name: "DEVL User Guide" })).toBeInTheDocument();
  });

  it("places a VCC power supply beside the breadboard in Breadboard mode with a clickable jack", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Breadboard" }));
    fireEvent.click(screen.getByRole("button", { name: "Place VCC Terminal" }));

    const proj = useCircuitStore.getState().project;
    expect(proj.components).toHaveLength(1);
    const vcc = proj.components[0];
    const placement = proj.breadboard.placements[vcc.id];
    expect(placement?.kind).toBe("offboard");
    expect(placement?.pinHoles).toEqual({});

    const svg = screen.getByTestId("breadboard-svg");
    expect(svg.querySelector(`[data-breadboard-offboard="${vcc.id}"]`)).not.toBeNull();
    expect(svg.querySelector(`[data-offboard-pin="PIN:${vcc.id}:${vcc.pins[0].id}"]`)).not.toBeNull();
  });

  it("renders a live glowing Seven-Segment Display in both Schematic and Breadboard modes", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Place Seven-Segment Display" }));
    const seg = useCircuitStore.getState().project.components[0];
    const inspector = screen.getByRole("complementary", { name: "Properties inspector" });
    expect(within(inspector).getByText("Seven-Segment Display")).toBeInTheDocument();
    expect(within(inspector).getByRole("button", { name: "Common Cathode" })).toBeInTheDocument();
    expect(within(inspector).getByRole("button", { name: "Common Anode" })).toBeInTheDocument();

    // Wire VCC -> a, b, c to display "7"
    fireEvent.click(screen.getByRole("button", { name: "Place VCC Terminal" }));
    const vcc = useCircuitStore.getState().project.components[1];
    act(() => {
      for (const name of ["a", "b", "c"]) {
        const pin = seg.pins.find((p) => p.name === name);
        if (pin) {
          useCircuitStore.getState().addWire(
            { componentId: vcc.id, pinId: vcc.pins[0].id },
            { componentId: seg.id, pinId: pin.id },
          );
        }
      }
      const p = useCircuitStore.getState().project;
      useSimulationStore.getState().runSimulation({
        components: p.components,
        wires: p.wires,
        nets: p.nets,
        breadboard: p.breadboard,
      });
    });

    // Re-select 7-segment display and verify decoded digit = 7
    act(() => {
      useUiStore.getState().selectComponents([seg.id], false);
    });
    expect(within(inspector).getByText("Digit: 7")).toBeInTheDocument();

    // Toggle to Common Anode -> active-low inverts segment illumination cleanly
    fireEvent.click(within(inspector).getByRole("button", { name: "Common Anode" }));
    expect(useCircuitStore.getState().project.components[0].properties.common).toBe("anode");

    // Verify Breadboard mode docks 7-segment beside the board with all 8 labeled jacks
    fireEvent.click(screen.getByRole("button", { name: "Breadboard" }));
    fireEvent.click(screen.getByRole("button", { name: "Auto-place unplaced components" }));
    const bbSvg = screen.getByTestId("breadboard-svg");
    const bbCard = bbSvg.querySelector(`[data-breadboard-offboard="${seg.id}"]`);
    expect(bbCard).not.toBeNull();
    expect(bbCard?.querySelectorAll("[data-offboard-pin]").length).toBe(8);
  });
});
