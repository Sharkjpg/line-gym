import type { LogEntry } from '../engine/types';

// Minimal IndexedDB wrapper for binary data: imported references and saved sketches.

export interface ImportedRef {
  id: string;
  name: string;
  blob: Blob;
  addedAt: number;
}

export interface SavedSketch {
  id: string;
  name: string;
  png: Blob;
  createdAt: number;
  lessonId?: string;
  /** Stroke history for the timelapse (sketches saved from 1.2 on). */
  timelapse?: LogEntry[];
}

const DB_NAME = 'linegym';
const STORES = ['imports', 'sketches'] as const;
type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const db = {
  putImport: (r: ImportedRef) => tx('imports', 'readwrite', (s) => s.put(r)),
  listImports: async () => ((await tx('imports', 'readonly', (s) => s.getAll())) as ImportedRef[]).sort((a, b) => b.addedAt - a.addedAt),
  deleteImport: (id: string) => tx('imports', 'readwrite', (s) => s.delete(id)),
  putSketch: (r: SavedSketch) => tx('sketches', 'readwrite', (s) => s.put(r)),
  listSketches: async () => ((await tx('sketches', 'readonly', (s) => s.getAll())) as SavedSketch[]).sort((a, b) => b.createdAt - a.createdAt),
  deleteSketch: (id: string) => tx('sketches', 'readwrite', (s) => s.delete(id)),
};

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
