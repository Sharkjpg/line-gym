// Timelapse: replays a drawing's history stroke by stroke, and can save the replay as a WebM video.
//
// The pause between strokes is shortened to GAP so a long session plays back
// quickly; within a stroke the pen's real timing is kept, then the whole
// replay is sped up to the chosen length.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderStrokeFull } from '../engine/brushes';
import { buildSchedule } from '../engine/timelapse';
import { DOC_H, DOC_W, LayerId, LogEntry, Stroke, TOOL_INFO } from '../engine/types';
import { Icon } from './Icon';

const BG = '#16161a';

/** The stroke as it was `elapsed` ms after it started. */
function partial(s: Stroke, elapsed: number, dur: number): Stroke {
  const pts = s.points;
  const timed = pts.length > 1 && pts[pts.length - 1].t != null;
  let n: number;
  if (timed) {
    n = 0;
    while (n < pts.length && (pts[n].t ?? 0) <= elapsed) n++;
  } else {
    n = Math.ceil((elapsed / dur) * pts.length);
  }
  return { ...s, points: pts.slice(0, Math.max(1, Math.min(pts.length, n))) };
}

const LENGTHS = [
  { id: 10, label: '10 s' },
  { id: 20, label: '20 s' },
  { id: 40, label: '40 s' },
  { id: 0, label: 'Real pace' },
];

