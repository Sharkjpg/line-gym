import type { PressureFeel } from '../engine/DrawingEngine';
import { LayerId, MAX_SIZE, MIN_SIZE, PALETTE, ToolId, TOOL_INFO } from '../engine/types';
import { Icon } from './Icon';
import { STUDY_SECONDS } from '../modes/memoryStudy';

interface Props {
  tool: ToolId;
  onTool: (t: ToolId) => void;
  size: number;
  opacity: number;
  color: string;
  onSize: (n: number) => void;
  onOpacity: (n: number) => void;
  onColor: (c: string) => void;
  layer: LayerId;
  onLayer: (l: LayerId) => void;
  pressureWidth: boolean;
  pressureOpacity: boolean;
  onPressureWidth: (b: boolean) => void;
  onPressureOpacity: (b: boolean) => void;
  /** Selected pen response and its setter. */
  pressureFeel: PressureFeel;
  onPressureFeel: (f: PressureFeel) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  /** Download the drawing as a PNG, without the paper colour when `transparent` is true. */
  onExport: (transparent: boolean) => void;
  /** Copy the flattened drawing to the clipboard as a PNG, without the paper colour when `transparent` is true. */
  onCopy: (transparent: boolean) => void;
  onSave: () => void;
  hasRef: boolean;
  refVisible: boolean;
  onToggleRef: () => void;
  /** Memory study button text and press handler; a null label hides the button. */
  memoryLabel: string | null;
  onMemory: () => void;
  // Look length in seconds for the next memory study, and whether a countdown is locking it.
  studySeconds: number;
  onStudySeconds: (seconds: number) => void;
  studyLocked: boolean;
  grid: boolean;
  onGrid: () => void;
  split: boolean;
  onSplit: () => void;
  moveRef: boolean;
  onMoveRef: () => void;
  guidesHidden: boolean;
  onToggleGuides: () => void;
  hasGuides: boolean;
  compact: boolean;
  ruler: boolean;
  onRuler: () => void;
  canTimelapse: boolean;
  onTimelapse: () => void;
}

const TOOLS: ToolId[] = ['liner', 'pencil', 'bluepen', 'softEraser', 'hardEraser'];

