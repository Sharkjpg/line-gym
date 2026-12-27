import type { PressureFeel } from '../engine/DrawingEngine';
import { defaultVanishingPoints } from '../engine/perspective';
import { TOOL_INFO, ToolId, ToolSettings } from '../engine/types';

export interface PerspectiveSettings {
  on: boolean;
  count: 1 | 2 | 3;
  /** Vanishing points in document space (only the first `count` are used). */
  vps: { x: number; y: number }[];
  /** Snap every stroke, instead of only while Shift is held. */
  always: boolean;
  showGrid: boolean;
}

export const defaultPerspective = (): PerspectiveSettings => ({ on: false, count: 2, vps: defaultVanishingPoints(3), always: false, showGrid: true });

export interface Settings {
  tools: Record<ToolId, ToolSettings>;
  pressureWidth: boolean;
  pressureOpacity: boolean;
  smoothing: number;
  /** Soft / Normal / Firm pen response. */
  pressureFeel: PressureFeel;
  autoAdvance: boolean;
  sidebarOpen: boolean;
  perspective: PerspectiveSettings;
}

const KEY = 'linegym.settings.v1';

export function defaultSettings(): Settings {
  const tools = {} as Record<ToolId, ToolSettings>;
  for (const id of Object.keys(TOOL_INFO) as ToolId[]) tools[id] = { ...TOOL_INFO[id].defaults };
  return { tools, pressureWidth: true, pressureOpacity: false, smoothing: 0.35, pressureFeel: 'normal', autoAdvance: true, sidebarOpen: true, perspective: defaultPerspective() };
}

export function loadSettings(): Settings {
  const d = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const s = JSON.parse(raw);
    const persp = { ...d.perspective, ...(s.perspective ?? {}) };
    if (!Array.isArray(persp.vps) || persp.vps.length < 3) persp.vps = d.perspective.vps;
    // A missing or unrecognised saved feel falls back to normal.
    const pressureFeel: PressureFeel = s.pressureFeel === 'soft' || s.pressureFeel === 'firm' ? s.pressureFeel : 'normal';
    return { ...d, ...s, pressureFeel, tools: { ...d.tools, ...(s.tools ?? {}) }, perspective: persp };
  } catch {
    return d;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
