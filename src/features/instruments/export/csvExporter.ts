import type { AcquisitionBufferState, ChannelConfig } from "../types";

export const CSV_HEADER = "time_us,net_id,signal_name,previous_state,new_state";

function escapeCsvField(raw: string): string {
  if (raw.includes(",") || raw.includes('"') || raw.includes("\n") || raw.includes("\r")) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

/**
 * Serialize acquired transitions to RFC-4180 CSV with exact integer virtual time in microseconds (`time_us`).
 * Never emits fabricated samples or inferred analog voltages.
 */
export function formatAcquiredCsv(
  buffer: AcquisitionBufferState,
  channels: readonly ChannelConfig[],
): string {
  const labelByNet = new Map(channels.map((ch) => [ch.netId, ch.label]));
  const lines = [CSV_HEADER];

  for (const item of buffer.items) {
    const signalName = labelByNet.get(item.netId) ?? item.netName ?? item.netId;
    lines.push(
      [
        String(Math.round(item.timeUs)),
        escapeCsvField(item.netId),
        escapeCsvField(signalName),
        escapeCsvField(String(item.previousValue)),
        escapeCsvField(String(item.nextValue)),
      ].join(","),
    );
  }

  return lines.join("\n");
}

/** Trigger browser download of acquired CSV data. */
export function downloadAcquiredCsv(
  buffer: AcquisitionBufferState,
  channels: readonly ChannelConfig[],
  filename = "devl-waveform-capture.csv",
): void {
  const csv = formatAcquiredCsv(buffer, channels);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
