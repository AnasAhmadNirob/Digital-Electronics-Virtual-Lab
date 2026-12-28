import type { ComponentCategoryMeta } from "../../types";

export const COMPONENT_CATEGORIES: readonly ComponentCategoryMeta[] = [
  {
    id: "power",
    label: "Power Supplies",
    shortLabel: "Power",
    description: "DC/AC sources and VCC/GND reference rails.",
  },
  {
    id: "inputs",
    label: "Input Devices",
    shortLabel: "Inputs",
    description: "Interactive switches, logic constants, and clock generators.",
  },
  {
    id: "gates",
    label: "Logic Gates",
    shortLabel: "Gates",
    description: "Standalone combinational logic symbols.",
  },
  {
    id: "ttl-ics",
    label: "TTL ICs",
    shortLabel: "TTL ICs",
    description: "7400-series DIP IC packages with verified pinouts.",
  },
  {
    id: "flip-flops",
    label: "Flip-Flops",
    shortLabel: "Flip-Flops",
    description: "Edge-triggered and latched bistable elements.",
  },
  {
    id: "registers-counters",
    label: "Registers and Counters",
    shortLabel: "Reg / Ctr",
    description: "Multi-bit storage, shifting, and counting blocks.",
  },
  {
    id: "outputs",
    label: "Output Devices",
    shortLabel: "Outputs",
    description: "Visual signal indicators, displays, and logic probes.",
  },
  {
    id: "passive",
    label: "Passive Components",
    shortLabel: "Passive",
    description: "Resistors and capacitors for pull-up/down and timing.",
  },
  {
    id: "instruments",
    label: "Instruments",
    shortLabel: "Instruments",
    description: "Virtual measurement and waveform analysis instruments.",
  },
];
