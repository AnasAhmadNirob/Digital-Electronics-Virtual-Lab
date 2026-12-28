import type { CircuitComponent, LogicValue, Net, ValidationIssue } from "../../../types";
import { pinKey } from "../../workspace/netModel";
import { resolveDrivers } from "../logic/fourStateLogic";
import { isComponentDriverPin } from "../devices/deviceModels";

export interface NetResolutionOutput {
  netValues: Record<string, LogicValue>;
  pinValues: Record<string, LogicValue>;
  conflictedNetIds: string[];
  diagnostics: ValidationIssue[];
}

/**
 * Resolve every electrical net deterministically from active pin drivers,
 * propagate net values to attached pins, and emit structural/electrical diagnostics.
 */
export function resolveAllNets(
  components: readonly CircuitComponent[],
  nets: readonly Net[],
  driverValues: Readonly<Record<string, LogicValue>>,
  emitDiagnostics: boolean,
): NetResolutionOutput {
  const componentById = new Map<string, CircuitComponent>(components.map((c) => [c.id, c]));
  const netValues: Record<string, LogicValue> = {};
  const pinValues: Record<string, LogicValue> = {};
  const conflictedNetIds: string[] = [];
  const diagnostics: ValidationIssue[] = [];

  // Initialize all unconnected pins to high-impedance "Z" (never silently 0).
  for (const comp of components) {
    for (const pin of comp.pins) {
      pinValues[pinKey({ componentId: comp.id, pinId: pin.id })] = "Z";
    }
  }

  for (const net of nets) {
    const netDrivers: { label: string; value: LogicValue; isVcc: boolean; isGnd: boolean }[] = [];

    for (const ref of net.pins) {
      const comp = componentById.get(ref.componentId);
      const pin = comp?.pins.find((p) => p.id === ref.pinId);
      if (!comp || !pin) continue;

      if (isComponentDriverPin(comp, pin)) {
        const key = pinKey(ref);
        const driven = driverValues[key] ?? "X";
        netDrivers.push({
          label: `${comp.name}.${pin.name}`,
          value: driven,
          isVcc: comp.type === "power-vcc",
          isGnd: comp.type === "power-gnd",
        });
      }
    }

    const resolution = resolveDrivers(netDrivers.map((d) => d.value));
    netValues[net.id] = resolution.value;

    for (const ref of net.pins) {
      pinValues[pinKey(ref)] = resolution.value;
    }

    if (resolution.hasConflict) {
      conflictedNetIds.push(net.id);
    }

    if (!emitDiagnostics) continue;

    const hasVccDriver = netDrivers.some((d) => d.isVcc);
    const hasGndDriver = netDrivers.some((d) => d.isGnd);

    if (hasVccDriver && hasGndDriver) {
      diagnostics.push({
        id: `pwr-short-${net.id}`,
        severity: "error",
        code: "POWER_SHORT",
        message: `Net ${net.name} shorts VCC directly to GND (${netDrivers.map((d) => d.label).join(", ")}).`,
      });
    } else if (resolution.hasConflict) {
      diagnostics.push({
        id: `conflict-${net.id}`,
        severity: "error",
        code: "DRIVER_CONFLICT",
        message: `Driver conflict on net ${net.name}: opposing active drivers (${netDrivers.map((d) => `${d.label}=${d.value}`).join(", ")}). Resolved to X.`,
      });
    } else if (resolution.hasMultipleDrivers) {
      diagnostics.push({
        id: `multi-${net.id}`,
        severity: "warning",
        code: "MULTIPLE_DRIVERS",
        message: `Multiple active drivers on net ${net.name}: ${netDrivers.map((d) => `${d.label}=${d.value}`).join(", ")}.`,
      });
    } else if (resolution.activeDriverCount === 0 && resolution.highZDriverCount > 0) {
      diagnostics.push({
        id: `hiz-${net.id}`,
        severity: "warning",
        code: "HIGH_Z_NET",
        message: `Net ${net.name} is driven only by high-impedance (Z) source(s).`,
      });
    } else if (resolution.activeDriverCount === 0 && net.pins.length > 0) {
      diagnostics.push({
        id: `undriven-${net.id}`,
        severity: "warning",
        code: "UNDRIVEN_NET",
        message: `Net ${net.name} has no active driver (floating at Z).`,
      });
    }
  }

  return { netValues, pinValues, conflictedNetIds, diagnostics };
}
