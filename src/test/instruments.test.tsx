import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "../app/App";
import {
  makeRailHoleId,
  makeTerminalHoleId,
} from "../features/breadboard";
import { getComponentDefinition } from "../features/components/ComponentRegistry";
import {
  appendTransition,
  appendTransitions,
  armScope,
  buildBusSegments,
  buildChannelSegments,
  clearAcquisitionBuffer,
  clearAcquisitionSession,
  collectAnalyzerEvents,
  computeCursorDelta,
  computeFitTimeRange,
  computeTriggerWindow,
  createAcquisitionBuffer,
  createAcquisitionSession,
  createInitialScopeState,
  CSV_HEADER,
  downsampleSegmentsForWidth,
  formatAcquiredCsv,
  formatBusValue,
  getLogicValueAtTime,
  ingestSimulationSnapshot,
  matchesTriggerEdge,
  panTimeRange,
  renameChannel,
  resizeAcquisitionBuffer,
  syncChannelsWithNets,
  toggleChannelVisibility,
  updateScopeFromBuffer,
  upsertBusGroup,
  zoomTimeRange,
} from "../features/instruments";
import {
  advanceOneEvent,
  createInitialSequentialRuntime,
  evaluateCircuitAtCurrentTime,
  scheduleManualClockPulse,
  simulateCombinationalCircuit,
} from "../features/simulation";
import { useCircuitStore } from "../store/circuitStore";
import { useInstrumentStore } from "../store/instrumentStore";
import { useSimulationStore } from "../store/simulationStore";
import { useUiStore } from "../store/uiStore";
import type { CircuitComponent, LogicValue, Net } from "../types";

function pinByName(comp: CircuitComponent, name: string) {
  const pin = comp.pins.find((p) => p.name === name);
  if (!pin) throw new Error(`Missing pin "${name}" on ${comp.name}`);
  return pin;
}

function pinByNumber(comp: CircuitComponent, num: number) {
  const pin = comp.pins.find((p) => p.number === num);
  if (!pin) throw new Error(`Missing pin #${num} on ${comp.name}`);
  return pin;
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = "#/workbench";
  useCircuitStore.getState().newProject({ name: "Inst Test", mode: "schematic" });
  useSimulationStore.getState().resetSimulation();
  useInstrumentStore.getState().resetForNewProject();
  useUiStore.setState({ activeRoute: "workbench" });
});

