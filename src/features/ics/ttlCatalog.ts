import type { PinDefinition } from "../../types";
import type { IcDefinition, IcInternalUnit, IcUnitFunction } from "./types";

/**
 * Standard TI/JEDEC DIP-14 pinout shared by SN7400, SN7408, SN7432, and SN7486.
 * Top view, counterclockwise numbering:
 *   Left (top->bottom):  1=1A, 2=1B, 3=1Y, 4=2A, 5=2B, 6=2Y, 7=GND
 *   Right (bottom->top): 8=3Y, 9=3A, 10=3B, 11=4Y, 12=4A, 13=4B, 14=VCC
 */
function buildStandardQuadPins(gateLabel: string): readonly PinDefinition[] {
  return [
    { number: 1, name: "1A", direction: "input", description: `${gateLabel} 1 input A`, unit: "Gate 1" },
    { number: 2, name: "1B", direction: "input", description: `${gateLabel} 1 input B`, unit: "Gate 1" },
    { number: 3, name: "1Y", direction: "output", description: `${gateLabel} 1 output Y`, unit: "Gate 1" },
    { number: 4, name: "2A", direction: "input", description: `${gateLabel} 2 input A`, unit: "Gate 2" },
    { number: 5, name: "2B", direction: "input", description: `${gateLabel} 2 input B`, unit: "Gate 2" },
    { number: 6, name: "2Y", direction: "output", description: `${gateLabel} 2 output Y`, unit: "Gate 2" },
    { number: 7, name: "GND", direction: "ground", description: "Ground reference (0 V)" },
    { number: 8, name: "3Y", direction: "output", description: `${gateLabel} 3 output Y`, unit: "Gate 3" },
    { number: 9, name: "3A", direction: "input", description: `${gateLabel} 3 input A`, unit: "Gate 3" },
    { number: 10, name: "3B", direction: "input", description: `${gateLabel} 3 input B`, unit: "Gate 3" },
    { number: 11, name: "4Y", direction: "output", description: `${gateLabel} 4 output Y`, unit: "Gate 4" },
    { number: 12, name: "4A", direction: "input", description: `${gateLabel} 4 input A`, unit: "Gate 4" },
    { number: 13, name: "4B", direction: "input", description: `${gateLabel} 4 input B`, unit: "Gate 4" },
    { number: 14, name: "VCC", direction: "power", description: "Positive supply voltage (+5 V nominal)" },
  ];
}

function buildStandardQuadUnits(fn: IcUnitFunction, opSymbol: (a: string, b: string) => string): readonly IcInternalUnit[] {
  return [
    { id: "gate-1", label: "Gate 1", role: "gate", fn, inputPinNumbers: [1, 2], outputPinNumbers: [3], expression: `1Y = ${opSymbol("1A", "1B")}` },
    { id: "gate-2", label: "Gate 2", role: "gate", fn, inputPinNumbers: [4, 5], outputPinNumbers: [6], expression: `2Y = ${opSymbol("2A", "2B")}` },
    { id: "gate-3", label: "Gate 3", role: "gate", fn, inputPinNumbers: [9, 10], outputPinNumbers: [8], expression: `3Y = ${opSymbol("3A", "3B")}` },
    { id: "gate-4", label: "Gate 4", role: "gate", fn, inputPinNumbers: [12, 13], outputPinNumbers: [11], expression: `4Y = ${opSymbol("4A", "4B")}` },
  ];
}

/** SN7402 Quad 2-input NOR (output-first ordering on each gate: 1Y=1, 1A=2, 1B=3). */
const PINS_7402: readonly PinDefinition[] = [
  { number: 1, name: "1Y", direction: "output", description: "NOR gate 1 output Y", unit: "Gate 1" },
  { number: 2, name: "1A", direction: "input", description: "NOR gate 1 input A", unit: "Gate 1" },
  { number: 3, name: "1B", direction: "input", description: "NOR gate 1 input B", unit: "Gate 1" },
  { number: 4, name: "2Y", direction: "output", description: "NOR gate 2 output Y", unit: "Gate 2" },
  { number: 5, name: "2A", direction: "input", description: "NOR gate 2 input A", unit: "Gate 2" },
  { number: 6, name: "2B", direction: "input", description: "NOR gate 2 input B", unit: "Gate 2" },
  { number: 7, name: "GND", direction: "ground", description: "Ground reference (0 V)" },
  { number: 8, name: "3A", direction: "input", description: "NOR gate 3 input A", unit: "Gate 3" },
  { number: 9, name: "3B", direction: "input", description: "NOR gate 3 input B", unit: "Gate 3" },
  { number: 10, name: "3Y", direction: "output", description: "NOR gate 3 output Y", unit: "Gate 3" },
  { number: 11, name: "4A", direction: "input", description: "NOR gate 4 input A", unit: "Gate 4" },
  { number: 12, name: "4B", direction: "input", description: "NOR gate 4 input B", unit: "Gate 4" },
  { number: 13, name: "4Y", direction: "output", description: "NOR gate 4 output Y", unit: "Gate 4" },
  { number: 14, name: "VCC", direction: "power", description: "Positive supply voltage (+5 V nominal)" },
];

