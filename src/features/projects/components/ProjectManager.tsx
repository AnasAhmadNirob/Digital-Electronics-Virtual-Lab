import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  AlertTriangle,
  CloudOff,
  FolderPlus,
  HardDrive,
  RefreshCw,
  Save,
  Sliders,
  Upload,
} from "lucide-react";
import { Badge } from "../../../components/common/Badge";
import { Button } from "../../../components/common/Button";
import { Dialog } from "../../../components/common/Dialog";
import {
  downloadProjectJson,
  parseAndValidateProjectJson,
} from "../../../services/projectJson";
import { useCircuitStore } from "../../../store/circuitStore";
import { useInstrumentStore } from "../../../store/instrumentStore";
import {
  extractInstrumentPreset,
  useProjectStore,
} from "../../../store/projectStore";
import { useSimulationStore } from "../../../store/simulationStore";
import { useUiStore, type AppRoute } from "../../../store/uiStore";
import { createId } from "../../../utils/id";
import { applyInstrumentPreset } from "../hooks/useProjectPersistence";
import { buildDuplicateName } from "../storage/projectRepository";
import type { ProjectMetadata } from "../types";
import { ProjectCard } from "./ProjectCard";

interface ProjectManagerProps {
  onNavigate: (route: AppRoute) => void;
}