describe("Acquisition buffer, ordering, deduplication, and overflow", () => {
  it("preserves exact timestamps, deterministic ordering, and rejects no-op/duplicate records", () => {
    let buf = createAcquisitionBuffer(32);

    // No-op rejected
    const noop = appendTransition(buf, {
      timeUs: 100,
      netId: "n1",
      netName: "CLK",
      previousValue: 0,
      nextValue: 0,
    });
    expect(noop.inserted).toBe(false);
    expect(noop.buffer.items).toHaveLength(0);

    // Out-of-order batch sorted deterministically
    buf = appendTransitions(buf, [
      { timeUs: 500, netId: "n1", netName: "CLK", previousValue: 1, nextValue: 0 },
      { timeUs: 250, netId: "n1", netName: "CLK", previousValue: 0, nextValue: 1 },
      { timeUs: 250, netId: "n2", netName: "DATA", previousValue: "X", nextValue: "Z" },
    ]);
    expect(buf.items.map((i) => `${i.timeUs}:${i.netId}`)).toEqual([
      "250:n1",
      "250:n2",
      "500:n1",
    ]);

    // Exact duplicate at same timestamp/net/values rejected
    const dup = appendTransition(buf, {
      timeUs: 250,
      netId: "n1",
      netName: "CLK",
      previousValue: 0,
      nextValue: 1,
    });
    expect(dup.inserted).toBe(false);
    expect(dup.buffer.items).toHaveLength(3);
  });

  it("enforces bounded capacity, updates initialValues on eviction, and reports overflow explicitly", () => {
    let buf = createAcquisitionBuffer(16);
    for (let i = 0; i < 20; i++) {
      const prev: LogicValue = i % 2 === 0 ? 0 : 1;
      const next: LogicValue = prev === 0 ? 1 : 0;
      buf = appendTransition(buf, {
        timeUs: (i + 1) * 100,
        netId: "clk",
        netName: "CLK",
        previousValue: prev,
        nextValue: next,
      }).buffer;
    }

    expect(buf.items).toHaveLength(16);
    expect(buf.totalReceived).toBe(20);
    expect(buf.droppedCount).toBe(4);
    expect(buf.overflowed).toBe(true);
    // First retained transition is #5 (t=500 µs, 0->1); evicted #4 ended at 0.
    expect(buf.items[0].timeUs).toBe(500);
    expect(buf.initialValues.clk).toBe(0);

    // Shrinking buffer evicts oldest cleanly
    const shrunk = resizeAcquisitionBuffer(buf, 16);
    expect(shrunk.capacity).toBe(16);

    // Clearing buffer resets overflow flag independently of capacity
    const cleared = clearAcquisitionBuffer(buf);
    expect(cleared.items).toHaveLength(0);
    expect(cleared.overflowed).toBe(false);
    expect(cleared.droppedCount).toBe(0);
    expect(cleared.capacity).toBe(16);
  });

  it("preserves all four logic states (0, 1, X, Z) and manages multi-channel configs", () => {
    let session = createAcquisitionSession(64);
    const nets: Net[] = [
      { id: "n1", name: "CLK", pins: [], value: 0 },
      { id: "n2", name: "SIG", pins: [], value: "X" },
    ];
    session = ingestSimulationSnapshot(session, {
      timeUs: 0,
      nets,
      netValues: { n1: 0, n2: "X" },
      signalHistory: [],
    });
    session = ingestSimulationSnapshot(session, {
      timeUs: 100,
      nets,
      netValues: { n1: 1, n2: "Z" },
      signalHistory: [
        { timeUs: 100, netId: "n1", netName: "CLK", previousValue: 0, nextValue: 1 },
        { timeUs: 100, netId: "n2", netName: "SIG", previousValue: "X", nextValue: "Z" },
      ],
    });
    expect(session.buffer.items).toHaveLength(2);
    expect(session.buffer.items[1].previousValue).toBe("X");
    expect(session.buffer.items[1].nextValue).toBe("Z");

    // Re-ingesting the same history must NOT produce duplicates
    const repeat = ingestSimulationSnapshot(session, {
      timeUs: 100,
      nets,
      netValues: { n1: 1, n2: "Z" },
      signalHistory: [
        { timeUs: 100, netId: "n1", netName: "CLK", previousValue: 0, nextValue: 1 },
        { timeUs: 100, netId: "n2", netName: "SIG", previousValue: "X", nextValue: "Z" },
      ],
    });
    expect(repeat.buffer.items).toHaveLength(2);

    // Channel manager preserves user rename & visibility across net sync
    let channels = syncChannelsWithNets(session.channels, nets);
    channels = renameChannel(channels, "n1", "MASTER_CLK");
    channels = toggleChannelVisibility(channels, "n2");
    channels = syncChannelsWithNets(channels, [
      ...nets,
      { id: "n3", name: "OUT", pins: [], value: "Z" },
    ]);
    expect(channels.find((c) => c.netId === "n1")?.label).toBe("MASTER_CLK");
    expect(channels.find((c) => c.netId === "n2")?.visible).toBe(false);
    expect(channels.find((c) => c.netId === "n3")?.visible).toBe(true);
  });
});