const UNITS_7402: readonly IcInternalUnit[] = [
  { id: "gate-1", label: "Gate 1", role: "gate", fn: "NOR", inputPinNumbers: [2, 3], outputPinNumbers: [1], expression: "1Y = (1A + 1B)'" },
  { id: "gate-2", label: "Gate 2", role: "gate", fn: "NOR", inputPinNumbers: [5, 6], outputPinNumbers: [4], expression: "2Y = (2A + 2B)'" },
  { id: "gate-3", label: "Gate 3", role: "gate", fn: "NOR", inputPinNumbers: [8, 9], outputPinNumbers: [10], expression: "3Y = (3A + 3B)'" },
  { id: "gate-4", label: "Gate 4", role: "gate", fn: "NOR", inputPinNumbers: [11, 12], outputPinNumbers: [13], expression: "4Y = (4A + 4B)'" },
];

/** SN7404 Hex Inverters (DIP-14). */
const PINS_7404: readonly PinDefinition[] = [
  { number: 1, name: "1A", direction: "input", description: "Inverter 1 input", unit: "Gate 1" },
  { number: 2, name: "1Y", direction: "output", description: "Inverter 1 output", unit: "Gate 1" },
  { number: 3, name: "2A", direction: "input", description: "Inverter 2 input", unit: "Gate 2" },
  { number: 4, name: "2Y", direction: "output", description: "Inverter 2 output", unit: "Gate 2" },
  { number: 5, name: "3A", direction: "input", description: "Inverter 3 input", unit: "Gate 3" },
  { number: 6, name: "3Y", direction: "output", description: "Inverter 3 output", unit: "Gate 3" },
  { number: 7, name: "GND", direction: "ground", description: "Ground reference (0 V)" },
  { number: 8, name: "4Y", direction: "output", description: "Inverter 4 output", unit: "Gate 4" },
  { number: 9, name: "4A", direction: "input", description: "Inverter 4 input", unit: "Gate 4" },
  { number: 10, name: "5Y", direction: "output", description: "Inverter 5 output", unit: "Gate 5" },
  { number: 11, name: "5A", direction: "input", description: "Inverter 5 input", unit: "Gate 5" },
  { number: 12, name: "6Y", direction: "output", description: "Inverter 6 output", unit: "Gate 6" },
  { number: 13, name: "6A", direction: "input", description: "Inverter 6 input", unit: "Gate 6" },
  { number: 14, name: "VCC", direction: "power", description: "Positive supply voltage (+5 V nominal)" },
];

const UNITS_7404: readonly IcInternalUnit[] = [
  { id: "gate-1", label: "Gate 1", role: "gate", fn: "NOT", inputPinNumbers: [1], outputPinNumbers: [2], expression: "1Y = 1A'" },
  { id: "gate-2", label: "Gate 2", role: "gate", fn: "NOT", inputPinNumbers: [3], outputPinNumbers: [4], expression: "2Y = 2A'" },
  { id: "gate-3", label: "Gate 3", role: "gate", fn: "NOT", inputPinNumbers: [5], outputPinNumbers: [6], expression: "3Y = 3A'" },
  { id: "gate-4", label: "Gate 4", role: "gate", fn: "NOT", inputPinNumbers: [9], outputPinNumbers: [8], expression: "4Y = 4A'" },
  { id: "gate-5", label: "Gate 5", role: "gate", fn: "NOT", inputPinNumbers: [11], outputPinNumbers: [10], expression: "5Y = 5A'" },
  { id: "gate-6", label: "Gate 6", role: "gate", fn: "NOT", inputPinNumbers: [13], outputPinNumbers: [12], expression: "6Y = 6A'" },
];