export function ProjectManager({ onNavigate }: ProjectManagerProps) {
  const activeProject = useCircuitStore((s) => s.project);
  const loadImportedProject = useCircuitStore((s) => s.loadImportedProject);
  const setNewProjectDialogOpen = useUiStore((s) => s.setNewProjectDialogOpen);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const appendLog = useSimulationStore((s) => s.appendLog);

  const projects = useProjectStore((s) => s.projects);
  const storageAvailable = useProjectStore((s) => s.storageAvailable);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const lastError = useProjectStore((s) => s.lastError);
  const recoveryMarker = useProjectStore((s) => s.recoveryMarker);
  const refreshProjects = useProjectStore((s) => s.refreshProjects);
  const saveProjectNow = useProjectStore((s) => s.saveProjectNow);
  const openProjectById = useProjectStore((s) => s.openProjectById);
  const renameStoredProject = useProjectStore((s) => s.renameStoredProject);
  const duplicateStoredProject = useProjectStore((s) => s.duplicateStoredProject);
  const deleteStoredProject = useProjectStore((s) => s.deleteStoredProject);
  const dismissRecovery = useProjectStore((s) => s.dismissRecovery);

  const [busy, setBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectMetadata | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  const flushActiveIfNeeded = async () => {
    if (storageAvailable && (saveStatus === "dirty" || saveStatus === "saving")) {
      await saveProjectNow(useCircuitStore.getState().project, { force: true });
    }
  };

  const handleOpen = async (id: string) => {
    setBusy(true);
    setImportError(null);
    setStatusNote(null);
    try {
      await flushActiveIfNeeded();
      const res = await openProjectById(id);
      if (!res.ok) {
        setImportError(res.error);
        return;
      }
      loadImportedProject(res.value.project);
      clearSelection();
      applyInstrumentPreset(res.value.instrumentPreset);
      appendLog("info", "STORAGE", `Opened project "${res.value.project.name}".`);
      onNavigate("workbench");
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (id: string, name: string) => {
    setBusy(true);
    try {
      const res = await renameStoredProject(id, name);
      if (res.ok) {
        if (id === activeProject.id) {
          useCircuitStore.getState().setProjectName(name);
        }
        setStatusNote(`Renamed project to "${name}".`);
      } else {
        setImportError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    setBusy(true);
    try {
      const res = await duplicateStoredProject(id);
      if (res.ok) {
        setStatusNote(`Created copy "${res.value.project.name}".`);
      } else {
        setImportError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (id: string) => {
    if (id === activeProject.id) {
      downloadProjectJson(activeProject);
      setStatusNote(`Exported JSON backup for "${activeProject.name}".`);
      return;
    }
    const res = await openProjectById(id);
    if (res.ok) {
      downloadProjectJson(res.value.project);
      setStatusNote(`Exported JSON backup for "${res.value.project.name}".`);
    } else {
      setImportError(res.error);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const target = deleteTarget;
      const res = await deleteStoredProject(target.id);
      if (res.ok) {
        setStatusNote(`Deleted "${target.name}" from IndexedDB.`);
      } else {
        setImportError(res.error);
      }
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCurrentPreset = async () => {
    setBusy(true);
    try {
      const inst = useInstrumentStore.getState();
      const preset = extractInstrumentPreset(inst.session, inst.scope, inst.viewRange);
      const res = await saveProjectNow(activeProject, { instrumentPreset: preset, force: true });
      if (res.ok) {
        setStatusNote(`Saved instrument preset (config only) with "${activeProject.name}".`);
        appendLog("info", "STORAGE", "Saved instrument configuration preset to project.");
      } else {
        setImportError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImportError(null);
    setStatusNote(null);

    try {
      const raw = await file.text();
      const validation = parseAndValidateProjectJson(raw);
      if (!validation.ok) {
        setImportError(`Import rejected (${file.name}): ${validation.error}`);
        return;
      }

      await flushActiveIfNeeded();

      // Avoid silently overwriting an existing project sharing the same ID or name.
      let imported = validation.project;
      const existingIds = new Set(projects.map((p) => p.id));
      const existingNames = projects.map((p) => p.name);
      if (existingIds.has(imported.id)) {
        imported = {
          ...imported,
          id: createId("circuit"),
          name: buildDuplicateName(imported.name, existingNames),
        };
      }

      if (storageAvailable) {
        const saved = await saveProjectNow(imported, { force: true });
        if (!saved.ok) {
          setImportError(saved.error);
          return;
        }
      }

      loadImportedProject(imported);
      clearSelection();
      setStatusNote(
        `Imported "${imported.name}"${validation.warning ? ` — ${validation.warning}` : "."}`,
      );
      appendLog("info", "IMPORT", `Imported "${imported.name}" cleanly.`);
      onNavigate("workbench");
    } catch {
      setImportError(`Failed to read "${file.name}".`);
    }
  };

  return (
    <main
      aria-label="Project manager"
      className="min-h-0 flex-1 overflow-y-auto bg-[#0B0F14] px-4 py-6 lg:px-8"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportFile}
        aria-label="Import project backup JSON"
      />

      <div className="mx-auto max-w-5xl space-y-5">
        {/* Header */}
        <div className="flex flex-col justify-between gap-3 border-b border-[#263342] pb-4 sm:flex-row sm:items-end">
          <div>
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-[#3B82F6]">
              <HardDrive className="h-3.5 w-3.5" />
              <span>IndexedDB Local Project Library</span>
            </div>
            <h1 className="mt-1 text-lg font-semibold text-[#E5E7EB]">Project Manager</h1>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Manage multiple persistent circuits stored locally in IndexedDB. JSON export downloads
              a portable backup file (<span className="font-mono">.devl.json</span>) separate from
              browser storage.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="outline"
              size="xs"
              disabled={busy || !storageAvailable}
              onClick={handleSaveCurrentPreset}
              title="Persist channel labels, bus groups, trigger settings, and view range (excludes live buffers)"
            >
              <Sliders className="h-3 w-3" />
              Save Instrument Preset
            </Button>
            <Button
              variant="outline"
              size="xs"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3 w-3" />
              Import JSON
            </Button>
            <Button
              variant="primary"
              size="xs"
              disabled={busy}
              onClick={() => setNewProjectDialogOpen(true)}
            >
              <FolderPlus className="h-3 w-3" />
              New Project
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={busy}
              onClick={() => void refreshProjects()}
              aria-label="Refresh project list"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Active Project Quick Status */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#263342] bg-[#111821] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Badge variant={saveStatus === "saved" ? "success" : saveStatus === "error" ? "error" : "warning"}>
              {saveStatus.toUpperCase()}
            </Badge>
            <span className="font-medium text-[#E5E7EB]">Active: {activeProject.name}</span>
            <span className="font-mono text-[10px] text-[#64748B]">({activeProject.id})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="xs"
              disabled={busy || !storageAvailable}
              onClick={() => void saveProjectNow(activeProject, { force: true })}
            >
              <Save className="h-3 w-3" />
              Save Now
            </Button>
            <Button variant="ghost" size="xs" onClick={() => onNavigate("workbench")}>
              Workbench
            </Button>
          </div>
        </div>

        {/* Storage Unavailable Warning */}
        {!storageAvailable && (
          <div className="flex items-start gap-2 rounded-[4px] border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3 text-xs text-[#FDE68A]">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
            <span>
              IndexedDB storage is unavailable in this environment (e.g., restricted private mode or
              headless test context). Use <strong>Export JSON</strong> to save backups safely.
            </span>
          </div>
        )}

        {/* Recovery Banner */}
        {recoveryMarker && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3.5 py-2.5 text-xs text-[#FDE68A]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#F59E0B]" />
              <span>
                Interrupted session detected for <strong>{recoveryMarker.name}</strong> (
                {recoveryMarker.reason === "save-failed" ? "last save failed" : "unsaved changes"}).
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {projects.some((p) => p.id === recoveryMarker.projectId) && (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => void handleOpen(recoveryMarker.projectId)}
                >
                  Open Stored Copy
                </Button>
              )}
              <Button variant="ghost" size="xs" onClick={dismissRecovery}>
                Dismiss
              </Button>
            </div>
          </div>
        )}

        {/* Error / Status Messages */}
        {(importError || lastError) && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[4px] border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
            <span>{importError ?? lastError}</span>
          </div>
        )}
        {statusNote && (
          <div className="rounded-[4px] border border-[#22C55E]/35 bg-[#22C55E]/10 px-3 py-2 text-xs text-[#4ADE80]">
            {statusNote}
          </div>
        )}

        {/* Project Grid or Empty State */}
        {projects.length === 0 ? (
          <div className="rounded-[4px] border border-dashed border-[#263342] bg-[#111821] px-6 py-12 text-center">
            <HardDrive className="mx-auto mb-3 h-7 w-7 text-[#475569]" />
            <h2 className="text-sm font-semibold text-[#E5E7EB]">No saved projects yet</h2>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#94A3B8]">
              Create a new circuit or save your active workspace to persist components, schematic
              wires, breadboard layouts, and optional instrument presets locally.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button
                variant="primary"
                size="xs"
                disabled={!storageAvailable}
                onClick={() => void saveProjectNow(activeProject, { force: true })}
              >
                <Save className="h-3 w-3" />
                Save Current Workspace
              </Button>
              <Button variant="outline" size="xs" onClick={() => setNewProjectDialogOpen(true)}>
                <FolderPlus className="h-3 w-3" />
                New Project
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((meta) => (
              <ProjectCard
                key={meta.id}
                meta={meta}
                isActive={meta.id === activeProject.id}
                busy={busy}
                onOpen={(id) => void handleOpen(id)}
                onRename={(id, name) => void handleRename(id, name)}
                onDuplicate={(id) => void handleDuplicate(id)}
                onExport={(id) => void handleExport(id)}
                onDeleteRequest={setDeleteTarget}
              />
            ))}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Delete Project"
        description="This permanently removes the project from IndexedDB browser storage."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void handleConfirmDelete()}>
              Delete Permanently
            </Button>
          </>
        }
      >
        <p className="text-xs text-[#CBD5E1]">
          Are you sure you want to delete{" "}
          <strong className="text-[#E5E7EB]">{deleteTarget?.name}</strong>? Export a JSON backup
          first if you may want to reopen it later.
        </p>
      </Dialog>
    </main>
  );
}
