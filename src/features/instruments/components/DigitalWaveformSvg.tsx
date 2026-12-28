import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type WheelEvent,
} from "react";
import { formatVirtualTime } from "../../simulation";
import {
  buildChannelSegments,
  downsampleSegmentsForWidth,
  getLogicValueAtTime,
  panTimeRange,
  zoomTimeRange,
} from "../waveform/waveformData";
import type {
  AcquiredTransition,
  BusGroup,
  BusSegment,
  ChannelConfig,
  TimeCursorState,
  TimeRange,
} from "../types";
import type { LogicValue } from "../../../types";

const LABEL_COL_W = 148;
const RULER_H = 26;
const TRACK_H = 44;
const BUS_TRACK_H = 38;

export interface DigitalWaveformSvgProps {
  channels: readonly ChannelConfig[];
  busTracks?: ReadonlyArray<{ group: BusGroup; segments: BusSegment[] }>;
  transitions: readonly AcquiredTransition[];
  initialValues: Readonly<Record<string, LogicValue>>;
  range: TimeRange;
  cursors?: TimeCursorState;
  triggerTimeUs?: number | null;
  interactive?: boolean;
  emptyLabel?: string;
  onRangeChange?: (next: TimeRange) => void;
  onCursorA?: (timeUs: number) => void;
  onCursorB?: (timeUs: number) => void;
  compact?: boolean;
}

function logicLevelColor(v: LogicValue): string {
  if (v === 1) return "#22C55E";
  if (v === "X") return "#F59E0B";
  if (v === "Z") return "#3B82F6";
  return "#64748B";
}