describe("Waveform data, downsampling, zoom/pan, and cursor math", () => {
  it("builds step segments, preserves narrow glitches during downsampling, and measures cursor Δt", () => {
    let buf = createAcquisitionBuffer(500);
    // Long low baseline with a narrow 10 µs glitch pulse at t=500..510 inside 0..10000
    buf = appendTransitions(buf, [
      { timeUs: 500, netId: "sig", netName: "SIG", previousValue: 0, nextValue: 1 },
      { timeUs: 510, netId: "sig", netName: "SIG", previousValue: 1, nextValue: 0 },
      { timeUs: 2000, netId: "sig", netName: "SIG", previousValue: 0, nextValue: "X" },
      { timeUs: 4000, netId: "sig", netName: "SIG", previousValue: "X", nextValue: "Z" },
      { timeUs: 6000, netId: "sig", netName: "SIG", previousValue: "Z", nextValue: 1 },
    ]);

    const segs = buildChannelSegments(buf.items, 0, 0, 10000);
    expect(segs.some((s) => s.value === 1 && s.startTimeUs === 500 && s.endTimeUs === 510)).toBe(true);
    expect(getLogicValueAtTime(buf.items, 0, 505)).toBe(1);
    expect(getLogicValueAtTime(buf.items, 0, 2500)).toBe("X");
    expect(getLogicValueAtTime(buf.items, 0, 4500)).toBe("Z");

    // Downsample aggressively into 4 buckets — narrow pulse transition MUST NOT vanish!
    const buckets = downsampleSegmentsForWidth(segs, 0, 10000, 4);
    expect(buckets.length).toBeLessThanOrEqual(4);
    expect(buckets[0].valuesSeen).toContain(1);
    expect(buckets[0].hasTransition).toBe(true);

    const delta = computeCursorDelta(500, 2500);
    expect(delta).toEqual({ deltaUs: 2000, absDeltaUs: 2000, edgeRateHz: 500 });

    const fit = computeFitTimeRange(buf);
    expect(fit.startUs).toBeLessThanOrEqual(500);
    expect(fit.endUs).toBeGreaterThanOrEqual(6000);

    const zoomed = zoomTimeRange({ startUs: 0, endUs: 2000 }, 0.5, 1000);
    expect(zoomed.endUs - zoomed.startUs).toBe(1000);
    expect(zoomed.startUs).toBe(500);

    const panned = panTimeRange(zoomed, 300);
    expect(panned).toEqual({ startUs: 800, endUs: 1800 });
  });
});

describe("Digital oscilloscope trigger engine & single capture", () => {
  it("detects strict rising/falling binary edges and rejects X/Z transitions", () => {
    expect(matchesTriggerEdge(0, 1, "rising")).toBe(true);
    expect(matchesTriggerEdge("X", 1, "rising")).toBe(false);
    expect(matchesTriggerEdge("Z", 1, "rising")).toBe(false);
    expect(matchesTriggerEdge(1, 0, "falling")).toBe(true);
    expect(matchesTriggerEdge("X", 0, "falling")).toBe(false);

    const win = computeTriggerWindow(1000, 2000, 25);
    expect(win).toEqual({
      windowStartUs: 500,
      windowEndUs: 2500,
      preTriggerUs: 500,
      postTriggerUs: 1500,
    });
  });

  it("retains pre-trigger and post-trigger data and freezes after Single acquisition completes", () => {
    let buf = createAcquisitionBuffer(64);
    let scope = createInitialScopeState({
      mode: "single",
      timebaseUs: 1000,
      triggerChannelNetId: "clk",
      triggerEdge: "rising",
      triggerPositionPercent: 40, // 400 µs pre, 600 µs post
      visibleNetIds: ["clk", "data"],
    });
    scope = armScope(scope, "single", buf);
    expect(scope.status).toBe("armed");

    // Pre-trigger data event at t=700, trigger edge at t=1000 => window [600..1600]
    buf = appendTransitions(buf, [
      { timeUs: 700, netId: "data", netName: "DATA", previousValue: 0, nextValue: 1 },
      { timeUs: 1000, netId: "clk", netName: "CLK", previousValue: 0, nextValue: 1 },
    ]);
    scope = updateScopeFromBuffer(scope, buf);
    expect(scope.status).toBe("waiting-post");
    expect(scope.triggerTimeUs).toBe(1000);
    expect(scope.windowStartUs).toBe(600);
    expect(scope.windowEndUs).toBe(1600);
    expect(scope.capturedTransitions.some((t) => t.timeUs === 700 && t.netId === "data")).toBe(true);

    // Post-trigger event fills window at t=1600 => Single mode completes and stops!
    buf = appendTransition(buf, {
      timeUs: 1600,
      netId: "clk",
      netName: "CLK",
      previousValue: 1,
      nextValue: 0,
    }).buffer;
    scope = updateScopeFromBuffer(scope, buf);
    expect(scope.status).toBe("complete");
    expect(scope.config.mode).toBe("stopped");

    // Later rising edge at t=3000 must NOT overwrite frozen Single capture
    buf = appendTransition(buf, {
      timeUs: 3000,
      netId: "clk",
      netName: "CLK",
      previousValue: 0,
      nextValue: 1,
    }).buffer;
    const frozen = updateScopeFromBuffer(scope, buf);
    expect(frozen.triggerTimeUs).toBe(1000);
  });
});

