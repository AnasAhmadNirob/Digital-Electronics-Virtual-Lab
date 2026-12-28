import { useRef, useState, type ChangeEvent } from "react";
import {
  BookOpen,
  CircuitBoard,
  Cpu,
  Download,
  FilePlus2,
  FolderOpen,
  Layers,
  Menu,
  Moon,
  PanelLeft,
  PanelRight,
  Pause,
  Pencil,
  Play,
  Redo2,
  Save,
  Square,
  Sun,
  Undo2,
  X,
} from "lucide-react";
import { Button } from "../common/Button";
import { ProjectSaveStatus } from "../../features/projects/components/ProjectSaveStatus";
import { useCircuitStore } from "../../store/circuitStore";
import { useProjectStore } from "../../store/projectStore";
import { useSimulationStore } from "../../store/simulationStore";
import { useUiStore, type AppRoute } from "../../store/uiStore";
import { downloadProjectJson, parseAndValidateProjectJson } from "../../services/projectJson";
import { cn } from "../../utils/cn";

interface TopNavBarProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

const NAV_ITEMS: readonly { id: AppRoute; label: string; accent: string }[] = [
  { id: "workbench", label: "Workbench", accent: "#38BDF8" },
  { id: "projects", label: "Projects", accent: "#2DD4BF" },
  { id: "instruments", label: "Instruments", accent: "#A78BFA" },
  { id: "library", label: "Catalog", accent: "#FBBF24" },
  { id: "roadmap", label: "Roadmap", accent: "#34D399" },
];

