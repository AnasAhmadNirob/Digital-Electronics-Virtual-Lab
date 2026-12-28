import type { ComponentCategoryId, ComponentDefinition } from "../../types";
import { COMPONENT_CATEGORIES } from "./categories";
import { TTL_DEFINITIONS } from "./ttlDefinitions";
import { LOGIC_GATE_DEFINITIONS, SEQUENTIAL_DEFINITIONS } from "./logicAndSequentialDefinitions";
import {
  INPUT_DEFINITIONS,
  INSTRUMENT_DEFINITIONS,
  OUTPUT_DEFINITIONS,
  PASSIVE_DEFINITIONS,
  POWER_DEFINITIONS,
} from "./ioAndLabDefinitions";

export { COMPONENT_CATEGORIES };

/** Complete registry of all component definitions across the 9 DEVL categories. */
export const COMPONENT_DEFINITIONS: readonly ComponentDefinition[] = [
  ...POWER_DEFINITIONS,
  ...INPUT_DEFINITIONS,
  ...LOGIC_GATE_DEFINITIONS,
  ...TTL_DEFINITIONS,
  ...SEQUENTIAL_DEFINITIONS,
  ...OUTPUT_DEFINITIONS,
  ...PASSIVE_DEFINITIONS,
  ...INSTRUMENT_DEFINITIONS,
];

const REGISTRY_MAP = new Map<string, ComponentDefinition>(
  COMPONENT_DEFINITIONS.map((def) => [def.type, def]),
);

/** Look up a single component definition by its unique registry type key. */
export function getComponentDefinition(type: string | null): ComponentDefinition | undefined {
  if (!type) return undefined;
  return REGISTRY_MAP.get(type);
}

/** Return definitions matching a search query (name, model, type, description, category). */
export function searchComponentDefinitions(query: string): ComponentDefinition[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...COMPONENT_DEFINITIONS];

  return COMPONENT_DEFINITIONS.filter((def) => {
    const categoryMeta = COMPONENT_CATEGORIES.find((cat) => cat.id === def.category);
    return (
      def.name.toLowerCase().includes(normalized) ||
      def.model.toLowerCase().includes(normalized) ||
      def.type.toLowerCase().includes(normalized) ||
      def.shortDescription.toLowerCase().includes(normalized) ||
      def.packageType.toLowerCase().includes(normalized) ||
      (categoryMeta?.label.toLowerCase().includes(normalized) ?? false)
    );
  });
}

/** Group definitions by category order for sidebar rendering. */
export function groupByCategory(
  definitions: readonly ComponentDefinition[],
): Record<ComponentCategoryId, ComponentDefinition[]> {
  const grouped: Record<ComponentCategoryId, ComponentDefinition[]> = {
    power: [],
    inputs: [],
    gates: [],
    "ttl-ics": [],
    "flip-flops": [],
    "registers-counters": [],
    outputs: [],
    passive: [],
    instruments: [],
  };

  for (const def of definitions) {
    grouped[def.category].push(def);
  }
  return grouped;
}
