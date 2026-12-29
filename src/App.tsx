import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MeasureOverlay } from './ui/MeasureOverlay'; // Hold-M sight measuring.
import { copyCanvasImage } from './engine/copyImage';
import type { BrushState, DrawingEngine } from './engine/DrawingEngine';
import { defaultVanishingPoints } from './engine/perspective';
import { LayerId, LogEntry, MAX_SIZE, MIN_SIZE, ToolId, TOOL_INFO } from './engine/types';
import { buildReviewLesson, LESSONS, REVIEW_ID } from './lessons';
import { LIBRARY, RefItem } from './library';
import { bindGuideHold, bindVHold, stageGuidesHidden, stageRefVisible } from './modes/guideHold';
import { createEraserHold, Equip } from './modes/eraserHold';
import { useDrillRunner } from './modes/useDrillRunner';
import { keepStudy, pressStudy, STUDY_OFF, studyLabel, tickStudy } from './modes/memoryStudy';
import { keptStepZoom, pressStepZoom, StepZoom } from './modes/stepZoom';
import { shownHint } from './scoring/missed';
import { useLessonRunner } from './modes/useLessonRunner';
import { db, newId, SavedSketch } from './store/db';
import { dailyReview, dayKey, liveStreak, loadProgress, pickReview, Progress, saveProgress, weakSpots } from './store/progress';
import { loadSettings, PerspectiveSettings, saveSettings, Settings } from './store/settings';
import { DrillHud, LessonComplete, LessonHud } from './ui/Hud';
import { Icon } from './ui/Icon';
import { DrillPanel, LayersPanel, LessonList, LessonSteps, LibraryPanel, PerspectivePanel, ReferencePanel, SketchbookPanel } from './ui/Panels';
import { ActiveRef, CanvasView, FIT_VIEW, Guides, normAngle, RefView, SheetLayers, Stage, stagePointerMode, zoomAround } from './ui/Stage';
import { TimelapsePlayer } from './ui/Timelapse';
import { Toolbar } from './ui/Toolbar';

type Mode = 'lessons' | 'library' | 'drills' | 'free';

const MODES: { id: Mode; label: string; icon: string }[] = [
  { id: 'lessons', label: 'Lessons', icon: 'lesson' },
  { id: 'library', label: 'Trace', icon: 'library' },
  { id: 'drills', label: 'Warmup', icon: 'timer' },
  { id: 'free', label: 'Sketch', icon: 'brush' },
];

const DEFAULT_VIEW: RefView = { opacity: 0.45, scale: 1, x: 0, y: 0, flip: false, gray: false, contrast: false, invert: false };

/** Flattening options shared by PNG export and Copy image, so both give the same picture. */
const EXPORT_OPTS = { scale: 2, background: '#16161a' };

function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  if (el.tagName === 'INPUT') return (el as HTMLInputElement).type !== 'range' && (el as HTMLInputElement).type !== 'checkbox';
  return false;
}

// Match cached blob URLs to the stored rows. Kept IDs keep their URL, so the loaded reference stays readable.
function syncUrls(cache: Map<string, string>, rows: { id: string; blob: Blob }[]) {
  const ids = new Set(rows.map((r) => r.id));
  // Revoke only the URLs whose rows are gone.
  for (const [id, url] of cache) {
    // A deleted row frees its URL and leaves the cache.
    if (!ids.has(id)) {
      URL.revokeObjectURL(url);
      cache.delete(id);
    }
  }
  // Only rows seen for the first time get a new URL.
  for (const r of rows) if (!cache.has(r.id)) cache.set(r.id, URL.createObjectURL(r.blob));
}

