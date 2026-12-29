import { parseChord } from '../music-theory';
import { TabSection } from '../types';
import { ImportedBar, parseChordSheet } from './chordSheetImport';

export interface PasteRange { mode: 'insert' | 'replace'; start: number; end: number }
export interface PastePreview { bars: ImportedBar[]; errors: string[] }

/** Reuse the import parser, including repeats, without importing song metadata. */
export const previewPaste = (text: string): PastePreview => {
  if (!text.trim()) return { bars: [], errors: [] };
  if (text.length > 100_000) return { bars: [], errors: ['內容過長，請分批貼上。'] };
  const inline = /\[[A-GH][^\]\s]*\]/.test(text);
  const result = parseChordSheet(inline ? `{title: 批次貼上}\n${text}` : text);
  const order = result.form.length ? result.form : result.sections.map((_, section) => ({ section, repeat: 1 }));
  const bars = order.flatMap(step => Array.from({ length: step.repeat }, () => result.sections[step.section]?.bars ?? []).flat());
  const errors = [
    ...result.unknownChords.map(chord => `無法辨識和弦：${chord}`),
    ...result.unknownPatterns.map(pattern => `無法辨識伴奏：${pattern}`),
  ];
  if (!bars.length) errors.push('找不到小節。請使用和弦加歌詞，或 [C]歌詞 格式。');
  if (bars.length > 500) errors.push('一次最多貼上 500 小節，請分批操作。');
  return { bars: structuredClone(bars.slice(0, 500)), errors };
};

export const rangeError = (section: TabSection, range: PasteRange): string | null => {
  const count = section.measures.length;
  if (!Number.isInteger(range.start) || !Number.isInteger(range.end)) return '小節位置必須是整數。';
  if (range.mode === 'insert') return range.start >= 0 && range.start <= count ? null : `請指定第 0 至 ${count} 小節之後；0 表示段落開頭。`;
  return range.start >= 1 && range.end >= range.start && range.end <= count ? null : `請選擇第 1 至 ${count} 小節之間的有效範圍。`;
};

export const pasteBars = (section: TabSection, bars: ImportedBar[], range: PasteRange): TabSection => {
  const error = rangeError(section, range);
  if (error || !bars.length) throw new Error(error ?? '沒有可套用的小節。');
  const at = range.mode === 'insert' ? range.start : range.start - 1;
  const remove = range.mode === 'replace' ? range.end - range.start + 1 : 0;
  const copy = structuredClone(section);
  copy.measures.splice(at, remove, ...bars.map(() => Array.from({ length: 6 }, () => Array(16).fill('-'))));
  copy.chords.splice(at, remove, ...bars.map(bar => [...bar.chords]));
  copy.lyrics.splice(at, remove, ...bars.map(bar => [...bar.lyrics]));
  return copy;
};

/** Symbols are exact matches: C must never replace Cmaj7 or C/G. */
export const replaceChord = (sections: TabSection[], sectionId: string | null, from: string, to: string): { sections: TabSection[]; count: number } => {
  const target = to.trim();
  if (!from || !parseChord(target)) return { sections, count: 0 };
  let count = 0;
  const result = sections.map(section => sectionId !== null && section.id !== sectionId ? section : {
    ...section, chords: section.chords.map(row => row.map(name => {
      if (name !== from || name === target) return name;
      count++;
      return target;
    })),
  });
  return { sections: result, count };
};