/** SN7474 Dual D-Type Positive-Edge-Triggered Flip-Flops w/ Preset and Clear (DIP-14). */
const PINS_7474: readonly PinDefinition[] = [
  { number: 1, name: "1CLR", direction: "input", activeLow: true, description: "FF 1 async clear (active LOW)", unit: "FF 1" },
  { number: 2, name: "1D", direction: "input", description: "FF 1 data input", unit: "FF 1" },
  { number: 3, name: "1CLK", direction: "input", description: "FF 1 positive-edge clock", unit: "FF 1" },
  { number: 4, name: "1PRE", direction: "input", activeLow: true, description: "FF 1 async preset (active LOW)", unit: "FF 1" },
  { number: 5, name: "1Q", direction: "output", description: "FF 1 non-inverting output", unit: "FF 1" },
  { number: 6, name: "1Q'", direction: "output", activeLow: true, description: "FF 1 inverting output", unit: "FF 1" },
  { number: 7, name: "GND", direction: "ground", description: "Ground reference (0 V)" },
  { number: 8, name: "2Q'", direction: "output", activeLow: true, description: "FF 2 inverting output", unit: "FF 2" },
  { number: 9, name: "2Q", direction: "output", description: "FF 2 non-inverting output", unit: "FF 2" },
  { number: 10, name: "2PRE", direction: "input", activeLow: true, description: "FF 2 async preset (active LOW)", unit: "FF 2" },
  { number: 11, name: "2CLK", direction: "input", description: "FF 2 positive-edge clock", unit: "FF 2" },
  { number: 12, name: "2D", direction: "input", description: "FF 2 data input", unit: "FF 2" },
  { number: 13, name: "2CLR", direction: "input", activeLow: true, description: "FF 2 async clear (active LOW)", unit: "FF 2" },
  { number: 14, name: "VCC", direction: "power", description: "Positive supply voltage (+5 V nominal)" },
];

const UNITS_7474: readonly IcInternalUnit[] = [
  {
    id: "ff-1",
    label: "FF 1",
    role: "flip-flop",
    fn: "D_FF",
    inputPinNumbers: [2],
    controlPinNumbers: [1, 3, 4],
    clockPinNumber: 3,
    outputPinNumbers: [5, 6],
    expression: "1Q ← 1D on ↑1CLK (async 1PRE', 1CLR')",
  },
  {
    id: "ff-2",
    label: "FF 2",
    role: "flip-flop",
    fn: "D_FF",
    inputPinNumbers: [12],
    controlPinNumbers: [13, 11, 10],
    clockPinNumber: 11,
    outputPinNumbers: [9, 8],
    expression: "2Q ← 2D on ↑2CLK (async 2PRE', 2CLR')",
  },
];

/**
 * SN7476 Dual J-K Flip-Flops w/ Preset and Clear (DIP-16).
 * Verified against TI SDLS121: non-standard power pin assignment VCC = 5, GND = 13.
 */
const PINS_7476: readonly PinDefinition[] = [
  { number: 1, name: "1CLK", direction: "input", description: "FF 1 clock input", unit: "FF 1" },
  { number: 2, name: "1PRE", direction: "input", activeLow: true, description: "FF 1 async preset (active LOW)", unit: "FF 1" },
  { number: 3, name: "1CLR", direction: "input", activeLow: true, description: "FF 1 async clear (active LOW)", unit: "FF 1" },
  { number: 4, name: "1J", direction: "input", description: "FF 1 J input", unit: "FF 1" },
  { number: 5, name: "VCC", direction: "power", description: "Positive supply voltage (+5 V nominal)" },
  { number: 6, name: "2CLK", direction: "input", description: "FF 2 clock input", unit: "FF 2" },
  { number: 7, name: "2PRE", direction: "input", activeLow: true, description: "FF 2 async preset (active LOW)", unit: "FF 2" },
  { number: 8, name: "2CLR", direction: "input", activeLow: true, description: "FF 2 async clear (active LOW)", unit: "FF 2" },
  { number: 9, name: "2J", direction: "input", description: "FF 2 J input", unit: "FF 2" },
  { number: 10, name: "2Q'", direction: "output", activeLow: true, description: "FF 2 inverting output", unit: "FF 2" },
  { number: 11, name: "2Q", direction: "output", description: "FF 2 non-inverting output", unit: "FF 2" },
  { number: 12, name: "2K", direction: "input", description: "FF 2 K input", unit: "FF 2" },
  { number: 13, name: "GND", direction: "ground", description: "Ground reference (0 V)" },
  { number: 14, name: "1Q'", direction: "output", activeLow: true, description: "FF 1 inverting output", unit: "FF 1" },
  { number: 15, name: "1Q", direction: "output", description: "FF 1 non-inverting output", unit: "FF 1" },
  { number: 16, name: "1K", direction: "input", description: "FF 1 K input", unit: "FF 1" },
];

