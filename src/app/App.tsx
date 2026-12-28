import { lazy, Suspense, useEffect } from "react";
import { X } from "lucide-react";
import { TopNavBar } from "../components/layout/TopNavBar";
import { ComponentLibrary } from "../components/panels/ComponentLibrary";
import { PropertiesInspector } from "../components/panels/PropertiesInspector";
import { WorkspaceCanvas } from "../components/panels/WorkspaceCanvas";
import { SimulationPanel } from "../components/panels/SimulationPanel";
import { NewProjectDialog } from "../components/common/Dialog";
import { UserGuideDialog } from "../components/common/UserGuideDialog";
import { Button } from "../components/common/Button";
import { useProjectPersistence } from "../features/projects/hooks/useProjectPersistence";
import { useHashRoute } from "../hooks/useHashRoute";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import { useSimulationSync } from "../hooks/useSimulationSync";
import { useCircuitStore } from "../store/circuitStore";
import { useProjectStore } from "../store/projectStore";
import { useSimulationStore } from "../store/simulationStore";
import { useUiStore } from "../store/uiStore";

// Route-level code splitting keeps the initial Workbench bundle leaner.
const CatalogView = lazy(() =>
  import("../features/dashboard/CatalogView").then((m) => ({ default: m.CatalogView })),
);
const RoadmapView = lazy(() =>
  import("../features/dashboard/RoadmapView").then((m) => ({ default: m.RoadmapView })),
);
const InstrumentsView = lazy(() =>
  import("../features/instruments/components/InstrumentsView").then((m) => ({
    default: m.InstrumentsView,
  })),
);
const ProjectManager = lazy(() =>
  import("../features/projects/components/ProjectManager").then((m) => ({
    default: m.ProjectManager,
  })),
);

function RouteLoadingFallback() {
  return (
    <div className="flex flex-1 items-center justify-center bg-[#0B0F14] font-mono text-xs text-[#64748B]">
      Loading workspace module…
    </div>
  );
}

