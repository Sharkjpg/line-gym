import { TOOL_INFO, ToolId, ToolSettings } from '../engine/types';

export interface Settings {
  tools: Record<ToolId, ToolSettings>;
  pressureWidth: boolean;
  pressureOpacity: boolean;
  smoothing: number;
  autoAdvance: boolean;
  sidebarOpen: boolean;
}

const KEY = 'linegym.settings.v1';

export function defaultSettings(): Settings {
  const tools = {} as Record<ToolId, ToolSettings>;
  for (const id of Object.keys(TOOL_INFO) as ToolId[]) tools[id] = { ...TOOL_INFO[id].defaults };
  return { tools, pressureWidth: true, pressureOpacity: false, smoothing: 0.35, autoAdvance: true, sidebarOpen: true };
}

export function loadSettings(): Settings {
  const d = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const s = JSON.parse(raw);
    return { ...d, ...s, tools: { ...d.tools, ...(s.tools ?? {}) } };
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