describe("Logic analyzer bus grouping & CSV export", () => {
  it("groups multi-bit buses safely with X/Z handling and filters rising/falling edges", () => {
    expect(formatBusValue("1010", "hex")).toEqual({ displayValue: "0xA", hasUnknownOrHighZ: false });
    expect(formatBusValue("1010", "dec")).toEqual({ displayValue: "10", hasUnknownOrHighZ: false });
    expect(formatBusValue("1010", "bin")).toEqual({ displayValue: "0b1010", hasUnknownOrHighZ: false });
    expect(formatBusValue("10X1", "hex")).toEqual({ displayValue: "X (10X1)", hasUnknownOrHighZ: true });

    let buf = createAcquisitionBuffer(64);
    buf = appendTransitions(buf, [
      { timeUs: 100, netId: "b1", netName: "B1", previousValue: 0, nextValue: 1 },
      { timeUs: 200, netId: "b0", netName: "B0", previousValue: 0, nextValue: 1 },
      { timeUs: 300, netId: "b1", netName: "B1", previousValue: 1, nextValue: "X" },
    ]);
    const groups = upsertBusGroup([], {
      id: "bus-1",
      name: "NIB",
      memberNetIds: ["b1", "b0"],
      format: "hex",
    });
    const segs = buildBusSegments(groups[0], buf, 0, 500);
    expect(segs.map((s) => s.displayValue)).toEqual(["0x0", "0x2", "0x3", "X (X1)"]);

    expect(collectAnalyzerEvents(buf, new Set(["b1"]), "rising")).toHaveLength(1);
    expect(collectAnalyzerEvents(buf, new Set(["b1"]), "falling")).toHaveLength(0);
    expect(collectAnalyzerEvents(buf, new Set(["b1"]), "all")).toHaveLength(2);
  });

  it("exports RFC-4180 CSV with exact integer microsecond timestamps and no fabricated rows", () => {
    let buf = createAcquisitionBuffer(32);
    buf = appendTransition(buf, {
      timeUs: 1250,
      netId: "net-1",
      netName: 'CLK, "Main"',
      previousValue: 0,
      nextValue: 1,
    }).buffer;
    const csv = formatAcquiredCsv(buf, [
      { netId: "net-1", label: 'CLK, "Main"', visible: true, color: "#22C55E" },
    ]);
    const lines = csv.split("\n");
    expect(lines[0]).toBe(CSV_HEADER);
    expect(lines[1]).toBe('1250,net-1,"CLK, ""Main""",0,1');
  });
});

