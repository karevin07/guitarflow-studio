import { CapoViewMode } from './capoView';

export interface PrintOptions {
  orientation: 'portrait' | 'landscape';
  fontSize: 12 | 14 | 16;
  barsPerRow: 2 | 3 | 4;
  sectionBreaks: boolean;
  diagrams: boolean;
  pitch: CapoViewMode;
}

const KEY = 'guitarflow-print-options';
export const DEFAULT_PRINT_OPTIONS: PrintOptions = { orientation: 'portrait', fontSize: 14, barsPerRow: 4, sectionBreaks: false, diagrams: true, pitch: 'shape' };
export const normalizePrintOptions = (value: unknown): PrintOptions => {
  const data = value && typeof value === 'object' ? value as Partial<PrintOptions> : {};
  return {
    orientation: data.orientation === 'landscape' ? 'landscape' : 'portrait',
    fontSize: [12, 14, 16].includes(data.fontSize!) ? data.fontSize! : 14,
    barsPerRow: [2, 3, 4].includes(data.barsPerRow!) ? data.barsPerRow! : 4,
    sectionBreaks: data.sectionBreaks === true, diagrams: data.diagrams !== false,
    pitch: data.pitch === 'concert' ? 'concert' : 'shape',
  };
};
export const loadPrintOptions = (): PrintOptions => {
  try { return normalizePrintOptions(JSON.parse(localStorage.getItem(KEY) ?? 'null')); }
  catch { return { ...DEFAULT_PRINT_OPTIONS }; }
};
export const savePrintOptions = (options: PrintOptions): void => {
  try { localStorage.setItem(KEY, JSON.stringify(options)); } catch { /* Printing also works without storage. */ }
};

export const paperSize = (orientation: PrintOptions['orientation']) => {
  const pxPerMm = 96 / 25.4;
  const width = (orientation === 'portrait' ? 210 : 297) * pxPerMm;
  const height = (orientation === 'portrait' ? 297 : 210) * pxPerMm;
  const margin = 12 * pxPerMm;
  return { width, height, margin, contentWidth: width - margin * 2, contentHeight: height - margin * 2 };
};

export interface PrintBlockSize { height: number; breakBefore?: boolean; keepWithNext?: boolean }

/** Keep measured rows together and avoid leaving section headings at a page bottom. */
export const paginatePrintBlocks = (blocks: PrintBlockSize[], pageHeight: number): number[][] => {
  const pages: number[][] = [];
  let page: number[] = []; let used = 0;
  blocks.forEach((block, index) => {
    const required = block.height + (block.keepWithNext ? blocks[index + 1]?.height ?? 0 : 0);
    if (page.length && (block.breakBefore || used + required > pageHeight + 0.1)) {
      pages.push(page); page = []; used = 0;
    }
    page.push(index); used += block.height;
  });
  if (page.length) pages.push(page);
  return pages;
};
