import type { CircuitComponent, ComponentDefinition, Position, Rotation } from "../../types";
import { getComponentDefinition } from "../components/ComponentRegistry";
import { rotateOffset, rotatePinSide, type BoundsRect, type PinSide } from "./geometry";

export interface PinAnchor {
  number: number;
  offset: Position;
  side: PinSide;
}

export interface ComponentGeometry {
  width: number;
  height: number;
  pins: readonly PinAnchor[];
}

function makeVerticalRow(count: number, startX: number, spacing: number, side: PinSide, startPin: number, reverse = false): PinAnchor[] {
  const totalHeight = (count - 1) * spacing;
  const topY = -totalHeight / 2;
  return Array.from({ length: count }).map((_, idx) => {
    const offsetIdx = reverse ? count - 1 - idx : idx;
    return {
      number: startPin + idx,
      offset: { x: startX, y: topY + offsetIdx * spacing },
      side,
    };
  });
}

/**
 * Compute deterministic body dimensions and local pin offsets (center-origin)
 * for any ComponentDefinition in the registry.
 */
export function getComponentGeometry(definition: ComponentDefinition): ComponentGeometry {
  const count = definition.pinDefinitions.length;

  // Physical DIP-14 and DIP-16 packages (left pins 1..half top-to-bottom, right pins half+1..N bottom-to-top)
  if (definition.packageType === "DIP-14") {
    return {
      width: 120,
      height: 160,
      pins: [
        ...makeVerticalRow(7, -60, 20, "left", 1, false),
        ...makeVerticalRow(7, 60, 20, "right", 8, true),
      ],
    };
  }

  if (definition.packageType === "DIP-16") {
    return {
      width: 120,
      height: 180,
      pins: [
        ...makeVerticalRow(8, -60, 20, "left", 1, false),
        ...makeVerticalRow(8, 60, 20, "right", 9, true),
      ],
    };
  }

  // Power terminals
  if (definition.type === "power-vcc") {
    return {
      width: 40,
      height: 40,
      pins: [{ number: 1, offset: { x: 0, y: 20 }, side: "bottom" }],
    };
  }

  if (definition.type === "power-gnd") {
    return {
      width: 40,
      height: 40,
      pins: [{ number: 1, offset: { x: 0, y: -20 }, side: "top" }],
    };
  }

  // Power sources (DC / AC)
  if (definition.type === "power-dc-source" || definition.type === "power-ac-source") {
    return {
      width: 60,
      height: 80,
      pins: [
        { number: 1, offset: { x: 0, y: -40 }, side: "top" },
        { number: 2, offset: { x: 0, y: 40 }, side: "bottom" },
      ],
    };
  }

  // Logic Gates
  if (definition.category === "gates") {
    if (count === 2) {
      return {
        width: 80,
        height: 40,
        pins: [
          { number: 1, offset: { x: -40, y: 0 }, side: "left" },
          { number: 2, offset: { x: 40, y: 0 }, side: "right" },
        ],
      };
    }
    return {
      width: 80,
      height: 60,
      pins: [
        { number: 1, offset: { x: -40, y: -20 }, side: "left" },
        { number: 2, offset: { x: -40, y: 20 }, side: "left" },
        { number: 3, offset: { x: 40, y: 0 }, side: "right" },
      ],
    };
  }

  // Single-pin outputs (Logic Probe) & inputs (Toggle, Push, HIGH, LOW, Clock, Pulse)
  if (count === 1) {
    const dir = definition.pinDefinitions[0].direction;
    if (dir === "input" || dir === "passive") {
      return {
        width: 80,
        height: 40,
        pins: [{ number: 1, offset: { x: -40, y: 0 }, side: "left" }],
      };
    }
    return {
      width: 80,
      height: 40,
      pins: [{ number: 1, offset: { x: 40, y: 0 }, side: "right" }],
    };
  }

  // Two-terminal discrete devices (LEDs, Resistors, Capacitor, Buzzer)
  if (count === 2 && (definition.packageType === "discrete" || definition.packageType === "instrument")) {
    return {
      width: 80,
      height: 40,
      pins: [
        { number: 1, offset: { x: -40, y: 0 }, side: "left" },
        { number: 2, offset: { x: 40, y: 0 }, side: "right" },
      ],
    };
  }

  // Multi-pin modular blocks (Flip-Flops, Counters, Registers, DIP Switch, LED Array, 7-Seg, Instruments)
  const inputs = definition.pinDefinitions.filter(
    (p) => p.direction === "input" || p.direction === "power" || p.direction === "ground" || p.direction === "passive",
  );
  const outputs = definition.pinDefinitions.filter(
    (p) => p.direction === "output" || p.direction === "bidirectional",
  );

  // Pure output bank (DIP Switch) -> pins on right
  if (inputs.length === 0) {
    const height = Math.max(60, (outputs.length + 1) * 20);
    const anchors: PinAnchor[] = outputs.map((p, idx) => ({
      number: p.number,
      offset: { x: 40, y: -((outputs.length - 1) * 20) / 2 + idx * 20 },
      side: "right",
    }));
    return { width: 80, height, pins: anchors };
  }

  // Pure input bank (LED Array, 7-Seg, Logic Analyzer, Scope) -> pins on left
  if (outputs.length === 0) {
    const height = Math.max(60, (inputs.length + 1) * 20);
    const width = definition.type === "output-7seg" ? 140 : 100;
    const anchors: PinAnchor[] = inputs.map((p, idx) => ({
      number: p.number,
      offset: { x: -width / 2, y: -((inputs.length - 1) * 20) / 2 + idx * 20 },
      side: "left",
    }));
    return { width, height, pins: anchors };
  }

  // Mixed input/output blocks (Flip-Flops, Counter, Register, Shift Register)
  const rows = Math.max(inputs.length, outputs.length);
  const width = 100;
  const height = Math.max(80, (rows + 1) * 20);
  const leftTop = -((inputs.length - 1) * 20) / 2;
  const rightTop = -((outputs.length - 1) * 20) / 2;

  const pins: PinAnchor[] = [
    ...inputs.map((p, idx) => ({
      number: p.number,
      offset: { x: -width / 2, y: leftTop + idx * 20 },
      side: "left" as const,
    })),
    ...outputs.map((p, idx) => ({
      number: p.number,
      offset: { x: width / 2, y: rightTop + idx * 20 },
      side: "right" as const,
    })),
  ];

  return { width, height, pins };
}

