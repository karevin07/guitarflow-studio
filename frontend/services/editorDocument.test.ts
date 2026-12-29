import { describe, expect, it } from 'vitest';
import { documentFingerprint, documentFromSong, documentPayload, cloneDocument } from './editorDocument';
import { GuitarSong } from '../types';

const song = (): GuitarSong => ({
  id: '1', title: '晴天練習', lastModified: 1, artist: '作者', favorite: true,
  transposeOffset: 0, customChords: [], voicingPlan: {}, form: [{ section: 0, repeat: 2 }],
  sections: [{ id: '10', title: '主歌', capo: 0, measures: [Array.from({ length: 6 }, () => Array(16).fill('-'))], chords: [Array(16).fill(null)], lyrics: [Array(16).fill(null)] }],
});

describe('editor document', () => {
  it('keeps content separate from library metadata and translates the play order', () => {
    const document = documentFromSong(song());
    expect(document).not.toHaveProperty('artist');
    expect(document).not.toHaveProperty('favorite');
    expect(documentPayload(document).form).toEqual([{ section: 0, repeat: 2 }]);
  });
  it('compares musical content across server assigned section IDs and defaults', () => {
    const original = documentFromSong(song());
    const assigned = song();
    assigned.sections[0].id = '999';
    assigned.sections[0].timeSignature = [4, 4];
    assigned.sections[0].pattern = '';
    expect(documentFingerprint(original)).toBe(documentFingerprint(documentFromSong(assigned)));
  });
  it('detects new input while a saved snapshot remains immutable', () => {
    const live = documentFromSong(song());
    const submitted = cloneDocument(live);
    live.sections[0].lyrics[0][0] = '新的歌詞';
    expect(submitted.sections[0].lyrics[0][0]).toBeNull();
    expect(documentFingerprint(live)).not.toBe(documentFingerprint(submitted));
  });
  it('includes every editable content field in dirty detection', () => {
    const original = documentFromSong(song());
    const changes = [
      { title: '新名稱' }, { bpm: 120 }, { transposeOffset: 2 }, { form: [] },
      { customChords: [{ name: 'C', frets: [0, 1, 0, 2, 3, null] }] },
      { voicingPlan: { C: { position: 'high' as const } } },
    ];
    for (const change of changes) expect(documentFingerprint({ ...original, ...change })).not.toBe(documentFingerprint(original));
  });
});
