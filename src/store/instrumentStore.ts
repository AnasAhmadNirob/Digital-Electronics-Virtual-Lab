import { create } from "zustand";
import {
  armScope,
  clearAcquisitionSession,
  clearScopeCapture,
  computeFitTimeRange,
  createAcquisitionSession,
  createInitialScopeState,
  DEFAULT_TIME_SPAN_US,
  ingestSimulationSnapshot,
  recolorChannel,
  removeBusGroup,
  renameChannel,
  resizeAcquisitionBuffer,
  setChannelVisibility,
  stopScope,
  toggleChannelVisibility,
  updateScopeFromBuffer,
  upsertBusGroup,
  type AcquisitionIngestInput,
  type AcquisitionSession,
  type BusDisplayFormat,
  type InstrumentKind,
  type ScopeConfig,
  type ScopeState,
  type TimeCursorState,
  type TimeRange,
} from "../features/instruments";
import { createId } from "../utils/id";

interface InstrumentStoreState {
  activeInstrument: InstrumentKind;
  session: AcquisitionSession;
  scope: ScopeState;
  cursors: TimeCursorState;
  viewRange: TimeRange;
  autoFollow: boolean;

  setActiveInstrument: (kind: InstrumentKind) => void;
  startAcquisition: () => void;
  stopAcquisition: () => void;
  clearAcquisition: () => void;
  setBufferCapacity: (capacity: number) => void;
  ingestSnapshot: (input: AcquisitionIngestInput) => void;
  resetForNewProject: () => void;

  toggleChannel: (netId: string) => void;
  setChannelVisible: (netId: string, visible: boolean) => void;
  setChannelLabel: (netId: string, label: string) => void;
  setChannelColor: (netId: string, color: string) => void;

  createBusGroup: (name: string, memberNetIds: string[], format: BusDisplayFormat) => void;
  updateBusGroupFormat: (groupId: string, format: BusDisplayFormat) => void;
  deleteBusGroup: (groupId: string) => void;

  setScopeConfig: (patch: Partial<ScopeConfig>) => void;
  armScopeMode: (mode: "run" | "single") => void;
  stopScopeCapture: () => void;
  clearScope: () => void;

  setCursorA: (timeUs: number | null) => void;
  setCursorB: (timeUs: number | null) => void;
  clearCursors: () => void;
  setViewRange: (range: TimeRange) => void;
  fitViewRange: () => void;
  setAutoFollow: (follow: boolean) => void;
}

