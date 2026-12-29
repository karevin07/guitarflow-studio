import { EditorDocument, cloneDocument } from './editorDocument';

export interface EditorHistory {
  entries: EditorDocument[];
  index: number;
  group: string | null;
  changedAt: number;
}

export type EditorHistoryAction =
  | { type: 'load'; document: EditorDocument }
  | { type: 'change'; apply: (document: EditorDocument) => EditorDocument; group?: string; now: number }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reconcile'; ids: Array<[string, string]> };

export const createEditorHistory = (document: EditorDocument): EditorHistory => ({
  entries: [cloneDocument(document)], index: 0, group: null, changedAt: 0,
});

/** One pure reducer keeps content changes and history updates atomic. */
export const editorHistoryReducer = (state: EditorHistory, action: EditorHistoryAction): EditorHistory => {
  if (action.type === 'load') return createEditorHistory(action.document);
  if (action.type === 'undo' || action.type === 'redo') return {
    ...state, index: Math.max(0, Math.min(state.entries.length - 1, state.index + (action.type === 'undo' ? -1 : 1))), group: null,
  };
  if (action.type === 'reconcile') {
    const ids = new Map(action.ids);
    return { ...state, entries: state.entries.map(entry => ({
      ...entry,
      sections: entry.sections.map(section => ({ ...section, id: ids.get(section.id) ?? section.id })),
      form: entry.form.map(step => ({ ...step, sectionId: ids.get(step.sectionId) ?? step.sectionId })),
    })), group: null };
  }
  const next = action.apply(cloneDocument(state.entries[state.index]));
  if (JSON.stringify(next) === JSON.stringify(state.entries[state.index])) return state;
  const grouped = action.group && action.group === state.group && action.now - state.changedAt < 700
    && state.index > 0 && state.index === state.entries.length - 1;
  const entries = state.entries.slice(0, grouped ? state.index : state.index + 1);
  entries.push(cloneDocument(next));
  // Keep the established 50-step bound without mutating a prior snapshot.
  if (entries.length > 51) entries.shift();
  return { entries, index: entries.length - 1, group: action.group ?? null, changedAt: action.now };
};
