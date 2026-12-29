import { describe, expect, it } from 'vitest';
import { DEFAULT_PRINT_OPTIONS, normalizePrintOptions, paginatePrintBlocks, paperSize } from './printLayout';

describe('print layout', () => {
  it('validates preferences and rejects unexpected values', () => {
    expect(normalizePrintOptions(null)).toEqual(DEFAULT_PRINT_OPTIONS);
    expect(normalizePrintOptions({ orientation: 'legal', fontSize: 99, barsPerRow: 10, sectionBreaks: 'yes', pitch: 'unknown' })).toEqual(DEFAULT_PRINT_OPTIONS);
    expect(normalizePrintOptions({ orientation: 'landscape', fontSize: 16, barsPerRow: 2, diagrams: false, pitch: 'concert' })).toMatchObject({ orientation: 'landscape', fontSize: 16, barsPerRow: 2, diagrams: false, pitch: 'concert' });
  });
  it('uses the same A4 dimensions for screen measurement and printing', () => {
    const portrait = paperSize('portrait'); const landscape = paperSize('landscape');
    expect(portrait.width).toBeCloseTo(793.7, 1);
    expect(portrait.width).toBe(landscape.height);
    expect(portrait.contentWidth + portrait.margin * 2).toBe(portrait.width);
    expect(portrait.contentHeight).toBeGreaterThan(landscape.contentHeight);
  });
  it('keeps headings with the following row and preserves every block in order', () => {
    const pages = paginatePrintBlocks([{ height: 70 }, { height: 15, keepWithNext: true }, { height: 30 }, { height: 60 }], 100);
    expect(pages).toEqual([[0], [1, 2], [3]]);
    expect(pages.flat()).toEqual([0, 1, 2, 3]);
  });
  it('starts sections on new pages without creating a blank first page', () => {
    expect(paginatePrintBlocks([{ height: 10, breakBefore: true }, { height: 20, breakBefore: true }, { height: 20 }], 100)).toEqual([[0], [1, 2]]);
    expect(paginatePrintBlocks([], 100)).toEqual([]);
  });
  it('does not drop oversized content or create empty pages', () => {
    expect(paginatePrintBlocks([{ height: 150 }, { height: 20 }], 100)).toEqual([[0], [1]]);
    expect(paginatePrintBlocks([{ height: 100 }, { height: 20 }], 100)).toEqual([[0], [1]]);
  });
});
