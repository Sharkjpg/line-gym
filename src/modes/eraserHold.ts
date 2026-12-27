// Decides what the E key does: a tap switches eraser as before, a hold erases only while E is down.
import { TOOL_INFO, ToolId } from '../engine/types';
/** The tool to equip, or null for no change; `pick` marks a lasting choice, not a borrowed one. */
export type Equip = { tool: ToolId; pick: boolean } | null;
// Builds one tracker for the E key, keeping hold and stroke state between input events.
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
    press(tool: ToolId, picked: ToolId | null, now: number): Equip { // E down: a brush switches at once.
      drawing = false; // Forget a cancelled stroke; a real one reports again when it moves.
      // A hold still pending means E was released mid-stroke and pressed again.
      if (hold) {
        hold.up = false; // Pressed again before a postponed restore: keep the original tool.
        return null;
      }
      hold = { at: now, from: tool, picked, used: false, up: false };
      return TOOL_INFO[tool].eraser ? null : { tool: picked ?? 'softEraser', pick: false };
    },
    // Records that a stroke is in progress.
    stroke() { // Pen down or moving: drawing with E held makes the switch temporary.
      drawing = true;
      // A stroke during the hold rules out a tap, however short the press.
      if (hold) hold.used = true;
    },
    strokeEnd(): Equip { // Pen up: run the restore that a mid-stroke release postponed.
      drawing = false;
      return hold?.up ? restore() : null;
    },
    release(now: number): Equip {
      // Without a pending press (cancelled or overridden) there is nothing to undo.
      if (!hold) return null;
      // Tell a temporary hold from a tap by use or duration.
      if (hold.used || now - hold.at >= 250) { // A stroke or 250 ms makes it temporary.
        // Restore right away unless a stroke is still being drawn.
        if (!drawing) return restore();
        hold.up = true; // Keep the eraser until this stroke is done.
        return null;
      }
      // Tap: flip between erasers, or keep the last one (Hard if none was picked).
      const { from, picked } = hold;
      hold = null;
      const flipped = from === 'hardEraser' ? 'softEraser' : 'hardEraser';
      return { tool: TOOL_INFO[from].eraser ? flipped : picked ?? 'hardEraser', pick: true };
    },
    cancel: restore, // Blur: the keyup may never arrive.
    override: () => void (hold = null), // A newer tool choice must survive the release.
  };
}