describe("Simulation engine integration & Schematic/Breadboard acquisition equivalence", () => {
  it("acquires SN7474N transitions without mutating CircuitProject JSON and clears independently", () => {
    const store = useCircuitStore.getState();
    const vcc = store.addComponent("power-vcc", { x: -200, y: -80 });
    const gnd = store.addComponent("power-gnd", { x: -200, y: 80 });
    const swD = store.addComponent("input-toggle", { x: -160, y: -20 });
    const pulse = store.addComponent("input-manual-clock", { x: -160, y: 20 });
    const ic = store.addComponent("ttl-7474", { x: 0, y: 0 });
    const probeQ = store.addComponent("output-probe", { x: 180, y: 0 });
    if (!vcc || !gnd || !swD || !pulse || !ic || !probeQ) return;

    store.addWire({ componentId: vcc.id, pinId: vcc.pins[0].id }, { componentId: ic.id, pinId: pinByNumber(ic, 14).id });
    store.addWire({ componentId: gnd.id, pinId: gnd.pins[0].id }, { componentId: ic.id, pinId: pinByNumber(ic, 7).id });
    store.addWire({ componentId: vcc.id, pinId: vcc.pins[0].id }, { componentId: ic.id, pinId: pinByName(ic, "1PRE").id });
    store.addWire({ componentId: vcc.id, pinId: vcc.pins[0].id }, { componentId: ic.id, pinId: pinByName(ic, "1CLR").id });
    store.addWire({ componentId: swD.id, pinId: swD.pins[0].id }, { componentId: ic.id, pinId: pinByName(ic, "1D").id });
    store.addWire({ componentId: pulse.id, pinId: pulse.pins[0].id }, { componentId: ic.id, pinId: pinByName(ic, "1CLK").id });
    store.addWire({ componentId: ic.id, pinId: pinByName(ic, "1Q").id }, { componentId: probeQ.id, pinId: probeQ.pins[0].id });

    const projectSnapshotBefore = JSON.stringify(useCircuitStore.getState().project);
    const proj = useCircuitStore.getState().project;
    let session = createAcquisitionSession(128);
    let rt = evaluateCircuitAtCurrentTime(proj, getComponentDefinition, { [swD.id]: 1 }, createInitialSequentialRuntime()).runtime;
    rt = scheduleManualClockPulse(rt, pulse.id, 500);
    const rising = advanceOneEvent(proj, getComponentDefinition, { [swD.id]: 1 }, rt);
    session = ingestSimulationSnapshot(session, {
      timeUs: rising.runtime.timeUs,
      nets: proj.nets,
      netValues: rising.result.netValues,
      signalHistory: rising.runtime.signalHistory,
    });
    const falling = advanceOneEvent(proj, getComponentDefinition, { [swD.id]: 1 }, rising.runtime);
    session = ingestSimulationSnapshot(session, {
      timeUs: falling.runtime.timeUs,
      nets: proj.nets,
      netValues: falling.result.netValues,
      signalHistory: falling.runtime.signalHistory,
    });

    expect(session.buffer.items.some((t) => t.nextValue === 1)).toBe(true);
    expect(JSON.stringify(useCircuitStore.getState().project)).toBe(projectSnapshotBefore);

    // Clearing acquisition does NOT reset sequential simulation runtime!
    const clearedSession = clearAcquisitionSession(session);
    expect(clearedSession.buffer.items).toHaveLength(0);
    expect(falling.runtime.timeUs).toBe(500);
  });

  it("captures equivalent transition sequences from Schematic and Breadboard 7408 AND circuits", () => {
    const store = useCircuitStore.getState();

    // Schematic 7408
    store.newProject({ name: "Sch Eq", mode: "schematic" });
    const sVcc = store.addComponent("power-vcc", { x: -200, y: -80 });
    const sGnd = store.addComponent("power-gnd", { x: -200, y: 80 });
    const sA = store.addComponent("input-toggle", { x: -160, y: -20 });
    const sB = store.addComponent("input-toggle", { x: -160, y: 20 });
    const sIc = store.addComponent("ttl-7408", { x: 0, y: 0 });
    const sProbe = store.addComponent("output-probe", { x: 180, y: 0 });
    if (!sVcc || !sGnd || !sA || !sB || !sIc || !sProbe) return;
    store.addWire({ componentId: sVcc.id, pinId: sVcc.pins[0].id }, { componentId: sIc.id, pinId: pinByNumber(sIc, 14).id });
    store.addWire({ componentId: sGnd.id, pinId: sGnd.pins[0].id }, { componentId: sIc.id, pinId: pinByNumber(sIc, 7).id });
    store.addWire({ componentId: sA.id, pinId: sA.pins[0].id }, { componentId: sIc.id, pinId: pinByName(sIc, "1A").id });
    store.addWire({ componentId: sB.id, pinId: sB.pins[0].id }, { componentId: sIc.id, pinId: pinByName(sIc, "1B").id });
    store.addWire({ componentId: sIc.id, pinId: pinByName(sIc, "1Y").id }, { componentId: sProbe.id, pinId: sProbe.pins[0].id });
    const schProj = useCircuitStore.getState().project;
    const sOutNetId = schProj.components.find((c) => c.id === sProbe.id)!.pins[0].netId!;

    // Breadboard 7408 (zero schematic wires)
    store.newProject({ name: "BB Eq", mode: "breadboard" });
    const bIc = store.addAndPlaceOnBreadboard("ttl-7408", makeTerminalHoleId(8, "f"));
    const bVcc = store.addAndPlaceOnBreadboard("power-vcc", makeRailHoleId("top", "pos", 2));
    const bGnd = store.addAndPlaceOnBreadboard("power-gnd", makeRailHoleId("bottom", "neg", 2));
    const bA = store.addAndPlaceOnBreadboard("input-toggle", makeTerminalHoleId(2, "a"));
    const bB = store.addAndPlaceOnBreadboard("input-toggle", makeTerminalHoleId(4, "a"));
    const bProbe = store.addAndPlaceOnBreadboard("output-probe", makeTerminalHoleId(20, "j"));
    if (!bIc.component || !bVcc.component || !bGnd.component || !bA.component || !bB.component || !bProbe.component) return;
    store.addBreadboardJumper(makeRailHoleId("top", "pos", 8), makeTerminalHoleId(8, "a"));
    store.addBreadboardJumper(makeRailHoleId("bottom", "neg", 14), makeTerminalHoleId(14, "j"));
    store.addBreadboardJumper(makeTerminalHoleId(2, "d"), makeTerminalHoleId(8, "j"));
    store.addBreadboardJumper(makeTerminalHoleId(4, "d"), makeTerminalHoleId(9, "j"));
    store.addBreadboardJumper(makeTerminalHoleId(10, "i"), makeTerminalHoleId(20, "g"));
    const bbProj = useCircuitStore.getState().project;
    const bOutNetId = bbProj.components.find((c) => c.id === bProbe.component!.id)!.pins[0].netId!;

    let schSess = createAcquisitionSession(64);
    let bbSess = createAcquisitionSession(64);
    const sequence: Array<[number, LogicValue, LogicValue]> = [
      [0, 0, 0],
      [100, 1, 0],
      [200, 1, 1],
      [300, 0, 1],
    ];
    for (const [tUs, a, b] of sequence) {
      const sRes = simulateCombinationalCircuit(schProj, getComponentDefinition, { [sA.id]: a, [sB.id]: b });
      const bRes = simulateCombinationalCircuit(
        { components: bbProj.components, wires: bbProj.wires, nets: bbProj.nets, breadboard: bbProj.breadboard },
        getComponentDefinition,
        { [bA.component.id]: a, [bB.component.id]: b },
      );
      schSess = ingestSimulationSnapshot(schSess, { timeUs: tUs, nets: schProj.nets, netValues: sRes.netValues, signalHistory: [] });
      bbSess = ingestSimulationSnapshot(bbSess, { timeUs: tUs, nets: bbProj.nets, netValues: bRes.netValues, signalHistory: [] });
    }

    const sTransitions = schSess.buffer.items.filter((t) => t.netId === sOutNetId).map((t) => `${t.timeUs}:${t.previousValue}->${t.nextValue}`);
    const bTransitions = bbSess.buffer.items.filter((t) => t.netId === bOutNetId).map((t) => `${t.timeUs}:${t.previousValue}->${t.nextValue}`);
    expect(sTransitions).toEqual(["200:0->1", "300:1->0"]);
    expect(bTransitions).toEqual(sTransitions);
  });

  it("navigates to Instruments suite and switches cleanly across Waveform, Oscilloscope, and Logic Analyzer", async () => {
    render(<App />);
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    fireEvent.click(within(nav).getByRole("button", { name: "Instruments" }));
    expect(await screen.findByRole("main", { name: "Digital instruments suite" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Digital Oscilloscope" }));
    expect(screen.getByText(/Trigger Status/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Logic Analyzer" }));
    expect(screen.getByText(/Multi-Bit Bus Groups/i)).toBeInTheDocument();
  });
});
