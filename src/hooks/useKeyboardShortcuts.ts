import { useEffect } from "react";
import { useCircuitStore } from "../store/circuitStore";
import { useProjectStore } from "../store/projectStore";
import { useSimulationStore } from "../store/simulationStore";
import { useUiStore } from "../store/uiStore";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    target.isContentEditable
  );
}

/** Global keyboard shortcuts for workspace editing, selection, history, and layout panels. */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && key === "s") {
        event.preventDefault();
        const ps = useProjectStore.getState();
        const currentProj = useCircuitStore.getState().project;
        if (ps.storageAvailable) {
          void ps.saveProjectNow(currentProj, { force: true }).then((res) => {
            useSimulationStore
              .getState()
              .appendLog(
                res.ok ? "info" : "error",
                "STORAGE",
                res.ok ? `Saved "${currentProj.name}" to IndexedDB.` : res.error,
              );
          });
        } else {
          const result = useCircuitStore.getState().saveDraft();
          useSimulationStore
            .getState()
            .appendLog(
              result.ok ? "info" : "error",
              "PROJECT",
              result.ok
                ? "Project draft saved to local storage (IndexedDB unavailable)."
                : result.error ?? "Failed to save draft.",
            );
        }
        return;
      }

      if (isEditableTarget(event.target)) return;

      if (event.key === "?" || event.key === "F1") {
        event.preventDefault();
        useUiStore.getState().toggleUserGuide();
        return;
      }

      if (mod && key === "b") {
        event.preventDefault();
        useUiStore.getState().toggleLeftSidebar();
        return;
      }

      if (mod && key === "i") {
        event.preventDefault();
        useUiStore.getState().toggleRightSidebar();
        return;
      }

      if (mod && key === "j") {
        event.preventDefault();
        useUiStore.getState().toggleBottomPanel();
        return;
      }

      if (mod && key === "z" && !event.shiftKey) {
        event.preventDefault();
        const changed = useCircuitStore.getState().undo();
        if (changed) {
          useSimulationStore.getState().appendLog("info", "HISTORY", "Undid last change.");
        }
        return;
      }

      if (mod && ((key === "z" && event.shiftKey) || key === "y")) {
        event.preventDefault();
        const changed = useCircuitStore.getState().redo();
        if (changed) {
          useSimulationStore.getState().appendLog("info", "HISTORY", "Redid last change.");
        }
        return;
      }

      const ui = useUiStore.getState();
      if (ui.activeRoute !== "workbench") return;

      if (mod && key === "a") {
        event.preventDefault();
        const ids = useCircuitStore.getState().project.components.map((c) => c.id);
        if (ids.length > 0) {
          ui.selectComponents(ids, false);
        }
        return;
      }

      if (mod || event.altKey) return;

      const circuit = useCircuitStore.getState();

      if (key === "escape") {
        if (ui.activeJumperSourceHoleId) {
          ui.setActiveJumperSourceHole(null);
          useSimulationStore.getState().appendLog("info", "JUMPER", "Cancelled jumper wire drawing.");
        } else if (ui.activeWireSource) {
          ui.setActiveWireSource(null);
          useSimulationStore.getState().appendLog("info", "WIRE", "Cancelled wire drawing.");
        } else {
          ui.clearSelection();
        }
        return;
      }

      if (key === "v") {
        ui.setActiveTool("select");
      } else if (key === "h") {
        ui.setActiveTool("pan");
      } else if (key === "w") {
        ui.setActiveTool("wire");
      } else if (key === "r" && ui.selectedComponentIds.length > 0) {
        event.preventDefault();
        if (circuit.project.mode === "breadboard") {
          if (ui.selectedComponentIds.length === 1) {
            const res = circuit.rotateBreadboardPlacement(ui.selectedComponentIds[0]);
            if (!res.ok) {
              useSimulationStore
                .getState()
                .appendLog("warn", "BREADBOARD", res.error ?? "Cannot flip component.");
            } else {
              useSimulationStore
                .getState()
                .appendLog("info", "BREADBOARD", "Flipped component orientation (0° ↔ 180°).");
            }
          }
        } else if (circuit.rotateComponents(ui.selectedComponentIds, event.shiftKey ? "ccw" : "cw")) {
          useSimulationStore
            .getState()
            .appendLog(
              "info",
              "EDIT",
              `Rotated ${ui.selectedComponentIds.length} component(s) 90° ${event.shiftKey ? "CCW" : "CW"}.`,
            );
        }
      } else if (key === "backspace" && ui.activeWireSource && ui.activeWireWaypoints.length > 0) {
        event.preventDefault();
        ui.popActiveWireWaypoint();
      } else if (key === "delete" || key === "backspace") {
        if (circuit.project.mode === "breadboard" && ui.selectedJumperId) {
          event.preventDefault();
          if (circuit.deleteBreadboardJumper(ui.selectedJumperId)) {
            ui.clearSelection();
            useSimulationStore.getState().appendLog("info", "JUMPER", "Deleted jumper wire.");
          }
        } else if (ui.selectedComponentIds.length > 0 || ui.selectedWireIds.length > 0) {
          event.preventDefault();
          const { removedComponents, removedWires } = circuit.deleteElements(
            ui.selectedComponentIds,
            ui.selectedWireIds,
          );
          ui.clearSelection();
          if (removedComponents > 0 || removedWires > 0) {
            useSimulationStore
              .getState()
              .appendLog(
                "info",
                "EDIT",
                `Deleted ${removedComponents} component(s) and ${removedWires} wire(s).`,
              );
          }
        }
      } else if (
        (key === "arrowup" || key === "arrowdown" || key === "arrowleft" || key === "arrowright") &&
        ui.selectedComponentIds.length > 0 &&
        circuit.project.mode === "schematic"
      ) {
        event.preventDefault();
        const step = circuit.project.settings.snapToGrid
          ? circuit.project.settings.gridSize
          : event.shiftKey
            ? 10
            : 1;
        const delta = {
          x: key === "arrowleft" ? -step : key === "arrowright" ? step : 0,
          y: key === "arrowup" ? -step : key === "arrowdown" ? step : 0,
        };
        circuit.moveComponentsByDelta(ui.selectedComponentIds, delta);
      } else if (key === "+" || key === "=") {
        ui.zoomIn();
      } else if (key === "-") {
        ui.zoomOut();
      } else if (key === "0") {
        ui.resetZoom();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
