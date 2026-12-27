// Decides what the E key does: a tap keeps the old eraser switch, a hold erases only while E is down.
import { TOOL_INFO, ToolId } from '../engine/types';

/** A press shorter than this with no stroke is a tap. */
export const TAP_MS = 250;

/** `pick` marks a lasting choice by the user; otherwise the switch is only for the hold. */
export type Equip = { tool: ToolId; pick: boolean } | null;

/** One tracker per app. Methods return the tool to equip, or null to leave it alone. */
export function createEraserHold() {
  let hold: { at: number; from: ToolId; picked: ToolId | null; used: boolean; up: boolean } | null = null;
  let drawing = false;
  // Ends the hold and goes back to the starting tool; an eraser start never switched away.
  const restore = (): Equip => {
    const from = hold?.from;
    hold = null;
    return from && !TOOL_INFO[from].eraser ? { tool: from, pick: false } : null;
  };
  return {
    /** E down. A brush switches at once so the first stroke already erases. */
    press(tool: ToolId, picked: ToolId | null, now: number): Equip {
      if (hold) {
        // Pressing again before a deferred restore resumes the hold and keeps the original tool.
        hold.up = false;
        return null;
      }
      hold = { at: now, from: tool, picked, used: false, up: false };
      return TOOL_INFO[tool].eraser ? null : { tool: picked ?? 'softEraser', pick: false };
    },
    /** Pen down or moving. A stroke made with E held makes the switch temporary. */
    stroke() {
      drawing = true;
      if (hold) hold.used = true;
    },
    /** Pen lifted: run the restore that a mid-stroke release postponed. */
    strokeEnd(): Equip {
      drawing = false;
      return hold?.up ? restore() : null;
    },
    /** E up. */
    release(now: number): Equip {
      if (!hold) return null;
      if (hold.used || now - hold.at >= TAP_MS) {
        // Mid-stroke, wait for pen up so the eraser stays until the stroke is done.
        if (!drawing) return restore();
        hold.up = true;
        return null;
      }
      // A tap: flip between the erasers, or keep the last one (Hard if none was picked).
      const { from, picked } = hold;
      hold = null;
      if (TOOL_INFO[from].eraser) return { tool: from === 'hardEraser' ? 'softEraser' : 'hardEraser', pick: true };
      return { tool: picked ?? 'hardEraser', pick: true };
    },
    /** Blur or an abandoned page: the keyup or pen up may never arrive. */
    cancel(): Equip {
      drawing = false;
      return restore();
    },
    /** Someone else chose a tool, so that newer choice must survive the release. */
    override() {
      hold = null;
    },
  };
}
