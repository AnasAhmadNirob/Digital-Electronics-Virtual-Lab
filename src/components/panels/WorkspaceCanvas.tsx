import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type WheelEvent,
} from "react";
import {
  Crosshair,
  Grid3X3,
  Hand,
  Layers,
  Magnet,
  Maximize2,
  MousePointer2,
  RotateCw,
  Spline,
  Trash2,
  Wand2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  HALF_SIZE_CONTINUOUS_CONFIG,
  HALF_SIZE_SPLIT_CONFIG,
} from "../../features/breadboard";
import { BreadboardCanvas } from "../../features/breadboard/BreadboardCanvas";
import { getComponentDefinition } from "../../features/components/ComponentRegistry";
import { buildIcPinUnitMaps, getIcDefinition } from "../../features/ics";
import {
  getComponentGeometry,
  getComponentWorldBounds,
  getPinWorldAnchor,
} from "../../features/workspace/componentLayout";
import {
  buildOrthogonalPoints,
  insertWaypointInOrder,
  normalizeRect,
  polylineLabelAnchor,
  rectsIntersect,
  screenToWorld,
  snapPosition,
  worldToScreen,
  zoomAroundCursor,
  type BendOrientation,
  type BoundsRect,
} from "../../features/workspace/geometry";
import { canConnectPins, formatPinRef, pinKey } from "../../features/workspace/netModel";
import { SchematicComponentNode } from "../../features/workspace/SchematicComponentNode";
import { WireLayer } from "../../features/workspace/WireLayer";
import {
  takeProjectSnapshot,
  useCircuitStore,
  type ProjectSnapshot,
} from "../../store/circuitStore";
import { useSimulationStore } from "../../store/simulationStore";
import { MAX_ZOOM, MIN_ZOOM, useUiStore, type AppRoute } from "../../store/uiStore";
import type { PinReference, Position } from "../../types";
import { Button } from "../common/Button";
import { cn } from "../../utils/cn";

export const DEVL_DRAG_MIME = "application/x-devl-component";

interface WorkspaceCanvasProps {
  onNavigate: (route: AppRoute) => void;
}

interface DragMoveState {
  startWorld: Position;
  origins: Record<string, Position>;
  beforeSnapshot: ProjectSnapshot;
}

