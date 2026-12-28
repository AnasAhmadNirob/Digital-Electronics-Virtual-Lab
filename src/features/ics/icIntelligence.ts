import type { CircuitComponent, LogicValue, ValidationIssue } from "../../types";
import { getIcDefinition } from "./ttlCatalog";
import type {
  IcAnalysis,
  IcDefinition,
  IcInternalUnit,
  IcPinStateInfo,
  IcPowerStatus,
  IcUnitStatus,
} from "./types";

function makeIssue(
  id: string,
  severity: "warning" | "error",
  code: string,
  message: string,
  componentId: string,
  pinId?: string,
): ValidationIssue {
  return {
    id,
    severity,
    code,
    message,
    componentId,
    ...(pinId ? { pinId } : {}),
  };
}

/** Build static lookup maps between physical pin numbers and internal units for an IC definition. */
export function buildIcPinUnitMaps(definition: IcDefinition): {
  pinToUnitMap: Record<number, IcInternalUnit>;
  unitToPinsMap: Record<string, number[]>;
} {
  const pinToUnitMap: Record<number, IcInternalUnit> = {};
  const unitToPinsMap: Record<string, number[]> = {};

  for (const unit of definition.units) {
    const allPins = [
      ...unit.inputPinNumbers,
      ...(unit.controlPinNumbers ?? []),
      ...unit.outputPinNumbers,
    ];
    unitToPinsMap[unit.id] = allPins;
    for (const num of allPins) {
      pinToUnitMap[num] = unit;
    }
  }

  return { pinToUnitMap, unitToPinsMap };
}

function buildPinInfo(
  component: CircuitComponent,
  definition: IcDefinition,
  pinNumber: number,
  pinValues?: Readonly<Record<string, LogicValue>>,
  connectedPinIds?: ReadonlySet<string>,
): IcPinStateInfo {
  const pinDef = definition.pins.find((p) => p.number === pinNumber);
  const pin = component.pins.find((p) => p.number === pinNumber);
  const connected = pin
    ? connectedPinIds
      ? connectedPinIds.has(pin.id)
      : pin.netId !== null
    : false;
  const value = pin && pinValues ? (pinValues[`${component.id}:${pin.id}`] ?? "Z") : null;

  return {
    pinNumber,
    pinId: pin?.id ?? null,
    name: pinDef?.name ?? pin?.name ?? `P${pinNumber}`,
    direction: pinDef?.direction ?? pin?.direction ?? "passive",
    activeLow: Boolean(pinDef?.activeLow ?? pin?.activeLow),
    connected,
    netId: pin?.netId ?? null,
    value,
  };
}

/** Evaluate VCC/GND power connectivity and logic validity for a physical TTL IC. */
export function evaluateIcPowerStatus(
  component: CircuitComponent,
  definition: IcDefinition,
  pinValues?: Readonly<Record<string, LogicValue>>,
): IcPowerStatus {
  const vccPin = component.pins.find((p) => p.number === definition.vccPin);
  const gndPin = component.pins.find((p) => p.number === definition.gndPin);
  const vccConnected = vccPin !== undefined && vccPin.netId !== null;
  const gndConnected = gndPin !== undefined && gndPin.netId !== null;

  const vccValue: LogicValue | null =
    vccPin && pinValues ? (pinValues[`${component.id}:${vccPin.id}`] ?? "Z") : null;
  const gndValue: LogicValue | null =
    gndPin && pinValues ? (pinValues[`${component.id}:${gndPin.id}`] ?? "Z") : null;

  const issues: ValidationIssue[] = [];

  if (!pinValues) {
    if (!vccConnected) {
      issues.push(
        makeIssue(
          `pwr-vcc-${component.id}`,
          "error",
          "MISSING_VCC",
          `${component.name} (${definition.icNumber}) VCC pin ${definition.vccPin} is not connected.`,
          component.id,
          vccPin?.id,
        ),
      );
    }
    if (!gndConnected) {
      issues.push(
        makeIssue(
          `pwr-gnd-${component.id}`,
          "error",
          "MISSING_GND",
          `${component.name} (${definition.icNumber}) GND pin ${definition.gndPin} is not connected.`,
          component.id,
          gndPin?.id,
        ),
      );
    }
    return {
      vccPin: definition.vccPin,
      gndPin: definition.gndPin,
      vccConnected,
      gndConnected,
      vccValue,
      gndValue,
      status: !vccConnected || !gndConnected ? "missing" : "unsimulated",
      issues,
    };
  }

  const vccOk = vccValue === 1;
  const gndOk = gndValue === 0;

  if (!vccOk) {
    const missing = !vccConnected || vccValue === "Z";
    issues.push(
      makeIssue(
        `pwr-vcc-${component.id}`,
        "error",
        missing ? "MISSING_VCC" : "INVALID_VCC",
        missing
          ? `${component.name} (${definition.icNumber}) VCC pin ${definition.vccPin} is unconnected or floating.`
          : `${component.name} (${definition.icNumber}) VCC pin ${definition.vccPin} reads ${vccValue}; expected Logic HIGH (1).`,
        component.id,
        vccPin?.id,
      ),
    );
  }

  if (!gndOk) {
    const missing = !gndConnected || gndValue === "Z";
    issues.push(
      makeIssue(
        `pwr-gnd-${component.id}`,
        "error",
        missing ? "MISSING_GND" : "INVALID_GND",
        missing
          ? `${component.name} (${definition.icNumber}) GND pin ${definition.gndPin} is unconnected or floating.`
          : `${component.name} (${definition.icNumber}) GND pin ${definition.gndPin} reads ${gndValue}; expected Logic LOW (0).`,
        component.id,
        gndPin?.id,
      ),
    );
  }

  const status: IcPowerStatus["status"] =
    vccOk && gndOk
      ? "ok"
      : !vccConnected || !gndConnected || vccValue === "Z" || gndValue === "Z"
        ? "missing"
        : "invalid";

  return {
    vccPin: definition.vccPin,
    gndPin: definition.gndPin,
    vccConnected,
    gndConnected,
    vccValue,
    gndValue,
    status,
    issues,
  };
}

