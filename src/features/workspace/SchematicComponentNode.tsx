import type { MouseEvent } from "react";
import type {
  CircuitComponent,
  ComponentDefinition,
  LogicValue,
  PinDirection,
  PinReference,
} from "../../types";
import type { LedEvaluation } from "../simulation";
import { getComponentDefinition } from "../components/ComponentRegistry";
import { buildIcPinUnitMaps, evaluateIcPowerStatus, getIcDefinition } from "../ics";
import {
  getComponentGeometry,
  getComponentWorldBounds,
  type ComponentGeometry,
} from "./componentLayout";
import { rotateOffset } from "./geometry";
import { pinKey, samePin } from "./netModel";
import { evaluateSevenSegment } from "./sevenSegment";
import { SevenSegmentGraphic } from "./SevenSegmentGraphic";

const PIN_DIR_COLOR: Record<PinDirection, string> = {
  input: "#3B82F6",
  output: "#22C55E",
  bidirectional: "#F59E0B",
  power: "#EF4444",
  ground: "#64748B",
  passive: "#94A3B8",
};

const LOGIC_COLOR: Record<LogicValue, string> = {
  1: "#10B981",
  0: "#64748B",
  X: "#F59E0B",
  Z: "#38BDF8",
};

interface SchematicBodyProps {
  component: CircuitComponent;
  definition: ComponentDefinition;
  geo: ComponentGeometry;
  selected: boolean;
  switchValue?: LogicValue;
  ledState?: LedEvaluation;
  probeValue?: LogicValue;
  pinValues?: Readonly<Record<string, LogicValue>>;
  connectedPinKeys?: ReadonlySet<string>;
  highlightedPinNumbers?: ReadonlySet<number>;
  inspectedPinNumber?: number | null;
}

