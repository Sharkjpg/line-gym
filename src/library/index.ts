// Bundled reference library: photos (public domain / CC0) and multi-layer SVG
// construction sheets, all under /assets and resolved to local URLs at build time.
import manifest from '../../assets/references/manifest.json';

export const REF_CATEGORIES = [
  'Hands & Anatomy',
  'Heads & Portraits',
  'Full-Body Poses & Gesture',
  'Animals',
  'Vehicles & Mechanical',
  'Architecture & Perspective',
  'Tanks, Warplanes & Warships',
] as const;

export type RefCategory = (typeof REF_CATEGORIES)[number] | 'My Imports';

export interface RefItem {
  id: string;
  title: string;
  category: RefCategory;
  kind: 'photo' | 'sheet' | 'import';
  url: string;
  /** Inline SVG markup for construction sheets (enables per-layer toggles). */
  svg?: string;
  credit?: string;
}

interface ManifestEntry {
  id: string;
  file: string;
  title: string;
  category: RefCategory;
  kind: 'photo' | 'sheet';
  author?: string;
  license?: string;
}

const urls = import.meta.glob<string>('../../assets/references/**/*.{jpg,jpeg,png,webp,svg}', { eager: true, query: '?url', import: 'default' });
const sheetUrls = import.meta.glob<string>('../../assets/sheets/*.svg', { eager: true, query: '?url', import: 'default' });
const sheetRaw = import.meta.glob<string>('../../assets/sheets/*.svg', { eager: true, query: '?raw', import: 'default' });

function resolve(file: string): { url?: string; svg?: string } {
  if (file.startsWith('sheets/')) {
    const key = '../../assets/' + file;
    return { url: sheetUrls[key], svg: sheetRaw[key] };
  }
  return { url: urls['../../assets/references/' + file] };
}

export const LIBRARY: RefItem[] = (manifest as ManifestEntry[])
  .map((m) => {
    const r = resolve(m.file);
    return {
      id: m.id,
      title: m.title,
      category: m.category,
      kind: m.kind,
      url: r.url ?? '',
      svg: r.svg,
      credit: m.author ? `${m.author}${m.license ? ' · ' + m.license : ''}` : m.license,
    } satisfies RefItem;
  })
  .filter((r) => r.url);
