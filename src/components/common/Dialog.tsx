import { useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./Button";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function Dialog({ open, onClose, title, description, children, footer }: DialogProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0F14]/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="devl-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-[6px] border border-[#263342] bg-[#151D27] text-[#E5E7EB]">
        <div className="flex items-start justify-between gap-3 border-b border-[#263342] px-4 py-3">
          <div>
            <h2 id="devl-dialog-title" className="text-sm font-semibold text-[#E5E7EB]">
              {title}
            </h2>
            {description && (
              <p className="mt-0.5 text-xs text-[#94A3B8]">{description}</p>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="px-4 py-3.5">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-[#263342] bg-[#111821] px-4 py-2.5 rounded-b-[6px]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

interface NewProjectDialogProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, mode: "schematic" | "breadboard") => void;
}

export function NewProjectDialog({ open, onClose, onCreate }: NewProjectDialogProps) {
  const [name, setName] = useState("Untitled Circuit");
  const [mode, setMode] = useState<"schematic" | "breadboard">("schematic");

  useEffect(() => {
    if (open) {
      setName("Untitled Circuit");
      setMode("schematic");
    }
  }, [open]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onCreate(name.trim() || "Untitled Circuit", mode);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New Circuit Project"
      description="Initialize a clean workspace. Any unsaved metadata changes will be cleared."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit}>
            Create Project
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label
            htmlFor="new-project-name"
            className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]"
          >
            Project Name
          </label>
          <input
            id="new-project-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            className="h-8 w-full rounded-[4px] border border-[#263342] bg-[#0B0F14] px-2.5 text-xs text-[#E5E7EB] placeholder:text-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            placeholder="e.g., 7408 AND Gate Lab"
          />
        </div>

        <div>
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
            Initial Editor Mode
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(["schematic", "breadboard"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMode(option)}
                className={`rounded-[4px] border px-3 py-2 text-left text-xs transition-colors ${
                  mode === option
                    ? "border-[#3B82F6] bg-[#3B82F6]/12 text-[#E5E7EB]"
                    : "border-[#263342] bg-[#0B0F14] text-[#94A3B8] hover:border-[#35475C] hover:text-[#E5E7EB]"
                }`}
              >
                <div className="font-medium capitalize">{option}</div>
                <div className="mt-0.5 text-[10px] text-[#64748B]">
                  {option === "schematic" ? "Logic symbol canvas" : "DIP breadboard layout"}
                </div>
              </button>
            ))}
          </div>
        </div>
      </form>
    </Dialog>
  );
}
