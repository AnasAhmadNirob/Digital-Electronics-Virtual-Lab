import type { CircuitComponent, Net, PinReference, Wire } from "../../types";
import type { BreadboardLayoutState, BreadboardTopology } from "../breadboard/breadboardTypes";
import { parsePinEndpointId } from "../breadboard/breadboardCoordinates";
import { buildBreadboardTopology } from "../breadboard/breadboardTopology";
import { createId } from "../../utils/id";

/** Stable string key for a component pin reference. */
export function pinKey(ref: PinReference): string {
  return `${ref.componentId}:${ref.pinId}`;
}

/** Compare two pin references for identity equality. */
export function samePin(a: PinReference, b: PinReference): boolean {
  return a.componentId === b.componentId && a.pinId === b.pinId;
}

/** Return true if a wire connecting the same two pins (in either direction) already exists. */
export function wirePairExists(
  wires: readonly Wire[],
  a: PinReference,
  b: PinReference,
): boolean {
  return wires.some(
    (w) => (samePin(w.source, a) && samePin(w.target, b)) || (samePin(w.source, b) && samePin(w.target, a)),
  );
}

export type WireValidationResult = { ok: true } | { ok: false; reason: string };

/** Validate whether two pins may be connected by a new visual wire. */
export function canConnectPins(
  components: readonly CircuitComponent[],
  wires: readonly Wire[],
  source: PinReference,
  target: PinReference,
): WireValidationResult {
  if (samePin(source, target)) {
    return { ok: false, reason: "Cannot connect a pin to itself." };
  }

  const srcComp = components.find((c) => c.id === source.componentId);
  const srcPin = srcComp?.pins.find((p) => p.id === source.pinId);
  if (!srcComp || !srcPin) {
    return { ok: false, reason: "Source pin no longer exists." };
  }

  const dstComp = components.find((c) => c.id === target.componentId);
  const dstPin = dstComp?.pins.find((p) => p.id === target.pinId);
  if (!dstComp || !dstPin) {
    return { ok: false, reason: "Target pin no longer exists." };
  }

  if (wirePairExists(wires, source, target)) {
    return { ok: false, reason: "A wire already connects these two pins." };
  }

  return { ok: true };
}

class UnionFind {
  private parent = new Map<string, string>();

  find(key: string): string {
    const existing = this.parent.get(key);
    if (existing === undefined) {
      this.parent.set(key, key);
      return key;
    }
    if (existing === key) return key;
    const root = this.find(existing);
    this.parent.set(key, root);
    return root;
  }

  union(a: string, b: string): void {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA !== rootB) {
      this.parent.set(rootB, rootA);
    }
  }
}

export interface RebuiltConnectivity {
  components: CircuitComponent[];
  wires: Wire[];
  nets: Net[];
}

/**
 * Rebuild electrical Nets deterministically from schematic wires AND (when present)
 * breadboard physical strips, occupied pin holes, and jumper wires.
 * Uses a single Union-Find graph so Schematic and Breadboard share the exact same Nets.
 * Does NOT perform electrical simulation — net values remain "X".
 */
