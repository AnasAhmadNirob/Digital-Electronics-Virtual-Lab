import { useMemo, type DragEvent } from "react";
import {
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  buildBreadboardTopology,
  findAvailableBenchSlot,
  findAvailablePlacement,
  isBenchtopPreferredType,
  makeTerminalHoleId,
} from "../../features/breadboard";
import { createComponentInstance } from "../../features/components/ComponentFactory";
import {
  COMPONENT_CATEGORIES,
  COMPONENT_DEFINITIONS,
  getComponentDefinition,
  groupByCategory,
  searchComponentDefinitions,
} from "../../features/components/ComponentRegistry";
import { ComponentSymbol } from "../../features/components/ComponentSymbol";
import { useCircuitStore } from "../../store/circuitStore";
import { useSimulationStore } from "../../store/simulationStore";
import { useUiStore } from "../../store/uiStore";
import { Button } from "../common/Button";
import { DEVL_DRAG_MIME } from "./WorkspaceCanvas";
import { cn } from "../../utils/cn";

const CATEGORY_ACCENT: Record<string, string> = {
  power: "#F43F5E",
  inputs: "#38BDF8",
  gates: "#A78BFA",
  "ttl-ics": "#818CF8",
  "flip-flops": "#E879F9",
  "registers-counters": "#22D3EE",
  outputs: "#34D399",
  passive: "#FBBF24",
  instruments: "#2DD4BF",
};

interface ComponentLibraryProps {
  onItemSelected?: () => void;
}

