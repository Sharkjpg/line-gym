// Decides what the E key does: a tap switches eraser as before, a hold erases only while E is down.
import { TOOL_INFO, ToolId } from '../engine/types';

/** The tool to equip, or null for no change; `pick` marks a lasting choice, not a borrowed one. */
export type Equip = { tool: ToolId; pick: boolean } | null;

export function createEraserHold() {
  let hold: { at: number; from: ToolId; picked: ToolId | null; used: boolean; up: boolean } | null = null;
  let drawing = false;
  // Ends the hold and returns to the starting tool; an eraser start never switched away.
  const restore = (): Equip => {
    const from = hold?.from;
    hold = null;
    return from && !TOOL_INFO[from].eraser ? { tool: from, pick: false } : null;
  };
  return {
    // E down: a brush switches at once so the first stroke already erases.
    press(tool: ToolId, picked: ToolId | null, now: number): Equip {
      // Forget a cancelled stroke; a real one reports again on its next move.
      drawing = false;
      // Pressing again before a postponed restore resumes the hold with the original tool.
      if (hold) return void (hold.up = false) ?? null;
      hold = { at: now, from: tool, picked, used: false, up: false };
      return TOOL_INFO[tool].eraser ? null : { tool: picked ?? 'softEraser', pick: false };
    },
    // Pen down or moving: drawing with E held makes the switch temporary.
    stroke() {
      drawing = true;
      if (hold) hold.used = true;
    },
    // Pen up: run the restore that a mid-stroke release postponed.
    strokeEnd(): Equip {
      drawing = false;
      return hold?.up ? restore() : null;
    },
    release(now: number): Equip {
      if (!hold) return null;
      // A stroke or 250 ms makes it temporary.
      if (hold.used || now - hold.at >= 250) {
        if (!drawing) return restore();
        // Keep the eraser until this stroke is done.
        hold.up = true;
        return null;
      }
      // Tap: flip between erasers, or keep the last one (Hard if none was picked).
      const { from, picked } = hold;
      hold = null;
      const flipped = from === 'hardEraser' ? 'softEraser' : 'hardEraser';
      return { tool: TOOL_INFO[from].eraser ? flipped : picked ?? 'hardEraser', pick: true };
    },
    // Blur: the keyup may never arrive.
    cancel: restore,
    // A newer tool choice must survive the release.
    override() {
      hold = null;
    },
  };
}