/** Shared step-function digital waveform SVG renderer used across all three instruments. */
export function DigitalWaveformSvg({
  channels,
  busTracks = [],
  transitions,
  initialValues,
  range,
  cursors,
  triggerTimeUs = null,
  interactive = true,
  emptyLabel = "No signal transitions captured yet.",
  onRangeChange,
  onCursorA,
  onCursorB,
  compact = false,
}: DigitalWaveformSvgProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const dragRef = useRef<{ startX: number; originRange: TimeRange; moved: boolean } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 120) setWidth(Math.floor(w));
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const labelW = compact ? 116 : LABEL_COL_W;
  const rowH = compact ? 32 : TRACK_H;
  const busH = compact ? 30 : BUS_TRACK_H;
  const plotW = Math.max(120, width - labelW - 12);
  const spanUs = Math.max(10, range.endUs - range.startUs);
  const totalHeight = RULER_H + channels.length * rowH + busTracks.length * busH + 10;

  const toX = (timeUs: number) => labelW + ((timeUs - range.startUs) / spanUs) * plotW;
  const toTimeUs = (clientX: number): number => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return range.startUs;
    const localX = clientX - rect.left - labelW;
    const ratio = Math.max(0, Math.min(1, localX / plotW));
    return Math.round(range.startUs + ratio * spanUs);
  };

  // Pre-index transitions by netId once per update.
  const transitionsByNet = useMemo(() => {
    const map = new Map<string, AcquiredTransition[]>();
    for (const item of transitions) {
      let arr = map.get(item.netId);
      if (!arr) {
        arr = [];
        map.set(item.netId, arr);
      }
      arr.push(item);
    }
    return map;
  }, [transitions]);

  const tickValues = useMemo(() => {
    const tickCount = compact ? 5 : 8;
    const rawStep = spanUs / tickCount;
    const ticks: number[] = [];
    for (let i = 0; i <= tickCount; i++) {
      ticks.push(Math.round(range.startUs + rawStep * i));
    }
    return ticks;
  }, [compact, range.startUs, spanUs]);

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (!interactive || !onRangeChange || event.button !== 0) return;
    dragRef.current = { startX: event.clientX, originRange: range, moved: false };
  };

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !onRangeChange) return;
    const dx = event.clientX - drag.startX;
    if (Math.abs(dx) > 4) drag.moved = true;
    if (!drag.moved) return;
    const deltaUs = -Math.round((dx / plotW) * (drag.originRange.endUs - drag.originRange.startUs));
    onRangeChange(panTimeRange(drag.originRange, deltaUs));
  };

  const handleMouseUp = (event: MouseEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!interactive) return;
    if (drag && !drag.moved) {
      const tUs = toTimeUs(event.clientX);
      if (event.shiftKey) {
        onCursorB?.(tUs);
      } else {
        onCursorA?.(tUs);
      }
    }
  };

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (!interactive || !onRangeChange) return;
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey) return;
    event.preventDefault();
    const anchorUs = toTimeUs(event.clientX);
    if (event.shiftKey) {
      const delta = Math.round((event.deltaY > 0 ? 0.15 : -0.15) * spanUs);
      onRangeChange(panTimeRange(range, delta));
    } else {
      const factor = event.deltaY < 0 ? 0.75 : 1.33;
      onRangeChange(zoomTimeRange(range, factor, anchorUs));
    }
  };

  if (channels.length === 0 && busTracks.length === 0) {
    return (
      <div className="flex h-full min-h-[120px] items-center justify-center bg-[#0B0F14] p-4 text-center">
        <div className="max-w-sm rounded-[4px] border border-dashed border-[#263342] bg-[#111821] px-4 py-3 text-xs text-[#94A3B8]">
          {emptyLabel}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="digital-waveform-svg-wrap"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        dragRef.current = null;
      }}
      onWheel={handleWheel}
      onContextMenu={(e) => {
        if (!interactive || !onCursorB) return;
        e.preventDefault();
        onCursorB(toTimeUs(e.clientX));
      }}
      className="relative h-full w-full overflow-x-hidden overflow-y-auto bg-[#0B0F14] select-none"
    >
      <svg
        width={width}
        height={totalHeight}
        viewBox={`0 0 ${width} ${totalHeight}`}
        className="block"
        aria-label="Digital timing waveform plot"
      >
        <defs>
          <pattern
            id="devl-wf-x-hatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="6" stroke="#F59E0B" strokeOpacity="0.45" strokeWidth="1.4" />
          </pattern>
        </defs>

        {/* Pre-trigger vs Post-trigger background shading for Oscilloscope */}
        {triggerTimeUs !== null && triggerTimeUs >= range.startUs && triggerTimeUs <= range.endUs && (
          <>
            <rect
              x={labelW}
              y={RULER_H}
              width={Math.max(0, toX(triggerTimeUs) - labelW)}
              height={totalHeight - RULER_H}
              fill="rgba(59, 130, 246, 0.04)"
            />
            <rect
              x={toX(triggerTimeUs)}
              y={RULER_H}
              width={Math.max(0, labelW + plotW - toX(triggerTimeUs))}
              height={totalHeight - RULER_H}
              fill="rgba(34, 197, 94, 0.03)"
            />
          </>
        )}

        {/* Time Ruler Header */}
        <rect x="0" y="0" width={width} height={RULER_H} fill="#0F151D" />
        <line x1="0" y1={RULER_H} x2={width} y2={RULER_H} stroke="#263342" strokeWidth="1" />
        <text x="10" y="16" fill="#64748B" fontSize="9.5" fontFamily="ui-monospace, monospace">
          CHANNEL / TIME (µs)
        </text>
        {tickValues.map((tUs, idx) => {
          const x = toX(tUs);
          return (
            <g key={`tick-${idx}`}>
              <line
                x1={x}
                y1={RULER_H - 4}
                x2={x}
                y2={totalHeight}
                stroke="#1E2937"
                strokeWidth="1"
              />
              <text
                x={idx === tickValues.length - 1 ? x - 2 : x + 3}
                y="16"
                textAnchor={idx === tickValues.length - 1 ? "end" : "start"}
                fill="#64748B"
                fontSize="9"
                fontFamily="ui-monospace, monospace"
              >
                {triggerTimeUs !== null
                  ? `${tUs >= triggerTimeUs ? "+" : "-"}${formatVirtualTime(Math.abs(tUs - triggerTimeUs))}`
                  : formatVirtualTime(tUs)}
              </text>
            </g>
          );
        })}

        {/* Individual Digital Channels */}
        {channels.map((ch, idx) => {
          const topY = RULER_H + idx * rowH;
          const midY = topY + rowH / 2;
          const highY = topY + (compact ? 6 : 9);
          const lowY = topY + rowH - (compact ? 6 : 9);
          const netTrans = transitionsByNet.get(ch.netId) ?? [];
          const initVal: LogicValue = initialValues[ch.netId] ?? "Z";
          const segments = buildChannelSegments(netTrans, initVal, range.startUs, range.endUs);
          const maxBuckets = Math.max(40, Math.min(plotW, 480));
          const buckets = downsampleSegmentsForWidth(
            segments,
            range.startUs,
            range.endUs,
            maxBuckets,
          );
          const levelAtCursor =
            cursors?.cursorAUs !== null && cursors?.cursorAUs !== undefined
              ? getLogicValueAtTime(netTrans, initVal, cursors.cursorAUs)
              : getLogicValueAtTime(netTrans, initVal, range.endUs);

          const yFor = (v: LogicValue): number => {
            if (v === 1) return highY;
            if (v === 0) return lowY;
            return midY;
          };

          return (
            <g key={ch.netId} data-waveform-channel={ch.netId}>
              {/* Track background divider */}
              <rect x="0" y={topY} width={labelW} height={rowH} fill="#111821" />
              <line
                x1="0"
                y1={topY + rowH}
                x2={width}
                y2={topY + rowH}
                stroke="#1E2937"
                strokeWidth="1"
              />
              <line
                x1={labelW}
                y1={topY}
                x2={labelW}
                y2={topY + rowH}
                stroke="#263342"
                strokeWidth="1"
              />
              {/* Channel Color Indicator & Label */}
              <rect x="0" y={topY + 1} width="3" height={rowH - 2} fill={ch.color} />
              <text
                x="10"
                y={midY - (compact ? 0 : 2)}
                dominantBaseline="middle"
                fill="#E5E7EB"
                fontSize={compact ? "9.5" : "10.5"}
                fontFamily="ui-monospace, monospace"
                fontWeight="600"
              >
                {ch.label.slice(0, 14)}
              </text>
              {!compact && (
                <text
                  x="10"
                  y={midY + 10}
                  dominantBaseline="middle"
                  fill="#64748B"
                  fontSize="8.5"
                  fontFamily="ui-monospace, monospace"
                >
                  {ch.netId.slice(0, 14)}
                </text>
              )}
              <text
                x={labelW - 6}
                y={midY}
                dominantBaseline="middle"
                textAnchor="end"
                fill={logicLevelColor(levelAtCursor)}
                fontSize="9.5"
                fontFamily="ui-monospace, monospace"
                fontWeight="700"
              >
                {String(levelAtCursor)}
              </text>

              {/* Baseline 0 / 1 guides */}
              <line
                x1={labelW}
                y1={highY}
                x2={labelW + plotW}
                y2={highY}
                stroke="#1E2937"
                strokeDasharray="2 4"
                strokeWidth="0.7"
              />
              <line
                x1={labelW}
                y1={lowY}
                x2={labelW + plotW}
                y2={lowY}
                stroke="#1E2937"
                strokeDasharray="2 4"
                strokeWidth="0.7"
              />

              {/* Waveform Buckets (preserving every transition & X/Z state) */}
              {buckets.map((b, bIdx) => {
                const x1 = toX(b.startTimeUs);
                const x2 = Math.max(x1 + 1, toX(b.endTimeUs));
                const prev = bIdx > 0 ? buckets[bIdx - 1] : undefined;
                const multiVal = b.valuesSeen.length > 1;
                const hasX = b.valuesSeen.includes("X");
                const hasZ = b.valuesSeen.includes("Z");

                return (
                  <g key={`${ch.netId}-b-${bIdx}`}>
                    {/* Transition edge connecting previous bucket exit to this bucket entry */}
                    {prev && b.hasTransition && (
                      <line
                        x1={x1}
                        y1={yFor(prev.exitValue)}
                        x2={x1}
                        y2={yFor(b.entryValue)}
                        stroke={ch.color}
                        strokeOpacity="0.9"
                        strokeWidth="1.5"
                      />
                    )}
                    {multiVal ? (
                      <>
                        {/* Collapsed bucket containing multiple transitions — never hide glitches! */}
                        <rect
                          x={x1}
                          y={highY}
                          width={x2 - x1}
                          height={lowY - highY}
                          fill={hasX ? "url(#devl-wf-x-hatch)" : "rgba(59,130,246,0.16)"}
                          stroke={hasX ? "#F59E0B" : ch.color}
                          strokeWidth="1"
                        />
                        <line
                          x1={(x1 + x2) / 2}
                          y1={highY}
                          x2={(x1 + x2) / 2}
                          y2={lowY}
                          stroke={hasX ? "#F59E0B" : hasZ ? "#3B82F6" : ch.color}
                          strokeWidth="1.1"
                        />
                      </>
                    ) : b.entryValue === "X" ? (
                      <rect
                        x={x1}
                        y={highY + 2}
                        width={x2 - x1}
                        height={lowY - highY - 4}
                        fill="url(#devl-wf-x-hatch)"
                        stroke="#F59E0B"
                        strokeWidth="1"
                      />
                    ) : b.entryValue === "Z" ? (
                      <line
                        x1={x1}
                        y1={midY}
                        x2={x2}
                        y2={midY}
                        stroke="#3B82F6"
                        strokeWidth="1.6"
                        strokeDasharray="4 3"
                      />
                    ) : (
                      <line
                        x1={x1}
                        y1={yFor(b.entryValue)}
                        x2={x2}
                        y2={yFor(b.entryValue)}
                        stroke={b.entryValue === 1 ? ch.color : "#64748B"}
                        strokeWidth={b.entryValue === 1 ? "2" : "1.6"}
                      />
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* Multi-Bit Grouped Bus Tracks */}
        {busTracks.map(({ group, segments }, idx) => {
          const topY = RULER_H + channels.length * rowH + idx * busH;
          const midY = topY + busH / 2;
          const bandTop = topY + 6;
          const bandBot = topY + busH - 6;

          return (
            <g key={group.id} data-bus-track={group.id}>
              <rect x="0" y={topY} width={labelW} height={busH} fill="#151D27" />
              <line x1="0" y1={topY + busH} x2={width} y2={topY + busH} stroke="#263342" strokeWidth="1" />
              <line x1={labelW} y1={topY} x2={labelW} y2={topY + busH} stroke="#263342" strokeWidth="1" />
              <rect x="0" y={topY + 1} width="3" height={busH - 2} fill="#A78BFA" />
              <text
                x="10"
                y={midY - 3}
                dominantBaseline="middle"
                fill="#E5E7EB"
                fontSize="10"
                fontFamily="ui-monospace, monospace"
                fontWeight="700"
              >
                {group.name} [{group.memberNetIds.length}b]
              </text>
              <text
                x="10"
                y={midY + 9}
                dominantBaseline="middle"
                fill="#94A3B8"
                fontSize="8"
                fontFamily="ui-monospace, monospace"
              >
                {group.format.toUpperCase()} · MSB→LSB
              </text>

              {segments.map((seg, sIdx) => {
                const x1 = toX(seg.startTimeUs);
                const x2 = Math.max(x1 + 2, toX(seg.endTimeUs));
                const segW = x2 - x1;
                const bevel = Math.min(4, segW / 4);
                const stroke = seg.hasUnknownOrHighZ ? "#F59E0B" : "#A78BFA";
                const fill = seg.hasUnknownOrHighZ
                  ? "rgba(245, 158, 11, 0.14)"
                  : "rgba(167, 139, 250, 0.12)";
                return (
                  <g key={`${group.id}-seg-${sIdx}`}>
                    <polygon
                      points={`${x1 + bevel},${bandTop} ${x2 - bevel},${bandTop} ${x2},${midY} ${x2 - bevel},${bandBot} ${x1 + bevel},${bandBot} ${x1},${midY}`}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth="1.2"
                    />
                    {segW > 28 && (
                      <text
                        x={(x1 + x2) / 2}
                        y={midY + 0.5}
                        dominantBaseline="middle"
                        textAnchor="middle"
                        fill={seg.hasUnknownOrHighZ ? "#FDE68A" : "#E5E7EB"}
                        fontSize="9.5"
                        fontFamily="ui-monospace, monospace"
                        fontWeight="600"
                      >
                        {seg.displayValue}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* Trigger Crosshair */}
        {triggerTimeUs !== null && triggerTimeUs >= range.startUs && triggerTimeUs <= range.endUs && (
          <g pointerEvents="none">
            <line
              x1={toX(triggerTimeUs)}
              y1={RULER_H}
              x2={toX(triggerTimeUs)}
              y2={totalHeight}
              stroke="#EF4444"
              strokeDasharray="4 2"
              strokeWidth="1.4"
            />
            <polygon
              points={`${toX(triggerTimeUs) - 5},${RULER_H - 9} ${toX(triggerTimeUs) + 5},${RULER_H - 9} ${toX(triggerTimeUs)},${RULER_H}`}
              fill="#EF4444"
            />
          </g>
        )}

        {/* Cursor A & B */}
        {cursors?.cursorAUs !== null &&
          cursors?.cursorAUs !== undefined &&
          cursors.cursorAUs >= range.startUs &&
          cursors.cursorAUs <= range.endUs && (
            <g pointerEvents="none">
              <line
                x1={toX(cursors.cursorAUs)}
                y1={RULER_H}
                x2={toX(cursors.cursorAUs)}
                y2={totalHeight}
                stroke="#60A5FA"
                strokeDasharray="3 3"
                strokeWidth="1.3"
              />
              <text
                x={toX(cursors.cursorAUs) + 3}
                y={RULER_H + 10}
                fill="#60A5FA"
                fontSize="8.5"
                fontFamily="ui-monospace, monospace"
                fontWeight="700"
              >
                A
              </text>
            </g>
          )}
        {cursors?.cursorBUs !== null &&
          cursors?.cursorBUs !== undefined &&
          cursors.cursorBUs >= range.startUs &&
          cursors.cursorBUs <= range.endUs && (
            <g pointerEvents="none">
              <line
                x1={toX(cursors.cursorBUs)}
                y1={RULER_H}
                x2={toX(cursors.cursorBUs)}
                y2={totalHeight}
                stroke="#FBBF24"
                strokeDasharray="3 3"
                strokeWidth="1.3"
              />
              <text
                x={toX(cursors.cursorBUs) + 3}
                y={RULER_H + 10}
                fill="#FBBF24"
                fontSize="8.5"
                fontFamily="ui-monospace, monospace"
                fontWeight="700"
              >
                B
              </text>
            </g>
          )}
      </svg>
    </div>
  );
}