// Replay and WebM share this canvas. Saved logs omit both layer opacities.
export function TimelapsePlayer({ log, title, constructionOpacity, inkOpacity, onClose }: {
  log: LogEntry[]; title: string; constructionOpacity?: number; inkOpacity?: number; onClose: () => void;
}) {
  const { events, total } = useMemo(() => buildSchedule(log), [log]);
  const strokeCount = useMemo(() => log.filter((e) => e.kind === 'stroke').length, [log]);
  const [length, setLength] = useState(20);
  const speed = length === 0 ? 1 : Math.max(1, total / (length * 1000));
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [recording, setRecording] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const W = 1200;
  const H = Math.round((W * DOC_H) / DOC_W);

  // Offscreen layer canvases holding every stroke finished so far.
  const st = useRef<{ layers: Record<LayerId, HTMLCanvasElement>; scratch: HTMLCanvasElement; tmp: HTMLCanvasElement; done: number } | null>(null);
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  };
  if (!st.current) st.current = { layers: { construction: mk(), ink: mk() }, scratch: mk(), tmp: mk(), done: 0 };

  const k = W / DOC_W;
  const paintPen = (target: HTMLCanvasElement, s: Stroke) => {
    const { scratch } = st.current!;
    const sc = scratch.getContext('2d')!;
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.clearRect(0, 0, W, H);
    sc.setTransform(k, 0, 0, k, 0, 0);
    renderStrokeFull(sc, s);
    const ctx = target.getContext('2d')!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = s.opacity;
    ctx.drawImage(scratch, 0, 0);
    ctx.restore();
  };
  const paint = (target: HTMLCanvasElement, s: Stroke) => {
    if (TOOL_INFO[s.tool].eraser) {
      const ctx = target.getContext('2d')!;
      ctx.save();
      ctx.setTransform(k, 0, 0, k, 0, 0);
      renderStrokeFull(ctx, s);
      ctx.restore();
    } else paintPen(target, s);
  };

  const draw = useCallback(
    (time: number) => {
      const S = st.current!;
      // Going backwards (restart or scrubbing): rebuild from the start.
      const finished = events.findIndex((e) => e.start + e.dur > time);
      const upto = finished < 0 ? events.length : finished;
      if (upto < S.done) {
        for (const c of Object.values(S.layers)) c.getContext('2d')!.clearRect(0, 0, W, H);
        S.done = 0;
      }
      for (; S.done < upto; S.done++) {
        const e = events[S.done].entry;
        if (e.kind === 'clear') S.layers[e.layer].getContext('2d')!.clearRect(0, 0, W, H);
        else paint(S.layers[e.stroke.layer], e.stroke);
      }
      const cur = events[upto];
      const live = cur && cur.entry.kind === 'stroke' && time >= cur.start ? partial(cur.entry.stroke, time - cur.start, cur.dur) : null;

      const out = canvasRef.current?.getContext('2d');
      if (!out) return;
      out.setTransform(1, 0, 0, 1, 0, 0);
      out.globalAlpha = 1;
      out.fillStyle = BG;
      out.fillRect(0, 0, W, H);
      for (const id of ['construction', 'ink'] as LayerId[]) {
        let src = S.layers[id];
        if (live && live.layer === id) {
          // Draw the stroke in progress on a copy of its layer.
          const tc = S.tmp.getContext('2d')!;
          tc.setTransform(1, 0, 0, 1, 0, 0);
          tc.globalAlpha = 1;
          tc.globalCompositeOperation = 'source-over';
          tc.clearRect(0, 0, W, H);
          tc.drawImage(src, 0, 0);
          paint(S.tmp, live);
          src = S.tmp;
        }
        // Fade the whole layer after erasing and blending strokes. Preserve an explicit zero.
        out.globalAlpha = (id === 'construction' ? constructionOpacity : inkOpacity) ?? 1;
        out.drawImage(src, 0, 0);
      }
      out.globalAlpha = 1;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, constructionOpacity, inkOpacity]
  );

  // Playback clock.
  const tRef = useRef(0);
  tRef.current = t;
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const nt = Math.min(total, tRef.current + (now - last) * speed);
      last = now;
      tRef.current = nt;
      setT(nt);
      if (nt >= total) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, total]);

  useEffect(() => draw(t), [t, draw]);

  const play = () => {
    if (t >= total) setT(0);
    setPlaying((p) => !p || t >= total);
  };

  // Save a video: replay from the start while recording the canvas.
  const recRef = useRef<MediaRecorder | null>(null);
  const saveVideo = () => {
    const c = canvasRef.current;
    if (!c || recording || typeof MediaRecorder === 'undefined') return;
    const stream = c.captureStream(30);
    const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
    const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 6_000_000 } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      setRecording(false);
      stream.getTracks().forEach((tr) => tr.stop());
      const blob = new Blob(chunks, { type: 'video/webm' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `linegym-timelapse-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };
    recRef.current = rec;
    setRecording(true);
    setT(0);
    tRef.current = 0;
    draw(0);
    rec.start(250);
    setPlaying(true);
  };
  // Stop recording a second after the replay ends, so the finished drawing holds on screen.
  useEffect(() => {
    if (!recording || playing || t < total) return;
    const id = window.setTimeout(() => recRef.current?.state === 'recording' && recRef.current.stop(), 1000);
    return () => window.clearTimeout(id);
  }, [recording, playing, t, total]);
  useEffect(() => () => void (recRef.current?.state === 'recording' && recRef.current.stop()), []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !recording) onClose();
      if (e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (!recording) play();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  const secs = (ms: number) => {
    const s = Math.round(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onPointerDown={(e) => e.target === e.currentTarget && !recording && onClose()}>
      <div className="flex max-h-full w-full max-w-5xl flex-col gap-3 rounded-xl border border-edge bg-panel p-4 shadow-2xl">
        <div className="flex items-center gap-2">
          <Icon name="film" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-zinc-100">Timelapse · {title}</div>
            <div className="text-[11px] text-muted">
              {strokeCount} strokes · replay {secs(total / speed)}
            </div>
          </div>
          <button className="btn !p-1" title="Close (Esc)" onClick={onClose} disabled={recording}>
            <Icon name="close" />
          </button>
        </div>
        <canvas ref={canvasRef} width={W} height={H} className="h-auto max-h-[70vh] w-full rounded-md object-contain ring-1 ring-edge" style={{ background: BG }} />
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" onClick={play} disabled={recording} title="Play / pause (Space)">
            <Icon name={playing ? 'pause' : 'play'} size={16} /> {playing ? 'Pause' : t >= total ? 'Replay' : 'Play'}
          </button>
          <input
            type="range"
            className="min-w-40 flex-1"
            min={0}
            max={total}
            step={1}
            value={t}
            disabled={recording}
            onChange={(e) => {
              setPlaying(false);
              setT(+e.target.value);
            }}
            aria-label="Timelapse position"
          />
          <span className="w-20 text-right text-xs tabular-nums text-muted">
            {secs(t / speed)} / {secs(total / speed)}
          </span>
          <div className="flex gap-1" title="Replay length">
            {LENGTHS.map((l) => (
              <button key={l.id} className={'chip ' + (length === l.id ? 'chip-on' : '')} disabled={recording} onClick={() => setLength(l.id)}>
                {l.label}
              </button>
            ))}
          </div>
          <button className="btn" onClick={saveVideo} disabled={recording || typeof MediaRecorder === 'undefined'} title="Record the replay and save it as a WebM video">
            <Icon name="download" size={16} /> {recording ? 'Recording…' : 'Save video'}
          </button>
        </div>
      </div>
    </div>
  );
}