export function WorkspaceCanvas({ onNavigate }: WorkspaceCanvasProps) {
  const project = useCircuitStore((s) => s.project);
  const updateSettings = useCircuitStore((s) => s.updateSettings);
  const addComponent = useCircuitStore((s) => s.addComponent);
  const moveComponentsLive = useCircuitStore((s) => s.moveComponentsLive);
  const commitSnapshotIfChanged = useCircuitStore((s) => s.commitSnapshotIfChanged);
  const rotateComponents = useCircuitStore((s) => s.rotateComponents);
  const addWire = useCircuitStore((s) => s.addWire);
  const deleteElements = useCircuitStore((s) => s.deleteElements);
  const setBreadboardConfig = useCircuitStore((s) => s.setBreadboardConfig);
  const rotateBreadboardPlacement = useCircuitStore((s) => s.rotateBreadboardPlacement);
  const autoPlaceUnplacedOnBreadboard = useCircuitStore((s) => s.autoPlaceUnplacedOnBreadboard);
  const deleteBreadboardJumper = useCircuitStore((s) => s.deleteBreadboardJumper);

  const appendLog = useSimulationStore((s) => s.appendLog);
  const runSimulation = useSimulationStore((s) => s.runSimulation);
  const simResult = useSimulationStore((s) => s.result);
  const externalInputs = useSimulationStore((s) => s.externalInputs);
  const toggleSwitchValue = useSimulationStore((s) => s.toggleSwitchValue);
  const pulseManualClock = useSimulationStore((s) => s.pulseManualClock);
  const updateWire = useCircuitStore((s) => s.updateWire);

  const activeTool = useUiStore((s) => s.activeTool);
  const setActiveTool = useUiStore((s) => s.setActiveTool);
  const zoom = useUiStore((s) => s.zoom);
  const setZoom = useUiStore((s) => s.setZoom);
  const resetZoom = useUiStore((s) => s.resetZoom);
  const selectCatalogType = useUiStore((s) => s.selectCatalogType);
  const draggedCatalogType = useUiStore((s) => s.draggedCatalogType);
  const setDraggedCatalogType = useUiStore((s) => s.setDraggedCatalogType);
  const selectedComponentIds = useUiStore((s) => s.selectedComponentIds);
  const selectedWireIds = useUiStore((s) => s.selectedWireIds);
  const selectedJumperId = useUiStore((s) => s.selectedJumperId);
  const activeJumperSourceHoleId = useUiStore((s) => s.activeJumperSourceHoleId);
  const setActiveJumperSourceHole = useUiStore((s) => s.setActiveJumperSourceHole);
  const selectComponents = useUiStore((s) => s.selectComponents);
  const selectWires = useUiStore((s) => s.selectWires);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const activeWireSource = useUiStore((s) => s.activeWireSource);
  const activeWireWaypoints = useUiStore((s) => s.activeWireWaypoints);
  const setActiveWireSource = useUiStore((s) => s.setActiveWireSource);
  const addActiveWireWaypoint = useUiStore((s) => s.addActiveWireWaypoint);
  const popActiveWireWaypoint = useUiStore((s) => s.popActiveWireWaypoint);
  const hoveredPin = useUiStore((s) => s.hoveredPin);
  const setHoveredPin = useUiStore((s) => s.setHoveredPin);
  const inspectedPin = useUiStore((s) => s.inspectedPin);
  const setInspectedPin = useUiStore((s) => s.setInspectedPin);
  const highlightedUnit = useUiStore((s) => s.highlightedUnit);
  const setHighlightedUnit = useUiStore((s) => s.setHighlightedUnit);
  const rightSidebarOpen = useUiStore((s) => s.rightSidebarOpen);
  const toggleRightSidebar = useUiStore((s) => s.toggleRightSidebar);
  const setMobileRightDrawerOpen = useUiStore((s) => s.setMobileRightDrawerOpen);

  const [pan, setPan] = useState<Position>({ x: 0, y: 0 });
  const [viewportSize, setViewportSize] = useState({ width: 800, height: 500 });
  const [cursorWorld, setCursorWorld] = useState<Position | null>(null);
  const [rawCursorWorld, setRawCursorWorld] = useState<Position | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [marquee, setMarquee] = useState<{ start: Position; current: Position } | null>(null);
  const [dropGhost, setDropGhost] = useState<{ type: string; position: Position } | null>(null);
  const [draggingBend, setDraggingBend] = useState<{
    wireId: string;
    index: number;
    position: Position;
  } | null>(null);
  const [bendOrientation, setBendOrientation] = useState<BendOrientation | null>(null);

  const panOriginRef = useRef<{ x: number; y: number; startPanX: number; startPanY: number } | null>(
    null,
  );
  const dragMoveRef = useRef<DragMoveState | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  const isSchematic = project.mode === "schematic";
  const scale = zoom / 100;
  const gridSize = project.settings.gridSize;
  const majorGrid = gridSize * 5;
  const selectedCompSet = useMemo(() => new Set(selectedComponentIds), [selectedComponentIds]);
  const hasBreadboardRotateTarget =
    !isSchematic &&
    selectedComponentIds.length === 1 &&
    Boolean(project.breadboard.placements[selectedComponentIds[0]]);
  const placedCount = Object.keys(project.breadboard.placements).length;
  const unplacedCount = project.components.length - placedCount;
  const hasSelection =
    selectedComponentIds.length > 0 ||
    selectedWireIds.length > 0 ||
    Boolean(selectedJumperId);

  // Track connected pins for visual terminal rings.
  const connectedPinKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const wire of project.wires) {
      keys.add(pinKey(wire.source));
      keys.add(pinKey(wire.target));
    }
    return keys;
  }, [project.wires]);

  // Magnetic snap target: nearest valid connectable pin within snap radius while wiring.
  const magneticPin = useMemo<PinReference | null>(() => {
    if (!isSchematic || !activeWireSource || !rawCursorWorld || hoveredPin) return null;
    let bestPin: PinReference | null = null;
    let bestDist = Infinity;
    for (const comp of project.components) {
      const snapRadius = comp.pins.length >= 8 ? 13 : 24;
      for (const pin of comp.pins) {
        if (comp.id === activeWireSource.componentId && pin.id === activeWireSource.pinId) continue;
        const anchor = getPinWorldAnchor(comp, pin.id);
        if (!anchor) continue;
        const dist = Math.hypot(
          rawCursorWorld.x - anchor.position.x,
          rawCursorWorld.y - anchor.position.y,
        );
        if (dist <= snapRadius && dist < bestDist) {
          const check = canConnectPins(project.components, project.wires, activeWireSource, {
            componentId: comp.id,
            pinId: pin.id,
          });
          if (check.ok) {
            bestDist = dist;
            bestPin = { componentId: comp.id, pinId: pin.id };
          }
        }
      }
    }
    return bestPin;
  }, [isSchematic, activeWireSource, rawCursorWorld, hoveredPin, project.components, project.wires]);

  // Automatically bend following the user's pointer direction unless flipped manually via Tab/button.
  const effectiveBendOrientation = useMemo<BendOrientation>(() => {
    if (bendOrientation !== null) return bendOrientation;
    if (!activeWireSource || !rawCursorWorld) return "horizontal";
    let origin: Position | null = null;
    if (activeWireWaypoints.length > 0) {
      origin = activeWireWaypoints[activeWireWaypoints.length - 1];
    } else {
      const srcComp = project.components.find((c) => c.id === activeWireSource.componentId);
      origin = srcComp ? (getPinWorldAnchor(srcComp, activeWireSource.pinId)?.position ?? null) : null;
    }
    if (!origin) return "horizontal";
    const dx = Math.abs(rawCursorWorld.x - origin.x);
    const dy = Math.abs(rawCursorWorld.y - origin.y);
    return dx >= dy ? "horizontal" : "vertical";
  }, [bendOrientation, activeWireSource, activeWireWaypoints, rawCursorWorld, project.components]);

  // Track whether hovered pin would form an invalid wire target.
  const invalidTargetPinKey = useMemo(() => {
    if (!activeWireSource || !hoveredPin) return null;
    const result = canConnectPins(project.components, project.wires, activeWireSource, hoveredPin);
    return result.ok ? null : pinKey(hoveredPin);
  }, [activeWireSource, hoveredPin, project.components, project.wires]);

  // Observe container size for accurate SVG world-origin centering & cursor-anchored zoom.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Space-to-pan modifier and Tab to flip live wire bend orientation (H/V).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (event.code === "Space") {
        setSpacePressed(true);
      } else if (event.key === "Tab" && useUiStore.getState().activeWireSource) {
        event.preventDefault();
        setBendOrientation((prev) =>
          (prev ?? "horizontal") === "horizontal" ? "vertical" : "horizontal",
        );
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") setSpacePressed(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  const toWorld = (clientX: number, clientY: number): Position | null => {
    const el = viewportRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return screenToWorld(clientX, clientY, rect, { zoom, pan });
  };

  const handleViewportMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button === 2) {
      if (activeWireSource) {
        event.preventDefault();
        setActiveWireSource(null);
      }
      return;
    }

    const middleButton = event.button === 1;
    if (activeTool === "pan" || spacePressed || middleButton) {
      event.preventDefault();
      setIsPanning(true);
      panOriginRef.current = {
        x: event.clientX,
        y: event.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      return;
    }

    if (!isSchematic) {
      if (activeJumperSourceHoleId) {
        setActiveJumperSourceHole(null);
        return;
      }
      if (!event.shiftKey && !event.ctrlKey && !event.metaKey) {
        clearSelection();
      }
      return;
    }

    // While wiring: if cursor is magnetically locked onto a valid pin, finish wire cleanly;
    // otherwise drop a snapped bend waypoint following user direction (skip 2nd click of double-click).
    if (activeWireSource) {
      if (event.detail >= 2) return;
      if (magneticPin) {
        const result = addWire(
          activeWireSource,
          magneticPin,
          activeWireWaypoints.length > 0 ? activeWireWaypoints : undefined,
        );
        if (result.ok) {
          const srcLabel = formatPinRef(project.components, activeWireSource);
          const dstLabel = formatPinRef(project.components, magneticPin);
          appendLog(
            "info",
            "WIRE",
            `Connected ${srcLabel} ↔ ${dstLabel}${result.net ? ` on net ${result.net.name}` : ""}${activeWireWaypoints.length > 0 ? ` (${activeWireWaypoints.length} bend(s))` : ""}.`,
          );
          setActiveWireSource(null);
          setBendOrientation(null);
          if (result.wire) selectWires([result.wire.id], false);
        }
        return;
      }
      const world = toWorld(event.clientX, event.clientY);
      if (world) {
        const snapped = snapPosition(world, gridSize, project.settings.snapToGrid);
        addActiveWireWaypoint(snapped);
        // Reset manual override so the next segment naturally tracks pointer direction again.
        setBendOrientation(null);
      }
      return;
    }

    const world = toWorld(event.clientX, event.clientY);
    if (!world) return;
    if (!event.shiftKey && !event.ctrlKey && !event.metaKey) {
      clearSelection();
    }
    setMarquee({ start: world, current: world });
  };

  const handleViewportMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const world = toWorld(event.clientX, event.clientY);
    if (world) {
      setRawCursorWorld(world);
      setCursorWorld(snapPosition(world, gridSize, project.settings.snapToGrid));
    }

    if (isPanning && panOriginRef.current) {
      setPan({
        x: panOriginRef.current.startPanX + (event.clientX - panOriginRef.current.x),
        y: panOriginRef.current.startPanY + (event.clientY - panOriginRef.current.y),
      });
      return;
    }

    if (draggingBend && world) {
      const snapped = snapPosition(world, gridSize, project.settings.snapToGrid);
      setDraggingBend({ ...draggingBend, position: snapped });
      return;
    }

    if (dragMoveRef.current && world) {
      const { startWorld, origins } = dragMoveRef.current;
      const dx = world.x - startWorld.x;
      const dy = world.y - startWorld.y;
      const nextPositions: Record<string, Position> = {};
      for (const [id, origin] of Object.entries(origins)) {
        nextPositions[id] = snapPosition(
          { x: origin.x + dx, y: origin.y + dy },
          gridSize,
          project.settings.snapToGrid,
        );
      }
      moveComponentsLive(nextPositions);
      return;
    }

    if (marquee && world) {
      setMarquee({ start: marquee.start, current: world });
    }
  };

  const finalizePointer = (event?: MouseEvent<HTMLDivElement>) => {
    if (isPanning) {
      setIsPanning(false);
      panOriginRef.current = null;
    }

    if (draggingBend) {
      const targetWire = project.wires.find((w) => w.id === draggingBend.wireId);
      if (targetWire?.waypoints) {
        const updated = targetWire.waypoints.map((wp, idx) =>
          idx === draggingBend.index ? draggingBend.position : wp,
        );
        updateWire(targetWire.id, { waypoints: updated });
      }
      setDraggingBend(null);
    }

    if (dragMoveRef.current) {
      const moved = commitSnapshotIfChanged(dragMoveRef.current.beforeSnapshot);
      dragMoveRef.current = null;
      if (moved) {
        appendLog("info", "WORKSPACE", "Moved selected component(s).");
      }
    }

    if (marquee) {
      const box = normalizeRect(marquee.start, marquee.current);
      if (box.width > 4 || box.height > 4) {
        const hits = project.components
          .filter((comp) => rectsIntersect(box, getComponentWorldBounds(comp)))
          .map((comp) => comp.id);
        if (hits.length > 0) {
          selectComponents(hits, Boolean(event?.shiftKey));
        }
      }
      setMarquee(null);
    }
  };

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const step = event.deltaY < 0 ? 10 : -10;
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom + step));
    if (nextZoom === zoom) return;

    const updated = zoomAroundCursor(
      { zoom, pan },
      event.clientX - rect.left,
      event.clientY - rect.top,
      rect,
      nextZoom,
    );
    setZoom(updated.zoom);
    setPan(updated.pan);
  };

  const handleZoomButton = (direction: "in" | "out") => {
    const nextZoom =
      direction === "in"
        ? Math.min(MAX_ZOOM, zoom + 10)
        : Math.max(MIN_ZOOM, zoom - 10);
    if (nextZoom === zoom) return;
    const updated = zoomAroundCursor(
      { zoom, pan },
      viewportSize.width / 2,
      viewportSize.height / 2,
      viewportSize,
      nextZoom,
    );
    setZoom(updated.zoom);
    setPan(updated.pan);
  };

  const handleResetView = () => {
    resetZoom();
    setPan({ x: 0, y: 0 });
  };

  const handleComponentMouseDown = (
    event: MouseEvent<SVGGElement>,
    componentId: string,
  ) => {
    if (event.button !== 0) return;
    if (activeTool === "pan" || spacePressed || activeTool === "wire" || activeWireSource) return;
    event.stopPropagation();

    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const currentlySelected = selectedCompSet.has(componentId);

    let dragIds = selectedComponentIds;
    if (additive) {
      selectComponents([componentId], true);
      return;
    }

    if (!currentlySelected) {
      selectComponents([componentId], false);
      dragIds = [componentId];
    }

    const startWorld = toWorld(event.clientX, event.clientY);
    if (!startWorld) return;

    const origins: Record<string, Position> = {};
    for (const comp of project.components) {
      if (dragIds.includes(comp.id)) {
        origins[comp.id] = { x: comp.position.x, y: comp.position.y };
      }
    }

    dragMoveRef.current = {
      startWorld,
      origins,
      beforeSnapshot: takeProjectSnapshot(project),
    };
  };

  const handlePinMouseDown = (event: MouseEvent<SVGCircleElement>, _ref: PinReference) => {
    if (activeTool === "pan" || spacePressed) return;
    event.stopPropagation();
  };

  const handlePinClick = (event: MouseEvent<SVGCircleElement>, ref: PinReference) => {
    if (activeTool === "pan" || spacePressed) return;
    event.stopPropagation();

    // Clicking a physical IC pin also identifies its owning internal unit in the IC Inspector.
    const clickedComp = project.components.find((c) => c.id === ref.componentId);
    const clickedPin = clickedComp?.pins.find((p) => p.id === ref.pinId);
    const icDef = clickedComp ? getIcDefinition(clickedComp.type) : undefined;
    if (clickedComp && clickedPin && icDef) {
      const maps = buildIcPinUnitMaps(icDef);
      const unit = maps.pinToUnitMap[clickedPin.number];
      if (!activeWireSource) {
        selectComponents([clickedComp.id], false);
      }
      setInspectedPin({ componentId: clickedComp.id, pinNumber: clickedPin.number });
      setHighlightedUnit(unit ? { componentId: clickedComp.id, unitId: unit.id } : null);
    }

    if (!activeWireSource) {
      setActiveWireSource(ref);
      setBendOrientation(null);
      const label = formatPinRef(project.components, ref);
      appendLog(
        "info",
        "WIRE",
        `Started wire at ${label}. Left-click canvas to add bends, click a destination pin to finish, or press Esc to cancel.`,
      );
      return;
    }

    const result = addWire(
      activeWireSource,
      ref,
      activeWireWaypoints.length > 0 ? activeWireWaypoints : undefined,
    );
    if (!result.ok) {
      appendLog("warn", "WIRE", result.error ?? "Invalid wire connection.");
      return;
    }

    const srcLabel = formatPinRef(project.components, activeWireSource);
    const dstLabel = formatPinRef(project.components, ref);
    appendLog(
      "info",
      "WIRE",
      `Connected ${srcLabel} ↔ ${dstLabel}${result.net ? ` on net ${result.net.name}` : ""}${activeWireWaypoints.length > 0 ? ` (${activeWireWaypoints.length} bend(s))` : ""}.`,
    );
    setActiveWireSource(null);
    setBendOrientation(null);
    if (result.wire) {
      selectWires([result.wire.id], false);
    }
  };

  const handleWireClick = (event: MouseEvent<SVGPathElement>, wireId: string) => {
    if (activeTool === "pan" || spacePressed || activeWireSource) return;
    event.stopPropagation();
    selectWires([wireId], event.shiftKey || event.ctrlKey || event.metaKey);
  };

  const handleWireDoubleClick = (event: MouseEvent<SVGPathElement>, wireId: string) => {
    if (activeTool === "pan" || spacePressed || activeWireSource) return;
    event.stopPropagation();
    const world = toWorld(event.clientX, event.clientY);
    if (!world) return;
    const snapped = snapPosition(world, gridSize, project.settings.snapToGrid);
    const targetWire = project.wires.find((w) => w.id === wireId);
    if (!targetWire) return;
    const srcComp = project.components.find((c) => c.id === targetWire.source.componentId);
    const dstComp = project.components.find((c) => c.id === targetWire.target.componentId);
    const srcAnchor = srcComp ? getPinWorldAnchor(srcComp, targetWire.source.pinId) : null;
    const dstAnchor = dstComp ? getPinWorldAnchor(dstComp, targetWire.target.pinId) : null;
    const nextWaypoints =
      srcAnchor && dstAnchor
        ? insertWaypointInOrder(
            srcAnchor.position,
            dstAnchor.position,
            targetWire.waypoints,
            snapped,
          )
        : [...(targetWire.waypoints ?? []), snapped];
    updateWire(wireId, { waypoints: nextWaypoints });
    selectWires([wireId], false);
    appendLog("info", "WIRE", "Inserted bend handle along wire. Drag to reshape or double-click handle to remove.");
  };

  const handleBendRemove = (
    event: MouseEvent<SVGCircleElement>,
    wireId: string,
    index: number,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const targetWire = project.wires.find((w) => w.id === wireId);
    if (!targetWire?.waypoints) return;
    const next = targetWire.waypoints.filter((_, idx) => idx !== index);
    updateWire(wireId, { waypoints: next.length > 0 ? next : null });
    appendLog("info", "WIRE", "Removed bend handle.");
  };

  const handleBendMouseDown = (
    event: MouseEvent<SVGCircleElement>,
    wireId: string,
    index: number,
  ) => {
    if (event.button !== 0 || activeTool === "pan" || spacePressed) return;
    event.stopPropagation();
    const wire = project.wires.find((w) => w.id === wireId);
    const wp = wire?.waypoints?.[index];
    if (!wp) return;
    setDraggingBend({ wireId, index, position: { ...wp } });
  };

  const loadStarterAndGate = () => {
    const swA = addComponent("input-toggle", { x: -180, y: -40 });
    const swB = addComponent("input-toggle", { x: -180, y: 40 });
    const gate = addComponent("gate-and", { x: -20, y: 0 });
    const led = addComponent("output-led-green", { x: 140, y: 0 });
    const gnd = addComponent("power-gnd", { x: 240, y: 60 });
    if (!swA || !swB || !gate || !led || !gnd) return;
    addWire({ componentId: swA.id, pinId: swA.pins[0].id }, { componentId: gate.id, pinId: gate.pins[0].id });
    addWire({ componentId: swB.id, pinId: swB.pins[0].id }, { componentId: gate.id, pinId: gate.pins[1].id });
    addWire({ componentId: gate.id, pinId: gate.pins[2].id }, { componentId: led.id, pinId: led.pins[0].id });
    addWire(
      { componentId: led.id, pinId: led.pins[1].id },
      { componentId: gnd.id, pinId: gnd.pins[0].id },
      [{ x: 240, y: 0 }],
    );
    const latest = useCircuitStore.getState().project;
    runSimulation({ components: latest.components, wires: latest.wires, nets: latest.nets, breadboard: latest.breadboard });
    appendLog("info", "STARTER", "Loaded AND Gate starter circuit — click switches to toggle inputs!");
  };

  const loadStarterFlipFlop = () => {
    const vcc = addComponent("power-vcc", { x: -240, y: -120 });
    const gnd = addComponent("power-gnd", { x: -240, y: 120 });
    const swD = addComponent("input-toggle", { x: -220, y: -20 });
    const pulse = addComponent("input-manual-clock", { x: -220, y: 40 });
    const ic = addComponent("ttl-7474", { x: 0, y: 0 });
    const probeQ = addComponent("output-probe", { x: 220, y: -20 });
    if (!vcc || !gnd || !swD || !pulse || !ic || !probeQ) return;
    const find = (name: string) => ic.pins.find((p) => p.name === name)!;
    addWire({ componentId: vcc.id, pinId: vcc.pins[0].id }, { componentId: ic.id, pinId: find("VCC").id }, [{ x: 120, y: -120 }]);
    addWire({ componentId: gnd.id, pinId: gnd.pins[0].id }, { componentId: ic.id, pinId: find("GND").id });
    addWire({ componentId: vcc.id, pinId: vcc.pins[0].id }, { componentId: ic.id, pinId: find("1PRE").id });
    addWire({ componentId: vcc.id, pinId: vcc.pins[0].id }, { componentId: ic.id, pinId: find("1CLR").id });
    addWire({ componentId: swD.id, pinId: swD.pins[0].id }, { componentId: ic.id, pinId: find("1D").id });
    addWire({ componentId: pulse.id, pinId: pulse.pins[0].id }, { componentId: ic.id, pinId: find("1CLK").id });
    addWire({ componentId: ic.id, pinId: find("1Q").id }, { componentId: probeQ.id, pinId: probeQ.pins[0].id });
    const latest = useCircuitStore.getState().project;
    runSimulation({ components: latest.components, wires: latest.wires, nets: latest.nets, breadboard: latest.breadboard });
    appendLog("info", "STARTER", "Loaded SN7474N D Flip-Flop demo — toggle D and click Pulse CLK!");
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!isSchematic) {
      if (activeJumperSourceHoleId) {
        setActiveJumperSourceHole(null);
        return;
      }
      if (!event.shiftKey && !event.ctrlKey && !event.metaKey) {
        clearSelection();
      }
      return;
    }
    const mimeType = event.dataTransfer.types.includes(DEVL_DRAG_MIME);
    if (!mimeType && !draggedCatalogType) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";

    const world = toWorld(event.clientX, event.clientY);
    if (!world) return;
    const snapped = snapPosition(world, gridSize, project.settings.snapToGrid);
    const type = draggedCatalogType || "gate-and";
    setDropGhost({ type, position: snapped });
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDropGhost(null);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDropGhost(null);
    if (!isSchematic) {
      if (activeJumperSourceHoleId) {
        setActiveJumperSourceHole(null);
        return;
      }
      if (!event.shiftKey && !event.ctrlKey && !event.metaKey) {
        clearSelection();
      }
      return;
    }

    const definitionType =
      event.dataTransfer.getData(DEVL_DRAG_MIME) ||
      event.dataTransfer.getData("text/plain") ||
      draggedCatalogType;
    setDraggedCatalogType(null);
    if (!definitionType) return;

    const world = toWorld(event.clientX, event.clientY);
    if (!world) return;

    const instance = addComponent(definitionType, world);
    if (!instance) return;
    selectComponents([instance.id], false);
    appendLog(
      "info",
      "PLACE",
      `Placed ${instance.name} (${definitionType}) at (${instance.position.x}, ${instance.position.y}).`,
    );
  };

  const handleRotateSelected = () => {
    if (!isSchematic) {
      if (selectedComponentIds.length !== 1) return;
      const res = rotateBreadboardPlacement(selectedComponentIds[0]);
      if (!res.ok) {
        appendLog("warn", "BREADBOARD", res.error ?? "Cannot flip component.");
      } else {
        appendLog("info", "BREADBOARD", "Flipped component orientation (0° ↔ 180°).");
      }
      return;
    }
    if (selectedComponentIds.length === 0) return;
    if (rotateComponents(selectedComponentIds, "cw")) {
      appendLog("info", "EDIT", `Rotated ${selectedComponentIds.length} component(s) 90° CW.`);
    }
  };

  const handleDeleteSelected = () => {
    if (!isSchematic && selectedJumperId) {
      if (deleteBreadboardJumper(selectedJumperId)) {
        clearSelection();
        appendLog("info", "JUMPER", "Deleted breadboard jumper wire.");
      }
      return;
    }
    if (!hasSelection) return;
    const { removedComponents, removedWires } = deleteElements(
      selectedComponentIds,
      selectedWireIds,
    );
    clearSelection();
    appendLog(
      "info",
      "EDIT",
      `Deleted ${removedComponents} component(s) and ${removedWires} wire(s).`,
    );
  };

  const handleAutoPlaceBreadboard = () => {
    const count = autoPlaceUnplacedOnBreadboard();
    if (count > 0) {
      appendLog("info", "BREADBOARD", `Auto-placed ${count} component(s) across the board.`);
    } else {
      appendLog("info", "BREADBOARD", "All schematic components are already placed (or no free slots).");
    }
  };

  const handleOpenWorkspaceProperties = () => {
    selectCatalogType(null);
    clearSelection();
    if (!rightSidebarOpen) toggleRightSidebar();
    if (window.innerWidth < 1024) {
      setMobileRightDrawerOpen(true);
    }
  };

  const marqueeRect: BoundsRect | null = marquee
    ? normalizeRect(marquee.start, marquee.current)
    : null;
  const ghostDef = dropGhost ? getComponentDefinition(dropGhost.type) : undefined;
  const ghostGeo = ghostDef ? getComponentGeometry(ghostDef) : null;

  const originX = viewportSize.width / 2 + pan.x;
  const originY = viewportSize.height / 2 + pan.y;

  return (
    <section
      aria-label="Circuit workspace"
      className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[#0B0F14]"
    >
      {/* Workspace Toolstrip */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-[#263342] bg-[#111821] px-2.5">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="xs"
            active={activeTool === "select"}
            onClick={() => setActiveTool("select")}
            title="Select & Move (V)"
            aria-label="Select tool"
          >
            <MousePointer2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Select</span>
          </Button>
          <Button
            variant="ghost"
            size="xs"
            active={activeTool === "pan"}
            onClick={() => setActiveTool("pan")}
            title="Pan canvas (H or Space+Drag)"
            aria-label="Pan tool"
          >
            <Hand className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Pan</span>
          </Button>
          <Button
            variant="ghost"
            size="xs"
            active={activeTool === "wire"}
            onClick={() => setActiveTool(activeTool === "wire" ? "select" : "wire")}
            title={
              isSchematic
                ? "Wire drawing tool (W)"
                : "Jumper wire tool (W)"
            }
            aria-label="Wire tool"
          >
            <Spline className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isSchematic ? "Wire" : "Jumper"}</span>
          </Button>

          <div className="mx-1 h-4 w-px bg-[#263342]" />

          <Button
            variant="ghost"
            size="xs"
            disabled={isSchematic ? selectedComponentIds.length === 0 : !hasBreadboardRotateTarget}
            onClick={handleRotateSelected}
            title={
              isSchematic
                ? "Rotate selected 90° CW (R)"
                : "Flip selected component 180° (R)"
            }
            aria-label="Rotate selected"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{isSchematic ? "Rotate" : "Flip"}</span>
          </Button>
          <Button
            variant="ghost"
            size="xs"
            disabled={!hasSelection}
            onClick={handleDeleteSelected}
            title="Delete selected elements (Del)"
            aria-label="Delete selected"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Delete</span>
          </Button>

          {!isSchematic && (
            <>
              <div className="mx-1 h-4 w-px bg-[#263342]" />
              <div
                className="flex items-center rounded-[3px] border border-[#263342] bg-[#0B0F14] p-0.5"
                role="group"
                aria-label="Breadboard rail topology"
              >
                <button
                  type="button"
                  onClick={() => {
                    setBreadboardConfig(HALF_SIZE_CONTINUOUS_CONFIG);
                    appendLog("info", "BREADBOARD", "Switched power rails to Continuous.");
                  }}
                  aria-pressed={project.breadboard.config.railSegmentation === "continuous"}
                  className={cn(
                    "h-5 rounded-[2px] px-1.5 font-mono text-[10px] transition-colors",
                    project.breadboard.config.railSegmentation === "continuous"
                      ? "bg-[#1B2532] text-[#E5E7EB]"
                      : "text-[#94A3B8] hover:text-[#E5E7EB]",
                  )}
                >
                  Continuous
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBreadboardConfig(HALF_SIZE_SPLIT_CONFIG);
                    appendLog("info", "BREADBOARD", "Switched power rails to Split-Half (isolated at col 15/16).");
                  }}
                  aria-pressed={project.breadboard.config.railSegmentation === "split-half"}
                  className={cn(
                    "h-5 rounded-[2px] px-1.5 font-mono text-[10px] transition-colors",
                    project.breadboard.config.railSegmentation === "split-half"
                      ? "bg-[#1B2532] text-[#E5E7EB]"
                      : "text-[#94A3B8] hover:text-[#E5E7EB]",
                  )}
                >
                  Split-Half
                </button>
              </div>
              <Button
                variant="outline"
                size="xs"
                disabled={unplacedCount === 0}
                onClick={handleAutoPlaceBreadboard}
                title={
                  unplacedCount > 0
                    ? `Auto-place ${unplacedCount} unplaced schematic component(s)`
                    : "All components are placed on the breadboard"
                }
                aria-label="Auto-place unplaced components"
              >
                <Wand2 className="h-3 w-3" />
                <span className="hidden lg:inline">
                  Auto-Place{unplacedCount > 0 ? ` (${unplacedCount})` : ""}
                </span>
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!isSchematic}
            active={isSchematic && project.settings.showGrid}
            onClick={() => updateSettings({ showGrid: !project.settings.showGrid })}
            title={
              !isSchematic
                ? "Fixed 0.1\" pitch in Breadboard mode"
                : project.settings.showGrid
                  ? "Hide grid"
                  : "Show grid"
            }
            aria-label="Toggle grid visibility"
          >
            <Grid3X3 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!isSchematic}
            active={isSchematic && project.settings.snapToGrid}
            onClick={() => updateSettings({ snapToGrid: !project.settings.snapToGrid })}
            title={
              !isSchematic
                ? "Pins snap to physical holes in Breadboard mode"
                : project.settings.snapToGrid
                  ? "Disable snap-to-grid"
                  : "Enable snap-to-grid"
            }
            aria-label="Toggle snap to grid"
          >
            <Magnet className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!isSchematic}
            active={isSchematic && project.settings.showOriginGuides}
            onClick={() =>
              updateSettings({ showOriginGuides: !project.settings.showOriginGuides })
            }
            title={
              !isSchematic
                ? "Origin guides are Schematic-only"
                : project.settings.showOriginGuides
                  ? "Hide origin guides"
                  : "Show origin guides"
            }
            aria-label="Toggle origin guides"
          >
            <Crosshair className="h-3.5 w-3.5" />
          </Button>

          <div className="mx-1 h-4 w-px bg-[#263342]" />

          <Button
            variant="ghost"
            size="icon-sm"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => handleZoomButton("out")}
            title="Zoom out (-)"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <button
            type="button"
            onClick={handleResetView}
            title="Reset zoom and pan (0)"
            className="h-6 min-w-[46px] rounded-[3px] px-1.5 font-mono text-[11px] text-[#E5E7EB] tabular-nums hover:bg-[#151D27] transition-colors"
          >
            {zoom}%
          </button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => handleZoomButton("in")}
            title="Zoom in (+)"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleResetView}
            title="Center canvas view"
            aria-label="Center canvas view"
          >
            <Maximize2 className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {/* Main Interactive Viewport */}
      <div
        ref={viewportRef}
        data-testid="workspace-viewport"
        onMouseDown={handleViewportMouseDown}
        onDoubleClick={(event) => {
          if (!isSchematic || !activeWireSource) return;
          event.preventDefault();
          if (magneticPin) {
            const result = addWire(
              activeWireSource,
              magneticPin,
              activeWireWaypoints.length > 0 ? activeWireWaypoints : undefined,
            );
            if (result.ok && result.wire) {
              selectWires([result.wire.id], false);
              appendLog("info", "WIRE", "Connected wire on double-click.");
            }
            setActiveWireSource(null);
            setBendOrientation(null);
            return;
          }
          // Double-clicking open canvas terminates the wire right at that point by attaching
          // a real Logic Probe endpoint (pin offset -40, 0 lands exactly on the clicked point).
          const world = toWorld(event.clientX, event.clientY);
          if (world) {
            const snapped = snapPosition(world, gridSize, project.settings.snapToGrid);
            const endpoint = addComponent("output-probe", { x: snapped.x + 40, y: snapped.y });
            if (endpoint) {
              const result = addWire(
                activeWireSource,
                { componentId: endpoint.id, pinId: endpoint.pins[0].id },
                activeWireWaypoints.length > 0 ? activeWireWaypoints : undefined,
              );
              if (result.ok) {
                selectComponents([endpoint.id], false);
                appendLog(
                  "info",
                  "WIRE",
                  `Ended wire at (${snapped.x}, ${snapped.y}) with probe ${endpoint.name}.`,
                );
              }
            }
          }
          setActiveWireSource(null);
          setBendOrientation(null);
        }}
        onMouseMove={handleViewportMouseMove}
        onMouseUp={finalizePointer}
        onMouseLeave={() => {
          finalizePointer();
          setCursorWorld(null);
          setRawCursorWorld(null);
        }}
        onWheel={handleWheel}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onContextMenu={(e) => {
          if (activeWireSource) e.preventDefault();
        }}
        className={cn(
          "relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#0C1220] select-none",
          (activeTool === "pan" || spacePressed) &&
            (isPanning ? "cursor-grabbing" : "cursor-grab"),
          isSchematic && activeTool === "wire" && !spacePressed && "cursor-crosshair",
        )}
      >
        {isSchematic ? (
          <svg
            data-testid="schematic-svg"
            className="absolute inset-0 h-full w-full"
            aria-label="Schematic circuit canvas"
          >
            <defs>
              <pattern
                id="devl-minor-grid"
                width={gridSize}
                height={gridSize}
                patternUnits="userSpaceOnUse"
              >
                <circle cx="0" cy="0" r="0.85" fill="#475569" fillOpacity="0.45" />
              </pattern>
              <pattern
                id="devl-major-grid"
                width={majorGrid}
                height={majorGrid}
                patternUnits="userSpaceOnUse"
              >
                <rect width={majorGrid} height={majorGrid} fill="url(#devl-minor-grid)" />
                <path
                  d={`M ${majorGrid} 0 L 0 0 0 ${majorGrid}`}
                  fill="none"
                  stroke="#263342"
                  strokeOpacity="0.45"
                  strokeWidth={1 / scale}
                />
              </pattern>
            </defs>

            {/* Scalable World-Space Group */}
            <g transform={`translate(${originX} ${originY}) scale(${scale})`}>
              {/* Infinite-feeling Grid Layer */}
              {project.settings.showGrid && (
                <rect
                  x={-10000}
                  y={-10000}
                  width={20000}
                  height={20000}
                  fill="url(#devl-major-grid)"
                  pointerEvents="none"
                />
              )}

              {/* Origin Crosshair Guides */}
              {project.settings.showOriginGuides && (
                <g pointerEvents="none">
                  <line
                    x1={-10000}
                    y1={0}
                    x2={10000}
                    y2={0}
                    stroke="#3B82F6"
                    strokeOpacity="0.22"
                    strokeWidth={1 / scale}
                  />
                  <line
                    x1={0}
                    y1={-10000}
                    x2={0}
                    y2={10000}
                    stroke="#3B82F6"
                    strokeOpacity="0.22"
                    strokeWidth={1 / scale}
                  />
                  <text
                    x={6}
                    y={12}
                    fill="#3B82F6"
                    fillOpacity="0.55"
                    fontSize={9 / scale}
                    fontFamily="ui-monospace, monospace"
                  >
                    0, 0
                  </text>
                </g>
              )}

              {/* Drop Placement Ghost Preview */}
              {dropGhost && ghostDef && ghostGeo && (
                <g
                  pointerEvents="none"
                  transform={`translate(${dropGhost.position.x} ${dropGhost.position.y})`}
                >
                  <rect
                    x={-ghostGeo.width / 2}
                    y={-ghostGeo.height / 2}
                    width={ghostGeo.width}
                    height={ghostGeo.height}
                    rx="3"
                    fill="rgba(59, 130, 246, 0.12)"
                    stroke="#3B82F6"
                    strokeWidth={1.4 / scale}
                    strokeDasharray="4 3"
                  />
                  <text
                    x="0"
                    y="4"
                    textAnchor="middle"
                    fill="#93C5FD"
                    fontSize="10"
                    fontFamily="ui-monospace, monospace"
                  >
                    + {ghostDef.model}
                  </text>
                </g>
              )}

              {/* Wires & Electrical Net Highlights */}
              <WireLayer
                components={project.components}
                wires={project.wires}
                selectedWireIds={selectedWireIds}
                activeWireSource={activeWireSource}
                activeWireWaypoints={activeWireWaypoints}
                hoveredPin={hoveredPin}
                previewEnd={cursorWorld ?? rawCursorWorld}
                previewInvalid={invalidTargetPinKey !== null}
                bendOrientation={effectiveBendOrientation}
                magneticPin={magneticPin}
                draggingBend={draggingBend}
                netValues={simResult?.netValues}
                conflictedNetIds={simResult?.conflictedNetIds}
                onWireClick={handleWireClick}
                onWireDoubleClick={handleWireDoubleClick}
                onBendMouseDown={handleBendMouseDown}
                onBendRemove={handleBendRemove}
              />

              {/* Placed Circuit Component Instances */}
              <g data-layer="components">
                {project.components.map((component) => {
                  const switchValue =
                    component.type === "input-toggle" || component.type === "input-push"
                      ? (simResult?.inputValues[component.id] ??
                        externalInputs[component.id] ??
                        (component.properties.state === 1 || component.properties.state === true ? 1 : 0))
                      : undefined;
                  return (
                    <SchematicComponentNode
                      key={component.id}
                      component={component}
                      selected={selectedCompSet.has(component.id)}
                      activeWireSource={activeWireSource}
                      hoveredPin={hoveredPin}
                      connectedPinKeys={connectedPinKeys}
                      wireMode={activeTool === "wire" || activeWireSource !== null}
                      invalidTargetPinKey={invalidTargetPinKey}
                      pinValues={simResult?.pinValues}
                      switchValue={switchValue}
                      ledState={simResult?.ledStates[component.id]}
                      probeValue={simResult?.probeValues[component.id]}
                      inspectedPinNumber={
                        inspectedPin?.componentId === component.id ? inspectedPin.pinNumber : null
                      }
                      highlightedUnitId={
                        highlightedUnit?.componentId === component.id
                          ? highlightedUnit.unitId
                          : null
                      }
                      onToggleSwitch={(id) =>
                        toggleSwitchValue(id, {
                          components: project.components,
                          wires: project.wires,
                          nets: project.nets,
                          breadboard: project.breadboard,
                        })
                      }
                      onPulseClock={(id) =>
                        pulseManualClock(id, {
                          components: project.components,
                          wires: project.wires,
                          nets: project.nets,
                          breadboard: project.breadboard,
                        })
                      }
                      onComponentMouseDown={handleComponentMouseDown}
                      onPinMouseDown={handlePinMouseDown}
                      onPinClick={handlePinClick}
                      onPinEnter={(ref) => setHoveredPin(ref)}
                      onPinLeave={(ref) => {
                        const current = useUiStore.getState().hoveredPin;
                        if (
                          current &&
                          current.componentId === ref.componentId &&
                          current.pinId === ref.pinId
                        ) {
                          setHoveredPin(null);
                        }
                      }}
                    />
                  );
                })}
              </g>

              {/* Marquee Multi-Selection Box */}
              {marqueeRect && (marqueeRect.width > 2 || marqueeRect.height > 2) && (
                <rect
                  x={marqueeRect.x}
                  y={marqueeRect.y}
                  width={marqueeRect.width}
                  height={marqueeRect.height}
                  fill="rgba(59, 130, 246, 0.1)"
                  stroke="#3B82F6"
                  strokeWidth={1.1 / scale}
                  strokeDasharray="4 2"
                  pointerEvents="none"
                />
              )}
            </g>
          </svg>
        ) : (
          <BreadboardCanvas
            zoom={zoom}
            pan={pan}
            viewportSize={viewportSize}
            isPanning={isPanning}
            spacePressed={spacePressed}
            onViewportMouseDown={handleViewportMouseDown}
            onViewportMouseMove={handleViewportMouseMove}
            onViewportMouseUp={() => finalizePointer()}
            onCursorWorldChange={(w) => {
              setRawCursorWorld(w);
              setCursorWorld(w ? { x: Math.round(w.x), y: Math.round(w.y) } : null);
            }}
          />
        )}

        {/* Subtle Non-blocking Breadboard Workspace Mode Pill */}
        {!isSchematic && !activeJumperSourceHoleId && (
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 flex items-center gap-2 rounded-[3px] border border-[#263342] bg-[#111821]/92 px-2.5 py-1 font-mono text-[10px] text-[#94A3B8]">
            <span className="font-semibold text-[#E5E7EB]">Breadboard Workspace</span>
            <span className="text-[#263342]">·</span>
            <span>
              {project.breadboard.config.railSegmentation === "split-half"
                ? "Split-Half Rails"
                : "Continuous Rails"}
            </span>
            {unplacedCount > 0 && (
              <>
                <span className="text-[#263342]">·</span>
                <span className="text-[#FBBF24]">{unplacedCount} unplaced</span>
              </>
            )}
          </div>
        )}

        {/* Non-blocking Empty Guidance Overlay in Schematic Mode */}
        {isSchematic && project.components.length === 0 && !dropGhost && (
          <div className="pointer-events-none relative z-10 flex flex-col items-center p-4">
            <div className="pointer-events-auto w-full max-w-[440px] rounded-[8px] border border-[#2B3B55] bg-[#131C2E]/95 p-5 text-center shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-[8px] border border-[#38BDF8]/40 bg-gradient-to-br from-[#38BDF8]/20 to-[#A78BFA]/20 text-[#38BDF8]">
                <Layers className="h-5 w-5" />
              </div>
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#38BDF8]">
                Schematic Workspace · Empty
              </div>
              <h1 className="mt-1.5 text-sm font-semibold text-[#F1F5F9]">
                Build a circuit or launch a starter lab
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8]">
                Drag parts from the Component Library, click a pin to wire nets ({" "}
                <strong className="text-[#7DD3FC]">left-click canvas to bend</strong>), press{" "}
                <kbd className="rounded-[3px] border border-[#2B3B55] bg-[#0C1220] px-1 font-mono text-[10px] text-[#E2E8F0]">
                  R
                </kbd>{" "}
                to rotate, and{" "}
                <kbd className="rounded-[3px] border border-[#2B3B55] bg-[#0C1220] px-1 font-mono text-[10px] text-[#E2E8F0]">
                  Del
                </kbd>{" "}
                to remove.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <Button variant="primary" size="xs" onClick={loadStarterAndGate}>
                  Try AND Gate
                </Button>
                <Button variant="outline" size="xs" onClick={loadStarterFlipFlop}>
                  Try 7474 D Flip-Flop
                </Button>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                <Button variant="ghost" size="xs" onClick={() => onNavigate("library")}>
                  Open Component Catalog
                </Button>
                <Button variant="ghost" size="xs" onClick={handleOpenWorkspaceProperties}>
                  Workspace Settings
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Interactive Floating Wire Toolbar */}
        {isSchematic && activeWireSource && (
          <div className="absolute top-2.5 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-[6px] border border-[#38BDF8]/55 bg-[#131C2E]/95 px-3 py-1.5 font-mono text-[10px] text-[#7DD3FC] shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            <span>
              From{" "}
              <strong className="text-[#F1F5F9]">
                {formatPinRef(project.components, activeWireSource)}
              </strong>
              {magneticPin && (
                <span className="ml-1.5 rounded-[3px] bg-[#10B981]/20 px-1.5 py-0.5 text-[#6EE7B7]">
                  Snap: {formatPinRef(project.components, magneticPin)}
                </span>
              )}
              {activeWireWaypoints.length > 0 && (
                <span className="ml-1.5 rounded-[3px] bg-[#38BDF8]/20 px-1.5 py-0.5 text-[#BAE6FD]">
                  {activeWireWaypoints.length} bend{activeWireWaypoints.length === 1 ? "" : "s"}
                </span>
              )}
            </span>
            <div className="flex items-center gap-1 border-l border-[#2B3B55] pl-2">
              <button
                type="button"
                onClick={() =>
                  setBendOrientation((prev) =>
                    (prev ?? effectiveBendOrientation) === "horizontal" ? "vertical" : "horizontal",
                  )
                }
                title="Flip bend corner direction (Tab)"
                className="rounded-[3px] border border-[#2B3B55] bg-[#0C1220] px-1.5 py-0.5 text-[9.5px] text-[#E2E8F0] hover:border-[#38BDF8]"
              >
                Flip ({effectiveBendOrientation === "horizontal" ? "H→V" : "V→H"})
              </button>
              <button
                type="button"
                disabled={activeWireWaypoints.length === 0}
                onClick={popActiveWireWaypoint}
                title="Remove last bend (Backspace)"
                className="rounded-[3px] border border-[#2B3B55] bg-[#0C1220] px-1.5 py-0.5 text-[9.5px] text-[#E2E8F0] hover:border-[#38BDF8] disabled:opacity-40"
              >
                Undo Bend
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveWireSource(null);
                  setBendOrientation(null);
                }}
                title="Stop wire (Double-click, Esc, or right-click)"
                className="rounded-[3px] border border-[#F43F5E]/40 bg-[#F43F5E]/12 px-1.5 py-0.5 text-[9.5px] text-[#FDA4AF] hover:bg-[#F43F5E]/20"
              >
                Stop (Dbl-click)
              </button>
            </div>
          </div>
        )}

        {/* Contextual Floating Quick-Action Popup (Rotate / Delete / Auto-Route) */}
        {!activeWireSource && !activeJumperSourceHoleId && !dragMoveRef.current && (() => {
          if (isSchematic && selectedComponentIds.length > 0) {
            const chosen = project.components.filter((c) => selectedCompSet.has(c.id));
            if (chosen.length === 0) return null;
            const boundsList = chosen.map((c) => getComponentWorldBounds(c));
            const minX = Math.min(...boundsList.map((b) => b.x));
            const maxX = Math.max(...boundsList.map((b) => b.x + b.width));
            const minY = Math.min(...boundsList.map((b) => b.y));
            const screenPt = worldToScreen(
              { x: (minX + maxX) / 2, y: minY - 22 },
              { left: 0, top: 0, width: viewportSize.width, height: viewportSize.height },
              { zoom, pan },
            );
            const left = Math.max(96, Math.min(viewportSize.width - 96, screenPt.x));
            const top = Math.max(18, Math.min(viewportSize.height - 54, screenPt.y - 16));
            return (
              <div
                style={{ left: `${left}px`, top: `${top}px` }}
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute z-30 flex -translate-x-1/2 -translate-y-full items-center gap-1 rounded-[6px] border border-[#38BDF8]/50 bg-[#131C2E]/95 px-2 py-1 shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
              >
                <span className="max-w-[90px] truncate pr-1 font-mono text-[10px] font-semibold text-[#E2E8F0]">
                  {chosen.length === 1 ? chosen[0].name : `${chosen.length} items`}
                </span>
                <button
                  type="button"
                  onClick={handleRotateSelected}
                  title="Rotate 90° CW (R)"
                  className="inline-flex items-center gap-1 rounded-[4px] border border-[#2B3B55] bg-[#0C1220] px-1.5 py-0.5 font-mono text-[10px] text-[#7DD3FC] hover:border-[#38BDF8]"
                >
                  <RotateCw className="h-3 w-3" />
                  Rotate
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  title="Delete selected (Del)"
                  className="inline-flex items-center gap-1 rounded-[4px] border border-[#F43F5E]/40 bg-[#F43F5E]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#FDA4AF] hover:bg-[#F43F5E]/25"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              </div>
            );
          }

          if (isSchematic && selectedWireIds.length === 1) {
            const wire = project.wires.find((w) => w.id === selectedWireIds[0]);
            if (!wire) return null;
            const srcComp = project.components.find((c) => c.id === wire.source.componentId);
            const dstComp = project.components.find((c) => c.id === wire.target.componentId);
            const srcA = srcComp ? getPinWorldAnchor(srcComp, wire.source.pinId) : null;
            const dstA = dstComp ? getPinWorldAnchor(dstComp, wire.target.pinId) : null;
            if (!srcA || !dstA) return null;
            const pts = buildOrthogonalPoints(srcA.position, dstA.position, srcA.side, dstA.side, wire.waypoints);
            const mid = polylineLabelAnchor(pts);
            const screenPt = worldToScreen(
              mid,
              { left: 0, top: 0, width: viewportSize.width, height: viewportSize.height },
              { zoom, pan },
            );
            const left = Math.max(96, Math.min(viewportSize.width - 96, screenPt.x));
            const top = Math.max(20, Math.min(viewportSize.height - 54, screenPt.y - 16));
            const netName = wire.netId
              ? project.nets.find((n) => n.id === wire.netId)?.name ?? "Wire"
              : "Wire";
            return (
              <div
                style={{ left: `${left}px`, top: `${top}px` }}
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute z-30 flex -translate-x-1/2 -translate-y-full items-center gap-1 rounded-[6px] border border-[#38BDF8]/50 bg-[#131C2E]/95 px-2 py-1 shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
              >
                <span className="max-w-[90px] truncate pr-1 font-mono text-[10px] font-semibold text-[#7DD3FC]">
                  {netName}
                </span>
                {wire.waypoints && wire.waypoints.length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateWire(wire.id, { waypoints: null })}
                    className="rounded-[4px] border border-[#2B3B55] bg-[#0C1220] px-1.5 py-0.5 font-mono text-[10px] text-[#E2E8F0] hover:border-[#38BDF8]"
                  >
                    Auto-Route
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-[#F43F5E]/40 bg-[#F43F5E]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#FDA4AF] hover:bg-[#F43F5E]/25"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              </div>
            );
          }

          if (!isSchematic && (hasBreadboardRotateTarget || selectedJumperId)) {
            return (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute top-2.5 right-3 z-30 flex items-center gap-1.5 rounded-[6px] border border-[#38BDF8]/50 bg-[#131C2E]/95 px-2.5 py-1 shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
              >
                <span className="font-mono text-[10px] font-semibold text-[#E2E8F0]">
                  {selectedJumperId
                    ? "Jumper"
                    : project.components.find((c) => c.id === selectedComponentIds[0])?.name ?? "Part"}
                </span>
                {hasBreadboardRotateTarget && (
                  <button
                    type="button"
                    onClick={handleRotateSelected}
                    className="inline-flex items-center gap-1 rounded-[4px] border border-[#2B3B55] bg-[#0C1220] px-1.5 py-0.5 font-mono text-[10px] text-[#7DD3FC] hover:border-[#38BDF8]"
                  >
                    <RotateCw className="h-3 w-3" />
                    Flip 180°
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-[#F43F5E]/40 bg-[#F43F5E]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#FDA4AF] hover:bg-[#F43F5E]/25"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              </div>
            );
          }
          return null;
        })()}

        {/* Subtle Bottom Telemetry Overlay */}
        <div className="pointer-events-none absolute right-2.5 bottom-2 left-2.5 z-20 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#64748B]">
          <div className="flex items-center gap-2.5 rounded-[3px] border border-[#1E2937] bg-[#111821]/90 px-2 py-0.5">
            <span className="uppercase text-[#94A3B8]">{project.mode}</span>
            <span className="text-[#263342]">|</span>
            <span>GRID {gridSize}px</span>
            <span className="hidden text-[#263342] sm:inline">|</span>
            <span className="hidden sm:inline">
              SNAP {project.settings.snapToGrid ? "ON" : "OFF"}
            </span>
          </div>

          <div className="flex items-center gap-2.5 rounded-[3px] border border-[#1E2937] bg-[#111821]/90 px-2 py-0.5 tabular-nums">
            <span>
              {cursorWorld ? `X: ${cursorWorld.x}  Y: ${cursorWorld.y}` : "X: —  Y: —"}
            </span>
            <span className="hidden text-[#263342] sm:inline">|</span>
            <span className="hidden sm:inline">
              {isSchematic
                ? `${project.components.length} comp · ${project.wires.length} wires · ${project.nets.length} nets`
                : `${placedCount}/${project.components.length} placed · ${project.breadboard.jumpers.length} jumpers · ${project.nets.length} nets`}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
