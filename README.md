# Line Gym

A dark-mode desktop app for practising drawing with a screenless USB drawing tablet. It has guided lessons that score your accuracy, a tracing studio with 68 bundled references, and timed warm-up drills. Everything runs offline.

Built with Electron, Vite, React, TypeScript and Tailwind CSS.

## Download

Installers come from the **Releases** page of this repository:

- **Windows:** `Line Gym-<version>-setup-x64.exe` is the installer. `Line Gym-<version>-portable-x64.exe` runs without installing.
- **Linux:** `Line Gym-<version>-linux-x86_64.AppImage` (mark it executable and run it), or the `.deb` package.

The installers are not code-signed, so Windows SmartScreen may warn on first launch. Choose **More info → Run anyway**.

## What's inside

### Tablet-first canvas
- Pointer Events with pen pressure and tilt, plus coalesced events so fast strokes keep every sample. The canvas is DPR-scaled with `touch-action: none`.
- Quadratic Bézier smoothing with an adjustable amount. A pressure toggle can drive stroke width and opacity.
- A mouse works too. Without pressure, strokes fall back to a steady width.
- **Tools:** Fine Liner, Sketch Pencil (textured and buildable), Construction Blue Pen, Soft Eraser and Hard Eraser. Hold **E** to erase for a moment; releasing it brings back your tool. Size and opacity sliders, and a palette of off-white, warm gray, construction cyan, amber and crimson.
- **Layers:** Reference / Guide (locked, with opacity, scale and flip), Construction and Final Ink.
- At least 100 undo steps, clear layer, export to PNG, and saved sketches.
- **Copy image:** press Ctrl+Shift+C (Cmd+Shift+C on macOS) or the Copy button to put the drawing on the clipboard as a PNG, identical to the exported one, ready to paste into a chat, document or image editor. Shift+click Copy to leave out the paper colour, as in a transparent export; the shortcut always keeps it.
- **Zoom** up to 1600% for detail work: scroll to zoom at the cursor, + and − keys, or the zoom control in the corner. Pan with Shift+scroll, the middle or right mouse button, the pen's barrel button, or by holding Space while zoomed in. In a guided lesson, Z frames the current step's guide; otherwise (except during a timed drill) it frames your drawing. Z again returns to the previous view.
- A circle at the pen position shows the tool's size: the erasers' circle marks what will be erased; the Fine Liner, Sketch Pencil and Blue Pen show a ring in the ink colour at full-pressure width (at least 6 px), hidden while you draw.
- **Rotate the canvas** in 15° steps with R and Shift+R, or the arrows in the corner control. Click the angle to put it back to 0°. Strokes still land where the pen is.
- **Flip the canvas** with F or the mirror button in the corner control to check proportions with fresh eyes. It mirrors the view only (the split reference pane flips with it), and strokes still land under the pen at any rotation or zoom.
- **Perspective ruler:** 1, 2 or 3 vanishing points that you drag into place, with optional guide lines and horizon. Hold Shift (or turn on Always snap) and a stroke locks to the line toward the vanishing point it heads for, or to an upright line (and a level line in 1-point).
- **Sight measuring:** hold **M** and drag to draw a measuring line with its tilt from horizontal (0–90°). The first drag is the unit; each later one shows its length relative to it, such as 37° · 1.50×. Release M to clear; it is off during timed drills, and nothing measured is saved or exported.
- **Timelapse:** every page records how it was drawn. Press T or the film button to replay it at 10 s, 20 s, 40 s or real pace, scrub through it, and save it as a .webm video. Saved sketches keep their timelapse.

### Mode A: guided lessons
There are 23 lessons in seven groups:
- **Fundamentals:** ghosted lines, perspective ellipses, two-point box, ribbons and cylinders.
- **Heads & Portraits:** Loomis three-quarter, front proportions, realistic eye, anime head.
- **Anatomy & Gesture:** hand block-in, line of action, ribcage and pelvis.
- **Objects & Animals:** coffee mug, sitting cat, stylised skull.
- **Shading:** hatching value scale, light and shadow on a sphere, form and cast shadows on a box and cylinder.
- **Tanks, Planes & Ships:** tank side view, fighter jet top view, propeller fighter side view, battleship side view.
- **Full Scenes:** two battle scenes (a tank assault and a naval engagement) of 13 to 14 steps that go from a pencil sketch, through block-in, to ink and shading. Each phase picks its tool for you: sketch and block-in steps use the pencil on the Construction layer, and ink and shading steps switch to the liner on Final Ink, so you ink over your own sketch.

**Weak-spot review:** a daily set of up to 5 steps where your latest score was under 85%, taken from across the lessons you have done (at most 2 from one lesson in a full set). The set stays the same all day. Scores you get in the review count toward those steps and your streak.

The active step shows as a dashed cyan guide and finished steps are dimmed. Each step has a one-sentence tip.
Hold **V** to check your drawing without the active or finished guides. Release it to return to the visibility you chose with **G**.

Each step is scored 0–100% from real accuracy. The guide path is sampled every few pixels (`getPointAtLength` in the app, with a pure TypeScript sampler for tests). Then:

