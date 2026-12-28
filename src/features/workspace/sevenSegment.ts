import type { CircuitComponent, LogicValue } from "../../types";

export const SEVEN_SEG_NAMES = ["a", "b", "c", "d", "e", "f", "g", "dp"] as const;
export type SevenSegName = (typeof SEVEN_SEG_NAMES)[number];

export interface SegmentState {
  name: SevenSegName;
  pinId: string | null;
  value: LogicValue;
  lit: boolean;
  isUnknown: boolean;
  isHighZ: boolean;
}

export interface SevenSegEvaluation {
  common: "cathode" | "anode";
  color: string;
  segments: Record<SevenSegName, SegmentState>;
  decodedChar: string | null;
  litCount: number;
}

/** Standard hexadecimal + dash 7-segment patterns (bitmask order: a, b, c, d, e, f, g). */
const DIGIT_PATTERNS: Readonly<Record<string, string>> = {
  "1111110": "0",
  "0110000": "1",
  "1101101": "2",
  "1111001": "3",
  "0110011": "4",
  "1011011": "5",
  "1011111": "6",
  "1110000": "7",
  "1111111": "8",
  "1111011": "9",
  "1110111": "A",
  "0011111": "b",
  "1001110": "C",
  "0111101": "d",
  "1001111": "E",
  "1000111": "F",
  "0000001": "-",
};

/**
 * Beveled polygon paths for a clean classic LED digit inside a 56×96 display box
 * centered at (0, 0). Coordinates range roughly x ∈ [-22, 22], y ∈ [-38, 38].
 */
export const SEVEN_SEG_POLYGONS: Readonly<Record<Exclude<SevenSegName, "dp">, string>> = {
  a: "-14,-38 14,-38 18,-34 14,-30 -14,-30 -18,-34",
  b: "19,-33 23,-29 23,-5 19,-1 15,-5 15,-29",
  c: "19,1 23,5 23,29 19,33 15,29 15,5",
  d: "-14,30 14,30 18,34 14,38 -14,38 -18,34",
  e: "-19,1 -15,5 -15,29 -19,33 -23,29 -23,5",
  f: "-19,-33 -15,-29 -15,-5 -19,-1 -23,-5 -23,-29",
  g: "-14,-4 14,-4 18,0 14,4 -14,4 -18,0",
};

/**
 * Evaluate exact 4-state segment illumination from resolved simulation pin values.
 * Never invents binary states: X and Z remain unlit and flagged explicitly.
 */
export function evaluateSevenSegment(
  component: CircuitComponent,
  pinValues?: Readonly<Record<string, LogicValue>>,
): SevenSegEvaluation {
  const common: "cathode" | "anode" =
    component.properties.common === "anode" ? "anode" : "cathode";
  const color =
    typeof component.properties.color === "string" && component.properties.color.startsWith("#")
      ? component.properties.color
      : "#F43F5E";
  const activeLevel: 0 | 1 = common === "anode" ? 0 : 1;

  const segments = {} as Record<SevenSegName, SegmentState>;
  let litCount = 0;

  for (const segName of SEVEN_SEG_NAMES) {
    const pin = component.pins.find((p) => p.name.toLowerCase() === segName);
    const key = pin ? `${component.id}:${pin.id}` : "";
    const value: LogicValue =
      pin && pinValues && key in pinValues
        ? pinValues[key]
        : "Z";
    const lit = value === activeLevel;
    if (lit) litCount += 1;
    segments[segName] = {
      name: segName,
      pinId: pin?.id ?? null,
      value,
      lit,
      isUnknown: value === "X",
      isHighZ: value === "Z",
    };
  }

  const keyBits = (["a", "b", "c", "d", "e", "f", "g"] as const)
    .map((n) => (segments[n].lit ? "1" : "0"))
    .join("");
  const anyAmbiguous = (["a", "b", "c", "d", "e", "f", "g"] as const).some(
    (n) => segments[n].isUnknown,
  );
  const decodedChar = anyAmbiguous ? "?" : (DIGIT_PATTERNS[keyBits] ?? null);

  return { common, color, segments, decodedChar, litCount };
}