/**
 * Pure package-intelligence analyzer shared by the IC Inspector, validation diagnostics,
 * and unit tests. Never mutates component data and never fabricates simulation values.
 */
export function analyzeIcInstance(
  component: CircuitComponent,
  pinValues?: Readonly<Record<string, LogicValue>>,
  connectedPinIds?: ReadonlySet<string>,
): IcAnalysis | null {
  const definition = getIcDefinition(component.type);
  if (!definition) return null;

  const { pinToUnitMap, unitToPinsMap } = buildIcPinUnitMaps(definition);
  const power = evaluateIcPowerStatus(component, definition, pinValues);
  const validationIssues: ValidationIssue[] = [...power.issues];

  let activeUnitCount = 0;
  let unusedUnitCount = 0;
  let floatingInputCount = 0;
  let unconnectedOutputCount = 0;

  const unitStates: IcUnitStatus[] = definition.units.map((unit) => {
    const inputStates = unit.inputPinNumbers.map((n) =>
      buildPinInfo(component, definition, n, pinValues, connectedPinIds),
    );
    const controlStates = (unit.controlPinNumbers ?? []).map((n) =>
      buildPinInfo(component, definition, n, pinValues, connectedPinIds),
    );
    const outputStates = unit.outputPinNumbers.map((n) =>
      buildPinInfo(component, definition, n, pinValues, connectedPinIds),
    );

    const allPins = [...inputStates, ...controlStates, ...outputStates];
    const connectedPinNumbers = allPins.filter((p) => p.connected).map((p) => p.pinNumber);
    const isConnected = connectedPinNumbers.length > 0;
    const isUnused = !isConnected;

    const floatingInputs = isConnected
      ? [...inputStates, ...controlStates].filter((p) => !p.connected || p.value === "Z")
      : [];
    const unconnectedOutputs = isConnected
      ? outputStates.filter((p) => !p.connected)
      : [];

    if (isUnused) {
      unusedUnitCount += 1;
      const unusedInputNums = [...unit.inputPinNumbers, ...(unit.controlPinNumbers ?? [])];
      validationIssues.push(
        makeIssue(
          `unused-${component.id}-${unit.id}`,
          "warning",
          "UNUSED_UNIT_INPUTS",
          `${component.name} ${unit.label} is unused (input pins ${unusedInputNums.join(", ")} open). On physical TTL ICs, tie unused inputs to a defined logic level.`,
          component.id,
        ),
      );
    } else {
      activeUnitCount += 1;
      for (const inp of floatingInputs) {
        floatingInputCount += 1;
        validationIssues.push(
          makeIssue(
            `float-${component.id}-${inp.pinNumber}`,
            "warning",
            "FLOATING_INPUT",
            `${component.name}.${inp.name} (pin ${inp.pinNumber}, ${unit.label}) is unconnected or high-Z.`,
            component.id,
            inp.pinId ?? undefined,
          ),
        );
      }
      for (const outp of unconnectedOutputs) {
        unconnectedOutputCount += 1;
        validationIssues.push(
          makeIssue(
            `unconn-out-${component.id}-${outp.pinNumber}`,
            "warning",
            "UNCONNECTED_OUTPUT",
            `${component.name}.${outp.name} (pin ${outp.pinNumber}, ${unit.label}) output is unconnected.`,
            component.id,
            outp.pinId ?? undefined,
          ),
        );
      }
    }

    return {
      unit,
      connectedPinNumbers,
      isConnected,
      isUnused,
      floatingInputPins: floatingInputs.map((p) => p.pinNumber),
      unconnectedOutputPins: unconnectedOutputs.map((p) => p.pinNumber),
      hasFloatingInputs: floatingInputs.length > 0,
      inputStates,
      controlStates,
      outputStates,
    };
  });

  return {
    definition,
    power,
    unitStates,
    activeUnitCount,
    unusedUnitCount,
    floatingInputCount,
    unconnectedOutputCount,
    pinToUnitMap,
    unitToPinsMap,
    validationIssues,
  };
}