export const useInstrumentStore = create<InstrumentStoreState>((set, get) => ({
  activeInstrument: "waveform",
  session: createAcquisitionSession(),
  scope: createInitialScopeState(),
  cursors: { cursorAUs: null, cursorBUs: null },
  viewRange: { startUs: 0, endUs: DEFAULT_TIME_SPAN_US },
  autoFollow: true,

  setActiveInstrument: (activeInstrument) => set({ activeInstrument }),

  startAcquisition: () =>
    set((state) => ({
      session: { ...state.session, active: true },
    })),

  stopAcquisition: () =>
    set((state) => ({
      session: { ...state.session, active: false },
    })),

  clearAcquisition: () =>
    set((state) => {
      const nextSession = clearAcquisitionSession(state.session);
      const nextScope = clearScopeCapture(state.scope, nextSession.buffer);
      return {
        session: nextSession,
        scope: nextScope,
        cursors: { cursorAUs: null, cursorBUs: null },
        viewRange: { startUs: 0, endUs: DEFAULT_TIME_SPAN_US },
      };
    }),

  setBufferCapacity: (capacity) =>
    set((state) => ({
      session: {
        ...state.session,
        buffer: resizeAcquisitionBuffer(state.session.buffer, capacity),
      },
    })),

  ingestSnapshot: (input) => {
    const state = get();
    const nextSession = ingestSimulationSnapshot(state.session, input);
    const defaultTriggerNet =
      state.scope.config.triggerChannelNetId &&
      nextSession.channels.some((c) => c.netId === state.scope.config.triggerChannelNetId)
        ? state.scope.config.triggerChannelNetId
        : (nextSession.channels[0]?.netId ?? null);

    const scopeWithDefaults: ScopeState = {
      ...state.scope,
      config: {
        ...state.scope.config,
        triggerChannelNetId: defaultTriggerNet,
        visibleNetIds:
          state.scope.config.visibleNetIds.length > 0
            ? state.scope.config.visibleNetIds.filter((id) =>
                nextSession.channels.some((c) => c.netId === id),
              )
            : nextSession.channels.map((c) => c.netId),
      },
    };
    const nextScope = updateScopeFromBuffer(scopeWithDefaults, nextSession.buffer);

    let nextViewRange = state.viewRange;
    if (state.autoFollow && nextSession.buffer.latestTimeUs !== null) {
      const currentSpan = Math.max(10, state.viewRange.endUs - state.viewRange.startUs);
      if (nextSession.buffer.latestTimeUs > state.viewRange.endUs) {
        const endUs = nextSession.buffer.latestTimeUs;
        nextViewRange = { startUs: Math.max(0, endUs - currentSpan), endUs };
      } else if (nextSession.buffer.latestTimeUs < state.viewRange.startUs) {
        nextViewRange = computeFitTimeRange(nextSession.buffer, currentSpan);
      }
    }

    set({
      session: nextSession,
      scope: nextScope,
      viewRange: nextViewRange,
    });
  },

  resetForNewProject: () =>
    set({
      session: createAcquisitionSession(),
      scope: createInitialScopeState(),
      cursors: { cursorAUs: null, cursorBUs: null },
      viewRange: { startUs: 0, endUs: DEFAULT_TIME_SPAN_US },
      autoFollow: true,
    }),

  toggleChannel: (netId) =>
    set((state) => ({
      session: {
        ...state.session,
        channels: toggleChannelVisibility(state.session.channels, netId),
      },
    })),

  setChannelVisible: (netId, visible) =>
    set((state) => ({
      session: {
        ...state.session,
        channels: setChannelVisibility(state.session.channels, netId, visible),
      },
    })),

  setChannelLabel: (netId, label) =>
    set((state) => ({
      session: {
        ...state.session,
        channels: renameChannel(state.session.channels, netId, label),
      },
    })),

  setChannelColor: (netId, color) =>
    set((state) => ({
      session: {
        ...state.session,
        channels: recolorChannel(state.session.channels, netId, color),
      },
    })),

  createBusGroup: (name, memberNetIds, format) =>
    set((state) => ({
      session: {
        ...state.session,
        busGroups: upsertBusGroup(state.session.busGroups, {
          id: createId("bus"),
          name,
          memberNetIds,
          format,
        }),
      },
    })),

  updateBusGroupFormat: (groupId, format) =>
    set((state) => ({
      session: {
        ...state.session,
        busGroups: state.session.busGroups.map((b) =>
          b.id === groupId ? { ...b, format } : b,
        ),
      },
    })),

  deleteBusGroup: (groupId) =>
    set((state) => ({
      session: {
        ...state.session,
        busGroups: removeBusGroup(state.session.busGroups, groupId),
      },
    })),

  setScopeConfig: (patch) =>
    set((state) => {
      const merged: ScopeState = {
        ...state.scope,
        config: {
          ...state.scope.config,
          ...patch,
        },
      };
      const next = updateScopeFromBuffer(merged, state.session.buffer);
      return { scope: next };
    }),

  armScopeMode: (mode) =>
    set((state) => ({
      scope: armScope(state.scope, mode, state.session.buffer),
    })),

  stopScopeCapture: () =>
    set((state) => ({
      scope: stopScope(state.scope),
    })),

  clearScope: () =>
    set((state) => ({
      scope: clearScopeCapture(state.scope, state.session.buffer),
    })),

  setCursorA: (cursorAUs) =>
    set((state) => ({
      cursors: {
        ...state.cursors,
        cursorAUs: cursorAUs === null ? null : Math.round(cursorAUs),
      },
    })),

  setCursorB: (cursorBUs) =>
    set((state) => ({
      cursors: {
        ...state.cursors,
        cursorBUs: cursorBUs === null ? null : Math.round(cursorBUs),
      },
    })),

  clearCursors: () => set({ cursors: { cursorAUs: null, cursorBUs: null } }),

  setViewRange: (range) =>
    set({
      viewRange: {
        startUs: Math.round(range.startUs),
        endUs: Math.max(Math.round(range.startUs) + 10, Math.round(range.endUs)),
      },
      autoFollow: false,
    }),

  fitViewRange: () =>
    set((state) => ({
      viewRange: computeFitTimeRange(state.session.buffer),
      autoFollow: true,
    })),

  setAutoFollow: (autoFollow) => set({ autoFollow }),
}));
