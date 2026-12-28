interface ComponentSymbolProps {
  symbolKey: string;
  model?: string;
  className?: string;
}

/**
 * Precision inline SVG technical symbols for catalog thumbnails and inspector previews.
 * Kept strictly separated from ComponentRegistry metadata definitions.
 */
export function ComponentSymbol({ symbolKey, model, className = "h-7 w-10" }: ComponentSymbolProps) {
  const stroke = "currentColor";

  switch (symbolKey) {
    case "gate-and":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M2 10H14M2 22H14M34 16H46" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <path
            d="M14 6H24C30 6 34 10.48 34 16C34 21.52 30 26 24 26H14V6Z"
            stroke={stroke}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
        </svg>
      );

    case "gate-nand":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M2 10H12M2 22H12M38 16H46" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <path
            d="M12 6H22C27.8 6 32 10.48 32 16C32 21.52 27.8 26 22 26H12V6Z"
            stroke={stroke}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <circle cx="35" cy="16" r="3" stroke={stroke} strokeWidth="1.75" />
        </svg>
      );

    case "gate-or":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M2 10H15M2 22H15M36 16H46" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <path
            d="M12 6C16.5 11 16.5 21 12 26H21C28 26 33 21.5 36 16C33 10.5 28 6 21 6H12Z"
            stroke={stroke}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
        </svg>
      );

    case "gate-nor":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M2 10H13M2 22H13M40 16H46" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <path
            d="M10 6C14.2 11 14.2 21 10 26H19C26 26 31 21.5 34 16C31 10.5 26 6 19 6H10Z"
            stroke={stroke}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <circle cx="37" cy="16" r="3" stroke={stroke} strokeWidth="1.75" />
        </svg>
      );

    case "gate-xor":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M2 10H12M2 22H12M37 16H46" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <path d="M9.5 6C13.8 11 13.8 21 9.5 26" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <path
            d="M14 6C18.2 11 18.2 21 14 26H22C29 26 34 21.5 37 16C34 10.5 29 6 22 6H14Z"
            stroke={stroke}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
        </svg>
      );

    case "gate-xnor":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M2 10H10M2 22H10M41 16H46" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <path d="M7.5 6C11.5 11 11.5 21 7.5 26" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <path
            d="M12 6C16 11 16 21 12 26H20C26.5 26 31.5 21.5 34.5 16C31.5 10.5 26.5 6 20 6H12Z"
            stroke={stroke}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <circle cx="38" cy="16" r="3" stroke={stroke} strokeWidth="1.75" />
        </svg>
      );

    case "gate-not":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M2 16H13M37 16H46" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <path d="M13 7L31 16L13 25V7Z" stroke={stroke} strokeWidth="1.75" strokeLinejoin="round" />
          <circle cx="34" cy="16" r="3" stroke={stroke} strokeWidth="1.75" />
        </svg>
      );

    case "gate-buffer":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M2 16H14M34 16H46" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <path d="M14 7L34 16L14 25V7Z" stroke={stroke} strokeWidth="1.75" strokeLinejoin="round" />
        </svg>
      );

    case "ic-dip-14":
    case "ic-dip-16": {
      const pinCount = symbolKey === "ic-dip-16" ? 8 : 7;
      const spacing = pinCount === 8 ? 3.2 : 3.7;
      const startY = pinCount === 8 ? 4.8 : 4.9;
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          {Array.from({ length: pinCount }).map((_, idx) => {
            const y = startY + idx * spacing;
            return (
              <g key={idx}>
                <line x1="7" y1={y} x2="12" y2={y} stroke="#64748B" strokeWidth="1.35" />
                <line x1="36" y1={y} x2="41" y2={y} stroke="#64748B" strokeWidth="1.35" />
              </g>
            );
          })}
          <rect x="12" y="2.5" width="24" height="27" rx="1.5" stroke={stroke} strokeWidth="1.6" />
          <path d="M21 2.5C21 4.2 22.3 5.5 24 5.5C25.7 5.5 27 4.2 27 2.5" stroke={stroke} strokeWidth="1.4" />
          <circle cx="15.5" cy="6.2" r="1" fill="#3B82F6" />
          {model && (
            <text
              x="24"
              y="18.6"
              textAnchor="middle"
              fill={stroke}
              fontSize="7"
              fontFamily="ui-monospace, monospace"
              fontWeight="600"
            >
              {model}
            </text>
          )}
        </svg>
      );
    }

    case "ff-block":
    case "counter-block":
    case "register-block":
    case "shift-block":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M4 10H12M4 22H12M36 10H44M36 22H44" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <rect x="12" y="4" width="24" height="24" rx="1.5" stroke={stroke} strokeWidth="1.6" />
          <path d="M12 19L16 22L12 25" stroke="#3B82F6" strokeWidth="1.4" strokeLinejoin="round" />
          <text
            x="24"
            y="18"
            textAnchor="middle"
            fill={stroke}
            fontSize={model && model.length > 4 ? "6" : "7"}
            fontFamily="ui-monospace, monospace"
            fontWeight="600"
          >
            {model ?? "FF"}
          </text>
        </svg>
      );

    case "power-vcc":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M24 27V11M16 11H32" stroke="#EF4444" strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="24" cy="27" r="2" fill={stroke} />
          <text x="24" y="8" textAnchor="middle" fill="#E5E7EB" fontSize="6.5" fontFamily="ui-monospace, monospace">
            VCC
          </text>
        </svg>
      );

    case "power-gnd":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M24 5V17M13 17H35M17 21.5H31M21 26H27" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      );

    case "power-dc":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M24 3V8M24 24V29" stroke={stroke} strokeWidth="1.6" />
          <circle cx="24" cy="16" r="8" stroke={stroke} strokeWidth="1.6" />
          <path d="M21.5 13H26.5M24 10.5V15.5M21.5 19.5H26.5" stroke="#3B82F6" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case "power-ac":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M24 3V8M24 24V29" stroke={stroke} strokeWidth="1.6" />
          <circle cx="24" cy="16" r="8" stroke={stroke} strokeWidth="1.6" />
          <path
            d="M19 16C20.2 12.2 22.8 12.2 24 16C25.2 19.8 27.8 19.8 29 16"
            stroke="#3B82F6"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );

    case "input-toggle":
    case "input-push":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M4 20H15M33 20H44" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <circle cx="16.5" cy="20" r="2.2" stroke={stroke} strokeWidth="1.6" />
          <circle cx="31.5" cy="20" r="2.2" stroke={stroke} strokeWidth="1.6" />
          {symbolKey === "input-toggle" ? (
            <path d="M18.2 18.8L30 11" stroke="#3B82F6" strokeWidth="1.9" strokeLinecap="round" />
          ) : (
            <>
              <path d="M16.5 14H31.5" stroke="#3B82F6" strokeWidth="1.9" strokeLinecap="round" />
              <path d="M24 14V9M20 9H28" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
            </>
          )}
        </svg>
      );

    case "input-dip":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <rect x="8" y="6" width="32" height="20" rx="1.5" stroke={stroke} strokeWidth="1.5" />
          {[14, 21, 28, 35].map((x, idx) => (
            <g key={x}>
              <rect x={x - 1.8} y="10" width="3.6" height="12" fill="#1E2937" stroke="#64748B" strokeWidth="0.9" />
              <rect x={x - 1.4} y={idx % 2 === 0 ? "11" : "16.5"} width="2.8" height="4.5" fill="#E5E7EB" />
            </g>
          ))}
        </svg>
      );

    case "input-high":
    case "input-low": {
      const isHigh = symbolKey === "input-high";
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <rect
            x="10"
            y="6"
            width="20"
            height="20"
            rx="2"
            stroke={isHigh ? "#22C55E" : "#64748B"}
            strokeWidth="1.75"
          />
          <path d="M30 16H42" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <text
            x="20"
            y="20.5"
            textAnchor="middle"
            fill={isHigh ? "#22C55E" : "#94A3B8"}
            fontSize="12"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
          >
            {isHigh ? "1" : "0"}
          </text>
        </svg>
      );
    }

    case "input-clock":
    case "input-pulse":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <rect x="6" y="6" width="28" height="20" rx="1.5" stroke={stroke} strokeWidth="1.5" />
          <path d="M34 16H43" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
          <path
            d={
              symbolKey === "input-clock"
                ? "M10 20H13V12H18V20H22V12H27V20H30"
                : "M10 20H16V12H24V20H30"
            }
            stroke="#3B82F6"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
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
      const ledColor = colorMap[symbolKey] ?? "#22C55E";
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M4 18H16M32 18H44" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
          <path d="M16 10L30 18L16 26V10Z" stroke={ledColor} strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M30 10V26" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M26 8L31 3M31 10L36 5" stroke={ledColor} strokeWidth="1.35" strokeLinecap="round" />
        </svg>
      );
    }

    case "output-led-array":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <rect x="6" y="9" width="36" height="14" rx="1.5" stroke={stroke} strokeWidth="1.5" />
          {[13, 20.3, 27.6, 35].map((x) => (
            <circle key={x} cx={x} cy="16" r="2.2" stroke="#22C55E" strokeWidth="1.4" />
          ))}
        </svg>
      );

    case "output-7seg":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <rect x="13" y="3" width="22" height="26" rx="1.5" stroke={stroke} strokeWidth="1.5" />
          <path
            d="M19 7H27M19 16H27M19 25H27M18.5 8V15M27.5 8V15M18.5 17V24M27.5 17V24"
            stroke="#64748B"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="31" cy="24.5" r="1.1" fill="#64748B" />
        </svg>
      );

    case "output-probe":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M4 16H16" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
          <path d="M16 16L22 9H38V23H22L16 16Z" stroke="#3B82F6" strokeWidth="1.6" strokeLinejoin="round" />
          <circle cx="30" cy="16" r="3.5" stroke={stroke} strokeWidth="1.3" />
        </svg>
      );

    case "output-buzzer":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M6 12H14M6 20H14" stroke={stroke} strokeWidth="1.6" />
          <path d="M14 8H20C26.5 8 30 11.5 30 16C30 20.5 26.5 24 20 24H14V8Z" stroke={stroke} strokeWidth="1.6" />
          <path d="M34 12C36 14 36 18 34 20M38 9C41.5 12.8 41.5 19.2 38 23" stroke="#F59E0B" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case "passive-resistor":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path
            d="M3 16H11L13.5 10L18 22L22.5 10L27 22L31.5 10L34.5 16H45"
            stroke={stroke}
            strokeWidth="1.7"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
      );

    case "passive-capacitor":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <path d="M4 16H20M28 16H44M20 7V25M28 7V25" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case "inst-scope":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <rect x="6" y="4" width="36" height="24" rx="2" stroke={stroke} strokeWidth="1.5" />
          <path d="M10 16H38" stroke="#263342" strokeWidth="1" />
          <path d="M10 19C13 9 17 9 20 16C23 23 27 23 30 16C33 10 36 10 38 14" stroke="#22C55E" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case "inst-analyzer":
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <rect x="6" y="4" width="36" height="24" rx="2" stroke={stroke} strokeWidth="1.5" />
          <path d="M10 12H16V8H24V12H32V8H38" stroke="#3B82F6" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M10 20H14V16H22V20H28V16H38" stroke="#22C55E" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M10 25H20V22H30V25H38" stroke="#F59E0B" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 48 32" className={className} fill="none" aria-hidden="true">
          <rect x="10" y="6" width="28" height="20" rx="2" stroke={stroke} strokeWidth="1.6" />
          <circle cx="24" cy="16" r="3" fill="#64748B" />
        </svg>
      );
  }
}
