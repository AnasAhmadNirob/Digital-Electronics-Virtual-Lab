import type {
  CircuitComponent,
  ComponentCategoryId,
  ComponentDefinition,
  Pin,
  Position,
} from "../../types";
import { createId } from "../../utils/id";

const CATEGORY_PREFIX: Record<ComponentCategoryId, string> = {
  power: "PWR",
  inputs: "SW",
  gates: "G",
  "ttl-ics": "U",
  "flip-flops": "FF",
  "registers-counters": "REG",
  outputs: "D",
  passive: "R",
  instruments: "M",
};

function designatorPrefix(def: ComponentDefinition): string {
  if (def.type === "passive-capacitor") return "C";
  if (def.type === "input-clock" || def.type === "input-manual-clock") return "CLK";
  if (def.type === "output-probe") return "PRB";
  if (def.type === "output-buzzer") return "BZ";
  if (def.type === "power-vcc") return "VCC";
  if (def.type === "power-gnd") return "GND";
  return CATEGORY_PREFIX[def.category];
}

/** Compute the next unused sequential reference designator (e.g., U1, U2, G1, SW1). */
export function nextDesignator(
  definition: ComponentDefinition,
  existingComponents: readonly CircuitComponent[],
): string {
  const prefix = designatorPrefix(definition);
  const existingNames = new Set(existingComponents.map((c) => c.name));
  let idx = 1;
  while (existingNames.has(`${prefix}${idx}`)) {
    idx += 1;
  }
  return `${prefix}${idx}`;
}

/**
 * Instantiate a new placed CircuitComponent from a registry ComponentDefinition.
 * Clones pins and default properties so library definitions remain immutable.
 */
export function createComponentInstance(
  definition: ComponentDefinition,
  position: Position,
  existingComponents: readonly CircuitComponent[] = [],
  nameOverride?: string,
): CircuitComponent {
  const componentId = createId("comp");
  const pins: Pin[] = definition.pinDefinitions.map((pinDef) => ({
    ...pinDef,
    id: createId("pin"),
    componentId,
    netId: null,
    value: "X",
  }));

  return {
    id: componentId,
    type: definition.type,
    name: nameOverride?.trim() || nextDesignator(definition, existingComponents),
    position: { x: position.x, y: position.y },
    rotation: 0,
    pins,
    properties: { ...definition.defaultProperties },
    layout: {
      schematic: { x: position.x, y: position.y },
      breadboard: { x: position.x, y: position.y },
    },
  };
}

/** Deep-clone circuit components without sharing nested mutable objects or pins. */
export function cloneComponents(components: readonly CircuitComponent[]): CircuitComponent[] {
  return components.map((comp) => ({
    ...comp,
    position: { ...comp.position },
    pins: comp.pins.map((pin) => ({ ...pin })),
    properties: { ...comp.properties },
    layout: {
      schematic: { ...comp.layout.schematic },
      breadboard: { ...comp.layout.breadboard },
    },
  }));
}
