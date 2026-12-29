import { describe, expect, it } from 'vitest';
import { pasteBars, previewPaste, rangeError, replaceChord } from './bulkEdit';
import type { TabSection } from '../types';

const section = (): TabSection => ({ id: 'a', title: '主歌', capo: 2, pattern: 'D D U', timeSignature: [3, 4],
  measures: Array.from({ length: 3 }, () => Array.from({ length: 6 }, () => Array(16).fill('3'))),
  chords: [['C', 'Cmaj7', 'C/G'], ['C'], ['Am']], lyrics: [['原文'], ['保留'], ['尾句']] });

describe('bulk lyrics and chord editing', () => {
  it('parses inline multilingual lyrics and repeats using the existing importer', () => {
    const preview = previewPaste('[C]沿著海岸 [G]walking home\n[Am]慢慢走 [F]stay with me');
    expect(preview.errors).toEqual([]);
    expect(preview.bars).toHaveLength(4);
    expect(preview.bars[0].lyrics[0]).toBe('沿著海岸');
    expect(preview.bars[1].lyrics[0]).toBe('walking home');
    const repeated = previewPaste('主歌\nC G\n原創 歌詞\n回主歌 x2');
    expect(repeated.bars).toHaveLength(6);
    expect(repeated.bars[0]).toEqual(repeated.bars[2]);
  });
  it('blocks unknown chords and unreadable or excessive input', () => {
    expect(previewPaste('[C]歌詞 [Hmaj9]不明').errors).toContain('無法辨識和弦：Hmaj9');
    expect(previewPaste('沒有和弦的說明').errors).toHaveLength(1);
    expect(previewPaste('').bars).toEqual([]);
    expect(previewPaste('x'.repeat(100001)).errors).toHaveLength(1);
    expect(previewPaste('[C]歌詞\n'.repeat(501)).errors).toContain('一次最多貼上 500 小節，請分批操作。');
  });
  it('inserts or replaces the specified range while preserving all other data', () => {
    const original = section();
    const bars = previewPaste('[G]新歌詞').bars;
    const inserted = pasteBars(original, bars, { mode: 'insert', start: 1, end: 1 });
    expect(inserted.measures).toHaveLength(4);
    expect(inserted.chords).toEqual([original.chords[0], bars[0].chords, ...original.chords.slice(1)]);
    expect(inserted.measures[1].flat().every(cell => cell === '-')).toBe(true);
    const replaced = pasteBars(original, bars, { mode: 'replace', start: 2, end: 3 });
    expect(replaced.measures).toHaveLength(2);
    expect(replaced.measures[0]).toEqual(original.measures[0]);
    expect(replaced.capo).toBe(2);
    expect(replaced.pattern).toBe('D D U');
    replaced.lyrics[1][0] = '另一版';
    expect(bars[0].lyrics[0]).toBe('新歌詞');
    expect(original.lyrics).toEqual([['原文'], ['保留'], ['尾句']]);
  });
  it('checks both range boundaries and supports inserting at the start or end', () => {
    const original = section();
    for (const start of [0, 3]) expect(rangeError(original, { mode: 'insert', start, end: 1 })).toBeNull();
    for (const start of [-1, 4, NaN, 1.5]) expect(rangeError(original, { mode: 'insert', start, end: 1 })).not.toBeNull();
    expect(rangeError(original, { mode: 'replace', start: 2, end: 1 })).not.toBeNull();
    expect(() => pasteBars(original, previewPaste('[C]歌詞').bars, { mode: 'replace', start: 0, end: 2 })).toThrow();
  });
  it('replaces exact symbols in the chosen scope without changing notes or locks', () => {
    const a = section(); const b = { ...section(), id: 'b' };
    const local = replaceChord([a, b], 'a', 'C', 'Dm');
    expect(local.count).toBe(2);
    expect(local.sections[0].chords[0]).toEqual(['Dm', 'Cmaj7', 'C/G']);
    expect(local.sections[0].measures).toBe(a.measures);
    expect(local.sections[1]).toBe(b);
    expect(replaceChord([a, b], null, 'C', 'G/B').count).toBe(4);
    expect(replaceChord([a], null, 'C', 'H').count).toBe(0);
    expect(replaceChord([a], null, 'C', 'C').count).toBe(0);
    expect(a.chords[0][0]).toBe('C');
  });
});
