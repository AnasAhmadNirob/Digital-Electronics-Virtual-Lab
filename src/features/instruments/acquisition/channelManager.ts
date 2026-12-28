import type { Net } from "../../../types";
import type { BusDisplayFormat, BusGroup, ChannelConfig } from "../types";

export const INSTRUMENT_CHANNEL_COLORS = [
  "#22C55E",
  "#3B82F6",
  "#F59E0B",
  "#A78BFA",
  "#38BDF8",
  "#FB7185",
  "#34D399",
  "#FBBF24",
] as const;

export function pickChannelColor(index: number): string {
  return INSTRUMENT_CHANNEL_COLORS[index % INSTRUMENT_CHANNEL_COLORS.length];
}

/**
 * Synchronize monitored channel descriptors with the current circuit nets
 * without disturbing user labels, visibility flags, colors, or bus membership.
 */
export function syncChannelsWithNets(
  existing: readonly ChannelConfig[],
  nets: readonly Net[],
): ChannelConfig[] {
  const existingById = new Map(existing.map((ch) => [ch.netId, ch]));
  const result: ChannelConfig[] = [];
  let nextColorIdx = existing.length;

  for (const net of nets) {
    const prev = existingById.get(net.id);
    if (prev) {
      result.push(prev);
    } else {
      result.push({
        netId: net.id,
        label: net.name,
        visible: true,
        color: pickChannelColor(nextColorIdx),
      });
      nextColorIdx += 1;
    }
  }
  return result;
}

export function setChannelVisibility(
  channels: readonly ChannelConfig[],
  netId: string,
  visible: boolean,
): ChannelConfig[] {
  return channels.map((ch) => (ch.netId === netId ? { ...ch, visible } : ch));
}

export function toggleChannelVisibility(
  channels: readonly ChannelConfig[],
  netId: string,
): ChannelConfig[] {
  return channels.map((ch) => (ch.netId === netId ? { ...ch, visible: !ch.visible } : ch));
}

export function renameChannel(
  channels: readonly ChannelConfig[],
  netId: string,
  rawLabel: string,
): ChannelConfig[] {
  const trimmed = rawLabel.trim();
  if (!trimmed) return [...channels];
  return channels.map((ch) => (ch.netId === netId ? { ...ch, label: trimmed } : ch));
}

export function recolorChannel(
  channels: readonly ChannelConfig[],
  netId: string,
  color: string,
): ChannelConfig[] {
  return channels.map((ch) => (ch.netId === netId ? { ...ch, color } : ch));
}

export function upsertBusGroup(
  busGroups: readonly BusGroup[],
  group: { id: string; name: string; memberNetIds: string[]; format: BusDisplayFormat },
): BusGroup[] {
  const uniqueMembers = [...new Set(group.memberNetIds)];
  if (uniqueMembers.length < 2) return [...busGroups];
  const next: BusGroup = {
    id: group.id,
    name: group.name.trim() || "BUS",
    memberNetIds: uniqueMembers,
    format: group.format,
  };
  const idx = busGroups.findIndex((b) => b.id === next.id);
  if (idx === -1) return [...busGroups, next];
  return busGroups.map((b, i) => (i === idx ? next : b));
}

export function removeBusGroup(
  busGroups: readonly BusGroup[],
  groupId: string,
): BusGroup[] {
  return busGroups.filter((b) => b.id !== groupId);
}
