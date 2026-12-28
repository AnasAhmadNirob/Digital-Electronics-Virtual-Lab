import { AlertTriangle, CheckCircle2, CloudOff, Loader2, Save } from "lucide-react";
import { useCircuitStore } from "../../../store/circuitStore";
import { useProjectStore } from "../../../store/projectStore";
import { cn } from "../../../utils/cn";

interface ProjectSaveStatusProps {
  onOpenProjects?: () => void;
}

/** Compact save-status pill reflecting real IndexedDB transaction state. */
export function ProjectSaveStatus({ onOpenProjects }: ProjectSaveStatusProps) {
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const lastError = useProjectStore((s) => s.lastError);
  const saveProjectNow = useProjectStore((s) => s.saveProjectNow);
  const project = useCircuitStore((s) => s.project);

  const meta = {
    idle: { label: "Idle", icon: Save, cls: "text-[#94A3B8] border-[#263342] bg-[#0B0F14]" },
    dirty: { label: "Unsaved", icon: Save, cls: "text-[#FBBF24] border-[#F59E0B]/40 bg-[#F59E0B]/10" },
    saving: { label: "Saving…", icon: Loader2, cls: "text-[#60A5FA] border-[#3B82F6]/40 bg-[#3B82F6]/10" },
    saved: { label: "Saved", icon: CheckCircle2, cls: "text-[#4ADE80] border-[#22C55E]/35 bg-[#22C55E]/10" },
    error: { label: "Save Error", icon: AlertTriangle, cls: "text-[#F87171] border-[#EF4444]/40 bg-[#EF4444]/10" },
    unavailable: { label: "No IDB", icon: CloudOff, cls: "text-[#94A3B8] border-[#35475C] bg-[#151D27]" },
  }[saveStatus];

  const Icon = meta.icon;

  return (
    <button
      type="button"
      onClick={() => {
        if (saveStatus === "error" || saveStatus === "dirty") {
          void saveProjectNow(project, { force: true });
        } else {
          onOpenProjects?.();
        }
      }}
      title={
        lastError
          ? `${meta.label}: ${lastError}`
          : saveStatus === "saved"
            ? "All persistent changes committed to IndexedDB (click to open Projects)"
            : saveStatus === "dirty"
              ? "Pending autosave — click to save immediately"
              : "Project storage status"
      }
      aria-label={`Project save status: ${meta.label}`}
      className={cn(
        "hidden h-6 items-center gap-1 rounded-[3px] border px-1.5 font-mono text-[10px] transition-colors sm:inline-flex",
        meta.cls,
      )}
    >
      <Icon className={cn("h-3 w-3", saveStatus === "saving" && "animate-spin")} />
      <span className="hidden xl:inline">{meta.label}</span>
    </button>
  );
}
