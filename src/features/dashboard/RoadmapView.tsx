import { CheckCircle2, Circle, Keyboard, Layers } from "lucide-react";
import { KEYBOARD_SHORTCUTS, ROADMAP_MILESTONES } from "../../data/roadmap";
import { Badge } from "../../components/common/Badge";
import { Button } from "../../components/common/Button";
import type { AppRoute } from "../../store/uiStore";

interface RoadmapViewProps {
  onNavigate: (route: AppRoute) => void;
}

export function RoadmapView({ onNavigate }: RoadmapViewProps) {
  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-[#0B0F14] px-4 py-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header */}
        <div className="flex flex-col justify-between gap-3 border-b border-[#263342] pb-4 sm:flex-row sm:items-end">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-[#3B82F6]">
              ANTIGRAVITY.md Specification
            </div>
            <h1 className="mt-1 text-lg font-semibold text-[#E5E7EB]">
              Development Roadmap &amp; Architecture
            </h1>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Incremental build plan for Digital Electronics Virtual Lab — all 8 planned milestones
              (through Persistence, Project Management &amp; GitHub Pages Deployment) are complete.
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={() => onNavigate("workbench")}>
            Return to Workbench
          </Button>
        </div>

        {/* Milestones */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {ROADMAP_MILESTONES.map((milestone) => {
            const isCurrent = milestone.status === "current";
            const isCompleted = milestone.status === "completed";
            return (
              <article
                key={milestone.tag}
                className={`border p-4 ${
                  isCurrent
                    ? "border-[#3B82F6]/60 bg-[#151D27]"
                    : isCompleted
                      ? "border-[#22C55E]/35 bg-[#111821]"
                      : "border-[#263342] bg-[#111821]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {isCompleted ? (
                      <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
                    ) : isCurrent ? (
                      <CheckCircle2 className="h-4 w-4 text-[#3B82F6]" />
                    ) : (
                      <Circle className="h-4 w-4 text-[#475569]" />
                    )}
                    <span className="font-mono text-[11px] font-semibold text-[#94A3B8]">
                      {milestone.tag}
                    </span>
                    <h2 className="text-xs font-semibold text-[#E5E7EB]">{milestone.title}</h2>
                  </div>
                  <Badge variant={isCompleted ? "success" : isCurrent ? "accent" : "neutral"}>
                    {isCompleted ? "Complete" : isCurrent ? "In Progress" : "Planned"}
                  </Badge>
                </div>

                <p className="mt-2 text-[11px] leading-relaxed text-[#94A3B8]">
                  {milestone.summary}
                </p>

                <ul className="mt-2.5 space-y-1 border-t border-[#1E2937] pt-2.5">
                  {milestone.deliverables.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-[11px] text-[#CBD5E1]"
                    >
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#475569]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 rounded-[3px] border border-[#1E2937] bg-[#0B0F14] px-2.5 py-1.5 text-[10px] text-[#64748B]">
                  <span className="font-medium text-[#94A3B8]">Acceptance:</span>{" "}
                  {milestone.acceptanceCriteria}
                </div>
              </article>
            );
          })}
        </div>

        {/* Bottom Info Grid */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="border border-[#263342] bg-[#111821] p-4">
            <h2 className="flex items-center gap-2 text-xs font-semibold text-[#E5E7EB]">
              <Keyboard className="h-4 w-4 text-[#3B82F6]" />
              Keyboard Shortcuts
            </h2>
            <div className="mt-3 divide-y divide-[#1E2937]">
              {KEYBOARD_SHORTCUTS.map((shortcut) => (
                <div
                  key={shortcut.keys}
                  className="flex items-center justify-between gap-3 py-1.5 text-[11px]"
                >
                  <span className="text-[#94A3B8]">{shortcut.action}</span>
                  <kbd className="shrink-0 rounded-[3px] border border-[#263342] bg-[#0B0F14] px-1.5 py-0.5 font-mono text-[10px] text-[#E5E7EB]">
                    {shortcut.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </section>

          <section className="border border-[#263342] bg-[#111821] p-4">
            <h2 className="flex items-center gap-2 text-xs font-semibold text-[#E5E7EB]">
              <Layers className="h-4 w-4 text-[#3B82F6]" />
              Architecture Layers
            </h2>
            <div className="mt-3 space-y-2 text-[11px]">
              {[
                ["UI Shell & Panels", "src/components/ — Reusable layout, controls, inspectors"],
                ["Component Registry", "src/features/components/ — Metadata & SVG symbols separated"],
                ["State Stores", "src/store/ — circuitStore, simulationStore, uiStore (Zustand)"],
                ["Domain Types", "src/types/ — CircuitProject, Component, Pin, Wire, Net, LogicValue"],
                ["Persistence Helpers", "src/services/ — JSON validation/export & localStorage prefs"],
                ["Simulation Engine (M3+)", "Decoupled headless TypeScript engine (zero React coupling)"],
              ].map(([layer, desc]) => (
                <div
                  key={layer}
                  className="rounded-[3px] border border-[#1E2937] bg-[#0B0F14] px-2.5 py-2"
                >
                  <div className="font-medium text-[#E5E7EB]">{layer}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#64748B]">{desc}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