export function TopNavBar({ activeRoute, onNavigate }: TopNavBarProps) {
  const project = useCircuitStore((s) => s.project);
  const isDirty = useCircuitStore((s) => s.isDirty);
  const canUndo = useCircuitStore((s) => s.past.length > 0);
  const canRedo = useCircuitStore((s) => s.future.length > 0);
  const setProjectName = useCircuitStore((s) => s.setProjectName);
  const setEditorMode = useCircuitStore((s) => s.setEditorMode);
  const saveDraft = useCircuitStore((s) => s.saveDraft);
  const loadImportedProject = useCircuitStore((s) => s.loadImportedProject);
  const undo = useCircuitStore((s) => s.undo);
  const redo = useCircuitStore((s) => s.redo);

  const appendLog = useSimulationStore((s) => s.appendLog);
  const engineAvailable = useSimulationStore((s) => s.engineAvailable);
  const autoEvaluate = useSimulationStore((s) => s.autoEvaluate);
  const simStatus = useSimulationStore((s) => s.status);
  const runSimulation = useSimulationStore((s) => s.runSimulation);
  const pauseSimulation = useSimulationStore((s) => s.pauseSimulation);
  const stopSimulation = useSimulationStore((s) => s.stopSimulation);

  const leftSidebarOpen = useUiStore((s) => s.leftSidebarOpen);
  const rightSidebarOpen = useUiStore((s) => s.rightSidebarOpen);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const toggleUserGuide = useUiStore((s) => s.toggleUserGuide);
  const toggleLeftSidebar = useUiStore((s) => s.toggleLeftSidebar);
  const toggleRightSidebar = useUiStore((s) => s.toggleRightSidebar);
  const setMobileLeftDrawerOpen = useUiStore((s) => s.setMobileLeftDrawerOpen);
  const setMobileRightDrawerOpen = useUiStore((s) => s.setMobileRightDrawerOpen);
  const setNewProjectDialogOpen = useUiStore((s) => s.setNewProjectDialogOpen);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const setActiveWireSource = useUiStore((s) => s.setActiveWireSource);
  const setActiveJumperSourceHole = useUiStore((s) => s.setActiveJumperSourceHole);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(project.name);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const startEditingName = () => {
    setNameDraft(project.name);
    setEditingName(true);
  };

  const commitProjectName = () => {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== project.name) {
      setProjectName(trimmed);
      appendLog("info", "PROJECT", `Renamed project to "${trimmed}".`);
    }
    setEditingName(false);
  };

  const handleSave = () => {
    const ps = useProjectStore.getState();
    if (ps.storageAvailable) {
      void ps.saveProjectNow(project, { force: true }).then((res) => {
        if (res.ok) {
          appendLog("info", "STORAGE", `Saved "${project.name}" to IndexedDB.`);
        } else {
          appendLog("error", "STORAGE", res.error);
        }
      });
      return;
    }
    const result = saveDraft();
    if (result.ok) {
      appendLog("info", "PROJECT", `Saved draft "${project.name}" locally (IndexedDB unavailable).`);
    } else {
      appendLog("error", "PROJECT", result.error ?? "Failed to save project draft.");
    }
  };

  const handleExport = () => {
    downloadProjectJson(project);
    appendLog("info", "EXPORT", `Exported project "${project.name}" as JSON schema v${project.version}.`);
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseAndValidateProjectJson(text);
      if (!result.ok) {
        appendLog("error", "IMPORT", `Rejected "${file.name}": ${result.error}`);
        return;
      }
      loadImportedProject(result.project);
      clearSelection();
      setActiveWireSource(null);
      setActiveJumperSourceHole(null);
      appendLog(
        "info",
        "IMPORT",
        `Loaded project "${result.project.name}" (${result.project.components.length} components, ${result.project.wires.length} wires).`,
      );
      if (result.warning) {
        appendLog("warn", "IMPORT", result.warning);
      }
      onNavigate("workbench");
    } catch {
      appendLog("error", "IMPORT", `Failed to read "${file.name}".`);
    }
  };

  const handleModeSwitch = (mode: "schematic" | "breadboard") => {
    if (project.mode === mode) return;
    setEditorMode(mode);
    appendLog(
      "info",
      "WORKSPACE",
      `Switched editor mode to ${mode === "schematic" ? "Schematic" : "Breadboard"}.`,
    );
  };

  const handleUndo = () => {
    if (undo()) {
      setActiveWireSource(null);
      setActiveJumperSourceHole(null);
      appendLog("info", "HISTORY", "Undid last change.");
    }
  };

  const handleRedo = () => {
    if (redo()) {
      setActiveWireSource(null);
      setActiveJumperSourceHole(null);
      appendLog("info", "HISTORY", "Redid last change.");
    }
  };

  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#263342] bg-[#111821] px-2.5 lg:px-3">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportFile}
        aria-label="Import project JSON file"
      />

      {/* Left: Brand, Sidebar Toggle & Project Name */}
      <div className="flex min-w-0 items-center gap-2">
        {activeRoute === "workbench" && (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="hidden lg:inline-flex"
              active={leftSidebarOpen}
              onClick={toggleLeftSidebar}
              title="Toggle Component Library (Ctrl+B)"
              aria-label="Toggle Component Library"
            >
              <PanelLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileLeftDrawerOpen(true)}
              title="Open Component Library"
              aria-label="Open Component Library"
            >
              <Cpu className="h-4 w-4" />
            </Button>
          </>
        )}

        <button
          type="button"
          onClick={() => onNavigate("workbench")}
          className="flex shrink-0 items-center gap-2 rounded-[4px] px-1 py-0.5 text-left hover:bg-[#151D27] transition-colors"
          aria-label="Digital Electronics Virtual Lab home"
        >
          <svg
            viewBox="0 0 28 28"
            className="h-6 w-6 shrink-0"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="1"
              y="1"
              width="26"
              height="26"
              rx="4"
              fill="#151D27"
              stroke="#3B82F6"
              strokeWidth="1.5"
            />
            <path d="M5 10.5H10M5 17.5H10M19.5 14H23" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" />
            <path
              d="M10 8H13.5C16.8 8 19.5 10.69 19.5 14C19.5 17.31 16.8 20 13.5 20H10V8Z"
              stroke="#E5E7EB"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <circle cx="21.5" cy="14" r="1.4" fill="#22C55E" />
          </svg>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold tracking-wide text-[#E5E7EB]">DEVL</span>
              <span className="hidden rounded-[3px] border border-[#263342] bg-[#151D27] px-1 py-px font-mono text-[9px] text-[#94A3B8] sm:inline">
                M8
              </span>
            </div>
            <div className="hidden text-[10px] text-[#64748B] 2xl:block">
              Digital Electronics Virtual Lab
            </div>
          </div>
        </button>

        <div className="hidden h-5 w-px bg-[#263342] md:block" />

        {/* Inline Editable Project Name */}
        <div className="hidden min-w-0 items-center md:flex">
          {editingName ? (
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitProjectName}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitProjectName();
                if (e.key === "Escape") setEditingName(false);
              }}
              autoFocus
              aria-label="Edit project name"
              className="h-7 w-40 rounded-[4px] border border-[#3B82F6] bg-[#0B0F14] px-2 text-xs text-[#E5E7EB] focus:outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={startEditingName}
              title="Click to rename project"
              className="group flex max-w-[180px] items-center gap-1.5 rounded-[4px] border border-transparent px-2 py-1 text-xs text-[#E5E7EB] hover:border-[#263342] hover:bg-[#151D27] transition-colors"
            >
              <span className="truncate font-medium">{project.name}</span>
              {isDirty && (
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F59E0B]"
                  title="Unsaved local changes"
                  aria-label="Unsaved changes"
                />
              )}
              <Pencil className="h-3 w-3 shrink-0 text-[#64748B] opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
          )}
        </div>
      </div>

      {/* Center: Hash-Routed Navigation */}
      <nav aria-label="Primary navigation" className="hidden h-full items-center gap-1 md:flex">
        {NAV_ITEMS.map((item) => {
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "relative flex h-full items-center px-3 text-xs font-medium transition-colors",
                isActive ? "text-[#E5E7EB]" : "text-[#94A3B8] hover:text-[#E5E7EB]",
              )}
            >
              {item.label}
              {isActive && (
                <span
                  className="absolute right-1.5 bottom-0 left-1.5 h-[2.5px] rounded-full"
                  style={{ backgroundColor: item.accent }}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Right: Project Controls, Mode Switch, Sim Controls & Inspector Toggle */}
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          variant="ghost"
          size="xs"
          onClick={toggleUserGuide}
          title="Open User Guide (?)"
          aria-label="Open User Guide"
          className="border border-[#263342] bg-[#0B0F14] px-2"
        >
          <BookOpen className="h-3.5 w-3.5 text-[#38BDF8]" />
          <span className="hidden xl:inline text-[11px] text-[#E5E7EB]">Guide</span>
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={toggleTheme}
          title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          className="border border-[#263342] bg-[#0B0F14]"
        >
          {theme === "dark" ? (
            <Sun className="h-3.5 w-3.5 text-[#FBBF24]" />
          ) : (
            <Moon className="h-3.5 w-3.5 text-[#3B82F6]" />
          )}
        </Button>
        <ProjectSaveStatus onOpenProjects={() => onNavigate("projects")} />
        <div className="hidden items-center gap-0.5 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-0.5 sm:flex">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setNewProjectDialogOpen(true)}
            title="New Project"
            aria-label="New Project"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleSave}
            title="Save Draft Locally (Ctrl+S)"
            aria-label="Save Draft"
          >
            <Save className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleImportClick}
            title="Import Project JSON"
            aria-label="Import Project"
          >
            <FolderOpen className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleExport}
            title="Export Project JSON"
            aria-label="Export Project"
          >
            <Download className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="hidden items-center gap-0.5 xl:flex">
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!canUndo}
            onClick={handleUndo}
            title={canUndo ? "Undo (Ctrl+Z)" : "Nothing to undo"}
            aria-label="Undo"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!canRedo}
            onClick={handleRedo}
            title={canRedo ? "Redo (Ctrl+Shift+Z)" : "Nothing to redo"}
            aria-label="Redo"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
        </div>

        {/* Active Editor Mode Segmented Switch */}
        <div
          className="hidden items-center rounded-[4px] border border-[#263342] bg-[#0B0F14] p-0.5 lg:flex"
          role="group"
          aria-label="Editor mode"
        >
          <button
            type="button"
            onClick={() => handleModeSwitch("schematic")}
            aria-pressed={project.mode === "schematic"}
            className={cn(
              "flex h-6 items-center gap-1.5 rounded-[3px] px-2 text-[11px] font-medium transition-colors",
              project.mode === "schematic"
                ? "bg-[#1B2532] text-[#E5E7EB]"
                : "text-[#94A3B8] hover:text-[#E5E7EB]",
            )}
          >
            <Layers className="h-3 w-3 text-[#3B82F6]" />
            <span>Schematic</span>
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch("breadboard")}
            aria-pressed={project.mode === "breadboard"}
            className={cn(
              "flex h-6 items-center gap-1.5 rounded-[3px] px-2 text-[11px] font-medium transition-colors",
              project.mode === "breadboard"
                ? "bg-[#1B2532] text-[#E5E7EB]"
                : "text-[#94A3B8] hover:text-[#E5E7EB]",
            )}
          >
            <CircuitBoard className="h-3 w-3 text-[#64748B]" />
            <span>Breadboard</span>
          </button>
        </div>

        {/* Live Simulation Controls Mirroring Section 4.2 A */}
        <div
          className="hidden items-center gap-0.5 rounded-[4px] border border-[#263342] bg-[#0B0F14] p-0.5 2xl:flex"
          role="group"
          aria-label="Simulation controls"
        >
          <Button
            variant="ghost"
            size="icon-sm"
            active={autoEvaluate}
            disabled={!engineAvailable}
            onClick={() =>
              runSimulation({
                components: project.components,
                wires: project.wires,
                nets: project.nets,
                breadboard: project.breadboard,
              })
            }
            title="Run simulation"
            aria-label="Run simulation"
          >
            <Play className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!autoEvaluate}
            onClick={pauseSimulation}
            title="Pause simulation"
            aria-label="Pause simulation"
          >
            <Pause className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={simStatus === "idle" || simStatus === "stopped"}
            onClick={stopSimulation}
            title="Stop simulation"
            aria-label="Stop simulation"
          >
            <Square className="h-3 w-3" />
          </Button>
        </div>

        {activeRoute === "workbench" && (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="hidden lg:inline-flex"
              active={rightSidebarOpen}
              onClick={toggleRightSidebar}
              title="Toggle Properties Inspector (Ctrl+I)"
              aria-label="Toggle Properties Inspector"
            >
              <PanelRight className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileRightDrawerOpen(true)}
              title="Open Properties Inspector"
              aria-label="Open Properties Inspector"
            >
              <PanelRight className="h-4 w-4" />
            </Button>
          </>
        )}

        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
        >
          {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </Button>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="absolute top-12 right-0 left-0 z-40 border-b border-[#263342] bg-[#151D27] p-3 md:hidden">
          <div className="mb-3 flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setMobileMenuOpen(false);
                }}
                className={cn(
                  "rounded-[4px] px-2.5 py-1.5 text-left text-xs font-medium",
                  activeRoute === item.id
                    ? "bg-[#3B82F6]/15 text-[#60A5FA]"
                    : "text-[#94A3B8] hover:bg-[#1B2532] hover:text-[#E5E7EB]",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mb-3 border-t border-[#263342] pt-3">
            <div className="mb-1.5 text-[10px] font-mono uppercase tracking-wider text-[#64748B]">
              Project
            </div>
            <input
              type="text"
              value={project.name}
              onChange={(e) => setProjectName(e.target.value)}
              aria-label="Project name"
              className="mb-2 h-8 w-full rounded-[4px] border border-[#263342] bg-[#0B0F14] px-2.5 text-xs text-[#E5E7EB]"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  setNewProjectDialogOpen(true);
                  setMobileMenuOpen(false);
                }}
              >
                <FilePlus2 className="h-3 w-3" />
                New
              </Button>
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  handleSave();
                  setMobileMenuOpen(false);
                }}
              >
                <Save className="h-3 w-3" />
                Save
              </Button>
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  handleImportClick();
                  setMobileMenuOpen(false);
                }}
              >
                <FolderOpen className="h-3 w-3" />
                Import
              </Button>
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  handleExport();
                  setMobileMenuOpen(false);
                }}
              >
                <Download className="h-3 w-3" />
                Export
              </Button>
            </div>
          </div>

          <div className="border-t border-[#263342] pt-3">
            <Button
              variant="outline"
              size="xs"
              className="mb-2 w-full"
              onClick={() => {
                toggleUserGuide();
                setMobileMenuOpen(false);
              }}
            >
              <BookOpen className="h-3.5 w-3.5 text-[#38BDF8]" />
              Open User Guide
            </Button>
            <div className="mb-1.5 text-[10px] font-mono uppercase tracking-wider text-[#64748B]">
              Editor Mode
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                variant={project.mode === "schematic" ? "primary" : "outline"}
                size="xs"
                onClick={() => {
                  handleModeSwitch("schematic");
                  setMobileMenuOpen(false);
                }}
              >
                Schematic
              </Button>
              <Button
                variant={project.mode === "breadboard" ? "primary" : "outline"}
                size="xs"
                onClick={() => {
                  handleModeSwitch("breadboard");
                  setMobileMenuOpen(false);
                }}
              >
                Breadboard
              </Button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