export function rebuildNets(
  components: readonly CircuitComponent[],
  wires: readonly Wire[],
  existingNets: readonly Net[] = [],
  breadboard?: BreadboardLayoutState,
): RebuiltConnectivity {
  // Index valid pins and filter out any dangling wires.
  const pinMeta = new Map<
    string,
    { ref: PinReference; componentType: string; pinName: string; direction: string }
  >();
  for (const comp of components) {
    for (const pin of comp.pins) {
      const ref: PinReference = { componentId: comp.id, pinId: pin.id };
      pinMeta.set(pinKey(ref), {
        ref,
        componentType: comp.type,
        pinName: pin.name,
        direction: pin.direction,
      });
    }
  }

  const validWires = wires.filter(
    (w) => pinMeta.has(pinKey(w.source)) && pinMeta.has(pinKey(w.target)) && !samePin(w.source, w.target),
  );

  const uf = new UnionFind();
  const touchedPinKeys = new Set<string>();

  // 1. Schematic wire edges.
  for (const wire of validWires) {
    const sk = pinKey(wire.source);
    const tk = pinKey(wire.target);
    uf.union(sk, tk);
    touchedPinKeys.add(sk);
    touchedPinKeys.add(tk);
  }

  // 2. Shared breadboard strips, jumper wires, and pin-to-hole contacts.
  if (breadboard) {
    const topology = buildBreadboardTopology(breadboard.config);

    for (const jumper of breadboard.jumpers) {
      const resolveGraphKey = (endpointId: string): { graphKey: string; pinKey?: string } | null => {
        const parsed = parsePinEndpointId(endpointId);
        if (parsed) {
          const pk = `${parsed.componentId}:${parsed.pinId}`;
          return pinMeta.has(pk) ? { graphKey: pk, pinKey: pk } : null;
        }
        const hole = topology.holeById.get(endpointId);
        return hole ? { graphKey: `strip:${hole.stripId}` } : null;
      };
      const fromNode = resolveGraphKey(jumper.fromHoleId);
      const toNode = resolveGraphKey(jumper.toHoleId);
      if (!fromNode || !toNode) continue;
      uf.union(fromNode.graphKey, toNode.graphKey);
      if (fromNode.pinKey) touchedPinKeys.add(fromNode.pinKey);
      if (toNode.pinKey) touchedPinKeys.add(toNode.pinKey);
    }

    for (const placement of Object.values(breadboard.placements)) {
      if (placement.kind === "offboard") continue;
      const comp = components.find((c) => c.id === placement.componentId);
      if (!comp) continue;
      for (const [pinId, holeId] of Object.entries(placement.pinHoles)) {
        const refKey = `${comp.id}:${pinId}`;
        if (!pinMeta.has(refKey)) continue;
        const hole = topology.holeById.get(holeId);
        if (!hole) continue;
        uf.union(refKey, `strip:${hole.stripId}`);
        touchedPinKeys.add(refKey);
      }
    }
  }

  // Group connected component pins (strips without pins never create empty nets).
  const groups = new Map<string, PinReference[]>();
  for (const key of touchedPinKeys) {
    const meta = pinMeta.get(key);
    if (!meta) continue;
    const root = uf.find(key);
    let list = groups.get(root);
    if (!list) {
      list = [];
      groups.set(root, list);
    }
    list.push(meta.ref);
  }

  // Map previous pinKey -> Net so surviving nets retain their ID and user-chosen name.
  const prevNetByPin = new Map<string, Net>();
  for (const net of existingNets) {
    for (const ref of net.pins) {
      prevNetByPin.set(pinKey(ref), net);
    }
  }

  const usedIds = new Set<string>();
  const usedNames = new Set<string>();
  let nextNetNumber = 1;

  const allocNetName = (): string => {
    while (usedNames.has(`N${nextNetNumber}`)) {
      nextNetNumber += 1;
    }
    const name = `N${nextNetNumber}`;
    usedNames.add(name);
    nextNetNumber += 1;
    return name;
  };

  const pinToNetId = new Map<string, string>();
  const nets: Net[] = [];

  for (const pins of groups.values()) {
    if (pins.length < 2) continue;

    // Count matching prior nets to preserve identity on edits/merges cleanly.
    const counts = new Map<string, { net: Net; count: number }>();
    for (const ref of pins) {
      const prev = prevNetByPin.get(pinKey(ref));
      if (!prev || usedIds.has(prev.id)) continue;
      const entry = counts.get(prev.id);
      if (entry) entry.count += 1;
      else counts.set(prev.id, { net: prev, count: 1 });
    }

    let chosen: Net | null = null;
    let bestCount = 0;
    for (const entry of counts.values()) {
      if (entry.count > bestCount) {
        bestCount = entry.count;
        chosen = entry.net;
      }
    }

    const netId = chosen ? chosen.id : createId("net");
    usedIds.add(netId);

    const hasVcc = pins.some((ref) => pinMeta.get(pinKey(ref))?.componentType === "power-vcc");
    const hasGnd = pins.some((ref) => pinMeta.get(pinKey(ref))?.componentType === "power-gnd");
    const railType: "VCC" | "GND" | undefined =
      hasVcc && !hasGnd ? "VCC" : hasGnd && !hasVcc ? "GND" : undefined;

    let name = chosen && !usedNames.has(chosen.name) ? chosen.name : "";
    if (!name) {
      if (railType === "VCC" && !usedNames.has("VCC")) {
        name = "VCC";
        usedNames.add(name);
      } else if (railType === "GND" && !usedNames.has("GND")) {
        name = "GND";
        usedNames.add(name);
      } else {
        name = allocNetName();
      }
    } else {
      usedNames.add(name);
    }

    const net: Net = {
      id: netId,
      name,
      pins: pins.map((p) => ({ componentId: p.componentId, pinId: p.pinId })),
      value: "X",
      isPowerRail: railType !== undefined,
      ...(railType ? { railType } : {}),
    };
    nets.push(net);

    for (const ref of net.pins) {
      pinToNetId.set(pinKey(ref), net.id);
    }
  }

  const nextComponents: CircuitComponent[] = components.map((comp) => ({
    ...comp,
    pins: comp.pins.map((pin) => ({
      ...pin,
      netId: pinToNetId.get(`${comp.id}:${pin.id}`) ?? null,
    })),
  }));

  const nextWires: Wire[] = validWires.map((wire) => ({
    ...wire,
    netId: pinToNetId.get(pinKey(wire.source)),
  }));

  return { components: nextComponents, wires: nextWires, nets };
}

