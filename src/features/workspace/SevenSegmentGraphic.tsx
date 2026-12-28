import {
  SEVEN_SEG_POLYGONS,
  type SevenSegEvaluation,
} from "./sevenSegment";

interface SevenSegmentGraphicProps {
  evaluation: SevenSegEvaluation;
  cx: number;
  cy: number;
  scale?: number;
}

const SEG_KEYS = ["a", "b", "c", "d", "e", "f", "g"] as const;

/** Shared glowing SVG 7-segment display used by both Schematic and Breadboard editors. */
export function SevenSegmentGraphic({
  evaluation,
  cx,
  cy,
  scale = 1,
}: SevenSegmentGraphicProps) {
  const { color, segments } = evaluation;
  const dp = segments.dp;

  return (
    <g transform={`translate(${cx} ${cy}) scale(${scale})`} pointerEvents="none">
      {/* Recessed dark LED bezel */}
      <rect
        x={-31}
        y={-46}
        width={68}
        height={92}
        rx="5"
        fill="#070B14"
        stroke="#263342"
        strokeWidth="1.2"
      />
      {/* Segments a..g */}
      {SEG_KEYS.map((key) => {
        const seg = segments[key];
        const poly = SEVEN_SEG_POLYGONS[key];
        const fill = seg.lit
          ? color
          : seg.isUnknown
            ? "rgba(245,158,11,0.22)"
            : "#192233";
        const stroke = seg.lit
          ? color
          : seg.isUnknown
            ? "#F59E0B"
            : seg.isHighZ
              ? "#38BDF8"
              : "#243044";
        return (
          <g key={key}>
            {seg.lit && (
              <polygon
                points={poly}
                fill={color}
                fillOpacity="0.28"
                stroke={color}
                strokeWidth="4"
                strokeLinejoin="round"
                strokeOpacity="0.24"
              />
            )}
            <polygon
              points={poly}
              fill={fill}
              stroke={stroke}
              strokeWidth={seg.isUnknown || seg.isHighZ ? "1" : "0.7"}
              strokeDasharray={seg.isUnknown ? "2 1.5" : seg.isHighZ ? "1.5 1.5" : undefined}
              strokeLinejoin="round"
            />
          </g>
        );
      })}
      {/* Decimal point (dp) */}
      {dp.lit && (
        <circle cx={29} cy={34} r="7" fill={color} fillOpacity="0.28" />
      )}
      <circle
        cx={29}
        cy={34}
        r="3.8"
        fill={
          dp.lit
            ? color
            : dp.isUnknown
              ? "rgba(245,158,11,0.25)"
              : "#192233"
        }
        stroke={
          dp.lit
            ? color
            : dp.isUnknown
              ? "#F59E0B"
              : dp.isHighZ
                ? "#38BDF8"
                : "#243044"
        }
        strokeWidth="0.9"
      />
    </g>
  );
}