// Keep pressed states in sync with tool, layer and pressure highlights.
export function Toolbar(p: Props) {
  // Share the rounded percentage between the slider and its readout.
  const opacityText = `${Math.round(p.opacity * 100)}%`;
  const isEraser = TOOL_INFO[p.tool].eraser;
  // Keep the first swatch reachable for custom colors without marking it checked.
  const selected = PALETTE.findIndex((c) => c.value === p.color);

  // Let Tab enter the palette from either neighbor before the sidebar shortcut runs.
  function enterPalette(e: React.KeyboardEvent) {
    // Opacity precedes the palette and the pressure button follows it.
    if (!isEraser && e.key === 'Tab' && e.shiftKey === (e.currentTarget.tagName === 'BUTTON')) e.stopPropagation();
  }

  // Keep the controls in their visual tab order.
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-1.5 border-b border-edge bg-panel text-sm">
      <div className="flex items-center rounded-lg bg-chrome p-0.5">
        {/* Full names remain available when compact mode hides the text. */}
        {TOOLS.map((t) => (
          // The title names each shortcut: B on the liner, tap or hold E on both erasers.
          <button key={t}
            aria-label={TOOL_INFO[t].label}
            aria-pressed={p.tool === t}
            className={'btn !px-2 ' + (p.tool === t ? 'btn-on' : '')} title={`${TOOL_INFO[t].label}${t === 'liner' ? ' (B)' : TOOL_INFO[t].eraser ? ' (tap E; hold E to erase temporarily)' : ''}`} onClick={() => p.onTool(t)}>
            <Icon name={t} />
            {!p.compact && <span className="hidden 2xl:inline">{TOOL_INFO[t].short}</span>}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-1.5" title="Brush size ([ and ])">
        <span className="label">Size</span>
        {
          // Keep the name stable; the changing size is announced as the value.
          <input type="range" min={MIN_SIZE} max={MAX_SIZE} step={0.5} value={p.size} onChange={(e) => p.onSize(+e.target.value)} className="w-20" aria-label="Brush size" aria-valuetext={String(p.size)} />
        }
        <span className="w-8 text-xs tabular-nums text-muted">{p.size}</span>{/* Shown unrounded so half steps stay visible; whole sizes print without a decimal. */}
      </label>
      <label className="flex items-center gap-1.5" title="Opacity">
        <span className="label">Opacity</span>
        <input type="range" min={0.05} max={1} step={0.05} onKeyDown={enterPalette} value={p.opacity}
          // Keep the name stable as the announced percentage changes.
          aria-label="Brush opacity" aria-valuetext={opacityText}
          // Send numeric opacity changes and let Tab reach the palette.
          onChange={(e) => p.onOpacity(+e.target.value)} className="w-16" />
        <span className="w-8 text-xs tabular-nums text-muted">{opacityText}</span>
      </label>

      {/* Erasers have no ink color. */}
      {!isEraser && (
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Ink color">
          {
            // Give each color a named radio and the group a single Tab stop.
            PALETTE.map((c, i) => (
            // Keep native button activation for clicks, Space and Enter.
            <button
              key={c.value}
              role="radio"
              aria-label={c.name}
              aria-checked={selected === i}
              tabIndex={i === Math.max(0, selected) ? 0 : -1}
              title={c.name}
              // Isolate radio navigation from the app's sidebar, pan and next-activity shortcuts.
              onKeyDown={(e) => {
                // Leave Tab and Space to the browser.
                if (e.key === 'Tab' || e.key === ' ') return e.stopPropagation();
                const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
                // Only arrows change color on keydown.
                if (!forward && e.key !== 'ArrowLeft' && e.key !== 'ArrowUp') return;
                e.preventDefault();
                e.stopPropagation();
                // Wrap in palette order and focus the corresponding sibling button.
                const next = (i + (forward ? 1 : -1) + PALETTE.length) % PALETTE.length;
                p.onColor(PALETTE[next].value);
                (e.currentTarget.parentElement!.children[next] as HTMLButtonElement).focus();
              }}
              // Pointer and native keyboard clicks use the same color setter.
              onClick={() => p.onColor(c.value)}
              className={'h-5 w-5 rounded-full ring-offset-2 ring-offset-panel transition ' + (p.color === c.value ? 'ring-2 ring-cyan' : 'ring-1 ring-edge')}
              style={{ background: c.value }}
            />
          ))}
        </div>
      )}

      {/* Announce each pressure setting independently of its abbreviated label. */}
      <div className="flex items-center gap-1">
        <button onKeyDown={enterPalette} className={'btn ' + (p.pressureWidth ? 'btn-on' : '')} title="Pressure controls width"
          aria-label="Pressure controls width" aria-pressed={p.pressureWidth}
          // Toggle pressure width on click and let Shift+Tab return to the palette.
          onClick={() => p.onPressureWidth(!p.pressureWidth)}>
          P<span className="text-[10px] opacity-70">size</span>
        </button>
        <button className={'btn ' + (p.pressureOpacity ? 'btn-on' : '')} title="Pressure controls opacity"
          aria-label="Pressure controls opacity" aria-pressed={p.pressureOpacity}
          // Toggle opacity without changing pressure width.
          onClick={() => p.onPressureOpacity(!p.pressureOpacity)}>
          P<span className="text-[10px] opacity-70">opac</span>
        </button>
        {
          /* How hard to press: one button per pressure feel, highlighted when it equals p.pressureFeel; clicking calls p.onPressureFeel. */
          /* All three are disabled when pressure drives neither width nor opacity, since the feel would have no effect. */
        }
        <div className="flex items-center rounded-lg bg-chrome p-0.5" role="group" aria-label="Pen pressure feel">
          {(['soft', 'normal', 'firm'] as PressureFeel[]).map((f) => (
            <button key={f} className={'btn !px-1.5 !text-xs capitalize ' + (p.pressureFeel === f ? 'btn-on' : '')} aria-pressed={p.pressureFeel === f} disabled={!p.pressureWidth && !p.pressureOpacity} onClick={() => p.onPressureFeel(f)}>
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center rounded-lg bg-chrome p-0.5" title="Active layer">
        {/* Expose the active layer with the same condition as its highlight. */}
        {(['construction', 'ink'] as LayerId[]).map((l) => (
          <button key={l} aria-pressed={p.layer === l} className={'btn !text-xs ' + (p.layer === l ? 'btn-on' : '')} onClick={() => p.onLayer(l)}>
            {l === 'construction' ? 'Construction' : 'Ink'}
          </button>
        ))}
      </div>

      <div className="flex items-center">
        {
          /* Name the icon-only history and clear buttons for assistive technology. */
        }
        <button aria-label="Undo" className="btn" title="Undo (Ctrl+Z)" disabled={!p.canUndo} onClick={p.onUndo}>
          <Icon name="undo" />
        </button>
        <button aria-label="Redo" className="btn" title="Redo (Ctrl+Shift+Z)" disabled={!p.canRedo} onClick={p.onRedo}>
          <Icon name="redo" />
        </button>
        <button aria-label="Clear active layer" className="btn" title="Clear active layer (C)" onClick={p.onClear}>
          <Icon name="trash" />
        </button>
      </div>

      <div className="ml-auto flex items-center">
        {p.hasGuides && (
          // Named for compact mode, which drops the text; pressed means the guide is showing.
          <button aria-label="Peek / hide guide" aria-pressed={!p.guidesHidden} className={'btn ' + (p.guidesHidden ? '' : 'btn-on')} title="Peek / hide guide (G)" onClick={p.onToggleGuides}>
            <Icon name={p.guidesHidden ? 'eyeOff' : 'eye'} />
            {!p.compact && <span className="hidden lg:inline">Guide</span>}
          </button>
        )}
        {
          /* Icon-only, so name it and report whether the reference is showing. */
        }
        <button aria-label="Show / hide reference" aria-pressed={p.refVisible} className="btn" title="Show / hide reference (H)" disabled={!p.hasRef} onClick={p.onToggleRef}>
          <Icon name={p.refVisible ? 'image' : 'eyeOff'} />
        </button>
        {/* Memory study button: shown only with a reference to study; a click calls p.onMemory. */}
        {p.memoryLabel && (
          <button className="btn tabular-nums" title="Draw from memory: look at the reference, draw while it is hidden, then reveal it to compare" onClick={p.onMemory}>
            {p.memoryLabel}
          </button>
        )}
        {
          /* Look length selector: shown with the study button and disabled during the countdown. */
          /* It depends on the same label check as that button, so both appear and disappear together. */
        }
        {p.memoryLabel && (
          <select
            className="btn bg-[#101014]"
            aria-label="Memory study look time"
            title="Memory study look time"
            value={p.studySeconds}
            disabled={p.studyLocked}
            // Note how the select is being driven: a press marks a pointer pick, and any key marks keyboard use.
            onPointerDown={(e) => (e.currentTarget.dataset.pointer = 'yes')}
            onKeyDown={(e) => delete e.currentTarget.dataset.pointer}
            onChange={(e) => {
              p.onStudySeconds(Number(e.target.value));
              // After a pointer pick, release focus: a focused select swallows shortcuts, even after a canvas click.
              // Keyboard users keep focus, so arrow keys can go on stepping through the lengths.
              if (e.currentTarget.dataset.pointer) e.currentTarget.blur();
            }}
          >
            {/* One option per offered length. */}
            {STUDY_SECONDS.map((s) => <option key={s} value={s}>{s} s</option>)}
          </select>
        )}
        {
          /* Move reference toggle: highlighted while p.moveRef is set, and clicking it calls p.onMoveRef. */
          /* Usable only with a reference loaded and split off: the side pane's reference is fixed, so there is nothing to move. */
          /* Its aria attributes give the icon a spoken name and report the toggle state. */
        }
        <button aria-label="Move / zoom reference" aria-pressed={p.moveRef} className={'btn ' + (p.moveRef ? 'btn-on' : '')} title="Move / zoom reference (hold Space)" disabled={!p.hasRef || p.split} onClick={p.onMoveRef}>
          <Icon name="move" />
        </button>
        {
          /* Announce the icon-only split toggle and whether the view is split. */
        }
        <button aria-label="Reference vs. canvas side by side" aria-pressed={p.split} className={'btn ' + (p.split ? 'btn-on' : '')} title="Reference vs. canvas side by side" disabled={!p.hasRef} onClick={p.onSplit}>
          <Icon name="split" />
        </button>
        {
          /* Announce the icon-only grid toggle and whether the grid is on. */
        }
        <button aria-label="Construction grid" aria-pressed={p.grid} className={'btn ' + (p.grid ? 'btn-on' : '')} title="Construction grid" onClick={p.onGrid}>
          <Icon name="grid" />
        </button>
        {
          /* Announce the icon-only ruler toggle and whether the ruler is on. */
        }
        <button aria-label="Perspective ruler" aria-pressed={p.ruler} className={'btn ' + (p.ruler ? 'btn-on' : '')} title="Perspective ruler (P). Hold Shift while drawing to snap" onClick={p.onRuler}>
          <Icon name="ruler" />
        </button>
        {
          /* Name the icon-only replay and save buttons for assistive technology. */
        }
        <button aria-label="Timelapse replay" className="btn" title="Timelapse replay (T)" disabled={!p.canTimelapse} onClick={p.onTimelapse}>
          <Icon name="film" />
        </button>
        <button aria-label="Save to sketchbook" className="btn" title="Save to sketchbook" onClick={p.onSave}>
          <Icon name="save" />
        </button>
        {
          /* One Export button serves both PNG variants, so its tooltip has to reveal the Shift+click option. */
          /* Export button: downloads the drawing as a PNG, passing on the Shift state of the activation. */
          /* Shift selects the transparent file. A click made with Shift+Enter carries shiftKey too. */
          /* The button is icon-only, so it carries its own accessible name. */
        }
        <button aria-label="Export PNG" className="btn" title="Export PNG (Shift+click for a transparent background)" onClick={(e) => p.onExport(e.shiftKey)}>
          <Icon name="download" />
        </button>
        {/*
          * Puts the drawing on the clipboard as a PNG, with the same result as the shortcut in the tooltip.
          * Shift+click passes true for a transparent background; Shift+Enter carries shiftKey too.
          * The image icon also marks the reference toggle, so this button always shows its label.
          */}
        <button className="btn" title="Copy image (Ctrl+Shift+C, or Cmd+Shift+C on macOS; Shift+click for a transparent background)" onClick={(e) => p.onCopy(e.shiftKey)}>
          <Icon name="image" />
          <span>Copy</span>
        </button>
      </div>
    </div>
  );
}