- **Precision** is the mean distance from your ink to the guide.
- **Coverage** is the share of the guide that you actually traced.
- **Score** = `100 × precision × coverage^0.75`.

If your ink sits steadily to one side of the guide, a line next to the score says which way and by how much, for example "Your line sits about 6 px too low" (on a rotated or flipped canvas, the direction is the one you see when the step is scored).
Without a drift hint, that line can instead say where you left out part of the guide, such as "on the right" (on a rotated or flipped canvas, the side is the one you see when the step is scored).
Scored warm-up drill rounds (geometry drills) show the same drift line with that round's score until the next round ends, and without a drift hint it can say which part of the guide you left out (nothing for a box with gaps on opposite sides). Reference drills are not scored, so they show none.
A step passes at 75% or more. The lesson grade (S, A, B, C, D or F) and your daily streak are saved locally.

### Mode B: tracing studio
- 49 public-domain photographs and drawings (Muybridge, Gray's Anatomy, Holbein, the Historic American Buildings Survey and Engineering Record, and U.S. military photos of tanks, warplanes and warships).
- 19 original multi-layer SVG construction sheets. You can toggle their construction, forms and contour layers separately.
- **Seven categories:** Hands & Anatomy, Heads & Portraits, Full-Body Poses & Gesture, Animals, Vehicles & Mechanical, Architecture & Perspective, Tanks, Warplanes & Warships.
- Trace over the reference, or use the split **Reference vs. Canvas** view.
- Hold **V** to hide the reference under your drawing and check your own lines; release to restore it. The split view's reference pane stays visible, and V does not do this during a timed drill.
- Import your own reference by drag and drop, the Import button, or **Ctrl+V**.
- **Reference controls:** opacity, scale, pan, flip, grayscale, high contrast, invert, a grid overlay, and peek or hide.

Sources and licenses for every image are listed in [CREDITS.md](CREDITS.md).

### Mode C: timed warm-ups
- Rounds of 30 s, 1 min, 2 min or 5 min.
- Rounds draw from the reference library (with a category filter) or from generated geometry: lines, circles, S-curves and rotating boxes.
- Play, pause and skip controls, with a progress bar along the top.

## Hotkeys

| Key | Action |
| --- | --- |
| Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) | Undo / redo |
| B | Last brush |
| E | Eraser (press again to switch between hard and soft) |
| [ and ] | Brush size down / up |
| H | Hide or show the reference |
| Hold V | Temporarily hide guides during a lesson, or the traced reference outside lessons |
| G | Hide or show the lesson guides |
| Tab | Collapse or expand the sidebar |
| C | Clear the active layer |
| → | Next lesson step, next drill, or next reference |
| 1 / 2 | Draw on Construction / Final Ink |
| Space (hold) | Move the reference with the pen, or pan the page when zoomed in |
| Scroll / + and − | Zoom in and out |
| 0 | Fit the page to the window |
| R / Shift+R | Rotate the canvas 15° right / left |
| F | Flip (mirror) the canvas view |
| P | Turn the perspective ruler on or off |
| Shift (hold while drawing) | Snap the stroke to the perspective ruler |
| T | Replay the page as a timelapse |
| Shift+scroll, middle or right drag | Pan the page |

## Your data

Settings and progress (scores, streaks and drill stats) are kept as JSON in local storage. Imported references and saved sketches are kept in IndexedDB. Nothing leaves your computer, and the app makes no network requests.

Updating keeps your data: it lives in the app's own data folder, not the install folder, and new versions keep the same storage keys and database, so scores, streaks and saved sketches carry over.

## Development

Requires Node 22.

```bash
npm install
npm run dev          # Vite dev server plus Electron with hot reload
npm test             # unit tests (scoring maths, lesson and library data)
npm run typecheck
npm run build        # typecheck, renderer bundle and Electron main/preload
npm run dist:win     # Windows installer and portable exe in release/
npm run dist:linux   # AppImage and .deb in release/
```

Generated content is committed. These scripts regenerate it:

```bash
npm run gen:lessons  # assets/lessons/*.json from scripts/gen-lessons.mjs
npm run gen:sheets   # assets/sheets/*.svg, then the library manifest and CREDITS.md
```

### Releases

`.github/workflows/build.yml` runs the typecheck, tests and build on every push. Pushing a tag such as `v1.0.0` also builds the Windows and Linux installers and attaches them to a GitHub release. You can run the workflow by hand from the Actions tab to get the installers as downloadable artifacts.

### Project layout

```
electron/        main process and preload (bundled to CommonJS with esbuild)
src/engine/      canvas drawing engine, brushes and history
src/scoring/     path sampling and accuracy scoring
src/lessons/     lesson loader; data in assets/lessons
src/library/     reference library loader; data in assets/references and assets/sheets
src/drills/      procedural drill shapes
src/ui/          React components
tests/           Vitest unit tests
```

## License

The code, lessons and construction sheets are MIT licensed. The bundled photographs and drawings are in the public domain. See [CREDITS.md](CREDITS.md).
