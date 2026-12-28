import type { CircuitProject } from "../types";
import { parseAndValidateProjectJson, serializeProject } from "./projectJson";

const UI_PREFS_KEY = "devl:ui-preferences:v1";
const DRAFT_PROJECT_KEY = "devl:draft-project:v1";

export type UiTheme = "dark" | "light";

export interface StoredUiPreferences {
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  bottomPanelOpen: boolean;
  bottomPanelHeight: number;
  theme: UiTheme;
}

const DEFAULT_UI_PREFS: StoredUiPreferences = {
  leftSidebarOpen: true,
  rightSidebarOpen: true,
  bottomPanelOpen: true,
  bottomPanelHeight: 196,
  theme: "dark",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Load lightweight UI layout preferences from LocalStorage. */
export function loadUiPreferences(): StoredUiPreferences {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return DEFAULT_UI_PREFS;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return DEFAULT_UI_PREFS;

    return {
      leftSidebarOpen:
        typeof parsed.leftSidebarOpen === "boolean"
          ? parsed.leftSidebarOpen
          : DEFAULT_UI_PREFS.leftSidebarOpen,
      rightSidebarOpen:
        typeof parsed.rightSidebarOpen === "boolean"
          ? parsed.rightSidebarOpen
          : DEFAULT_UI_PREFS.rightSidebarOpen,
      bottomPanelOpen:
        typeof parsed.bottomPanelOpen === "boolean"
          ? parsed.bottomPanelOpen
          : DEFAULT_UI_PREFS.bottomPanelOpen,
      bottomPanelHeight:
        typeof parsed.bottomPanelHeight === "number" &&
        parsed.bottomPanelHeight >= 140 &&
        parsed.bottomPanelHeight <= 420
          ? parsed.bottomPanelHeight
          : DEFAULT_UI_PREFS.bottomPanelHeight,
      theme: parsed.theme === "light" ? "light" : "dark",
    };
  } catch {
    return DEFAULT_UI_PREFS;
  }
}

/** Persist lightweight UI layout preferences to LocalStorage. */
export function saveUiPreferences(prefs: StoredUiPreferences): void {
  try {
    window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or privacy-mode failures silently.
  }
}

export interface SaveDraftResult {
  ok: boolean;
  savedAt?: string;
  error?: string;
}

/** Save current project draft to LocalStorage (temporary until IndexedDB in Milestone 8). */
export function saveProjectDraft(project: CircuitProject): SaveDraftResult {
  try {
    const payload = {
      savedAt: new Date().toISOString(),
      project: serializeProject(project),
    };
    window.localStorage.setItem(DRAFT_PROJECT_KEY, JSON.stringify(payload));
    return { ok: true, savedAt: payload.savedAt };
  } catch {
    return { ok: false, error: "Could not save draft to local storage." };
  }
}

/** Load previously saved local project draft if valid. */
export function loadProjectDraft(): { project: CircuitProject; savedAt: string } | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_PROJECT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !("project" in parsed) || typeof parsed.savedAt !== "string") {
      return null;
    }
    const validation = parseAndValidateProjectJson(JSON.stringify(parsed.project));
    if (!validation.ok) return null;
    return { project: validation.project, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}
