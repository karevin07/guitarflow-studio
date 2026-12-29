import { EditorDocument, documentFingerprint } from './editorDocument';

export interface SongDraft {
  key: string;
  schema: 1;
  userId: string;
  songId: string;
  revision: string;
  baseModified: number;
  updatedAt: number;
  document: EditorDocument;
}

const DB_NAME = 'guitarflow-local-drafts';
const STORE = 'drafts';
let database: Promise<IDBDatabase> | undefined;

/** Draft IDs are not credentials; HTTP private-network access also needs to work. */
export const createDraftId = (): string => globalThis.crypto?.randomUUID?.()
  ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const openDatabase = (): Promise<IDBDatabase> => {
  if (!database) database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: 'key' });
      store.createIndex('song', ['userId', 'songId']);
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); database = undefined; };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Draft database is blocked'));
  }).catch(error => { database = undefined; throw error; });
  return database;
};

const transaction = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore, result: (value: T) => void) => void): Promise<T> => {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    let value: T;
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Draft transaction aborted'));
    action(tx.objectStore(STORE), result => { value = result; });
  });
};

export const writeDraft = (draft: SongDraft): Promise<void> => transaction('readwrite', store => { store.put(draft); });

export const listDrafts = (userId: string, songId: string): Promise<SongDraft[]> => transaction('readonly', (store, result) => {
  const request = store.index('song').getAll([userId, songId]);
  request.onsuccess = () => result((request.result as SongDraft[]).filter(draft => {
    if (draft.schema !== 1 || !draft.document || typeof draft.revision !== 'string') return false;
    try { documentFingerprint(draft.document); return true; } catch { return false; }
  }).sort((a, b) => b.updatedAt - a.updatedAt));
});

/** Compare inside one transaction; a response may only remove its own revision. */
export const removeDraft = (key: string, revision: string): Promise<void> => transaction('readwrite', store => {
  const request = store.get(key);
  request.onsuccess = () => {
    if (request.result?.revision === revision) store.delete(key);
  };
});

export const draftIsDifferent = (draft: SongDraft, document: EditorDocument): boolean =>
  documentFingerprint(draft.document) !== documentFingerprint(document);
