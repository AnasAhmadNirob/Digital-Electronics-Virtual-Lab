import { create } from "zustand";
import type { BottomPanelTab, ComponentCategoryId, PinReference, Position } from "../types";
import { loadUiPreferences, saveUiPreferences, type UiTheme } from "../services/storageService";

export type AppRoute = "workbench" | "projects" | "instruments" | "library" | "roadmap";
export type WorkspaceTool = "select" | "pan" | "wire";

const initialPrefs =
  typeof window !== "undefined"
    ? loadUiPreferences()
    : {
        leftSidebarOpen: true,
        rightSidebarOpen: true,
        bottomPanelOpen: true,
        bottomPanelHeight: 196,
        theme: "dark" as UiTheme,
      };

const ALL_CATEGORIES: ComponentCategoryId[] = [
  "power",
  "inputs",
  "gates",
  "ttl-ics",
  "flip-flops",
  "registers-counters",
  "outputs",
  "passive",
  "instruments",
];

function persistPanelState(state: {
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  bottomPanelOpen: boolean;
  bottomPanelHeight: number;
  theme: UiTheme;
}): void {
  if (typeof window === "undefined") return;
  saveUiPreferences({
    leftSidebarOpen: state.leftSidebarOpen,
    rightSidebarOpen: state.rightSidebarOpen,
    bottomPanelOpen: state.bottomPanelOpen,
    bottomPanelHeight: state.bottomPanelHeight,
    theme: state.theme,
  });
}

interface UiStoreState {
  activeRoute: AppRoute;
  theme: UiTheme;
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  mobileLeftDrawerOpen: boolean;
  mobileRightDrawerOpen: boolean;
  bottomPanelOpen: boolean;
  bottomPanelHeight: number;
  activeBottomTab: BottomPanelTab;

  librarySearch: string;
  expandedCategories: Record<ComponentCategoryId, boolean>;
  selectedCatalogType: string | null;
  draggedCatalogType: string | null;

  // Transient canvas selection & wiring state (never serialized to project JSON)
  selectedComponentIds: string[];
  selectedWireIds: string[];
  activeWireSource: PinReference | null;
  activeWireWaypoints: Position[];
  hoveredPin: PinReference | null;
  inspectedPin: { componentId: string; pinNumber: number } | null;
  highlightedUnit: { componentId: string; unitId: string } | null;
  selectedJumperId: string | null;
  selectedHoleId: string | null;
  activeJumperSourceHoleId: string | null;

  activeTool: WorkspaceTool;
  zoom: number;
  newProjectDialogOpen: boolean;
  userGuideOpen: boolean;

  setActiveRoute: (route: AppRoute) => void;
  setTheme: (theme: UiTheme) => void;
  toggleTheme: () => void;
  toggleLeftSidebar: () => void;
  toggleRightSidebar: () => void;
  setMobileLeftDrawerOpen: (open: boolean) => void;
  setMobileRightDrawerOpen: (open: boolean) => void;
  toggleBottomPanel: () => void;
  setBottomPanelOpen: (open: boolean) => void;
  setBottomPanelHeight: (height: number) => void;
  setActiveBottomTab: (tab: BottomPanelTab) => void;

  setLibrarySearch: (query: string) => void;
  toggleCategory: (category: ComponentCategoryId) => void;
  setAllCategoriesExpanded: (expanded: boolean) => void;
  selectCatalogType: (type: string | null) => void;
  setDraggedCatalogType: (type: string | null) => void;

  selectComponents: (ids: readonly string[], additive?: boolean) => void;
  selectWires: (ids: readonly string[], additive?: boolean) => void;
  clearSelection: () => void;
  setActiveWireSource: (ref: PinReference | null) => void;
  addActiveWireWaypoint: (point: Position) => void;
  popActiveWireWaypoint: () => void;
  setHoveredPin: (ref: PinReference | null) => void;
  setInspectedPin: (ref: { componentId: string; pinNumber: number } | null) => void;
  setHighlightedUnit: (ref: { componentId: string; unitId: string } | null) => void;
  selectJumper: (id: string | null) => void;
  selectHole: (id: string | null) => void;
  setActiveJumperSourceHole: (id: string | null) => void;

