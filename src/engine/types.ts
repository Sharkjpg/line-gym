export const DOC_W = 1600;
export const DOC_H = 1000;

export type LayerId = 'construction' | 'ink';
export type ToolId = 'liner' | 'pencil' | 'bluepen' | 'softEraser' | 'hardEraser';

export interface StrokePoint {
  x: number;
  y: number;
  /** Normalised pressure 0–1 (1 for mouse). */
  p: number;
  /** Tilt magnitude in degrees (0 when unsupported). */
  tilt: number;
  /** Milliseconds since the stroke started (used by the timelapse; absent in older data). */
  t?: number;
}

export interface Stroke {
  id: number;
  tool: ToolId;
  layer: LayerId;
  color: string;
  size: number;
  opacity: number;
  pressureWidth: boolean;
  pressureOpacity: boolean;
  seed: number;
  points: StrokePoint[];
  /** Wall-clock time the stroke started (ms since epoch). */
  at?: number;
}

/** One entry of a drawing's history as it is replayed by the timelapse. */
export type LogEntry = { kind: 'stroke'; stroke: Stroke } | { kind: 'clear'; layer: LayerId; at: number };

/** Perspective ruler: vanishing points in document space plus the straight directions that also snap. */
export interface PerspectiveGuide {
  vps: { x: number; y: number }[];
  horizontal: boolean;
  vertical: boolean;
}

export interface ToolSettings {
  size: number;
  opacity: number;
  color: string;
}

export const PALETTE = [
  { name: 'Off-white', value: '#e4e4e7' },
  { name: 'Warm gray', value: '#a8a29e' },
  { name: 'Construction cyan', value: '#22d3ee' },
  { name: 'Amber', value: '#f59e0b' },
  { name: 'Crimson', value: '#dc2626' },
] as const;

export const TOOL_INFO: Record<ToolId, { label: string; short: string; eraser: boolean; defaultLayer?: LayerId; defaults: ToolSettings }> = {
  liner: { label: 'Fine Liner', short: 'Liner', eraser: false, defaultLayer: 'ink', defaults: { size: 4, opacity: 1, color: '#e4e4e7' } },
  pencil: { label: 'Sketch Pencil', short: 'Pencil', eraser: false, defaultLayer: 'construction', defaults: { size: 7, opacity: 0.9, color: '#e4e4e7' } },
  bluepen: { label: 'Construction Blue Pen', short: 'Blue pen', eraser: false, defaultLayer: 'construction', defaults: { size: 3, opacity: 0.85, color: '#22d3ee' } },
  softEraser: { label: 'Soft Eraser', short: 'Soft eraser', eraser: true, defaults: { size: 40, opacity: 0.6, color: '#000000' } },
  hardEraser: { label: 'Hard Eraser', short: 'Hard eraser', eraser: true, defaults: { size: 18, opacity: 1, color: '#000000' } },
};

export const MIN_SIZE = 1;
export const MAX_SIZE = 120;