// Coordinate drawing controls, lesson steps and the canvas.
// The whole studio: owns the drawing state and lays out the stage, toolbar and panels.
export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [progress, setProgressState] = useState<Progress>(loadProgress);
  const [mode, setMode] = useState<Mode>('lessons');
  const [tool, setToolState] = useState<ToolId>('liner');
  const [layer, setLayer] = useState<LayerId>('ink');
  const lastBrush = useRef<ToolId>('liner');
  // Freeze while erasing, so the same brush can return to the layer it last drew on.
  const brushLayer = useRef(layer);
  if (!TOOL_INFO[tool].eraser) brushLayer.current = layer;
  const lastEraser = useRef<ToolId | null>(null); // Until one is picked, a tap equips Hard and a hold borrows Soft.
  const [eraserHold] = useState(createEraserHold); // Tracks the E key across renders.

  const [vis, setVis] = useState({ reference: true, construction: true, ink: true });
  const [activeRef, setActiveRef] = useState<RefItem | null>(null);
  const [refView, setRefView] = useState<RefView>(DEFAULT_VIEW);
  const [sheetLayers, setSheetLayers] = useState<SheetLayers>({ construction: true, forms: true, contour: true });
  const [grid, setGrid] = useState(false);
  const [split, setSplit] = useState(false);
  const [moveRefBtn, setMoveRefBtn] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [canvasView, setCanvasView] = useState<CanvasView>(FIT_VIEW);
  const [rotation, setRotation] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [timelapse, setTimelapse] = useState<{ log: LogEntry[]; title: string; constructionOpacity?: number; inkOpacity?: number } | null>(null);
  const [hasLog, setHasLog] = useState(false);
  const [guides, setGuides] = useState<Guides>({ done: [] });
  const [guidesHidden, setGuidesHidden] = useState(false);
  // V masks the stage only, leaving the toolbar and G toggle unchanged.
  const [guideHeld, setGuideHeld] = useState(false);
  // Outside lessons V masks the traced reference the same way, without touching the H setting.
  const [refHeld, setRefHeld] = useState(false);
  const [measuring, setMeasuring] = useState(false); // True while M is held.
  // Click time of the running "Show me" demo; null when none is playing.
  const [demoStart, setDemoStart] = useState<number | null>(null);
  const endDemo = useCallback(() => setDemoStart(null), []);
  // Faint preview of the whole lesson drawing; off by default and kept only for this session.
  const [showGhost, setShowGhost] = useState(false);
  const [history, setHistory] = useState({ undo: false, redo: false });
  const [pointer, setPointer] = useState<{ type: string; pressure: number; tilt: number } | null>(null);
  const [libCategory, setLibCategory] = useState('All');
  const [imports, setImports] = useState<RefItem[]>([]);
  // Imports that storage rejected. They live apart from stored ones, so a refresh cannot drop them.
  const [unsavedImports, setUnsavedImports] = useState<RefItem[]>([]);
  const [sketches, setSketches] = useState<SavedSketch[]>([]);
  const [sketchUrls, setSketchUrls] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [wide, setWide] = useState(window.innerWidth);
  const fileInput = useRef<HTMLInputElement>(null);

  const engineRef = useRef<DrawingEngine | null>(null);
  const getEngine = useCallback(() => engineRef.current, []);
  const onEngine = useCallback((e: DrawingEngine | null) => {
    engineRef.current = e;
  }, []);

  const setProgress = useCallback((p: Progress) => {
    setProgressState(p);
    saveProgress(p);
  }, []);

  useEffect(() => saveSettings(settings), [settings]);
  // Read and written through settings, so the artist's choice is saved with them.
  const { constructionOpacity } = settings;
  const setConstructionOpacity = useCallback((n: number) => setSettings((s) => ({ ...s, constructionOpacity: n })), []);
  useEffect(() => {
    const r = () => setWide(window.innerWidth);
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);

  // The pending hide of the toast on screen.
  const toastTimer = useRef<number | undefined>(undefined);
  // Show a toast and hide it after `ms`; callers raise it for text that takes longer to read.
  const flash = useCallback((msg: string, ms = 2200) => {
    setToast(msg);
    // Cancel the earlier hide, or a repeated message would vanish on the first one's schedule.
    window.clearTimeout(toastTimer.current);
    // Each message, repeated or new, gets the full display time.
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  // ───────── brush ─────────
  const ts = settings.tools[tool];
  const brush: BrushState = useMemo(
    () => ({
      tool,
      layer,
      color: ts.color,
      size: ts.size,
      opacity: ts.opacity,
      pressureWidth: settings.pressureWidth,
      pressureOpacity: settings.pressureOpacity,
      smoothing: settings.smoothing,
      // Travels to the engine with the pressure toggles.
      pressureFeel: settings.pressureFeel,
    }),
    [tool, layer, ts.color, ts.size, ts.opacity, settings.pressureWidth, settings.pressureOpacity, settings.smoothing, settings.pressureFeel]
  );

  // A lesson can request the default layer even when its brush is already active.
  const setTool = useCallback((t: ToolId, applyDefault?: boolean) => {
    eraserHold.override(); // A newer choice (toolbar, key or lesson step) replaces an E hold's restore.
    setToolState(t);
    // Compare before the choice below overwrites the last brush.
    const resumes = applyDefault === undefined && TOOL_INFO[tool].eraser && t === lastBrush.current;
    // Remember explicit choices for the brush and eraser shortcuts.
    if (TOOL_INFO[t].eraser) lastEraser.current = t;
    else lastBrush.current = t;
    const dl = TOOL_INFO[t].defaultLayer;
    // Resume after erasing; otherwise keep manual layers on reselection and tools without a default.
    if (resumes) setLayer(brushLayer.current);
    else if ((applyDefault ?? t !== tool) && dl) setLayer(dl);
  }, [eraserHold, tool]);
  // Temporary switches bypass setTool, so they record no choice and leave the layer alone.
  const equip = useCallback((next: Equip) => {
    if (next) (next.pick ? setTool : setToolState)(next.tool);
  }, [setTool]);

  const patchPersp = useCallback((patch: Partial<PerspectiveSettings>) => setSettings((s) => ({ ...s, perspective: { ...s.perspective, ...patch } })), []);
  const setPerspCount = useCallback(
    (count: 1 | 2 | 3) =>
      setSettings((s) => {
        // Changing the number of points puts them in a sensible starting place for that kind of perspective.
        const d = defaultVanishingPoints(count);
        const vps = s.perspective.vps.map((v, i) => d[i] ?? v);
        return { ...s, perspective: { ...s.perspective, on: true, count, vps } };
      }),
    []
  );

  const patchTool = useCallback(
    (patch: Partial<Settings['tools'][ToolId]>) => setSettings((s) => ({ ...s, tools: { ...s.tools, [tool]: { ...s.tools[tool], ...patch } } })),
    [tool]
  );

  // ───────── references ─────────
  // Blob URLs by database ID, kept across refreshes.
  const [importUrls] = useState(() => new Map<string, string>());
  const [sketchUrlCache] = useState(() => new Map<string, string>());

  // Reload the imports and return them, so a new import can be shown with its listed URL.
  const refreshImports = useCallback(async () => {
    try {
      const list = await db.listImports();
      syncUrls(importUrls, list);
      const items: RefItem[] = list.map((r) => ({ id: 'imp-' + r.id, title: r.name, category: 'My Imports', kind: 'import', url: importUrls.get(r.id)! }));
      setImports(items);
      return items;
    } catch {
      /* IndexedDB unavailable */
    }
  }, [importUrls]);

  // Reload the sketchbook without replacing the URLs of sketches that are still saved.
  const refreshSketches = useCallback(async () => {
    try {
      const list = await db.listSketches();
      setSketches(list);
      // Keep the URLs of saved sketches and publish the updated set to the view.
      syncUrls(sketchUrlCache, list.map((s) => ({ id: s.id, blob: s.png })));
      setSketchUrls(Object.fromEntries(sketchUrlCache));
    } catch {
      /* ignore */
    }
  }, [sketchUrlCache]);

  useEffect(() => {
    refreshImports();
    refreshSketches();
  }, [refreshImports, refreshSketches]);

  // Session-only imports are listed and picked like stored ones.
  const allRefs = useMemo(() => [...LIBRARY, ...unsavedImports, ...imports], [unsavedImports, imports]);

  const loadRef = useCallback((r: RefItem | null, keepView = false) => {
    setActiveRef(r);
    if (!keepView) setRefView((v) => ({ ...DEFAULT_VIEW, opacity: v.opacity, gray: v.gray, contrast: v.contrast, invert: v.invert }));
    if (r) setVis((v) => ({ ...v, reference: true }));
  }, []);

  // Store dropped, pasted or picked images and show the last one.
  const importFiles = useCallback(
    // Count failed writes even when the last image saves successfully.
    async (files: File[] | Blob[], names?: string[]) => {
      // Ignore non-image drops.
      const images = files.filter((f) => f.type.startsWith('image/'));
      if (!images.length) return;
      // Remember the last image's ID so it can be selected after the loop.
      let failed = 0;
      let lastId = '';
      const unsaved: RefItem[] = []; // Every image that could not be stored, newest first.
      // Store every image; the last one is shown afterwards.
      for (let i = 0; i < images.length; i++) {
        const f = images[i];
        const id = newId();
        const name = names?.[i] ?? (f as File).name ?? 'Pasted image';
        lastId = 'imp-' + id;
        // Storage can be unavailable or full.
        try {
          await db.putImport({ id, name, blob: f, addedAt: Date.now() });
        } catch {
          // Count each rejected write once.
          failed++;
          // Each rejected image gets its own temporary URL and stays usable this session.
          unsaved.unshift({ id: lastId, title: name, category: 'My Imports', kind: 'import', url: URL.createObjectURL(f) });
        }
      }
      // List the session items before the refresh, which may fail.
      if (unsaved.length) setUnsavedImports((prev) => [...unsaved, ...prev]);
      // Reuse the listed item, so a stored image has exactly one URL.
      const items = await refreshImports();
      const last = unsaved.find((r) => r.id === lastId) ?? items?.find((r) => r.id === lastId);
      // Report failures even if refreshing the list also failed.
      if (last) loadRef(last);
      if (failed) {
        // This warns of lost work, so it stays up long enough to read.
        flash(`${failed} image${failed === 1 ? '' : 's'} couldn't be saved. Unsaved images will be lost when you close the app.`, 8000);
      } else if (last) {
        flash('Image added to the reference layer');
      }
    },
    [refreshImports, loadRef, flash]
  );

  // Drag & drop and clipboard paste go straight onto the reference layer.
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      importFiles(Array.from(e.dataTransfer.files));
    };
    const paste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      const items = Array.from(e.clipboardData?.items ?? []).filter((i) => i.type.startsWith('image/'));
      const files = items.map((i) => i.getAsFile()).filter(Boolean) as File[];
      if (files.length) {
        e.preventDefault();
        importFiles(files, files.map(() => 'Pasted image ' + new Date().toLocaleTimeString()));
      }
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste);
    };
  }, [importFiles]);

  // ───────── modes ─────────
  // Lesson steps select both the brush and its intended layer.
  const lesson = useLessonRunner({
    engine: getEngine, progress, setProgress, autoAdvance: settings.autoAdvance, setGuides, showGhost,
    // Apply the step default even for consecutive steps using the same tool.
    onStepTool: (t) => setTool(t, true),
  });
  const drill = useDrillRunner({ engine: getEngine, refs: allRefs, setRef: (r) => loadRef(r), setGuides, progress, setProgress });

  const switchMode = useCallback(
    (m: Mode) => {
      if (m === mode) return;
      engineRef.current?.cancelActive();
      if (mode === 'drills' && drill.running) drill.stop();
      if (mode === 'lessons') lesson.exit();
      setGuides({ done: [] });
      if (m === 'lessons') loadRef(null);
      setMode(m);
    },
    [mode, drill, lesson, loadRef]
  );

  const startLesson = useCallback(
    (id: string) => {
      // Restarting the same lesson can reuse its object and skip effect cleanup.
      setGuideHeld(false);
      // Restarting on step 1 changes neither lesson nor step, so end the demo here.
      endDemo();
      loadRef(null);
      setGuidesHidden(false);
      if (id === REVIEW_ID) {
        // The day's set is picked once and kept, so restarting gives the same steps.
        const r = dailyReview(progress, LESSONS, dayKey());
        if (!r.items.length) {
          flash('No weak spots yet. Finish a few lessons first.');
          return;
        }
        if (r.progress !== progress) setProgress(r.progress);
        lesson.start(buildReviewLesson(r.items));
        return;
      }
      lesson.start(id);
    },
    [lesson, loadRef, progress, setProgress, flash, endDemo]
  );
  const weak = useMemo(() => weakSpots(progress, LESSONS), [progress]);
  const reviewToday = progress.review?.day === dayKey() ? progress.review : undefined;
  const reviewSize = reviewToday?.items.length || pickReview(weak).length;

  const filteredRefs = useMemo(() => allRefs.filter((r) => libCategory === 'All' || r.category === libCategory), [allRefs, libCategory]);
  const nextRef = useCallback(() => {
    if (!filteredRefs.length) return;
    const i = activeRef ? filteredRefs.findIndex((r) => r.id === activeRef.id) : -1;
    loadRef(filteredRefs[(i + 1) % filteredRefs.length]);
  }, [filteredRefs, activeRef, loadRef]);

  // True while the pen draws, so the step zoom cannot move the page under it.
  const stroking = useRef(false);
  const stepZoom = useRef<StepZoom | null>(null);
  // Z's target outside lesson steps: created once, because the saved view is matched by object identity.
  const [drawingTarget] = useState(() => ({ bounds: () => engineRef.current?.drawnBounds() ?? null }));

  // ───────── engine events ─────────
  const events = useMemo(
    () => ({
      onStrokeEnd: () => {
        stroking.current = false; // Pen up.
        equip(eraserHold.strokeEnd()); // Restore first, so a tool set by the next lesson step still wins.
        if (mode === 'lessons') lesson.onStroke();
        if (mode === 'drills') drill.onStroke();
      },
      onStrokeCancel: () => { // A cancelled stroke also unblocks Z and ends a temporary erase, without scoring.
        stroking.current = false;
        equip(eraserHold.strokeEnd());
      },
      onHistoryChange: (u: boolean, r: boolean) => {
        setHistory({ undo: u, redo: r });
        setHasLog((engineRef.current?.timelapse().length ?? 0) > 0);
        if (mode === 'lessons') lesson.onHistory();
        if (mode === 'drills') drill.onStroke();
      },
      // The engine sends this only while a stroke is being drawn, starting with pen down, so panning keeps the marks.
      onPointerInfo: (i: { type: string; pressure: number; tilt: number }) => {
        setPointer(i);
        stroking.current = true;
        eraserHold.stroke(); // Drawing with E down makes the eraser temporary.
        // The user has started drawing, so the demo gets out of the way.
        endDemo();
        if (mode === 'lessons') lesson.onDrawing();
      },
    }),
    [mode, lesson, drill, endDemo, equip, eraserHold]
  );

  // ───────── actions ─────────
  const undo = useCallback(() => engineRef.current?.undo(), []);
  const redo = useCallback(() => engineRef.current?.redo(), []);
  const clearActive = useCallback(() => {
    engineRef.current?.clearLayer(layer);
    flash(`Cleared the ${layer === 'ink' ? 'ink' : 'construction'} layer (Ctrl+Z to undo)`);
  }, [layer, flash]);

  /** Download the page as a PNG; `transparent` leaves out the paper colour. */
  const exportPng = useCallback((transparent = false) => {
    const e = engineRef.current;
    if (!e) return;
    // Same options as Copy image, plus the flag, so size and layers cannot drift apart.
    const c = e.exportCanvas({ ...EXPORT_OPTS, transparent });
    c.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      // The suffix keeps a transparent file from replacing a normal export made in the same second.
      a.download = `linegym-${stamp}${transparent ? '-transparent' : ''}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/png');
  }, []);

  /** Copy the flattened page to the clipboard; `transparent` leaves out the paper colour. It only reads the engine, so layers, undo and timelapse stay as they are. */
  const copyImage = useCallback(async (transparent = false) => {
    const e = engineRef.current;
    // Match PNG export eligibility, including a page with only the background.
    if (!e) return;
    // Pass the same flag as PNG export, so both outputs render through one path.
    const ok = await copyCanvasImage(e.exportCanvas({ ...EXPORT_OPTS, transparent }));
    flash(ok ? 'Image copied to the clipboard' : 'Could not copy the image');
  }, [flash]);

  const saveSketch = useCallback(async () => {
    const e = engineRef.current;
    if (!e || e.isEmpty()) {
      flash('Nothing to save yet');
      return;
    }
    const c = e.exportCanvas({ scale: 1, background: '#16161a' });
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/png'));
    if (!blob) return;
    const title = mode === 'lessons' && lesson.run.lesson ? lesson.run.lesson.title : activeRef ? `Study: ${activeRef.title}` : 'Sketch';
    try {
      await db.putSketch({ id: newId(), name: `${title} · ${new Date().toLocaleDateString()}`, png: blob, createdAt: Date.now(), lessonId: lesson.run.lesson?.id, timelapse: e.timelapse() });
      await refreshSketches();
      flash('Saved to your sketchbook');
    } catch {
      flash('Could not save (storage unavailable)');
    }
  }, [mode, lesson.run.lesson, activeRef, refreshSketches, flash]);

  const openTimelapse = useCallback(() => {
    // Read the replay log and layer opacities from the same drawing engine.
    const engine = engineRef.current;
    const log = engine?.timelapse() ?? [];
    if (!log.length) {
      flash('Draw something first, then replay it here');
      return;
    }
    engineRef.current?.cancelActive();
    const title = mode === 'lessons' && lesson.run.lesson ? lesson.run.lesson.title : activeRef ? `Study: ${activeRef.title}` : 'This page';
    // Snapshot only the active drawing. Saved sketches supply no layer values and replay at full opacity.
    setTimelapse({ log, title, constructionOpacity: engine?.layers.construction.opacity, inkOpacity: engine?.layers.ink.opacity });
  }, [flash, mode, lesson.run.lesson, activeRef]);

  const sizeStep = (dir: 1 | -1) => {
    const s = ts.size;
    const step = s < 6 ? 0.5 : s < 20 ? 1 : s < 50 ? 2 : 5;
    patchTool({ size: Math.max(MIN_SIZE, Math.min(MAX_SIZE, s + dir * step)) });
  };

  const rightArrow = () => {
    if (mode === 'lessons') lesson.next();
    else if (mode === 'library') nextRef();
    else if (mode === 'drills') drill.running ? drill.skip() : drill.start();
  };

  // ───────── hotkeys ─────────
  const timelapseOpen = useRef(false);
  timelapseOpen.current = !!timelapse;
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (isTyping(e.target)) return;
    if (timelapseOpen.current) return;
    const k = e.key;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && (k === 'z' || k === 'Z')) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (ctrl && (k === 'y' || k === 'Y')) {
      e.preventDefault();
      redo();
      return;
    }
    // Ctrl/Cmd+Shift+C copies the image. Plain Ctrl+C stays with the browser; lower-casing covers Caps Lock.
    if (ctrl && e.shiftKey && !e.altKey && k.toLowerCase() === 'c') {
      // Consume the shortcut before the renderer can apply its default action.
      e.preventDefault();
      // Holding the keys down must not queue a full-size render per repeat.
      if (!e.repeat) copyImage();
      return;
    }
    if (ctrl || e.altKey) return;
    switch (k) {
      case 'b':
      case 'B':
        setTool(lastBrush.current);
        break;
      case 'e':
      case 'E':
        // Start the E hold once per physical press; key repeat must not restart it.
        if (!e.repeat) equip(eraserHold.press(tool, lastEraser.current, e.timeStamp));
        break;
      case '[':
        sizeStep(-1);
        break;
      case ']':
        sizeStep(1);
        break;
      case 'h':
      case 'H':
        setVis((v) => ({ ...v, reference: !v.reference }));
        break;
      case 'g':
      case 'G':
        setGuidesHidden((g) => !g);
        break;
      case 'Tab':
        e.preventDefault();
        setSettings((s) => ({ ...s, sidebarOpen: !s.sidebarOpen }));
        break;
      case 'c':
      case 'C':
        clearActive();
        break;
      case 'ArrowRight':
        if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
        e.preventDefault();
        rightArrow();
        break;
      case ' ':
        // With an overlaid reference Space moves it; in split view or with none, Space-drag pans the zoomed page.
        e.preventDefault();
        setSpaceHeld(true);
        break;
      case '+':
      case '=':
        setCanvasView((v) => zoomAround(v, 1.25));
        break;
      case '-':
      case '_':
        setCanvasView((v) => zoomAround(v, 1 / 1.25));
        break;
      case '0':
        setCanvasView(FIT_VIEW);
        break;
      case 'r':
        setRotation((r) => normAngle(r + 15));
        break;
      case 'R':
        setRotation((r) => normAngle(r - 15));
        break;
      case 'f':
      case 'F':
        setFlipped((f) => !f);
        break;
      case 'p':
      case 'P':
        patchPersp({ on: !settings.perspective.on });
        break;
      case 't':
      case 'T':
        openTimelapse();
        break;
      // Z toggles between the lesson step and the view held before it; 'Z' covers Caps Lock.
      case 'z':
      case 'Z': {
        // Plain Z only, once per press, between strokes and outside a running drill.
        if (e.shiftKey || e.repeat || stroking.current || !zoomTarget) break;
        const zoomed = pressStepZoom(stepZoom.current, canvasView, zoomTarget);
        stepZoom.current = zoomed.saved;
        setCanvasView(zoomed.view);
        break;
      }
      // Hold M to measure ('M' covers Caps Lock): once per press, between strokes, outside a timed drill; earlier returns cover the rest.
      case 'm':
      case 'M':
        if (!e.repeat && !stroking.current && !(mode === 'drills' && drill.running)) setMeasuring(true);
        break;
      case '1':
        setLayer('construction');
        break;
      case '2':
        setLayer('ink');
        break;
    }
  };
  useEffect(() => {
    const down = (e: KeyboardEvent) => keyRef.current(e);
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') setSpaceHeld(false);
      // Releasing M removes the overlay and its lines, whatever has focus.
      if (e.key.toLowerCase() === 'm') setMeasuring(false);
      // End the E hold regardless of modifiers or focus, so the borrowed eraser cannot stick.
      if (e.key.toLowerCase() === 'e') equip(eraserHold.release(e.timeStamp));
    };
    // Losing focus can swallow the Space, E or M keyup, so end all three holds.
    // One named handler, so the cleanup below removes everything this effect added.
    const blur = () => { setSpaceHeld(false); setMeasuring(false); equip(eraserHold.cancel()); };
    window.addEventListener('blur', blur);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [equip, eraserHold]);

  // ───────── layout ─────────
  const compact = wide < 900;
  const sidebarOpen = settings.sidebarOpen;
  const streak = liveStreak(progress);
  const run = lesson.run;
  const zoomStep = mode === 'lessons' && !run.complete ? run.lesson?.steps[run.stepIdx] : undefined;
  // Without a lesson step Z frames the drawing, except while a drill runs (paused included).
  const zoomTarget = zoomStep ?? (mode === 'drills' && drill.running ? undefined : drawingTarget);
  // Forget the saved view once the target changes, or the view was moved by hand.
  stepZoom.current = keptStepZoom(stepZoom.current, canvasView, zoomTarget);
  // Scope listeners to the current unfinished lesson and suspend them during replay.
  const activeLesson = !run.complete && !timelapse ? run.lesson : null;
  useEffect(() => {
    if (activeLesson) return bindGuideHold(window, mode, setGuideHeld);
  }, [activeLesson, mode]);
  // Lessons keep V for guides; running (or paused) drills and the timelapse get no reference hold.
  const canHideRef = mode !== 'lessons' && !timelapse && !(mode === 'drills' && drill.running);
  // Rebinding on a mode or reference change runs the cleanup, which ends any hold in progress.
  useEffect(() => {
    if (canHideRef) return bindVHold(window, setRefHeld);
  }, [canHideRef, mode, activeRef]);
  // Only a reference loaded in the tracing studio can be studied from memory.
  const studyRefId = mode === 'library' ? activeRef?.id : undefined;
  const [storedStudy, setStudy] = useState(STUDY_OFF);
  const [studyNow, setStudyNow] = useState(0);
  // The chosen look length lives only for this session; saved settings never see it.
  const [studySeconds, setStudySeconds] = useState(30);
  // Reset during render, so a new reference is never drawn with the old study's mask.
  const study = keepStudy(storedStudy, studyRefId);
  if (study !== storedStudy) setStudy(study);
  const looking = study.phase === 'looking';
  // Tick only while looking; cleanup clears the interval on hide, reset or unmount.
  useEffect(() => {
    if (!looking) return;
    // Each tick refreshes the countdown and hides once the end time has passed.
    const id = window.setInterval(() => {
      const now = Date.now();
      setStudyNow(now);
      setStudy((s) => tickStudy(s, now));
    }, 250);
    return () => window.clearInterval(id);
  }, [looking]);
  // A new step, lesson or mode (or leaving the lesson for replay or results) ends the demo.
  useEffect(endDemo, [activeLesson, run.stepIdx, mode, endDemo]);
  const lessonIdx = run.lesson ? LESSONS.findIndex((l) => l.id === run.lesson!.id) : -1;
  const stageRef: ActiveRef | null = activeRef ? { id: activeRef.id, title: activeRef.title, url: activeRef.url, svg: activeRef.svg, credit: activeRef.credit } : null;
  const hasGuides = !!guides.active || guides.done.length > 0;
  // One decision shared by the toolbar highlight and the stage, so they cannot disagree about who gets the drag.
  const pointerMode = stagePointerMode({ hasRef: !!activeRef, split, moveRefBtn, spaceHeld, zoom: canvasView.zoom });

  let sidebar: React.ReactNode = null;
  if (mode === 'lessons') {
    sidebar = run.lesson ? (
      <>
        <LessonSteps lesson={run.lesson} stepIdx={run.stepIdx} stepScores={run.complete ? run.complete.stepScores : run.stepBest} complete={!!run.complete} onRestart={() => startLesson(run.lesson!.id)} onExit={() => lesson.exit()} />
        <div className="px-3 py-3 border-b border-edge flex flex-col gap-2">
          <label className="flex items-center gap-2 text-xs text-zinc-300">
            <input type="checkbox" checked={settings.autoAdvance} onChange={(e) => setSettings((s) => ({ ...s, autoAdvance: e.target.checked }))} />
            Auto-advance when a step passes
          </label>
          {
            // The preview toggle sits with the other lesson options, under the step list.
            // Review lessons never get a ghost, so the option is not offered there.
            !run.lesson.review && (
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input type="checkbox" checked={showGhost} onChange={(e) => setShowGhost(e.target.checked)} />
                Show faint full preview
              </label>
            )
          }
          {
            // Only an unfinished step has a guide to demonstrate; with guides toggled off (G) it could not be seen.
            activeLesson && (
              <button className="btn" disabled={guidesHidden} onClick={() => setDemoStart(performance.now())}>
                Show me
              </button>
            )
          }
          <p className="text-[11px] text-muted">Trace the dashed cyan guide. Steps pass at 75% accuracy. → checks the step and moves on, G peeks the guide away so you can draw from memory.</p>
        </div>
      </>
    ) : (
      <LessonList progress={progress} activeId={undefined} onStart={startLesson} weakCount={weak.length} reviewSize={reviewSize} reviewToday={reviewToday} />
    );
  } else if (mode === 'library') {
    sidebar = (
      <LibraryPanel
        items={allRefs}
        category={libCategory}
        onCategory={setLibCategory}
        activeId={activeRef?.id}
        onPick={(r) => loadRef(r)}
        onImport={() => fileInput.current?.click()}
        // Remove a session or stored import, clearing the selection if it was active.
        onDeleteImport={async (id) => {
          // A session item has no database row; its temporary URL is freed here.
          const temp = unsavedImports.find((r) => r.id === id);
          if (temp) {
            URL.revokeObjectURL(temp.url);
            setUnsavedImports((prev) => prev.filter((r) => r.id !== id));
          // Stored imports are removed from the database.
          } else await db.deleteImport(id.replace(/^imp-/, ''));
          if (activeRef?.id === id) loadRef(null);
          refreshImports();
        }}
      />
    );
  } else if (mode === 'drills') {
    // `totals` covers the whole session; `rounds` is only the recent thumbnail history.
    sidebar = <DrillPanel config={drill.config} onConfig={drill.setConfig} running={drill.running} onStart={drill.start} onStop={drill.stop} rounds={drill.rounds} totals={drill.totals} />;
  } else {
    sidebar = (
      <SketchbookPanel
        sketches={sketches}
        urls={sketchUrls}
        onNew={() => engineRef.current?.reset()}
        onOpen={(s) => loadRef({ id: 'sk-' + s.id, title: s.name, category: 'My Imports', kind: 'import', url: sketchUrls[s.id] })}
        onReplay={(s) => s.timelapse?.length && setTimelapse({ log: s.timelapse, title: s.name })}
        // Delete a sketch, unloading it first if it is the active reference.
        onDelete={async (id) => {
          await db.deleteSketch(id);
          // Unload the deleted sketch before its URL is revoked.
          if (activeRef?.id === 'sk-' + id) loadRef(null);
          refreshSketches();
        }}
      />
    );
  }

  const topOverlay =
    mode === 'drills' ? (
      <DrillHud
        running={drill.running}
        paused={drill.paused}
        remaining={drill.remaining}
        total={drill.config.seconds * 1000}
        title={drill.roundTitle}
        score={drill.lastScore}
        hint={drill.hint}
        // Only geometry rounds have a target; reference rounds pass null and show no tip.
        tip={drill.target?.tip ?? null}
        // The newest history entry is the round the drift line was measured on.
        lastRoundScore={drill.rounds[drill.rounds.length - 1]?.score ?? null}
        onPause={drill.togglePause}
        onSkip={drill.skip}
        onStart={drill.start}
      />
    ) : null;

  let bottomOverlay: React.ReactNode = null;
  if (mode === 'lessons' && run.lesson) {
    bottomOverlay = run.complete ? (
      <LessonComplete
        lesson={run.lesson}
        score={run.complete.score}
        grade={run.complete.grade}
        stepScores={run.complete.stepScores}
        newBest={run.complete.newBest}
        hasNext={!run.lesson.review && lessonIdx < LESSONS.length - 1}
        onRetry={() => startLesson(run.lesson!.id)}
        onNextLesson={() => startLesson(LESSONS[lessonIdx + 1].id)}
        onSave={saveSketch}
      />
    ) : (
      <LessonHud lesson={run.lesson} stepIdx={run.stepIdx} status={run.status} current={run.current} hint={shownHint(run.current)} onNext={lesson.next} onRetry={lesson.retryStep} onSkip={lesson.skip} />
    );
  } else if (mode === 'lessons') {
    bottomOverlay = (
      <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
        <div className="pointer-events-auto max-w-sm rounded-xl border border-edge bg-panel/95 p-5 text-center">
          <div className="mb-1 text-base font-medium text-zinc-100">Pick a lesson</div>
          <p className="mb-3 text-xs text-muted">{LESSONS.length} guided drawings, each built step by step. Trace the cyan guide and get an honest accuracy score.</p>
          <button className="btn btn-primary" onClick={() => startLesson(LESSONS[0].id)}>
            Start with {LESSONS[0].title} <Icon name="next" size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-chrome text-ink">
      {/* Top bar */}
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-edge bg-chrome px-2">
        <button className="btn !px-2" title="Toggle sidebar (Tab)" onClick={() => setSettings((s) => ({ ...s, sidebarOpen: !s.sidebarOpen }))}>
          <Icon name="sidebar" />
        </button>
        <div className="mr-2 flex items-center gap-1.5 text-sm font-semibold tracking-tight">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-cyan" />
          {!compact && <span>Line Gym</span>}
        </div>
        <nav className="flex items-center rounded-lg bg-panel p-0.5">
          {MODES.map((m) => (
            <button key={m.id} className={'btn ' + (mode === m.id ? 'btn-on' : '')} onClick={() => switchMode(m.id)}>
              <Icon name={m.icon} size={16} />
              {!compact && m.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-xs text-muted">
          {pointer && (
            <span className="hidden sm:inline tabular-nums" title="Last input device">
              {pointer.type === 'pen' ? `Pen · ${Math.round(pointer.pressure * 100)}% pressure${pointer.tilt ? ` · tilt ${Math.round(pointer.tilt)}°` : ''}` : pointer.type === 'mouse' ? 'Mouse' : pointer.type}
            </span>
          )}
          <span className={'flex items-center gap-1 ' + (streak > 0 ? 'text-amber' : '')} title={`Best streak: ${progress.streak.best} days`}>
            <Icon name="flame" size={16} /> {streak}
            {!compact && <span className="text-muted">day streak</span>}
          </span>
        </div>
      </header>

      <Toolbar
        compact={compact}
        tool={tool}
        onTool={setTool}
        size={ts.size}
        opacity={ts.opacity}
        color={ts.color}
        onSize={(n) => patchTool({ size: n })}
        onOpacity={(n) => patchTool({ opacity: n })}
        onColor={(c) => patchTool({ color: c })}
        layer={layer}
        onLayer={setLayer}
        pressureWidth={settings.pressureWidth}
        pressureOpacity={settings.pressureOpacity}
        pressureFeel={settings.pressureFeel}
        // Saved with the other settings; only strokes started afterwards use it.
        onPressureFeel={(f) => setSettings((s) => ({ ...s, pressureFeel: f }))}
        onPressureWidth={(b) => setSettings((s) => ({ ...s, pressureWidth: b }))}
        onPressureOpacity={(b) => setSettings((s) => ({ ...s, pressureOpacity: b }))}
        canUndo={history.undo}
        canRedo={history.redo}
        onUndo={undo}
        onRedo={redo}
        onClear={clearActive}
        onExport={exportPng}
        onCopy={copyImage}
        onSave={saveSketch}
        hasRef={!!activeRef}
        refVisible={vis.reference}
        onToggleRef={() => setVis((v) => ({ ...v, reference: !v.reference }))}
        // A null label removes the button outside the tracing studio or without a reference.
        memoryLabel={studyRefId ? studyLabel(study, studyNow) : null}
        onMemory={() => {
          // The label and the end time must start from the same instant.
          const now = Date.now();
          setStudyNow(now);
          if (studyRefId) setStudy((s) => pressStudy(s, studyRefId, now, studySeconds));
        }}
        // The chosen look length feeds the toolbar selector and the next press of the study button.
        studySeconds={studySeconds}
        onStudySeconds={setStudySeconds}
        // The length is fixed while the countdown runs.
        studyLocked={looking}
        grid={grid}
        onGrid={() => setGrid((g) => !g)}
        split={split}
        onSplit={() => setSplit((s) => !s)}
        moveRef={pointerMode.moveRef}
        onMoveRef={() => setMoveRefBtn((m) => !m)}
        guidesHidden={guidesHidden}
        onToggleGuides={() => setGuidesHidden((g) => !g)}
        hasGuides={hasGuides}
        ruler={settings.perspective.on}
        onRuler={() => patchPersp({ on: !settings.perspective.on })}
        canTimelapse={hasLog}
        onTimelapse={openTimelapse}
      />

      <div className="flex min-h-0 flex-1">
        {sidebarOpen && (
          <aside className={'flex shrink-0 flex-col overflow-y-auto border-r border-edge bg-panel ' + (compact ? 'w-60' : 'w-72')}>
            <div className="flex-1">{sidebar}</div>
            {activeRef && (
              <ReferencePanel
                title={activeRef.title}
                credit={activeRef.credit}
                view={refView}
                onView={setRefView}
                isSheet={!!activeRef.svg}
                sheetLayers={sheetLayers}
                onSheetLayers={setSheetLayers}
                onClose={() => loadRef(null)}
              />
            )}
            <PerspectivePanel value={settings.perspective} onChange={patchPersp} onCount={setPerspCount} onReset={() => setPerspCount(settings.perspective.count)} />
            <LayersPanel vis={vis} onVis={setVis} constructionOpacity={constructionOpacity} onConstructionOpacity={setConstructionOpacity} hasRef={!!activeRef} active={layer} onActive={setLayer} />
            <Section2 settings={settings} setSettings={setSettings} />
          </aside>
        )}
        {/* Flexes like the stage it wraps,
          * and anchors the measure overlay over it, split reference pane included. */}
        <div className="relative flex min-h-0 min-w-0 flex-1">
        <Stage
          brush={brush}
          events={events}
          onEngine={onEngine}
          activeRef={stageRef}
          refView={refView}
          onRefView={setRefView}
          // canHideRef also discards a stale hold while the effect cleanup is still pending.
          refVisible={stageRefVisible(vis.reference, refHeld && canHideRef, split, study.phase)}
          // A studied reference must vanish from the split pane too, not merely dim.
          refConcealed={study.phase === 'hidden'}
          sheetLayers={sheetLayers}
          split={split}
          grid={grid}
          guides={guides}
          // The finished-lesson view has no step to correct, so the last step's marks are not passed on.
          missed={run.complete ? undefined : run.current?.segments}
          guidesHidden={stageGuidesHidden(guidesHidden, guideHeld, mode, !!activeLesson)}
          demoStart={demoStart}
          onDemoDone={endDemo}
          moveRef={pointerMode.moveRef}
          panMode={pointerMode.panMode}
          view={canvasView}
          onView={setCanvasView}
          rotation={rotation}
          onRotation={setRotation}
          flipped={flipped}
          onFlip={() => setFlipped((f) => !f)}
          perspective={settings.perspective}
          onVanishingPoints={(vps) => patchPersp({ vps })}
          layerVisible={{ construction: vis.construction, ink: vis.ink }}
          constructionOpacity={constructionOpacity}
          topOverlay={topOverlay}
          bottomOverlay={bottomOverlay}
        />
        {/* Mounted only during a hold;
          * a timelapse or timed drill that starts mid-hold unmounts it too. */}
        {measuring && !timelapse && !(mode === 'drills' && drill.running) && <MeasureOverlay />}
        </div>
      </div>

      {timelapse && <TimelapsePlayer {...timelapse} onClose={() => setTimelapse(null)} />}
      {toast && <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs text-zinc-100 shadow-lg">{toast}</div>}
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          importFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
    </div>
  );
}

function Section2({ settings, setSettings }: { settings: Settings; setSettings: React.Dispatch<React.SetStateAction<Settings>> }) {
  return (
    <section className="px-3 py-3">
      <h3 className="label mb-2">Pen feel</h3>
      <label className="flex items-center gap-2 text-xs text-zinc-300">
        <span className="w-16 shrink-0">Smoothing</span>
        <input type="range" className="flex-1" min={0} max={0.85} step={0.05} value={settings.smoothing} onChange={(e) => setSettings((s) => ({ ...s, smoothing: +e.target.value }))} />
        <span className="w-10 text-right tabular-nums text-muted">{Math.round(settings.smoothing * 100)}%</span>
      </label>
      <p className="mt-2 text-[11px] leading-relaxed text-muted">
        Hotkeys: B brush · E eraser · [ ] size · + − zoom · 0 fit · R / Shift+R rotate · F flip · P perspective ruler (hold Shift to snap) · T timelapse · H reference · G guide · C clear · Tab sidebar · → next · Space move reference (or pan when zoomed) · 1/2 layer. Scroll to zoom; drag with the middle or right button, or the pen's side button, to pan.
      </p>
    </section>
  );
}