  setActiveTool: (tool: WorkspaceTool) => void;
  setZoom: (zoom: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  setNewProjectDialogOpen: (open: boolean) => void;
  setUserGuideOpen: (open: boolean) => void;
  toggleUserGuide: () => void;
}

const DEFAULT_EXPANDED: Record<ComponentCategoryId, boolean> = {
  power: true,
  inputs: true,
  gates: true,
  "ttl-ics": true,
  "flip-flops": false,
  "registers-counters": false,
  outputs: true,
  passive: false,
  instruments: false,
};

export const MIN_ZOOM = 50;
export const MAX_ZOOM = 200;
const ZOOM_STEP = 10;

export const useUiStore = create<UiStoreState>((set, get) => ({
  activeRoute: "workbench",
  theme: initialPrefs.theme,
  leftSidebarOpen: initialPrefs.leftSidebarOpen,
  rightSidebarOpen: initialPrefs.rightSidebarOpen,
  mobileLeftDrawerOpen: false,
  mobileRightDrawerOpen: false,
  bottomPanelOpen: initialPrefs.bottomPanelOpen,
  bottomPanelHeight: initialPrefs.bottomPanelHeight,
  activeBottomTab: "console",

  librarySearch: "",
  expandedCategories: DEFAULT_EXPANDED,
  selectedCatalogType: null,
  draggedCatalogType: null,

  selectedComponentIds: [],
  selectedWireIds: [],
  activeWireSource: null,
  activeWireWaypoints: [],
  hoveredPin: null,
  inspectedPin: null,
  highlightedUnit: null,
  selectedJumperId: null,
  selectedHoleId: null,
  activeJumperSourceHoleId: null,

  activeTool: "select",
  zoom: 100,
  newProjectDialogOpen: false,
  userGuideOpen: false,

  setActiveRoute: (route) => set({ activeRoute: route }),

  setTheme: (theme) => {
    set({ theme });
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", theme);
    }
    persistPanelState({ ...get(), theme });
  },

  toggleTheme: () => {
    const next: UiTheme = get().theme === "dark" ? "light" : "dark";
    get().setTheme(next);
  },

  toggleLeftSidebar: () => {
    const next = !get().leftSidebarOpen;
    set({ leftSidebarOpen: next });
    persistPanelState({ ...get(), leftSidebarOpen: next });
  },

  toggleRightSidebar: () => {
    const next = !get().rightSidebarOpen;
    set({ rightSidebarOpen: next });
    persistPanelState({ ...get(), rightSidebarOpen: next });
  },

  setMobileLeftDrawerOpen: (open) => set({ mobileLeftDrawerOpen: open }),
  setMobileRightDrawerOpen: (open) => set({ mobileRightDrawerOpen: open }),

  toggleBottomPanel: () => {
    const next = !get().bottomPanelOpen;
    set({ bottomPanelOpen: next });
    persistPanelState({ ...get(), bottomPanelOpen: next });
  },

  setBottomPanelOpen: (open) => {
    set({ bottomPanelOpen: open });
    persistPanelState({ ...get(), bottomPanelOpen: open });
  },

  setBottomPanelHeight: (height) => {
    const clamped = Math.max(140, Math.min(420, Math.round(height)));
    set({ bottomPanelHeight: clamped });
    persistPanelState({ ...get(), bottomPanelHeight: clamped });
  },

  setActiveBottomTab: (tab) => {
    set({ activeBottomTab: tab, bottomPanelOpen: true });
    persistPanelState({ ...get(), bottomPanelOpen: true });
  },

  setLibrarySearch: (query) => set({ librarySearch: query }),

  toggleCategory: (category) =>
    set((state) => ({
      expandedCategories: {
        ...state.expandedCategories,
        [category]: !state.expandedCategories[category],
      },
    })),

  setAllCategoriesExpanded: (expanded) => {
    const next = {} as Record<ComponentCategoryId, boolean>;
    for (const id of ALL_CATEGORIES) {
      next[id] = expanded;
    }
    set({ expandedCategories: next });
  },

  selectCatalogType: (type) =>
    set(
      type
        ? {
            selectedCatalogType: type,
            selectedComponentIds: [],
            selectedWireIds: [],
          }
        : { selectedCatalogType: null },
    ),

  setDraggedCatalogType: (type) => set({ draggedCatalogType: type }),

  selectComponents: (ids, additive = false) =>
    set((state) => {
      if (!additive) {
        return {
          selectedComponentIds: [...new Set(ids)],
          selectedWireIds: [],
          selectedCatalogType: null,
          selectedJumperId: null,
          selectedHoleId: null,
          inspectedPin:
            state.inspectedPin && ids.includes(state.inspectedPin.componentId)
              ? state.inspectedPin
              : null,
          highlightedUnit:
            state.highlightedUnit && ids.includes(state.highlightedUnit.componentId)
              ? state.highlightedUnit
              : null,
        };
      }
      const next = new Set(state.selectedComponentIds);
      for (const id of ids) {
        if (next.has(id)) next.delete(id);
        else next.add(id);
      }
      return {
        selectedComponentIds: [...next],
        selectedWireIds: [],
        selectedCatalogType: null,
        selectedJumperId: null,
        selectedHoleId: null,
      };
    }),

  selectWires: (ids, additive = false) =>
    set((state) => {
      if (!additive) {
        return {
          selectedWireIds: [...new Set(ids)],
          selectedComponentIds: [],
          selectedCatalogType: null,
        };
      }
      const next = new Set(state.selectedWireIds);
      for (const id of ids) {
        if (next.has(id)) next.delete(id);
        else next.add(id);
      }
      return {
        selectedWireIds: [...next],
        selectedComponentIds: [],
        selectedCatalogType: null,
      };
    }),

  clearSelection: () =>
    set({
      selectedComponentIds: [],
      selectedWireIds: [],
      selectedCatalogType: null,
      inspectedPin: null,
      highlightedUnit: null,
      selectedJumperId: null,
      selectedHoleId: null,
    }),

  setActiveWireSource: (ref) => set({ activeWireSource: ref, activeWireWaypoints: [] }),
  addActiveWireWaypoint: (point) =>
    set((state) => {
      const last = state.activeWireWaypoints[state.activeWireWaypoints.length - 1];
      if (last && Math.abs(last.x - point.x) < 1 && Math.abs(last.y - point.y) < 1) {
        return state;
      }
      return {
        activeWireWaypoints: [...state.activeWireWaypoints, { x: point.x, y: point.y }],
      };
    }),
  popActiveWireWaypoint: () =>
    set((state) => ({
      activeWireWaypoints: state.activeWireWaypoints.slice(0, -1),
    })),
  setHoveredPin: (ref) => set({ hoveredPin: ref }),
  setInspectedPin: (ref) => set({ inspectedPin: ref }),
  setHighlightedUnit: (ref) => set({ highlightedUnit: ref }),
  selectJumper: (id) =>
    set(
      id
        ? {
            selectedJumperId: id,
            selectedHoleId: null,
            selectedComponentIds: [],
            selectedWireIds: [],
            selectedCatalogType: null,
          }
        : { selectedJumperId: null },
    ),
  selectHole: (id) =>
    set(
      id
        ? {
            selectedHoleId: id,
            selectedJumperId: null,
            selectedComponentIds: [],
            selectedWireIds: [],
            selectedCatalogType: null,
          }
        : { selectedHoleId: null },
    ),
  setActiveJumperSourceHole: (id) => set({ activeJumperSourceHoleId: id }),

  setActiveTool: (tool) =>
    set((state) => ({
      activeTool: tool,
      activeWireSource: tool === "wire" ? state.activeWireSource : null,
      activeWireWaypoints: tool === "wire" ? state.activeWireWaypoints : [],
    })),

  setZoom: (zoom) => {
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom)));
    set({ zoom: clamped });
  },

  zoomIn: () => {
    const next = Math.min(MAX_ZOOM, get().zoom + ZOOM_STEP);
    set({ zoom: next });
  },

  zoomOut: () => {
    const next = Math.max(MIN_ZOOM, get().zoom - ZOOM_STEP);
    set({ zoom: next });
  },

  resetZoom: () => set({ zoom: 100 }),

  setNewProjectDialogOpen: (open) => set({ newProjectDialogOpen: open }),
  setUserGuideOpen: (open) => set({ userGuideOpen: open }),
  toggleUserGuide: () => set((state) => ({ userGuideOpen: !state.userGuideOpen })),
}));