function SchematicBody({
  component,
  definition,
  geo,
  selected,
  switchValue,
  ledState,
  probeValue,
  pinValues,
  connectedPinKeys,
  highlightedPinNumbers,
  inspectedPinNumber,
}: SchematicBodyProps) {
  const stroke = selected ? "#38BDF8" : "#CBD5E1";
  const gateStroke = selected ? "#38BDF8" : "#A78BFA";
  const fill = "#172236";
  const hw = geo.width / 2;
  const hh = geo.height / 2;

  switch (definition.symbolKey) {
    case "gate-and":
      return (
        <g>
          <path d="M -40 -20 H -22 M -40 20 H -22 M 22 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <path
            d="M -22 -24 H -2 C 11 -24 22 -13.2 22 0 C 22 13.2 11 24 -2 24 H -22 Z"
            fill={fill}
            stroke={gateStroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        </g>
      );

    case "gate-nand":
      return (
        <g>
          <path d="M -40 -20 H -22 M -40 20 H -22 M 24 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <path
            d="M -22 -24 H -6 C 6.2 -24 16 -13.2 16 0 C 16 13.2 6.2 24 -6 24 H -22 Z"
            fill={fill}
            stroke={gateStroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="20" cy="0" r="4" fill={fill} stroke={gateStroke} strokeWidth="1.8" />
        </g>
      );

    case "gate-or":
      return (
        <g>
          <path d="M -40 -20 H -16 M -40 20 H -16 M 22 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <path
            d="M -24 -24 C -13 -12 -13 12 -24 24 H -8 C 7 24 16 12 22 0 C 16 -12 7 -24 -8 -24 Z"
            fill={fill}
            stroke={gateStroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        </g>
      );

    case "gate-nor":
      return (
        <g>
          <path d="M -40 -20 H -17 M -40 20 H -17 M 24 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <path
            d="M -24 -24 C -13 -12 -13 12 -24 24 H -12 C 3 24 11 12 16 0 C 11 -12 3 -24 -12 -24 Z"
            fill={fill}
            stroke={gateStroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="20" cy="0" r="4" fill={fill} stroke={gateStroke} strokeWidth="1.8" />
        </g>
      );

    case "gate-xor":
      return (
        <g>
          <path d="M -40 -20 H -22 M -40 20 H -22 M 22 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <path
            d="M -27 -24 C -16 -12 -16 12 -27 24"
            fill="none"
            stroke={gateStroke}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M -20 -24 C -9 -12 -9 12 -20 24 H -6 C 8 24 16 12 22 0 C 16 -12 8 -24 -6 -24 Z"
            fill={fill}
            stroke={gateStroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        </g>
      );

    case "gate-xnor":
      return (
        <g>
          <path d="M -40 -20 H -22 M -40 20 H -22 M 24 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <path
            d="M -27 -24 C -16 -12 -16 12 -27 24"
            fill="none"
            stroke={gateStroke}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M -20 -24 C -9 -12 -9 12 -20 24 H -10 C 3 24 11 12 16 0 C 11 -12 3 -24 -10 -24 Z"
            fill={fill}
            stroke={gateStroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="20" cy="0" r="4" fill={fill} stroke={gateStroke} strokeWidth="1.8" />
        </g>
      );

    case "gate-not":
      return (
        <g>
          <path d="M -40 0 H -20 M 22 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <path
            d="M -20 -16 L 14 0 L -20 16 Z"
            fill={fill}
            stroke={gateStroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="18" cy="0" r="4" fill={fill} stroke={gateStroke} strokeWidth="1.8" />
        </g>
      );

    case "gate-buffer":
      return (
        <g>
          <path d="M -40 0 H -20 M 20 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <path
            d="M -20 -16 L 20 0 L -20 16 Z"
            fill={fill}
            stroke={gateStroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        </g>
      );

    case "power-vcc":
      return (
        <g>
          <path d="M 0 20 V -6 M -12 -6 H 12" stroke="#EF4444" strokeWidth="2" strokeLinecap="round" />
          <text
            x="0"
            y="-12"
            textAnchor="middle"
            fill="#E5E7EB"
            fontSize="9"
            fontFamily="ui-monospace, monospace"
            fontWeight="600"
          >
            VCC
          </text>
        </g>
      );

    case "power-gnd":
      return (
        <g>
          <path
            d="M 0 -20 V -2 M -14 -2 H 14 M -9 4 H 9 M -4 10 H 4"
            stroke={stroke}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </g>
      );

    case "power-dc":
    case "power-ac":
      return (
        <g>
          <path d="M 0 -40 V -20 M 0 20 V 40" stroke="#94A3B8" strokeWidth="1.6" />
          <circle cx="0" cy="0" r="20" fill={fill} stroke={stroke} strokeWidth="1.8" />
          {definition.symbolKey === "power-dc" ? (
            <path
              d="M -5 -6 H 5 M 0 -11 V -1 M -5 8 H 5"
              stroke="#3B82F6"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          ) : (
            <path
              d="M -10 0 C -7 -9 -3 -9 0 0 C 3 9 7 9 10 0"
              fill="none"
              stroke="#3B82F6"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          )}
        </g>
      );

    case "input-toggle":
    case "input-push": {
      const activeHigh = switchValue === 1;
      const activeColor = switchValue !== undefined ? LOGIC_COLOR[switchValue] : "#3B82F6";
      return (
        <g>
          <path d="M 24 0 H 40" stroke={activeColor} strokeWidth="1.6" />
          <rect
            x="-32"
            y="-16"
            width="56"
            height="32"
            rx="3"
            fill={switchValue === 1 ? "rgba(34,197,94,0.12)" : fill}
            stroke={selected ? "#60A5FA" : switchValue !== undefined ? activeColor : stroke}
            strokeWidth="1.6"
          />
          <circle cx="-18" cy="0" r="2.8" fill={fill} stroke="#94A3B8" strokeWidth="1.5" />
          <circle cx="10" cy="0" r="2.8" fill={fill} stroke="#94A3B8" strokeWidth="1.5" />
          {definition.symbolKey === "input-toggle" ? (
            <path
              d={activeHigh ? "M -16 0 H 8" : "M -16 -1 L 9 -10"}
              stroke={activeColor}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          ) : (
            <path
              d={activeHigh ? "M -18 -2 H 10 M -4 -2 V -9 M -10 -9 H 2" : "M -18 -7 H 10 M -4 -7 V -12 M -10 -12 H 2"}
              stroke={activeColor}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          )}
          {switchValue !== undefined && (
            <text
              x="-4"
              y="12"
              textAnchor="middle"
              fill={activeColor}
              fontSize="8.5"
              fontFamily="ui-monospace, monospace"
              fontWeight="700"
            >
              {String(switchValue)}
            </text>
          )}
        </g>
      );
    }

    case "input-high":
    case "input-low": {
      const isHigh = definition.symbolKey === "input-high";
      return (
        <g>
          <path d="M 18 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <rect
            x="-26"
            y="-16"
            width="44"
            height="32"
            rx="3"
            fill={fill}
            stroke={isHigh ? "#22C55E" : "#64748B"}
            strokeWidth="1.8"
          />
          <text
            x="-4"
            y="5"
            textAnchor="middle"
            fill={isHigh ? "#22C55E" : "#94A3B8"}
            fontSize="14"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
          >
            {isHigh ? "1" : "0"}
          </text>
        </g>
      );
    }

    case "input-clock":
    case "input-pulse":
      return (
        <g>
          <path d="M 24 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <rect x="-32" y="-16" width="56" height="32" rx="3" fill={fill} stroke={stroke} strokeWidth="1.6" />
          <path
            d={
              definition.symbolKey === "input-clock"
                ? "M -24 6 H -18 V -6 H -10 V 6 H -2 V -6 H 6 V 6 H 14"
                : "M -22 6 H -10 V -6 H 2 V 6 H 14"
            }
            fill="none"
            stroke="#3B82F6"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </g>
      );

    case "output-led":
    case "output-led-red":
    case "output-led-green":
    case "output-led-blue": {
      const colorMap: Record<string, string> = {
        "output-led": "#22C55E",
        "output-led-red": "#EF4444",
        "output-led-green": "#22C55E",
        "output-led-blue": "#3B82F6",
      };
      const baseLedColor = colorMap[definition.symbolKey] ?? "#22C55E";
      const isOn = ledState?.status === "on";
      const statusBadge = ledState
        ? ledState.status === "on"
          ? { text: "ON", color: baseLedColor }
          : ledState.status === "unknown"
            ? { text: "X", color: "#F59E0B" }
            : ledState.status === "high-z"
              ? { text: "Z", color: "#3B82F6" }
              : { text: "OFF", color: "#64748B" }
        : null;
      const diodeStroke =
        ledState?.status === "unknown"
          ? "#F59E0B"
          : ledState?.status === "high-z"
            ? "#3B82F6"
            : isOn
              ? baseLedColor
              : ledState
                ? "#64748B"
                : baseLedColor;

      return (
        <g>
          {isOn && (
            <circle cx="-2" cy="0" r="21" fill={baseLedColor} fillOpacity="0.24" pointerEvents="none" />
          )}
          <path d="M -40 0 H -14 M 14 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <path
            d="M -14 -12 L 10 0 L -14 12 Z"
            fill={isOn ? baseLedColor : fill}
            fillOpacity={isOn ? 0.85 : 1}
            stroke={diodeStroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M 10 -12 V 12" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <path
            d="M 2 -11 L 9 -18 M 9 -8 L 16 -15"
            stroke={diodeStroke}
            strokeWidth={isOn ? 1.8 : 1.3}
            strokeOpacity={ledState && !isOn ? 0.45 : 1}
            strokeLinecap="round"
          />
          {statusBadge && (
            <text
              x="0"
              y="22"
              textAnchor="middle"
              fill={statusBadge.color}
              fontSize="8.5"
              fontFamily="ui-monospace, monospace"
              fontWeight="700"
            >
              {statusBadge.text}
            </text>
          )}
        </g>
      );
    }

    case "output-7seg": {
      const bodyHalfW = hw - 14;
      const bodyHalfH = hh - 8;
      const eval7 = evaluateSevenSegment(component, pinValues);
      return (
        <g>
          <rect
            x={-bodyHalfW}
            y={-bodyHalfH}
            width={bodyHalfW * 2}
            height={bodyHalfH * 2}
            rx="5"
            fill={fill}
            stroke={eval7.litCount > 0 && !selected ? eval7.color : stroke}
            strokeWidth="1.8"
          />
          <text
            x={14}
            y={-bodyHalfH + 14}
            textAnchor="middle"
            fill="#94A3B8"
            fontSize="8"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
          >
            {eval7.common === "anode" ? "7SEG · CA" : "7SEG · CC"}
            {eval7.decodedChar !== null ? ` (${eval7.decodedChar})` : ""}
          </text>
          <SevenSegmentGraphic evaluation={eval7} cx={13} cy={8} scale={1.08} />
          {geo.pins.map((anchor) => {
            const pinDef = definition.pinDefinitions.find((p) => p.number === anchor.number);
            if (!pinDef) return null;
            const compPin = component.pins.find((p) => p.number === anchor.number);
            const isConnected = compPin
              ? (connectedPinKeys?.has(pinKey({ componentId: component.id, pinId: compPin.id })) ?? false)
              : false;
            const simVal =
              compPin && pinValues
                ? pinValues[pinKey({ componentId: component.id, pinId: compPin.id })]
                : undefined;
            const active = simVal === (eval7.common === "anode" ? 0 : 1);
            return (
              <g key={anchor.number}>
                <line
                  x1={anchor.offset.x}
                  y1={anchor.offset.y}
                  x2={-bodyHalfW}
                  y2={anchor.offset.y}
                  stroke={active ? eval7.color : isConnected ? "#CBD5E1" : "#64748B"}
                  strokeWidth={active ? "2" : isConnected ? "1.6" : "1.2"}
                />
                <text
                  x={-bodyHalfW + 5}
                  y={anchor.offset.y + 3}
                  textAnchor="start"
                  fill={active ? eval7.color : "#E2E8F0"}
                  fontSize="8.5"
                  fontFamily="ui-monospace, monospace"
                  fontWeight={active ? "700" : "600"}
                >
                  {pinDef.name}
                </text>
                {simVal !== undefined && (
                  <text
                    x={anchor.offset.x - 10}
                    y={anchor.offset.y + 3}
                    textAnchor="middle"
                    fill={LOGIC_COLOR[simVal]}
                    fontSize="7.5"
                    fontFamily="ui-monospace, monospace"
                    fontWeight="700"
                    pointerEvents="none"
                  >
                    {String(simVal)}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      );
    }

    case "output-probe": {
      const displayText = probeValue !== undefined ? String(probeValue) : "PRB";
      const probeColor = probeValue !== undefined ? LOGIC_COLOR[probeValue] : selected ? "#60A5FA" : "#3B82F6";
      return (
        <g>
          <path d="M -40 0 H -22" stroke="#94A3B8" strokeWidth="1.6" />
          <path
            d="M -22 0 L -12 -14 H 28 V 14 H -12 Z"
            fill={probeValue === 1 ? "rgba(34,197,94,0.16)" : probeValue === "X" ? "rgba(245,158,11,0.14)" : probeValue === "Z" ? "rgba(59,130,246,0.14)" : fill}
            stroke={probeColor}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <text
            x="7"
            y="4"
            textAnchor="middle"
            fill={probeValue !== undefined ? probeColor : "#94A3B8"}
            fontSize={probeValue !== undefined ? "12" : "10"}
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
          >
            {displayText}
          </text>
        </g>
      );
    }

    case "output-buzzer":
      return (
        <g>
          <path d="M -40 0 H -16 M 16 0 H 40" stroke="#94A3B8" strokeWidth="1.6" />
          <path
            d="M -16 -13 H -6 C 6 -13 14 -7 14 0 C 14 7 6 13 -6 13 H -16 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.7"
          />
          <path d="M 19 -6 C 22 -3 22 3 19 6" fill="none" stroke="#F59E0B" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      );

    case "passive-resistor":
      return (
        <g>
          <path
            d="M -40 0 H -22 L -17 -9 L -9 9 L -1 -9 L 7 9 L 15 -9 L 20 0 H 40"
            fill="none"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>
      );

    case "passive-capacitor":
      return (
        <g>
          <path d="M -40 0 H -6 M 6 0 H 40 M -6 -13 V 13 M 6 -13 V 13" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        </g>
      );

    case "ic-dip-14":
    case "ic-dip-16": {
      const bodyHalfW = hw - 14;
      const bodyHalfH = hh - 10;
      const icDef = getIcDefinition(component.type);
      const powerStatus = icDef ? evaluateIcPowerStatus(component, icDef, pinValues) : null;
      const powerPipColor =
        !powerStatus || powerStatus.status === "unsimulated"
          ? "#64748B"
          : powerStatus.status === "ok"
            ? "#22C55E"
            : "#EF4444";

      return (
        <g>
          <rect
            x={-bodyHalfW}
            y={-bodyHalfH}
            width={bodyHalfW * 2}
            height={bodyHalfH * 2}
            rx="3"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
          />
          <path
            d={`M -10 ${-bodyHalfH} C -10 ${-bodyHalfH + 7} 10 ${-bodyHalfH + 7} 10 ${-bodyHalfH}`}
            fill="#0B0F14"
            stroke={stroke}
            strokeWidth="1.4"
          />
          {/* Pin 1 orientation dot */}
          <circle cx={-bodyHalfW + 8} cy={-bodyHalfH + 10} r="2.2" fill="#3B82F6" />
          {/* Package power-state indicator pip */}
          {icDef && (
            <circle
              cx={bodyHalfW - 8}
              cy={-bodyHalfH + 10}
              r="2.4"
              fill={powerPipColor}
            >
              <title>
                Power status: {powerStatus?.status ?? "unsimulated"} (VCC pin {icDef.vccPin}, GND pin {icDef.gndPin})
              </title>
            </circle>
          )}
          <text
            x="0"
            y="2"
            textAnchor="middle"
            fill="#E5E7EB"
            fontSize="12"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
          >
            {icDef?.icNumber ?? definition.model}
          </text>
          {icDef && (
            <text
              x="0"
              y="13"
              textAnchor="middle"
              fill={icDef.classification === "sequential" ? "#60A5FA" : "#64748B"}
              fontSize="6.5"
              fontFamily="ui-monospace, monospace"
            >
              {icDef.classification === "sequential"
                ? component.type === "ttl-7476" && component.properties.variant === "SN74LS76AN"
                  ? "LS76A ↓"
                  : icDef.packageType
                : icDef.packageType}
            </text>
          )}

          {geo.pins.map((anchor) => {
            const pinDef = icDef
              ? icDef.pins.find((p) => p.number === anchor.number)
              : definition.pinDefinitions.find((p) => p.number === anchor.number);
            if (!pinDef) return null;
            const compPin = component.pins.find((p) => p.number === anchor.number);
            const isConnected = compPin
              ? (connectedPinKeys?.has(pinKey({ componentId: component.id, pinId: compPin.id })) ?? false)
              : false;
            const isUnitHighlight = highlightedPinNumbers?.has(anchor.number) ?? false;
            const isPinSelected = inspectedPinNumber === anchor.number;
            const isPowerPin = icDef
              ? anchor.number === icDef.vccPin || anchor.number === icDef.gndPin
              : pinDef.direction === "power" || pinDef.direction === "ground";

            const isLeft = anchor.side === "left";
            const stubEnd = isLeft ? -bodyHalfW : bodyHalfW;
            const textX = isLeft ? -bodyHalfW + 5 : bodyHalfW - 5;
            const simVal =
              compPin && pinValues
                ? pinValues[pinKey({ componentId: component.id, pinId: compPin.id })]
                : undefined;

            return (
              <g key={anchor.number}>
                {(isUnitHighlight || isPinSelected) && (
                  <rect
                    x={isLeft ? -bodyHalfW + 1 : bodyHalfW - 31}
                    y={anchor.offset.y - 7.5}
                    width="30"
                    height="15"
                    rx="2"
                    fill={isPinSelected ? "rgba(59,130,246,0.28)" : "rgba(59,130,246,0.14)"}
                    stroke="#3B82F6"
                    strokeWidth={isPinSelected ? "1.1" : "0.7"}
                    pointerEvents="none"
                  />
                )}
                <line
                  x1={anchor.offset.x}
                  y1={anchor.offset.y}
                  x2={stubEnd}
                  y2={anchor.offset.y}
                  stroke={
                    isPinSelected || isUnitHighlight
                      ? "#60A5FA"
                      : isConnected
                        ? "#CBD5E1"
                        : "#475569"
                  }
                  strokeWidth={isConnected || isUnitHighlight ? "1.6" : "1.2"}
                  strokeDasharray={isConnected ? undefined : "2 1.5"}
                />
                <text
                  x={isLeft ? anchor.offset.x + 2 : anchor.offset.x - 2}
                  y={anchor.offset.y - 3}
                  textAnchor={isLeft ? "start" : "end"}
                  fill={isPinSelected ? "#93C5FD" : "#64748B"}
                  fontSize="7"
                  fontFamily="ui-monospace, monospace"
                >
                  {pinDef.number}
                </text>
                <text
                  x={textX}
                  y={anchor.offset.y + 3}
                  textAnchor={isLeft ? "start" : "end"}
                  fill={
                    isPinSelected || isUnitHighlight
                      ? "#E5E7EB"
                      : isPowerPin && pinDef.direction === "power"
                        ? "#F87171"
                        : isPowerPin && pinDef.direction === "ground"
                          ? "#94A3B8"
                          : pinDef.direction === "output"
                            ? "#86EFAC"
                            : "#CBD5E1"
                  }
                  fontSize="8.5"
                  fontFamily="ui-monospace, monospace"
                  fontWeight={isPowerPin ? "700" : "500"}
                  style={pinDef.activeLow ? { textDecoration: "overline" } : undefined}
                >
                  {pinDef.name}
                </text>
                {simVal !== undefined && (
                  <text
                    x={isLeft ? anchor.offset.x - 10 : anchor.offset.x + 10}
                    y={anchor.offset.y + 3}
                    textAnchor="middle"
                    fill={LOGIC_COLOR[simVal]}
                    fontSize="8"
                    fontFamily="ui-monospace, monospace"
                    fontWeight="700"
                    pointerEvents="none"
                  >
                    {String(simVal)}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      );
    }

    default: {
      // Generic modular block (Flip-Flops, Counters, Registers, DIP Switch, LED Array, 7-Seg, Instruments)
      const bodyHalfW = hw - 14;
      const bodyHalfH = hh - 8;
      return (
        <g>
          <rect
            x={-bodyHalfW}
            y={-bodyHalfH}
            width={bodyHalfW * 2}
            height={bodyHalfH * 2}
            rx="3"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
          />
          <text
            x="0"
            y={-bodyHalfH + 12}
            textAnchor="middle"
            fill="#94A3B8"
            fontSize="8.5"
            fontFamily="ui-monospace, monospace"
            fontWeight="600"
          >
            {definition.model}
          </text>
          {geo.pins.map((anchor) => {
            const pinDef = definition.pinDefinitions.find((p) => p.number === anchor.number);
            if (!pinDef) return null;
            const isLeft = anchor.side === "left";
            const stubEnd = isLeft ? -bodyHalfW : bodyHalfW;
            const isClock = pinDef.name === "CLK";
            return (
              <g key={anchor.number}>
                <line
                  x1={anchor.offset.x}
                  y1={anchor.offset.y}
                  x2={stubEnd}
                  y2={anchor.offset.y}
                  stroke="#94A3B8"
                  strokeWidth="1.5"
                />
                {isClock && isLeft && (
                  <path
                    d={`M ${-bodyHalfW} ${anchor.offset.y - 4} L ${-bodyHalfW + 6} ${anchor.offset.y} L ${-bodyHalfW} ${anchor.offset.y + 4}`}
                    fill="none"
                    stroke="#3B82F6"
                    strokeWidth="1.3"
                  />
                )}
                <text
                  x={isLeft ? -bodyHalfW + (isClock ? 8 : 5) : bodyHalfW - 5}
                  y={anchor.offset.y + 3}
                  textAnchor={isLeft ? "start" : "end"}
                  fill="#CBD5E1"
                  fontSize="8"
                  fontFamily="ui-monospace, monospace"
                  style={pinDef.activeLow ? { textDecoration: "overline" } : undefined}
                >
                  {pinDef.name}
                </text>
              </g>
            );
          })}
        </g>
      );
    }
  }
}

export interface SchematicComponentNodeProps {
  component: CircuitComponent;
  selected: boolean;
  activeWireSource: PinReference | null;
  hoveredPin: PinReference | null;
  connectedPinKeys: Set<string>;
  wireMode: boolean;
  invalidTargetPinKey: string | null;
  pinValues?: Readonly<Record<string, LogicValue>>;
  switchValue?: LogicValue;
  ledState?: LedEvaluation;
  probeValue?: LogicValue;
  inspectedPinNumber?: number | null;
  highlightedUnitId?: string | null;
  onToggleSwitch?: (componentId: string) => void;
  onPulseClock?: (componentId: string) => void;
  onComponentMouseDown: (event: MouseEvent<SVGGElement>, componentId: string) => void;
  onPinMouseDown: (event: MouseEvent<SVGCircleElement>, ref: PinReference) => void;
  onPinClick: (event: MouseEvent<SVGCircleElement>, ref: PinReference) => void;
  onPinEnter: (ref: PinReference) => void;
  onPinLeave: (ref: PinReference) => void;
}

export function SchematicComponentNode({
  component,
  selected,
  activeWireSource,
  hoveredPin,
  connectedPinKeys,
  wireMode,
  invalidTargetPinKey,
  pinValues,
  switchValue,
  ledState,
  probeValue,
  inspectedPinNumber,
  highlightedUnitId,
  onToggleSwitch,
  onPulseClock,
  onComponentMouseDown,
  onPinMouseDown,
  onPinClick,
  onPinEnter,
  onPinLeave,
}: SchematicComponentNodeProps) {
  const definition = getComponentDefinition(component.type);
  if (!definition) return null;

  const icDef = getIcDefinition(component.type);
  const icMaps = icDef ? buildIcPinUnitMaps(icDef) : null;
  const highlightedPinNumbers = new Set<number>(
    highlightedUnitId && icMaps ? (icMaps.unitToPinsMap[highlightedUnitId] ?? []) : [],
  );

  const geo = getComponentGeometry(definition);
  const bounds = getComponentWorldBounds(component);
  const labelY = bounds.y - 8;
  const isInteractiveSwitch =
    component.type === "input-toggle" || component.type === "input-push";

  return (
    <g
      data-component-id={component.id}
      className={wireMode ? "cursor-crosshair" : "cursor-move"}
    >
      {/* Selection Bounding Frame */}
      {selected && (
        <g pointerEvents="none">
          <rect
            x={bounds.x - 6}
            y={bounds.y - 6}
            width={bounds.width + 12}
            height={bounds.height + 12}
            rx="3"
            fill="rgba(59, 130, 246, 0.06)"
            stroke="#3B82F6"
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
          {[
            [bounds.x - 6, bounds.y - 6],
            [bounds.x + bounds.width + 6, bounds.y - 6],
            [bounds.x - 6, bounds.y + bounds.height + 6],
            [bounds.x + bounds.width + 6, bounds.y + bounds.height + 6],
          ].map(([cx, cy], idx) => (
            <rect
              key={idx}
              x={cx - 2.5}
              y={cy - 2.5}
              width="5"
              height="5"
              fill="#3B82F6"
            />
          ))}
        </g>
      )}

      {/* Rotated Symbol Body */}
      <g
        transform={`translate(${component.position.x} ${component.position.y}) rotate(${component.rotation})`}
        onMouseDown={(e) => onComponentMouseDown(e, component.id)}
      >
        {/* Invisible body hit area for easy dragging */}
        <rect
          x={-geo.width / 2 + 6}
          y={-geo.height / 2}
          width={Math.max(24, geo.width - 12)}
          height={geo.height}
          fill="transparent"
        />
        <SchematicBody
          component={component}
          definition={definition}
          geo={geo}
          selected={selected}
          switchValue={switchValue}
          ledState={ledState}
          probeValue={probeValue}
          pinValues={pinValues}
          connectedPinKeys={connectedPinKeys}
          highlightedPinNumbers={highlightedPinNumbers}
          inspectedPinNumber={inspectedPinNumber}
        />
      </g>

      {/* Upright Manual Clock Pulse Pill */}
      {component.type === "input-manual-clock" && onPulseClock && (
        <g
          className="cursor-pointer"
          data-testid={`pulse-clock-${component.id}`}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onPulseClock(component.id);
          }}
        >
          <rect
            x={component.position.x - 18}
            y={bounds.y + bounds.height + 5}
            width="36"
            height="14"
            rx="2"
            fill="#151D27"
            stroke="#3B82F6"
            strokeWidth="1"
          />
          <text
            x={component.position.x}
            y={bounds.y + bounds.height + 15}
            textAnchor="middle"
            fill="#60A5FA"
            fontSize="8"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
          >
            PULSE
          </text>
          <title>Send one deterministic virtual-time clock pulse ({component.name})</title>
        </g>
      )}

      {/* Upright Switch Quick-Toggle Pill (runtime state only — never mutates saved JSON) */}
      {isInteractiveSwitch && onToggleSwitch && (
        <g
          className="cursor-pointer"
          data-testid={`switch-toggle-${component.id}`}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleSwitch(component.id);
          }}
        >
          <rect
            x={component.position.x - 16}
            y={bounds.y + bounds.height + 5}
            width="32"
            height="14"
            rx="2"
            fill={switchValue === 1 ? "rgba(34,197,94,0.18)" : "#151D27"}
            stroke={switchValue === 1 ? "#22C55E" : "#35475C"}
            strokeWidth="1"
          />
          <text
            x={component.position.x}
            y={bounds.y + bounds.height + 15}
            textAnchor="middle"
            fill={switchValue === 1 ? "#4ADE80" : "#94A3B8"}
            fontSize="8.5"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
          >
            {switchValue === 1 ? "HIGH" : switchValue === "X" ? "X" : switchValue === "Z" ? "Z" : "LOW"}
          </text>
          <title>Click to toggle runtime input state ({component.name})</title>
        </g>
      )}

      {/* Upright Designator Label */}
      <text
        x={component.position.x}
        y={labelY}
        textAnchor="middle"
        fill={selected ? "#93C5FD" : "#94A3B8"}
        fontSize="10"
        fontFamily="ui-monospace, monospace"
        fontWeight="600"
        pointerEvents="none"
        className="select-none"
      >
        {component.name}
      </text>

      {/* Interactive Pin Terminals in World Coordinates */}
      {component.pins.map((pin) => {
        const anchor = geo.pins.find((a) => a.number === pin.number);
        if (!anchor) return null;
        const rotated = rotateOffset(anchor.offset, component.rotation);
        const px = component.position.x + rotated.x;
        const py = component.position.y + rotated.y;
        const ref: PinReference = { componentId: component.id, pinId: pin.id };
        const key = pinKey(ref);

        const isSource = activeWireSource !== null && samePin(activeWireSource, ref);
        const isHovered = hoveredPin !== null && samePin(hoveredPin, ref);
        const isConnected = connectedPinKeys.has(key);
        const isInvalid = invalidTargetPinKey === key && isHovered;

        const simPinValue = pinValues?.[key];
        const isHighlightedIcPin =
          inspectedPinNumber === pin.number || highlightedPinNumbers.has(pin.number);
        const baseColor =
          simPinValue !== undefined ? LOGIC_COLOR[simPinValue] : PIN_DIR_COLOR[pin.direction];
        const ringColor = isInvalid
          ? "#EF4444"
          : isSource
            ? "#3B82F6"
            : isHighlightedIcPin
              ? "#60A5FA"
              : isHovered
                ? "#22C55E"
                : null;
        const unitLabel = icMaps?.pinToUnitMap[pin.number]?.label;

        return (
          <g key={pin.id} data-pin-id={pin.id}>
            {ringColor && (
              <circle
                cx={px}
                cy={py}
                r={isSource ? 9 : 8}
                fill={
                  isInvalid
                    ? "rgba(244,63,94,0.2)"
                    : isSource
                      ? "rgba(56,189,248,0.22)"
                      : "rgba(16,185,129,0.2)"
                }
                stroke={ringColor}
                strokeWidth="1.6"
                pointerEvents="none"
              />
            )}
            {/* Subtle target ring on connectable pins while actively wiring */}
            {wireMode && !ringColor && !isSource && (
              <circle
                cx={px}
                cy={py}
                r="5.6"
                fill="none"
                stroke="#38BDF8"
                strokeOpacity="0.35"
                strokeWidth="1"
                pointerEvents="none"
              />
            )}
            <circle
              cx={px}
              cy={py}
              r={isConnected ? 3.8 : 3.2}
              fill={
                isSource
                  ? "#38BDF8"
                  : simPinValue === 1
                    ? "#10B981"
                    : simPinValue === "X"
                      ? "#F59E0B"
                      : isConnected
                        ? "#E2E8F0"
                        : "#0C1220"
              }
              stroke={isSource ? "#BAE6FD" : baseColor}
              strokeWidth="1.7"
              pointerEvents="none"
            />
            {/* Floating Pin Tooltip Pill on Hover */}
            {isHovered && (
              <g pointerEvents="none" transform={`translate(${px} ${py - 16})`}>
                <rect
                  x={-(pin.name.length * 3.5 + 16)}
                  y="-9"
                  width={pin.name.length * 7 + 32}
                  height="15"
                  rx="3"
                  fill="#0C1220"
                  stroke={isInvalid ? "#F43F5E" : "#38BDF8"}
                  strokeWidth="1"
                />
                <text
                  x="0"
                  y="1.5"
                  textAnchor="middle"
                  fill={isInvalid ? "#FDA4AF" : "#E0F2FE"}
                  fontSize="8.5"
                  fontFamily="ui-monospace, monospace"
                  fontWeight="700"
                >
                  {isInvalid ? "INVALID" : `${pin.name} · ${pin.direction === "output" ? "OUT" : pin.direction === "power" ? "PWR" : pin.direction === "ground" ? "GND" : "IN"}`}
                </text>
              </g>
            )}
            {/* Generous hit target sized safely for DIP vs discrete parts */}
            <circle
              cx={px}
              cy={py}
              r={component.pins.length >= 8 ? 9.5 : 13.5}
              fill="transparent"
              className="cursor-crosshair"
              onMouseEnter={() => onPinEnter(ref)}
              onMouseLeave={() => onPinLeave(ref)}
              onMouseDown={(e) => onPinMouseDown(e, ref)}
              onClick={(e) => onPinClick(e, ref)}
            >
              <title>
                {component.name}.{pin.name} (#{pin.number} · {pin.direction}
                {unitLabel ? ` · ${unitLabel}` : ""}
                {simPinValue !== undefined ? ` · state=${simPinValue}` : ""}) — click to wire &amp; inspect
              </title>
            </circle>
          </g>
        );
      })}
    </g>
  );
}