export function App() {
  const { activeRoute, navigate } = useHashRoute();
  const theme = useUiStore((s) => s.theme);
  useKeyboardShortcuts();
  useSimulationSync();
  useProjectPersistence();

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const leftSidebarOpen = useUiStore((s) => s.leftSidebarOpen);
  const rightSidebarOpen = useUiStore((s) => s.rightSidebarOpen);
  const mobileLeftDrawerOpen = useUiStore((s) => s.mobileLeftDrawerOpen);
  const mobileRightDrawerOpen = useUiStore((s) => s.mobileRightDrawerOpen);
  const setMobileLeftDrawerOpen = useUiStore((s) => s.setMobileLeftDrawerOpen);
  const setMobileRightDrawerOpen = useUiStore((s) => s.setMobileRightDrawerOpen);
  const selectCatalogType = useUiStore((s) => s.selectCatalogType);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const setActiveWireSource = useUiStore((s) => s.setActiveWireSource);
  const newProjectDialogOpen = useUiStore((s) => s.newProjectDialogOpen);
  const setNewProjectDialogOpen = useUiStore((s) => s.setNewProjectDialogOpen);
  const userGuideOpen = useUiStore((s) => s.userGuideOpen);
  const setUserGuideOpen = useUiStore((s) => s.setUserGuideOpen);

  const newProject = useCircuitStore((s) => s.newProject);
  const appendLog = useSimulationStore((s) => s.appendLog);

  const handleCreateProject = (name: string, mode: "schematic" | "breadboard") => {
    const ps = useProjectStore.getState();
    const prevProject = useCircuitStore.getState().project;
    if (ps.storageAvailable && (ps.saveStatus === "dirty" || ps.saveStatus === "saving")) {
      void ps.saveProjectNow(prevProject, { force: true });
    }
    newProject({ name, mode });
    const created = useCircuitStore.getState().project;
    if (ps.storageAvailable) {
      void ps.saveProjectNow(created, { force: true });
    }
    selectCatalogType(null);
    clearSelection();
    setActiveWireSource(null);
    appendLog("info", "PROJECT", `Created new project "${name}" (${mode} mode).`);
    navigate("workbench");
  };

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#0B0F14] text-[#E5E7EB]">
      <TopNavBar activeRoute={activeRoute} onNavigate={navigate} />

      {activeRoute === "workbench" && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            {/* Desktop Left Component Library */}
            {leftSidebarOpen && (
              <div className="hidden h-full w-[256px] shrink-0 border-r border-[#263342] lg:block xl:w-[268px]">
                <ComponentLibrary />
              </div>
            )}

            {/* Central Workspace */}
            <WorkspaceCanvas onNavigate={navigate} />

            {/* Desktop Right Properties Inspector */}
            {rightSidebarOpen && (
              <div className="hidden h-full w-[268px] shrink-0 border-l border-[#263342] lg:block xl:w-[288px]">
                <PropertiesInspector />
              </div>
            )}

            {/* Mobile/Tablet Left Drawer */}
            {mobileLeftDrawerOpen && (
              <div className="fixed inset-0 z-40 flex lg:hidden">
                <div
                  className="fixed inset-0 bg-[#0B0F14]/70"
                  onClick={() => setMobileLeftDrawerOpen(false)}
                  aria-hidden="true"
                />
                <div className="relative z-10 flex h-full w-[280px] max-w-[85vw] flex-col border-r border-[#263342] bg-[#111821]">
                  <div className="flex h-9 shrink-0 items-center justify-end border-b border-[#263342] px-2">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setMobileLeftDrawerOpen(false)}
                      aria-label="Close component library drawer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div className="min-h-0 flex-1">
                    <ComponentLibrary
                      onItemSelected={() => {
                        setMobileLeftDrawerOpen(false);
                        setMobileRightDrawerOpen(true);
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Mobile/Tablet Right Drawer */}
            {mobileRightDrawerOpen && (
              <div className="fixed inset-0 z-40 flex justify-end lg:hidden">
                <div
                  className="fixed inset-0 bg-[#0B0F14]/70"
                  onClick={() => setMobileRightDrawerOpen(false)}
                  aria-hidden="true"
                />
                <div className="relative z-10 flex h-full w-[290px] max-w-[88vw] flex-col border-l border-[#263342] bg-[#111821]">
                  <div className="flex h-9 shrink-0 items-center justify-start border-b border-[#263342] px-2">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setMobileRightDrawerOpen(false)}
                      aria-label="Close properties inspector drawer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div className="min-h-0 flex-1">
                    <PropertiesInspector />
                  </div>
                </div>
              </div>
            )}
          </div>

          <SimulationPanel onNavigate={navigate} />
        </div>
      )}

      {activeRoute === "projects" && (
        <Suspense fallback={<RouteLoadingFallback />}>
          <ProjectManager onNavigate={navigate} />
        </Suspense>
      )}
      {activeRoute === "instruments" && (
        <Suspense fallback={<RouteLoadingFallback />}>
          <InstrumentsView onNavigate={navigate} />
        </Suspense>
      )}
      {activeRoute === "library" && (
        <Suspense fallback={<RouteLoadingFallback />}>
          <CatalogView onNavigate={navigate} />
        </Suspense>
      )}
      {activeRoute === "roadmap" && (
        <Suspense fallback={<RouteLoadingFallback />}>
          <RoadmapView onNavigate={navigate} />
        </Suspense>
      )}

      <NewProjectDialog
        open={newProjectDialogOpen}
        onClose={() => setNewProjectDialogOpen(false)}
        onCreate={handleCreateProject}
      />

      <UserGuideDialog
        open={userGuideOpen}
        onClose={() => setUserGuideOpen(false)}
        onNavigate={navigate}
      />
    </div>
  );
}
export default App;
