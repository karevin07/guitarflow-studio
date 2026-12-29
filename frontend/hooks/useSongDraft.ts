import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorDocument, cloneDocument, documentFingerprint } from '../services/editorDocument';
import { SongDraft, createDraftId, draftIsDifferent, listDrafts, removeDraft, writeDraft } from '../services/drafts';

interface DraftContext {
  userId: string;
  songId: string;
  baseModified: number;
  baseline: EditorDocument;
}

export const useSongDraft = (context: DraftContext | null, document: EditorDocument, dirty: boolean) => {
  const [pending, setPending] = useState<SongDraft[]>([]);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const tab = useRef(createDraftId());
  const epoch = useRef(0);
  const latest = useRef({ context, document, dirty });
  latest.current = { context, document, dirty };
  const ownDraft = useRef<SongDraft | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const identity = context ? `${context.userId}:${context.songId}` : '';

  useEffect(() => {
    const generation = ++epoch.current;
    setReady(false);
    setPending([]);
    setStatus('idle');
    ownDraft.current = null;
    if (!context) return;
    void queue.current.catch(() => {}).then(() => listDrafts(context.userId, context.songId)).then(drafts => {
      if (epoch.current !== generation) return;
      setPending(drafts.filter(draft => draftIsDifferent(draft, context.baseline)));
      setReady(true);
    }).catch(() => {
      if (epoch.current === generation) { setStatus('error'); setReady(true); }
    });
    return () => { epoch.current++; };
  }, [identity]); // The saved baseline changes after a save, not when opening another song.

  const persist = useCallback(() => {
    const state = latest.current;
    if (!state.context || !state.dirty) return;
    const generation = epoch.current;
    const draft: SongDraft = {
      key: `${state.context.userId}:${state.context.songId}:${tab.current}`,
      schema: 1, userId: state.context.userId, songId: state.context.songId,
      baseModified: state.context.baseModified, updatedAt: Date.now(), revision: createDraftId(),
      document: cloneDocument(state.document),
    };
    ownDraft.current = draft;
    queue.current = queue.current.catch(() => {}).then(() => writeDraft(draft)).then(() => {
      if (epoch.current === generation) setStatus('saved');
    }).catch(() => { if (epoch.current === generation) setStatus('error'); });
  }, []);

  const fingerprint = documentFingerprint(document);
  const blocked = !ready || pending.length > 0;
  useEffect(() => {
    if (!blocked && dirty) persist();
    if (!blocked && !dirty && ownDraft.current) {
      const draft = ownDraft.current;
      ownDraft.current = null;
      queue.current = queue.current.catch(() => {}).then(() => removeDraft(draft.key, draft.revision));
      void queue.current.catch(() => setStatus('error'));
    }
  }, [identity, fingerprint, dirty, blocked, persist]);

  useEffect(() => {
    const flush = () => { if (!blocked) persist(); };
    window.addEventListener('pagehide', flush);
    documentThis().addEventListener('visibilitychange', flush);
    return () => { window.removeEventListener('pagehide', flush); documentThis().removeEventListener('visibilitychange', flush); };
  }, [blocked, persist]);

  const settle = useCallback(async (draft: SongDraft) => {
    // The exact revision is removed; another tab's newer content is never deleted.
    try { await removeDraft(draft.key, draft.revision); }
    catch { setStatus('error'); }
    setPending(current => current.filter(item => item.key !== draft.key || item.revision !== draft.revision));
  }, []);

  const acknowledgeSave = useCallback((saved: EditorDocument) => {
    const draft = ownDraft.current;
    if (!draft || draftIsDifferent(draft, saved)) return;
    queue.current = queue.current.catch(() => {}).then(() => removeDraft(draft.key, draft.revision));
    void queue.current.catch(() => setStatus('error'));
  }, []);

  return { pending: pending[0] ?? null, blocked, status, settle, acknowledgeSave };
};

// Avoid shadowing the browser document with the editor document argument.
const documentThis = () => window.document;