const UNITS_7476: readonly IcInternalUnit[] = [
  {
    id: "ff-1",
    label: "FF 1",
    role: "flip-flop",
    fn: "JK_FF",
    inputPinNumbers: [4, 16],
    controlPinNumbers: [1, 2, 3],
    clockPinNumber: 1,
    outputPinNumbers: [15, 14],
    expression: "1Q(next) = 1J·1Q' + 1K'·1Q (async 1PRE', 1CLR')",
  },
  {
    id: "ff-2",
    label: "FF 2",
    role: "flip-flop",
    fn: "JK_FF",
    inputPinNumbers: [9, 12],
    controlPinNumbers: [6, 7, 8],
    clockPinNumber: 6,
    outputPinNumbers: [11, 10],
    expression: "2Q(next) = 2J·2Q' + 2K'·2Q (async 2PRE', 2CLR')",
  },
];

/**
 * Authoritative catalog of 7400-series TTL IC definitions.
 * Single source of truth for ComponentRegistry, SVG package rendering, IC Inspector, and simulation.
 */
export const IC_DEFINITIONS: readonly IcDefinition[] = [
  {
    type: "ttl-7400",
    icNumber: "7400",
    displayName: "7400 Quad NAND",
    shortDescription: "Quad 2-input NAND gates (DIP-14)",
    description:
      "Four independent 2-input positive-NAND gates inside a standard 14-pin PDIP package (VCC = pin 14, GND = pin 7).",
    classification: "combinational",
    packageType: "DIP-14",
    pinCount: 14,
    vccPin: 14,
    gndPin: 7,
    pins: buildStandardQuadPins("NAND gate"),
    units: buildStandardQuadUnits("NAND", (a, b) => `(${a} · ${b})'`),
    plannedMilestone: "M4",
    defaultProperties: { family: "7400 TTL", vccVolts: 5, variant: "SN7400N" },
    datasheet: {
      manufacturer: "Texas Instruments",
      partVariant: "SN7400N (PDIP-14)",
      family: "Standard Bipolar 7400 TTL",
      documentId: "SDLS025",
      sourceLabel: "TI SDLS025 — SN5400 / SN7400 / SN74LS00",
      sourceUrl: "https://www.ti.com/product/SN7400",
      supplyRangeVolts: "4.75 V – 5.25 V (5 V nominal)",
      tempRange: "0 °C to 70 °C (commercial SN74xx)",
      truthTableSummary: "Y = 0 only when A = 1 and B = 1; otherwise Y = 1.",
    },
  },
  {
    type: "ttl-7402",
    icNumber: "7402",
    displayName: "7402 Quad NOR",
    shortDescription: "Quad 2-input NOR gates (DIP-14)",
    description:
      "Four independent 2-input positive-NOR gates inside a 14-pin PDIP package. Uses output-first pin ordering (1Y=1, 1A=2, 1B=3).",
    classification: "combinational",
    packageType: "DIP-14",
    pinCount: 14,
    vccPin: 14,
    gndPin: 7,
    pins: PINS_7402,
    units: UNITS_7402,
    plannedMilestone: "M4",
    defaultProperties: { family: "7400 TTL", vccVolts: 5, variant: "SN7402N" },
    datasheet: {
      manufacturer: "Texas Instruments",
      partVariant: "SN7402N (PDIP-14)",
      family: "Standard Bipolar 7400 TTL",
      documentId: null,
      sourceLabel: "TI SN7402 Product Documentation (legacy SDLS ID unconfirmed)",
      sourceUrl: "https://www.ti.com/product/SN7402",
      supplyRangeVolts: "4.75 V – 5.25 V (5 V nominal)",
      tempRange: "0 °C to 70 °C (commercial SN74xx)",
      truthTableSummary: "Y = 1 only when A = 0 and B = 0; otherwise Y = 0.",
      notes: "Output-first gate ordering: pin 1 = 1Y, pin 2 = 1A, pin 3 = 1B (opposite of 7400/7408).",
    },
  },
  {
    type: "ttl-7404",
    icNumber: "7404",
    displayName: "7404 Hex Inverter",
    shortDescription: "Six NOT inverters (DIP-14)",
    description:
      "Six independent inverting gates (NOT) in a standard 14-pin PDIP package (VCC = pin 14, GND = pin 7).",
    classification: "combinational",
    packageType: "DIP-14",
    pinCount: 14,
    vccPin: 14,
    gndPin: 7,
    pins: PINS_7404,
    units: UNITS_7404,
    plannedMilestone: "M4",
    defaultProperties: { family: "7400 TTL", vccVolts: 5, variant: "SN7404N" },
    datasheet: {
      manufacturer: "Texas Instruments",
      partVariant: "SN7404N (PDIP-14)",
      family: "Standard Bipolar 7400 TTL",
      documentId: "SDLS029",
      sourceLabel: "TI SDLS029 — SN5404 / SN7404 / SN74LS04",
      sourceUrl: "https://www.ti.com/product/SN7404",
      supplyRangeVolts: "4.75 V – 5.25 V (5 V nominal)",
      tempRange: "0 °C to 70 °C (commercial SN74xx)",
      truthTableSummary: "Y = 1 when A = 0; Y = 0 when A = 1.",
    },
  },
  {
    type: "ttl-7408",
    icNumber: "7408",
    displayName: "7408 Quad AND",
    shortDescription: "Quad 2-input AND gates (DIP-14)",
    description:
      "Four independent 2-input positive-AND gates mapped to physical PDIP-14 package pins (VCC = pin 14, GND = pin 7).",
    classification: "combinational",
    packageType: "DIP-14",
    pinCount: 14,
    vccPin: 14,
    gndPin: 7,
    pins: buildStandardQuadPins("AND gate"),
    units: buildStandardQuadUnits("AND", (a, b) => `${a} · ${b}`),
    plannedMilestone: "M4",
    defaultProperties: { family: "7400 TTL", vccVolts: 5, variant: "SN7408N" },
    datasheet: {
      manufacturer: "Texas Instruments",
      partVariant: "SN7408N (PDIP-14)",
      family: "Standard Bipolar 7400 TTL",
      documentId: "SDLS033",
      sourceLabel: "TI SDLS033 — SN5408 / SN7408 / SN74LS08",
      sourceUrl: "https://www.ti.com/product/SN7408",
      supplyRangeVolts: "4.75 V – 5.25 V (5 V nominal)",
      tempRange: "0 °C to 70 °C (commercial SN74xx)",
      truthTableSummary: "Y = 1 only when A = 1 and B = 1; otherwise Y = 0.",
    },
  },
  {
    type: "ttl-7432",
    icNumber: "7432",
    displayName: "7432 Quad OR",
    shortDescription: "Quad 2-input OR gates (DIP-14)",
    description:
      "Four independent 2-input positive-OR gates in a standard 14-pin PDIP package (VCC = pin 14, GND = pin 7).",
    classification: "combinational",
    packageType: "DIP-14",
    pinCount: 14,
    vccPin: 14,
    gndPin: 7,
    pins: buildStandardQuadPins("OR gate"),
    units: buildStandardQuadUnits("OR", (a, b) => `${a} + ${b}`),
    plannedMilestone: "M4",
    defaultProperties: { family: "7400 TTL", vccVolts: 5, variant: "SN7432N" },
    datasheet: {
      manufacturer: "Texas Instruments",
      partVariant: "SN7432N (PDIP-14)",
      family: "Standard Bipolar 7400 TTL",
      documentId: null,
      sourceLabel: "TI SN7432 Product Documentation (legacy SDLS ID unconfirmed)",
      sourceUrl: "https://www.ti.com/product/SN7432",
      supplyRangeVolts: "4.75 V – 5.25 V (5 V nominal)",
      tempRange: "0 °C to 70 °C (commercial SN74xx)",
      truthTableSummary: "Y = 0 only when A = 0 and B = 0; otherwise Y = 1.",
    },
  },
  {
    type: "ttl-7486",
    icNumber: "7486",
    displayName: "7486 Quad XOR",
    shortDescription: "Quad 2-input XOR gates (DIP-14)",
    description:
      "Four independent 2-input exclusive-OR gates in a standard 14-pin PDIP package (VCC = pin 14, GND = pin 7).",
    classification: "combinational",
    packageType: "DIP-14",
    pinCount: 14,
    vccPin: 14,
    gndPin: 7,
    pins: buildStandardQuadPins("XOR gate"),
    units: buildStandardQuadUnits("XOR", (a, b) => `${a} ⊕ ${b}`),
    plannedMilestone: "M4",
    defaultProperties: { family: "7400 TTL", vccVolts: 5, variant: "SN7486N" },
    datasheet: {
      manufacturer: "Texas Instruments",
      partVariant: "SN7486N (PDIP-14)",
      family: "Standard Bipolar 7400 TTL",
      documentId: "SDLS124",
      sourceLabel: "TI SDLS124 — SN5486 / SN7486 / SN74LS86A",
      sourceUrl: "https://www.ti.com/product/SN7486",
      supplyRangeVolts: "4.75 V – 5.25 V (5 V nominal)",
      tempRange: "0 °C to 70 °C (commercial SN74xx)",
      truthTableSummary: "Y = 1 when A ≠ B; Y = 0 when A = B.",
    },
  },
  {
    type: "ttl-7474",
    icNumber: "7474",
    displayName: "7474 Dual D FF",
    shortDescription: "Dual D flip-flop w/ PRE/CLR (DIP-14)",
    description:
      "Two positive-edge-triggered D-type flip-flops with individual active-LOW asynchronous preset and clear inputs. Sequential simulation arrives in Milestone 5.",
    classification: "sequential",
    packageType: "DIP-14",
    pinCount: 14,
    vccPin: 14,
    gndPin: 7,
    pins: PINS_7474,
    units: UNITS_7474,
    plannedMilestone: "M5",
    defaultProperties: { family: "7400 TTL", vccVolts: 5, variant: "SN7474N", edgeTrigger: "rising" },
    datasheet: {
      manufacturer: "Texas Instruments",
      partVariant: "SN7474N (PDIP-14)",
      family: "Standard Bipolar 7400 TTL",
      documentId: "SDLS119",
      sourceLabel: "TI SDLS119 — SN5474 / SN7474 / SN74LS74A",
      sourceUrl: "https://www.ti.com/product/SN7474",
      supplyRangeVolts: "4.75 V – 5.25 V (5 V nominal)",
      tempRange: "0 °C to 70 °C (commercial SN74xx)",
      truthTableSummary: "Async PRE'=0 → Q=1; CLR'=0 → Q=0; both 0 → Q=Q'=1 (invalid). On ↑CLK, Q ← D.",
      notes: "Positive-edge-triggered D flip-flop (simulated in Milestone 5).",
    },
  },
  {
    type: "ttl-7476",
    icNumber: "7476",
    displayName: "7476 Dual JK FF",
    shortDescription: "Dual J-K flip-flop w/ PRE/CLR (DIP-16)",
    description:
      "Two J-K flip-flops with individual clock, preset, and clear inputs in a 16-pin PDIP package using non-standard power pins (VCC = pin 5, GND = pin 13). Sequential simulation arrives in Milestone 5.",
    classification: "sequential",
    packageType: "DIP-16",
    pinCount: 16,
    vccPin: 5,
    gndPin: 13,
    pins: PINS_7476,
    units: UNITS_7476,
    plannedMilestone: "M5",
    defaultProperties: { family: "7400 TTL", vccVolts: 5, variant: "SN7476N" },
    datasheet: {
      manufacturer: "Texas Instruments",
      partVariant: "SN7476N / SN74LS76AN (PDIP-16)",
      family: "Standard Bipolar 7400 TTL",
      documentId: "SDLS121",
      sourceLabel: "TI SDLS121 — SN5476 / SN7476 / SN74LS76A",
      sourceUrl: "https://www.ti.com/product/SN7476",
      supplyRangeVolts: "4.75 V – 5.25 V (5 V nominal)",
      tempRange: "0 °C to 70 °C (commercial SN74xx)",
      truthTableSummary: "Async PRE'/CLR' override clock. J=0,K=0 hold; 0,1 reset; 1,0 set; 1,1 toggle.",
      notes: "Non-standard power pins: VCC = 5, GND = 13. Select exact variant in Inspector: SN7476N (pulse-triggered master-slave, 1's-catching) vs SN74LS76AN (negative-edge-triggered).",
    },
  },
];

const IC_MAP = new Map<string, IcDefinition>(IC_DEFINITIONS.map((ic) => [ic.type, ic]));

/** Retrieve the authoritative IC definition for a registry type key (e.g., "ttl-7408"). */
export function getIcDefinition(type: string | null | undefined): IcDefinition | undefined {
  if (!type) return undefined;
  return IC_MAP.get(type);
}

/** Return true if a component type represents a sequential TTL IC awaiting Milestone 5. */
export function isSequentialIc(type: string | null | undefined): boolean {
  const def = getIcDefinition(type);
  return def?.classification === "sequential";
}