export function ComponentLibrary({ onItemSelected }: ComponentLibraryProps) {
  const search = useUiStore((s) => s.librarySearch);
  const setSearch = useUiStore((s) => s.setLibrarySearch);
  const expandedCategories = useUiStore((s) => s.expandedCategories);
  const toggleCategory = useUiStore((s) => s.toggleCategory);
  const setAllCategoriesExpanded = useUiStore((s) => s.setAllCategoriesExpanded);
  const selectedCatalogType = useUiStore((s) => s.selectedCatalogType);
  const selectCatalogType = useUiStore((s) => s.selectCatalogType);
  const setDraggedCatalogType = useUiStore((s) => s.setDraggedCatalogType);
  const selectComponents = useUiStore((s) => s.selectComponents);

  const project = useCircuitStore((s) => s.project);
  const addComponent = useCircuitStore((s) => s.addComponent);
  const addAndPlaceOnBreadboard = useCircuitStore((s) => s.addAndPlaceOnBreadboard);
  const addAndPlaceOffBoard = useCircuitStore((s) => s.addAndPlaceOffBoard);
  const appendLog = useSimulationStore((s) => s.appendLog);

  const filtered = useMemo(() => searchComponentDefinitions(search), [search]);
  const grouped = useMemo(() => groupByCategory(filtered), [filtered]);
  const isSearching = search.trim().length > 0;
  const anyExpanded = Object.values(expandedCategories).some(Boolean);

  const handleDragStart = (event: DragEvent<HTMLDivElement>, type: string) => {
    event.dataTransfer.setData(DEVL_DRAG_MIME, type);
    event.dataTransfer.setData("text/plain", type);
    event.dataTransfer.effectAllowed = "copy";
    setDraggedCatalogType(type);
  };

  const handleDragEnd = () => {
    setDraggedCatalogType(null);
  };

  const handleQuickPlace = (type: string) => {
    if (project.mode === "breadboard") {
      const def = getComponentDefinition(type);
      if (!def) return;
      const topology = buildBreadboardTopology(project.breadboard.config);
      const dummy = createComponentInstance(def, { x: 0, y: 0 }, project.components);
      // Place power supplies, inputs, clocks, and outputs neatly beside the breadboard!
      if (isBenchtopPreferredType(type)) {
        const slot = findAvailableBenchSlot(topology, dummy, project.breadboard.placements);
        const res = addAndPlaceOffBoard(type, slot.position, slot.orientation);
        if (!res.ok || !res.component) {
          appendLog("warn", "BREADBOARD", res.error ?? "Failed to place benchtop component.");
          return;
        }
        selectComponents([res.component.id], false);
        appendLog(
          "info",
          "BREADBOARD",
          `Placed ${res.component.name} beside the breadboard. Click its terminal jack to wire a jumper.`,
        );
        return;
      }
      const slot = findAvailablePlacement(topology, dummy, project.breadboard.placements);
      if (!slot) {
        appendLog("warn", "BREADBOARD", `No free breadboard space available for ${def.name}.`);
        return;
      }
      const anchorHoleId = makeTerminalHoleId(slot.anchorCol, slot.anchorRow ?? "f");
      const res = addAndPlaceOnBreadboard(type, anchorHoleId);
      if (!res.ok || !res.component) {
        appendLog("warn", "BREADBOARD", res.error ?? "Failed to place component on breadboard.");
        return;
      }
      selectComponents([res.component.id], false);
      appendLog("info", "BREADBOARD", `Placed ${res.component.name} (${type}) at ${anchorHoleId}.`);
      return;
    }
    const offset = (project.components.length % 6) * 20;
    const instance = addComponent(type, { x: offset, y: offset });
    if (!instance) return;
    selectComponents([instance.id], false);
    appendLog(
      "info",
      "PLACE",
      `Placed ${instance.name} (${type}) at (${instance.position.x}, ${instance.position.y}).`,
    );
  };

  return (
    <aside
      aria-label="Component library"
      className="flex h-full w-full flex-col bg-[#111821] text-[#E5E7EB]"
    >
      {/* Header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#263342] px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
          Component Library
        </span>
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setAllCategoriesExpanded(!anyExpanded)}
            title={anyExpanded ? "Collapse all categories" : "Expand all categories"}
            aria-label={anyExpanded ? "Collapse all categories" : "Expand all categories"}
          >
            {anyExpanded ? (
              <ChevronsDownUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronsUpDown className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>

      {/* Search */}
      <div className="shrink-0 border-b border-[#263342] p-2">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-[#64748B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search parts (e.g., 7408, LED)"
            aria-label="Search components"
            className="h-7 w-full rounded-[4px] border border-[#263342] bg-[#0B0F14] pr-7 pl-7 text-xs text-[#E5E7EB] placeholder:text-[#64748B] focus:border-[#3B82F6] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear component search"
              className="absolute right-1.5 rounded-[2px] p-0.5 text-[#64748B] hover:text-[#E5E7EB]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        {isSearching && (
          <div className="mt-1.5 flex items-center justify-between px-0.5 font-mono text-[10px] text-[#64748B]">
            <span>
              {filtered.length} match{filtered.length === 1 ? "" : "es"}
            </span>
            <span>of {COMPONENT_DEFINITIONS.length}</span>
          </div>
        )}
      </div>

      {/* Expandable Categories */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {COMPONENT_CATEGORIES.map((category) => {
          const items = grouped[category.id];
          if (isSearching && items.length === 0) return null;
          const isOpen = isSearching || expandedCategories[category.id];

          return (
            <div key={category.id} className="border-b border-[#1E2937]">
              <button
                type="button"
                onClick={() => toggleCategory(category.id)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between px-2.5 py-2 text-left hover:bg-[#182338] transition-colors"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <ChevronRight
                    className={cn(
                      "h-3.5 w-3.5 shrink-0 text-[#64748B] transition-transform duration-150",
                      isOpen && "rotate-90",
                    )}
                  />
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: CATEGORY_ACCENT[category.id] ?? "#38BDF8" }}
                  />
                  <span className="truncate text-[11px] font-medium text-[#F1F5F9]">
                    {category.label}
                  </span>
                </div>
                <span className="ml-2 shrink-0 font-mono text-[10px] text-[#94A3B8] tabular-nums">
                  {items.length}
                </span>
              </button>

              {isOpen && (
                <div className="space-y-0.5 px-1.5 pb-1.5">
                  {items.map((def) => {
                    const selected = selectedCatalogType === def.type;
                    return (
                      <div
                        key={def.type}
                        draggable
                        onDragStart={(e) => handleDragStart(e, def.type)}
                        onDragEnd={handleDragEnd}
                        onDoubleClick={() => handleQuickPlace(def.type)}
                        title="Drag onto canvas, double-click, or use + to place"
                        className={cn(
                          "group relative flex w-full items-center gap-1 rounded-[4px] border pr-1 transition-colors",
                          selected
                            ? "border-[#3B82F6]/50 bg-[#3B82F6]/12 text-[#E5E7EB]"
                            : "border-transparent bg-transparent hover:border-[#263342] hover:bg-[#151D27]",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            selectCatalogType(selected ? null : def.type);
                            onItemSelected?.();
                          }}
                          aria-pressed={selected}
                          className="flex min-w-0 flex-1 items-center gap-2 px-1.5 py-1.5 text-left"
                        >
                          <div
                            className="flex h-8 w-11 shrink-0 items-center justify-center rounded-[4px] border bg-[#0C1220]"
                            style={{
                              borderColor: `${CATEGORY_ACCENT[category.id] ?? "#38BDF8"}45`,
                              color: CATEGORY_ACCENT[category.id] ?? "#CBD5E1",
                            }}
                          >
                            <ComponentSymbol
                              symbolKey={def.symbolKey}
                              model={def.model}
                              className="h-6 w-9"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-[11px] font-medium text-[#E5E7EB]">
                                {def.name}
                              </span>
                            </div>
                            <div className="truncate text-[10px] text-[#94A3B8]">
                              {def.shortDescription}
                            </div>
                          </div>
                        </button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleQuickPlace(def.type);
                          }}
                          title={`Place ${def.name} on canvas`}
                          aria-label={`Place ${def.name}`}
                          className="h-6 w-6 opacity-60 group-hover:opacity-100"
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {isSearching && filtered.length === 0 && (
          <div className="px-4 py-8 text-center">
            <p className="text-xs text-[#94A3B8]">No components match &ldquo;{search}&rdquo;.</p>
            <Button
              variant="ghost"
              size="xs"
              className="mt-2"
              onClick={() => setSearch("")}
            >
              Reset search
            </Button>
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="flex shrink-0 items-center justify-between border-t border-[#263342] bg-[#0E141C] px-3 py-1.5 font-mono text-[10px] text-[#64748B]">
        <span>{COMPONENT_DEFINITIONS.length} definitions</span>
        <span>Drag or + to place</span>
      </div>
    </aside>
  );
}
