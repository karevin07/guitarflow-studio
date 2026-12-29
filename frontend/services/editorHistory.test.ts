import { describe, expect, it } from 'vitest';
import { createEditorHistory, editorHistoryReducer, EditorHistory } from './editorHistory';
import { EditorDocument, documentFingerprint } from './editorDocument';

const document = (): EditorDocument => ({
  title: '練習曲', sections: [{ id: 'a', title: '主歌', capo: 0, measures: [Array.from({ length: 6 }, () => Array(16).fill('-'))], chords: [Array(16).fill(null)], lyrics: [Array(16).fill(null)] }],
  customChords: [], voicingPlan: {}, transposeOffset: 0, bpm: 90, form: [{ sectionId: 'a', repeat: 1 }],
});
const change = (state: EditorHistory, apply: (doc: EditorDocument) => EditorDocument, now = 1000, group?: string) =>
  editorHistoryReducer(state, { type: 'change', apply, now, group });
const current = (state: EditorHistory) => state.entries[state.index];

describe('full editor history', () => {
  it('undoes and redoes every content field without losing section IDs', () => {
    const original = document();
    const changes: Array<Partial<EditorDocument>> = [
      { title: '新名稱' }, { transposeOffset: 3 }, { bpm: 125 },
      { form: [{ sectionId: 'a', repeat: 3 }] },
      { voicingPlan: { C: { position: 'high' } } },
      { customChords: [{ name: 'C', frets: [0, 1, 0, 2, 3, null] }] },
      { sections: [{ ...original.sections[0], capo: 2 }] },
    ];
    for (const update of changes) {
      let state = change(createEditorHistory(original), doc => ({ ...doc, ...update }));
      const modified = current(state);
      state = editorHistoryReducer(state, { type: 'undo' });
      expect(current(state)).toEqual(original);
      state = editorHistoryReducer(state, { type: 'redo' });
      expect(current(state)).toEqual(modified);
      expect(current(state).sections[0].id).toBe('a');
    }
  });
  it('groups rapid title input, starts new groups after a pause, and drops redo after branching', () => {
    let state = createEditorHistory(document());
    state = change(state, doc => ({ ...doc, title: '一' }), 1000, 'title');
    state = change(state, doc => ({ ...doc, title: '一二' }), 1100, 'title');
    expect(state.entries).toHaveLength(2);
    state = change(state, doc => ({ ...doc, title: '一二三' }), 2000, 'title');
    expect(state.entries).toHaveLength(3);
    state = editorHistoryReducer(state, { type: 'undo' });
    state = change(state, doc => ({ ...doc, bpm: 80 }));
    state = editorHistoryReducer(state, { type: 'redo' });
    expect(current(state).title).toBe('一二');
    expect(current(state).bpm).toBe(80);
  });
  it('protects earlier nested snapshots even when a helper mutates its working copy', () => {
    const original = document();
    const state = change(createEditorHistory(original), doc => {
      doc.sections[0].measures[0][0][0] = '7';
      doc.sections[0].lyrics[0][0] = '歌詞';
      return doc;
    });
    expect(state.entries[0]).toEqual(original);
    expect(original.sections[0].measures[0][0][0]).toBe('-');
    expect(current(state).sections[0].measures[0][0][0]).toBe('7');
  });
  it('reconciles server IDs across every entry without changing content or clearing history', () => {
    let state = change(createEditorHistory(document()), doc => ({ ...doc, bpm: 110 }));
    const fingerprint = documentFingerprint(current(state));
    state = editorHistoryReducer(state, { type: 'reconcile', ids: [['a', '42']] });
    expect(state.entries).toHaveLength(2);
    for (const entry of state.entries) {
      expect(entry.sections[0].id).toBe('42');
      expect(entry.form[0].sectionId).toBe('42');
    }
    expect(documentFingerprint(current(state))).toBe(fingerprint);
    state = editorHistoryReducer(state, { type: 'undo' });
    expect(current(state).bpm).toBe(90);
  });
  it('treats a batch as one undo and clears history when another song opens', () => {
    let state = change(createEditorHistory(document()), doc => ({ ...doc, transposeOffset: 2, sections: doc.sections.map(section => ({ ...section, capo: 3 })) }));
    state = editorHistoryReducer(state, { type: 'undo' });
    expect(current(state).transposeOffset).toBe(0);
    expect(current(state).sections[0].capo).toBe(0);
    state = editorHistoryReducer(state, { type: 'load', document: { ...document(), title: '另一首' } });
    expect(state.index).toBe(0);
    expect(state.entries).toHaveLength(1);
  });
  it('ignores no-op changes and bounds retained history', () => {
    let state = createEditorHistory(document());
    expect(change(state, doc => doc)).toBe(state);
    for (let bpm = 100; bpm < 170; bpm++) state = change(state, doc => ({ ...doc, bpm }));
    expect(state.entries).toHaveLength(51);
    expect(state.index).toBe(50);
  });
});
