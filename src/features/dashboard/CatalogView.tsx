import { useMemo, useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import {
  COMPONENT_CATEGORIES,
  COMPONENT_DEFINITIONS,
  searchComponentDefinitions,
} from "../components/ComponentRegistry";
import { ComponentSymbol } from "../components/ComponentSymbol";
import type { ComponentCategoryId } from "../../types";
import { Badge } from "../../components/common/Badge";
import { Button } from "../../components/common/Button";
import { useUiStore, type AppRoute } from "../../store/uiStore";
import { cn } from "../../utils/cn";

interface CatalogViewProps {
  onNavigate: (route: AppRoute) => void;
}

export function CatalogView({ onNavigate }: CatalogViewProps) {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<ComponentCategoryId | "all">("all");
  const selectCatalogType = useUiStore((s) => s.selectCatalogType);
  const rightSidebarOpen = useUiStore((s) => s.rightSidebarOpen);
  const toggleRightSidebar = useUiStore((s) => s.toggleRightSidebar);

  const items = useMemo(() => {
    const searched = searchComponentDefinitions(query);
    if (activeCategory === "all") return searched;
    return searched.filter((item) => item.category === activeCategory);
  }, [query, activeCategory]);

  const handleInspectInWorkbench = (type: string) => {
    selectCatalogType(type);
    if (!rightSidebarOpen) toggleRightSidebar();
    onNavigate("workbench");
  };

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-[#0B0F14] px-4 py-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Header */}
        <div className="flex flex-col justify-between gap-3 border-b border-[#263342] pb-4 md:flex-row md:items-end">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-[#3B82F6]">
              Registry-Driven Library
            </div>
            <h1 className="mt-1 text-lg font-semibold text-[#E5E7EB]">
              Component Catalog
            </h1>
            <p className="mt-1 text-xs text-[#94A3B8]">
              {COMPONENT_DEFINITIONS.length} electronic component definitions across 9 categories,
              including datasheet-verified 7400-series TTL DIP pinouts.
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by part number, gate, package..."
              aria-label="Filter component catalog"
              className="h-8 w-full rounded-[4px] border border-[#263342] bg-[#111821] pr-8 pl-8 text-xs text-[#E5E7EB] placeholder:text-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear filter"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-[#64748B] hover:text-[#E5E7EB]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActiveCategory("all")}
            className={cn(
              "rounded-[4px] border px-2.5 py-1 text-[11px] font-medium transition-colors",
              activeCategory === "all"
                ? "border-[#3B82F6] bg-[#3B82F6]/15 text-[#60A5FA]"
                : "border-[#263342] bg-[#111821] text-[#94A3B8] hover:text-[#E5E7EB]",
            )}
          >
            All ({COMPONENT_DEFINITIONS.length})
          </button>
          {COMPONENT_CATEGORIES.map((category) => {
            const count = COMPONENT_DEFINITIONS.filter((d) => d.category === category.id).length;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => setActiveCategory(category.id)}
                className={cn(
                  "rounded-[4px] border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  activeCategory === category.id
                    ? "border-[#3B82F6] bg-[#3B82F6]/15 text-[#60A5FA]"
                    : "border-[#263342] bg-[#111821] text-[#94A3B8] hover:text-[#E5E7EB]",
                )}
              >
                {category.shortLabel} ({count})
              </button>
            );
          })}
        </div>

        {/* Grid */}
        {items.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((def) => {
              const categoryMeta = COMPONENT_CATEGORIES.find((c) => c.id === def.category);
              return (
                <article
                  key={def.type}
                  className="flex flex-col border border-[#263342] bg-[#111821] p-3.5 hover:border-[#35475C] transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-[3px] border border-[#263342] bg-[#0B0F14] text-[#E5E7EB]">
                      <ComponentSymbol
                        symbolKey={def.symbolKey}
                        model={def.model}
                        className="h-9 w-12"
                      />
                    </div>
                    <div className="flex flex-wrap justify-end gap-1">
                      <Badge variant="accent">{def.plannedMilestone}</Badge>
                      <Badge variant="neutral">{def.packageType}</Badge>
                    </div>
                  </div>

                  <div className="mt-3">
                    <h2 className="text-xs font-semibold text-[#E5E7EB]">{def.name}</h2>
                    <div className="mt-0.5 font-mono text-[10px] text-[#64748B]">
                      {categoryMeta?.label} · {def.pinDefinitions.length} pins
                      {def.internalUnits ? ` · ${def.internalUnits} units` : ""}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#94A3B8]">
                      {def.description}
                    </p>
                  </div>

                  <div className="mt-auto pt-3">
                    <Button
                      variant="outline"
                      size="xs"
                      className="w-full justify-between"
                      onClick={() => handleInspectInWorkbench(def.type)}
                    >
                      <span>Inspect Pinout &amp; Spec</span>
                      <ArrowRight className="h-3 w-3" />
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="border border-[#263342] bg-[#111821] p-10 text-center">
            <p className="text-xs text-[#94A3B8]">No component definitions match your filter.</p>
            <Button
              variant="ghost"
              size="xs"
              className="mt-2"
              onClick={() => {
                setQuery("");
                setActiveCategory("all");
              }}
            >
              Reset filters
            </Button>
          </div>
        )}
      </div>
    </main>
  );
}
