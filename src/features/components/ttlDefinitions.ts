import type { ComponentDefinition } from "../../types";
import { IC_DEFINITIONS } from "../ics/ttlCatalog";
import type { IcDefinition } from "../ics/types";

function toComponentDefinition(ic: IcDefinition): ComponentDefinition {
  return {
    type: ic.type,
    name: ic.displayName,
    model: ic.icNumber,
    category: "ttl-ics",
    shortDescription: ic.shortDescription,
    description: ic.description,
    packageType: ic.packageType,
    symbolKey: ic.packageType === "DIP-16" ? "ic-dip-16" : "ic-dip-14",
    pinDefinitions: ic.pins,
    internalUnits: ic.units.length,
    plannedMilestone: ic.plannedMilestone,
    defaultProperties: ic.defaultProperties,
    datasheetNote: `${ic.datasheet.manufacturer} ${ic.datasheet.partVariant} — ${ic.datasheet.sourceLabel} (VCC: ${ic.vccPin}, GND: ${ic.gndPin}).`,
  };
}

/**
 * Registry adapters generated directly from authoritative IC_DEFINITIONS.
 * Zero duplicate pin maps.
 */
export const TTL_DEFINITIONS: readonly ComponentDefinition[] =
  IC_DEFINITIONS.map(toComponentDefinition);
