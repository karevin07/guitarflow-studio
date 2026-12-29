import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { ChordDefinition } from '../types';
import { EditorDocument } from '../services/editorDocument';
import { displaySpelling, sectionDisplayShift, shiftChordForDisplay } from '../services/capoView';
import { resolvePlannedVoicing } from '../services/voicingPlan';
import { loadPrintOptions, paginatePrintBlocks, paperSize, PrintOptions, savePrintOptions } from '../services/printLayout';
import { useModalFocus } from '../hooks/useModalFocus';
import ChordDiagram from './ChordDiagram';
import './PrintPreviewModal.css';

interface Props {
  document: EditorDocument;
  artist?: string;
  chordLibrary: ChordDefinition[];
  onClose: () => void;
}
interface Block { key: string; node: React.ReactNode; breakBefore?: boolean; keepWithNext?: boolean }
const afterLayout = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

const PrintPreviewModal: React.FC<Props> = ({ document: song, artist, chordLibrary, onClose }) => {
  const focusRef = useModalFocus<HTMLDivElement>();
  const measureRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [options, setOptions] = useState(loadPrintOptions);
  const [pages, setPages] = useState<number[][]>([]);
  const [ready, setReady] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState('');
  const [viewportWidth, setViewportWidth] = useState(0);
  const size = paperSize(options.orientation);
  const scale = Math.min(1, Math.max(0.15, (viewportWidth - 32) / size.width));
  const update = <K extends keyof PrintOptions>(key: K, value: PrintOptions[K]) => { setReady(false); setOptions(previous => ({ ...previous, [key]: value })); };

  const blocks = useMemo(() => {
    const result: Block[] = [{ key: 'title', node: <div className="gflow-print-title"><h1>{song.title}</h1><p>{[artist, song.bpm ? `BPM ${song.bpm}` : '', options.pitch === 'shape' ? '依 Capo 指型' : '實際音高', song.transposeOffset ? `轉調 ${song.transposeOffset > 0 ? '+' : ''}${song.transposeOffset}` : ''].filter(Boolean).join(' · ')}</p>{song.form.length > 0 && <p>演奏順序：{song.form.map(step => `${song.sections.find(section => section.id === step.sectionId)?.title ?? '段落'}${step.repeat > 1 ? ` ×${step.repeat}` : ''}`).join(' → ')}</p>}</div> }];
    song.sections.forEach((section, sectionIndex) => {
      const shift = sectionDisplayShift(section.capo, song.transposeOffset, options.pitch);
      const spelling = options.pitch === 'concert' ? displaySpelling(song.sections, shift) : undefined;
      const display = (symbol: string | null) => shiftChordForDisplay(symbol, shift, spelling);
      result.push({ key: `heading:${section.id}`, breakBefore: options.sectionBreaks && sectionIndex > 0, keepWithNext: true,
        node: <div className="gflow-print-section-title"><h2>{section.title}</h2><p>{section.timeSignature?.join('/') ?? '4/4'} · {options.pitch === 'concert' ? `不夾 Capo（原 Capo ${section.capo}）` : `Capo ${section.capo}`}</p></div> });
      if (options.diagrams) {
        const symbols = [...new Set(section.chords.flat().filter((name): name is string => Boolean(name)))];
        const diagrams = symbols.map(source => {
          const name = display(source) ?? source;
          return { name, shape: resolvePlannedVoicing(source, name, song.voicingPlan, chordLibrary) };
        });
        const perRow = Math.max(1, Math.floor(size.contentWidth / 104));
        for (let start = 0; start < diagrams.length; start += perRow) result.push({ key: `diagrams:${section.id}:${start}`,
          node: <div className="gflow-print-diagrams">{diagrams.slice(start, start + perRow).map(({ name, shape }, index) => <div key={index} className="gflow-print-diagram"><strong>{name}</strong>{shape ? <ChordDiagram chord={shape} size={82} theme="light" variant="bare" /> : <p>無可用指法</p>}</div>)}</div> });
      }
      for (let start = 0; start < section.measures.length; start += options.barsPerRow) result.push({ key: `row:${section.id}:${start}`,
        node: <div className="gflow-print-row" style={{ gridTemplateColumns: `repeat(${options.barsPerRow}, minmax(0, 1fr))` }}>{section.measures.slice(start, start + options.barsPerRow).map((_, index) => {
          const measureIndex = start + index;
          const chords = section.chords[measureIndex] ?? []; const lyrics = section.lyrics[measureIndex] ?? [];
          const columns = Array.from({ length: Math.max(16, chords.length, lyrics.length) }, (_, col) => col).filter(col => chords[col] || lyrics[col]);
          return <div key={measureIndex} className="gflow-print-measure" data-testid="print-measure"><div className="gflow-print-measure-number">{measureIndex + 1}</div><div className="gflow-print-slots">{columns.length ? columns.map((col, position) => <div key={col} style={{ gridColumn: `${col + 1} / span ${Math.max(1, (columns[position + 1] ?? 16) - col)}` }}><strong data-testid="print-chord">{display(chords[col]) ?? '\u00a0'}</strong><p>{lyrics[col] ?? ''}</p></div>) : <span>／／／／</span>}</div></div>;
        })}</div> });
    });
    return result;
  }, [song, artist, chordLibrary, options, size.contentWidth]);

  useEffect(() => {
    const previousOverflow = window.document.body.style.overflow;
    window.document.body.style.overflow = 'hidden';
    window.document.body.classList.add('guitarflow-printing');
    const printed = () => setPrinting(false);
    window.addEventListener('afterprint', printed);
    return () => {
      window.document.body.style.overflow = previousOverflow;
      window.document.body.classList.remove('guitarflow-printing');
      window.removeEventListener('afterprint', printed);
    };
  }, []);
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewportWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let cancelled = false;
    setReady(false); setError('');
    void (async () => {
      try {
        await window.document.fonts.ready;
        await afterLayout();
        if (cancelled || !measureRef.current) return;
        const heights = [...measureRef.current.children].map((element, index) => ({ ...blocks[index], height: element.getBoundingClientRect().height }));
        setPages(paginatePrintBlocks(heights, size.contentHeight));
        await afterLayout();
        if (!cancelled) setReady(true);
      } catch { if (!cancelled) setError('無法完成列印排版，請重新開啟預覽。'); }
    })();
    return () => { cancelled = true; };
  }, [blocks, size.contentHeight]);

  const print = async () => {
    if (!ready || printing) return;
    setPrinting(true); setError('');
    savePrintOptions(options);
    try { await window.document.fonts.ready; await afterLayout(); window.print(); }
    catch { setError('無法開啟列印，請再試一次。'); }
    finally { setPrinting(false); }
  };
  const field = 'gflow-print-field';
  return createPortal(<div id="guitarflow-print-root">
    <style>{`@page { size: A4 ${options.orientation}; margin: 12mm; }`}</style>
    <div ref={focusRef} role="dialog" aria-modal="true" aria-label="列印樂譜" className="gflow-print-dialog" onKeyDown={event => { if (event.key === 'Escape' && !printing) onClose(); }}>
      <div className="gflow-print-controls gflow-print-header"><h2>列印樂譜</h2><button type="button" aria-label="關閉列印預覽" onClick={onClose}><X size={18} /></button></div>
      <div className="gflow-print-body">
        <div className="gflow-print-controls gflow-print-settings">
          <label>紙張方向<select className={field} value={options.orientation} onChange={event => update('orientation', event.target.value as PrintOptions['orientation'])}><option value="portrait">A4 直式</option><option value="landscape">A4 橫式</option></select></label>
          <label>字級<select className={field} value={options.fontSize} onChange={event => update('fontSize', Number(event.target.value) as PrintOptions['fontSize'])}><option value={12}>小</option><option value={14}>中</option><option value={16}>大</option></select></label>
          <label>每行小節數<select className={field} value={options.barsPerRow} onChange={event => update('barsPerRow', Number(event.target.value) as PrintOptions['barsPerRow'])}>{[2, 3, 4].map(value => <option key={value}>{value}</option>)}</select></label>
          <label className="gflow-print-check"><input type="checkbox" checked={options.sectionBreaks} onChange={event => update('sectionBreaks', event.target.checked)} />每個段落換頁</label>
          <label className="gflow-print-check"><input type="checkbox" checked={options.diagrams} onChange={event => update('diagrams', event.target.checked)} />顯示和弦圖</label>
          <label>音高<select className={field} value={options.pitch} onChange={event => update('pitch', event.target.value as PrintOptions['pitch'])}><option value="shape">依 Capo 指型</option><option value="concert">實際音高（不夾 Capo）</option></select></label>
          <p>在瀏覽器列印視窗選擇「另存為 PDF」。</p><p>這些設定只影響列印。預覽按 A4、12mm 邊界排版；瀏覽器的縮放、頁首頁尾設定仍可能影響輸出。</p>
          {error && <p role="alert">{error}</p>}
        </div>
        <div ref={viewportRef} className="gflow-print-viewport" aria-label="紙張預覽" aria-busy={!ready}>
          <div className="gflow-print-controls gflow-print-summary" role="status">{ready ? `共 ${pages.length} 頁 · ${options.pitch === 'shape' ? '依 Capo 指型' : '實際音高'}` : '正在排版…'}</div>
          <div ref={measureRef} aria-hidden="true" className="gflow-print-measuring gflow-print-content" style={{ width: size.contentWidth, fontSize: options.fontSize }}>{blocks.map(block => <div className="gflow-print-block" key={block.key}>{block.node}</div>)}</div>
          {pages.map((page, index) => <div key={index} className="gflow-print-page-wrap" style={{ width: size.width * scale, minHeight: size.height * scale }}>
            <article className="gflow-print-paper gflow-print-content" data-testid="print-page" aria-label={`第 ${index + 1} 頁`} style={{ width: size.width, minHeight: size.height, padding: size.margin, fontSize: options.fontSize, transform: `scale(${scale})` }}>{page.map(blockIndex => <div className="gflow-print-block" key={blocks[blockIndex]?.key}>{blocks[blockIndex]?.node}</div>)}</article>
          </div>)}
        </div>
      </div>
      <div className="gflow-print-controls gflow-print-footer"><button type="button" disabled={printing} onClick={onClose}>取消</button><button type="button" disabled={!ready || printing} onClick={() => void print()} className="gflow-print-primary">{printing ? '開啟列印中…' : '列印／存成 PDF'}</button></div>
    </div>
  </div>, window.document.body);
};

export default PrintPreviewModal;