/** Deep-clone wires without sharing nested references. */
export function cloneWires(wires: readonly Wire[]): Wire[] {
  return wires.map((w) => ({
    ...w,
    source: { ...w.source },
    target: { ...w.target },
    ...(w.waypoints ? { waypoints: w.waypoints.map((p) => ({ ...p })) } : {}),
  }));
}

/** Deep-clone nets without sharing nested pin arrays. */
export function cloneNets(nets: readonly Net[]): Net[] {
  return nets.map((n) => ({
    ...n,
    pins: n.pins.map((p) => ({ ...p })),
  }));
}

/** Build a human-readable pin label such as "U1.1Y" or "SW1.OUT". */
export function formatPinRef(
  components: readonly CircuitComponent[],
  ref: PinReference,
): string {
  const comp = components.find((c) => c.id === ref.componentId);
  if (!comp) return "?.?";
  const pin = comp.pins.find((p) => p.id === ref.pinId);
  if (!pin) return `${comp.name}.?`;
  return `${comp.name}.${pin.name}`;
}

/**
 * Derive which electrical Net ID each breadboard strip belongs to (including multi-strip jumpers).
 * Used by the Breadboard UI for live net highlighting and signal coloring.
 */
export function computeBreadboardStripNets(
  topology: BreadboardTopology,
  components: readonly CircuitComponent[],
  breadboard: BreadboardLayoutState,
): Map<string, string> {
  const uf = new UnionFind();
  const resolveGraphKey = (endpointId: string): string | null => {
    const parsed = parsePinEndpointId(endpointId);
    if (parsed) return `${parsed.componentId}:${parsed.pinId}`;
    const hole = topology.holeById.get(endpointId);
    return hole ? `strip:${hole.stripId}` : null;
  };
  for (const jumper of breadboard.jumpers) {
    const aKey = resolveGraphKey(jumper.fromHoleId);
    const bKey = resolveGraphKey(jumper.toHoleId);
    if (aKey && bKey) uf.union(aKey, bKey);
  }

  const rootToNetId = new Map<string, string>();
  for (const comp of components) {
    const placement = breadboard.placements[comp.id];
    if (placement?.kind === "offboard") {
      for (const pin of comp.pins) {
        if (pin.netId) rootToNetId.set(uf.find(`${comp.id}:${pin.id}`), pin.netId);
      }
      continue;
    }
    if (!placement) continue;
    for (const [pinId, holeId] of Object.entries(placement.pinHoles)) {
      const hole = topology.holeById.get(holeId);
      const pin = comp.pins.find((p) => p.id === pinId);
      if (!hole || !pin || !pin.netId) continue;
      rootToNetId.set(uf.find(`strip:${hole.stripId}`), pin.netId);
    }
  }

  const stripToNet = new Map<string, string>();
  for (const strip of topology.strips) {
    const netId = rootToNetId.get(uf.find(`strip:${strip.id}`));
    if (netId) stripToNet.set(strip.id, netId);
  }
  return stripToNet;
}
