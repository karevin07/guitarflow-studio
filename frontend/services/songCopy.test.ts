import { describe, expect, it } from 'vitest';
import { copySection, copySongData } from './songCopy';
import type { GuitarSong } from '../types';

const source: GuitarSong = {
  id: '1', title: '練習曲', createdAt: 1, lastModified: 2, artist: '作者', originalKey: 'C',
  favorite: true, tags: ['練習'], melodyRange: { low: 60, high: 72 }, bpm: 95, transposeOffset: 2,
  customChords: [{ name: 'C', frets: [0, 1, 0, 2, 3, null] }], voicingPlan: { C: { position: 'low' } },
  sections: [{ id: '10', title: '主歌', capo: 2, timeSignature: [3, 4], pattern: 'D D U', measures: [[['3']]], chords: [['C']], lyrics: [['原創歌詞']] }],
  form: [{ section: 0, repeat: 2 }],
};

describe('song and section copies', () => {
  it('copies all writable fields without carrying server identity or unknown fields', () => {
    const copy = copySongData({ ...source, owner: 'private', driveFileId: 'old' } as GuitarSong, '  副本  ');
    expect(copy).not.toHaveProperty('id');
    expect(copy).not.toHaveProperty('createdAt');
    expect(copy).not.toHaveProperty('lastModified');
    expect(copy).not.toHaveProperty('owner');
    expect(copy).not.toHaveProperty('driveFileId');
    expect(copy.title).toBe('副本');
    expect(copy.sections[0].id).not.toBe('10');
    expect(copy.form).toEqual(source.form);
    expect(copy.melodyRange).toEqual(source.melodyRange);
    copy.sections[0].lyrics[0][0] = '修改';
    copy.customChords[0].frets[0] = 5;
    copy.voicingPlan.C.position = 'high';
    copy.tags!.push('副本');
    expect(source.sections[0].lyrics[0][0]).toBe('原創歌詞');
    expect(source.customChords[0].frets[0]).toBe(0);
    expect(source.voicingPlan.C.position).toBe('low');
    expect(source.tags).toEqual(['練習']);
  });
  it('preserves section details and creates distinct deep copies', () => {
    const a = copySection(source.sections[0]);
    const b = copySection(source.sections[0]);
    expect(a.id).not.toBe(b.id);
    expect({ ...a, id: '10', title: '主歌' }).toEqual(source.sections[0]);
    a.measures[0][0][0] = '7';
    expect(source.sections[0].measures[0][0][0]).toBe('3');
    expect(b.measures[0][0][0]).toBe('3');
  });
});
