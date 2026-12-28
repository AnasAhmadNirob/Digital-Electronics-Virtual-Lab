import { useState } from "react";
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  Pencil,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "../../../components/common/Badge";
import { Button } from "../../../components/common/Button";
import type { ProjectMetadata } from "../types";
import { cn } from "../../../utils/cn";

interface ProjectCardProps {
  meta: ProjectMetadata;
  isActive: boolean;
  busy?: boolean;
  onOpen: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onDuplicate: (id: string) => void;
  onExport: (id: string) => void;
  onDeleteRequest: (meta: ProjectMetadata) => void;
}

export function ProjectCard({
  meta,
  isActive,
  busy = false,
  onOpen,
  onRename,
  onDuplicate,
  onExport,
  onDeleteRequest,
}: ProjectCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(meta.name);

  const commitRename = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== meta.name) {
      onRename(meta.id, trimmed);
    }
    setEditing(false);
  };

  const formattedDate = new Date(meta.updatedAt).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <article
      className={cn(
        "flex flex-col justify-between gap-3 rounded-[4px] border p-3.5 transition-colors",
        isActive
          ? "border-[#3B82F6]/60 bg-[#151D27]"
          : "border-[#263342] bg-[#111821] hover:border-[#35475C]",
      )}
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          {editing ? (
            <div className="flex min-w-0 flex-1 items-center gap-1">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename();
                  if (e.key === "Escape") {
                    setDraft(meta.name);
                    setEditing(false);
                  }
                }}
                autoFocus
                aria-label={`Rename project ${meta.name}`}
                className="h-6 min-w-0 flex-1 rounded-[3px] border border-[#3B82F6] bg-[#0B0F14] px-1.5 text-xs text-[#E5E7EB] focus:outline-none"
              />
              <Button variant="ghost" size="icon-sm" onClick={commitRename} aria-label="Confirm rename">
                <Check className="h-3 w-3 text-[#4ADE80]" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => {
                  setDraft(meta.name);
                  setEditing(false);
                }}
                aria-label="Cancel rename"
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          ) : (
            <h2 className="truncate text-xs font-semibold text-[#E5E7EB]" title={meta.name}>
              {meta.name}
            </h2>
          )}
          {isActive && <Badge variant="accent">Active</Badge>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
          <Badge variant="neutral">{meta.mode.toUpperCase()}</Badge>
          <span className="rounded-[2px] border border-[#1E2937] bg-[#0B0F14] px-1.5 py-0.5 text-[#94A3B8]">
            v{meta.schemaVersion}
          </span>
          {meta.hasInstrumentPreset && (
            <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#A78BFA]/35 bg-[#A78BFA]/10 px-1.5 py-0.5 text-[#C4B5FD]">
              <Sliders className="h-2.5 w-2.5" />
              Preset
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1 font-mono text-[10px] text-[#94A3B8] tabular-nums">
          <span>{meta.componentCount} comp · {meta.netCount} nets</span>
          <span className="text-right">{meta.wireCount} wires · {meta.jumperCount} jmp</span>
        </div>

        <div className="font-mono text-[9.5px] text-[#64748B]">Updated {formattedDate}</div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#1E2937] pt-2.5">
        <Button
          variant={isActive ? "outline" : "primary"}
          size="xs"
          disabled={busy}
          onClick={() => onOpen(meta.id)}
        >
          <FolderOpen className="h-3 w-3" />
          {isActive ? "Reopen" : "Open"}
        </Button>

        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={busy}
            onClick={() => {
              setDraft(meta.name);
              setEditing(true);
            }}
            title="Rename project"
            aria-label={`Rename ${meta.name}`}
          >
            <Pencil className="h-3 w-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={busy}
            onClick={() => onDuplicate(meta.id)}
            title="Duplicate project"
            aria-label={`Duplicate ${meta.name}`}
          >
            <Copy className="h-3 w-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={busy}
            onClick={() => onExport(meta.id)}
            title="Export JSON backup"
            aria-label={`Export ${meta.name}`}
          >
            <Download className="h-3 w-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={busy}
            onClick={() => onDeleteRequest(meta)}
            title="Delete project"
            aria-label={`Delete ${meta.name}`}
            className="hover:text-[#F87171]"
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </div>
    </article>
  );
}