/** Find a local pin anchor by physical pin number. */
export function getPinAnchorByNumber(
  definition: ComponentDefinition,
  pinNumber: number,
): PinAnchor | undefined {
  const geo = getComponentGeometry(definition);
  return geo.pins.find((anchor) => anchor.number === pinNumber);
}

/** Compute the exact world-space position and outward facing side of a placed component's pin. */
export function getPinWorldAnchor(
  component: CircuitComponent,
  pinId: string,
): { position: Position; side: PinSide } | null {
  const definition = getComponentDefinition(component.type);
  if (!definition) return null;
  const pin = component.pins.find((p) => p.id === pinId);
  if (!pin) return null;
  const local = getPinAnchorByNumber(definition, pin.number);
  if (!local) return null;

  const rotated = rotateOffset(local.offset, component.rotation);
  return {
    position: {
      x: component.position.x + rotated.x,
      y: component.position.y + rotated.y,
    },
    side: rotatePinSide(local.side, component.rotation),
  };
}

/** Compute axis-aligned bounding box of a placed component in world space. */
export function getComponentWorldBounds(
  component: CircuitComponent,
  rotationOverride?: Rotation,
): BoundsRect {
  const definition = getComponentDefinition(component.type);
  const geo = definition ? getComponentGeometry(definition) : { width: 80, height: 60 };
  const rotation = rotationOverride ?? component.rotation;
  const swapped = rotation === 90 || rotation === 270;
  const width = swapped ? geo.height : geo.width;
  const height = swapped ? geo.width : geo.height;

  return {
    x: component.position.x - width / 2,
    y: component.position.y - height / 2,
    width,
    height,
  };
}
