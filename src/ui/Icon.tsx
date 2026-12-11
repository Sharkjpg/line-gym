// Tiny inline icon set (stroke icons on a 24-unit grid).
const P: Record<string, string> = {
  liner: 'M4 20l4-1L19 8l-3-3L5 16l-1 4zM14 7l3 3',
  pencil: 'M4 20l2-6L16 4l4 4-10 10-6 2zM14 6l4 4M6 14l4 4',
  bluepen: 'M12 3l3 7-3 11-3-11 3-7zM12 10v4',
  softEraser: 'M8 20h12M5 15l8-8 6 6-5 5H8l-3-3z',
  hardEraser: 'M8 20h12M4 14l9-9 7 7-7 7H9l-5-5zM9 10l6 6',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  eyeOff: 'M3 3l18 18M10.6 6.2A10 10 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.8M6.6 6.6C3.9 8.4 2 12 2 12s4 6 10 6c1.5 0 2.9-.4 4.1-1',
  grid: 'M4 4h16v16H4zM4 10h16M4 16h16M10 4v16M16 4v16',
  split: 'M4 4h16v16H4zM12 4v16',
  move: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3',
  flip: 'M12 3v18M8 7L3 12l5 5V7zM16 7l5 5-5 5V7z',
  sidebar: 'M4 4h16v16H4zM9 4v16',
  play: 'M7 4l13 8-13 8V4z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  skip: 'M5 4l10 8-10 8V4zM18 4v16',
  next: 'M9 5l7 7-7 7',
  prev: 'M15 5l-7 7 7 7',
  check: 'M4 12l5 5L20 6',
  retry: 'M4 4v6h6M20 20v-6h-6M5 15a7 7 0 0012 3M19 9A7 7 0 007 6',
  flame: 'M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-3 2-4 2-7 1.5 1 2 2 2 3 1-2 1-4 1-6z',
  upload: 'M12 20V9M7 14l5-5 5 5M5 4h14',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9.5a1.5 1.5 0 100-.01',
  lesson: 'M4 5l8-3 8 3-8 3-8-3zM4 5v6l8 3 8-3V5M12 8v12',
  library: 'M4 4h5v16H4zM10 4h4v16h-4zM15 5l4-1 2 15-4 1z',
  timer: 'M12 8v5l3 2M9 2h6M12 22a8 8 0 100-16 8 8 0 000 16z',
  brush: 'M4 20c3 0 5-2 5-4l-2-2c-2 0-3 2-3 6zM9 14L20 3l1 1L10 15',
  close: 'M6 6l12 12M18 6L6 18',
  layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
  contrast: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 3v18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  reset: 'M4 12a8 8 0 108-8H8M8 1L5 4l3 3',
  rotL: 'M4 4v5h5M4.6 9A8 8 0 1112 20',
  rotR: 'M20 4v5h-5M19.4 9A8 8 0 1012 20',
  ruler: 'M3 20L12 5l9 15M12 5v15M7.5 12.5h9',
  film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4',
  review: 'M4 19h16M6 16V9M10 16V5M14 16v-4M18 16v-7',
};

export function Icon({ name, size = 18, className = '' }: { name: keyof typeof P | string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={P[name] ?? ''} />
    </svg>
  );
}
