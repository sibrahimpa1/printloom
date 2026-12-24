import type { DocSpec } from "../src/lib/doc/types";
import type { Kind } from "../src/lib/project-rules";
import type { SheetSpec } from "../src/lib/sheet/types";

export interface Project { id: string; kind: Kind; categorySlug: string; title: string; status: "ready"; spec: DocSpec | SheetSpec; version: number; editorState: Record<string, unknown> | null; updatedAt: Date; deletedAt: Date | null }
export interface Version { id: string; projectId: string; number: number; name: string | null; spec: DocSpec | SheetSpec; createdAt: Date }
export interface Asset { id: string; mime: string; width: number | null; height: number | null; data: Uint8Array }
interface Tables { projects: Project; versions: Version; assets: Asset; meta: { id: string; value: number } }
export type Table = keyof Tables;
const TABLES: Table[] = ["projects", "versions", "assets", "meta"];

export interface Store {
  get<T extends Table>(table: T, id: string): Promise<Tables[T] | undefined>;
  all<T extends Table>(table: T): Promise<Tables[T][]>;
  put<T extends Table>(table: T, row: Tables[T]): Promise<void>;
  remove(table: Table, id: string): Promise<void>;
  clear(): Promise<void>;
}

/** Used by the tests, and by browsers that refuse storage: the demo then works until the tab closes. */
export function memoryStore(): Store {
  const data = Object.fromEntries(TABLES.map((t) => [t, new Map()])) as { [T in Table]: Map<string, Tables[T]> };
  return {
    get: async (t, id) => structuredClone(data[t].get(id)) as never,
    all: async (t) => structuredClone([...data[t].values()]) as never,
    put: async (t, row) => void (data[t] as Map<string, unknown>).set(row.id, structuredClone(row)),
    remove: async (t, id) => void data[t].delete(id),
    clear: async () => TABLES.forEach((t) => data[t].clear()),
  };
}

const settled = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

async function browserStore(): Promise<Store> {
  const open = indexedDB.open("printloom-demo", 1);
  open.onupgradeneeded = () => TABLES.forEach((t) => open.result.createObjectStore(t, { keyPath: "id" }));
  const db = await settled(open);
  const write = (tables: Table[], work: (tx: IDBTransaction) => void) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(tables, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
    work(tx);
  });
  return {
    get: (t, id) => settled(db.transaction(t).objectStore(t).get(id)),
    all: (t) => settled(db.transaction(t).objectStore(t).getAll()),
    put: (t, row) => write([t], (tx) => tx.objectStore(t).put(row)),
    remove: (t, id) => write([t], (tx) => tx.objectStore(t).delete(id)),
    clear: () => write(TABLES, (tx) => TABLES.forEach((t) => tx.objectStore(t).clear())),
  };
}

export const openStore = () => browserStore().catch(memoryStore);
