import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { TabSection } from '../types';
import { pasteBars, previewPaste, rangeError, replaceChord, PasteRange } from '../services/bulkEdit';
import { parseChord } from '../music-theory';
import { useModalFocus } from '../hooks/useModalFocus';

interface Props {
  sections: TabSection[];
  activeSectionId: string;
  onApply: (sections: TabSection[]) => void;
  onClose: () => void;
}

const fieldClass = 'mt-1 min-h-11 w-full rounded-xl border border-[#DEDCD4] bg-white px-3 text-sm dark:border-zinc-700 dark:bg-zinc-800';

const BulkEditModal: React.FC<Props> = ({ sections, activeSectionId, onApply, onClose }) => {
  const ref = useModalFocus<HTMLDivElement>();
  const [tab, setTab] = useState<'paste' | 'replace'>('paste');
  const [targetId, setTargetId] = useState(activeSectionId);
  const section = sections.find(item => item.id === targetId) ?? sections.find(item => item.id === activeSectionId) ?? sections[0];
  const [text, setText] = useState('');
  const [range, setRange] = useState<PasteRange>({ mode: 'insert', start: section.measures.length, end: section.measures.length });
  const [scope, setScope] = useState<'section' | 'song'>('section');
  const symbols = [...new Set(sections.flatMap(item => item.chords.flat()).filter((name): name is string => Boolean(name)))];
  const [from, setFrom] = useState(symbols[0] ?? '');
  const [to, setTo] = useState('');
  const parsed = useMemo(() => previewPaste(text), [text]);
  const error = rangeError(section, range);
  const errors = [...parsed.errors, ...(error ? [error] : [])];
  const replacement = replaceChord(sections, scope === 'song' ? null : section.id, from, to);
  const disabled = tab === 'paste' ? errors.length > 0 || parsed.bars.length === 0 : replacement.count === 0;
  const firstMeasure = range.mode === 'insert' ? range.start + 1 : range.start;

  return <div className="fixed inset-0 z-[105] flex items-end justify-center bg-black/40 sm:items-center sm:p-5">
    <div ref={ref} role="dialog" aria-modal="true" aria-label="歌詞和弦批次編輯" onKeyDown={event => { if (event.key === 'Escape') onClose(); }} className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl bg-white text-[#171A18] shadow-xl dark:bg-zinc-900 dark:text-zinc-100 sm:rounded-2xl">
      <header className="flex shrink-0 items-center justify-between border-b border-[#DEDCD4] px-5 py-3 dark:border-zinc-700"><h2 className="font-bold">歌詞和弦批次編輯</h2><button type="button" onClick={onClose} aria-label="關閉批次編輯" className="grid h-11 w-11 place-items-center rounded-xl"><X size={18} /></button></header>
      <div role="tablist" aria-label="批次編輯方式" className="flex shrink-0 gap-3 border-b border-[#DEDCD4] px-5 dark:border-zinc-700">{[{ id: 'paste' as const, label: '貼上內容' }, { id: 'replace' as const, label: '替換和弦' }].map(item => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={`min-h-11 border-b-2 px-2 text-sm font-semibold ${tab === item.id ? 'border-[#4d5bd2] text-[#4d5bd2] dark:text-indigo-300' : 'border-transparent text-slate-500'}`}>{item.label}</button>)}</div>
      <div className="grid min-h-0 gap-5 overflow-y-auto p-5 md:grid-cols-2">
        <div className="space-y-4">
          <label className="block text-sm font-semibold">目標段落<select value={section.id} onChange={event => {
            setTargetId(event.target.value);
            const count = sections.find(item => item.id === event.target.value)!.measures.length;
            setRange({ mode: range.mode, start: range.mode === 'insert' ? count : 1, end: count });
          }} className={fieldClass}>{sections.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
          {tab === 'paste' ? <>
            <label className="block text-sm font-semibold">歌詞和弦原文<textarea value={text} onChange={event => setText(event.target.value)} placeholder={'[C]沿著海岸 [G]慢慢走\n[Am]Walking home [F]with you'} className={`${fieldClass} min-h-44 py-3 font-mono`} /></label>
            <p className="text-xs leading-relaxed text-[#6E716B] dark:text-zinc-400">可貼上和弦列在歌詞上方的譜，或 [C]歌詞 格式。無小節線時，每個和弦另起一小節。段落會依演奏順序合併；歌名、capo、拍號與伴奏仍保留原設定。</p>
            <fieldset className="space-y-3 text-sm"><legend className="mb-2 font-semibold">寫入方式</legend>
              <label className="flex min-h-11 items-center gap-2"><input type="radio" name="paste-mode" checked={range.mode === 'insert'} onChange={() => setRange({ ...range, mode: 'insert' })} />指定小節後插入</label>
              <label className="flex min-h-11 items-center gap-2"><input type="radio" name="paste-mode" checked={range.mode === 'replace'} onChange={() => setRange({ ...range, mode: 'replace', start: Math.max(1, range.start) })} />取代小節範圍</label>
            </fieldset>
            <div className="grid grid-cols-2 gap-3"><label className="text-sm">{range.mode === 'insert' ? '插在第幾小節之後' : '起始小節'}<input type="number" min={range.mode === 'insert' ? 0 : 1} max={section.measures.length} value={range.start} onChange={event => setRange({ ...range, start: event.currentTarget.valueAsNumber })} className={fieldClass} /></label>{range.mode === 'replace' && <label className="text-sm">結束小節<input type="number" min={range.start} max={section.measures.length} value={range.end} onChange={event => setRange({ ...range, end: event.currentTarget.valueAsNumber })} className={fieldClass} /></label>}</div>
            <p className="text-xs text-slate-500">目前共 {section.measures.length} 小節。插入位置 0 表示段落開頭。</p>
            {range.mode === 'replace' && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">取代會移除範圍內的六線譜、和弦與歌詞。套用後可一次撤銷。</p>}
          </> : <>
            <label className="block text-sm">替換範圍<select value={scope} onChange={event => setScope(event.target.value as typeof scope)} className={fieldClass}><option value="section">目前段落</option><option value="song">整首歌</option></select></label>
            <label className="block text-sm">原和弦<select value={from} onChange={event => setFrom(event.target.value)} className={`${fieldClass} font-mono`}>{symbols.map(symbol => <option key={symbol}>{symbol}</option>)}</select></label>
            <label className="block text-sm">新和弦<input value={to} onChange={event => setTo(event.target.value)} placeholder="例如 Dm 或 G/B" className={`${fieldClass} font-mono`} aria-invalid={Boolean(to && !parseChord(to.trim()))} /></label>
            {to && !parseChord(to.trim()) && <p role="alert" className="text-sm text-red-600">無法辨識新和弦，請檢查名稱。</p>}
            <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">只替換完全相同的原始和弦標記，不改六線譜音符或鎖定指法。套用後請檢查指法配置。</p>
          </>}
        </div>
        <section aria-label="批次編輯預覽" className="min-w-0 rounded-xl bg-[#F7F5EF] p-4 dark:bg-zinc-950">
          <h3 className="mb-3 text-sm font-semibold">{tab === 'paste' ? '解析預覽' : '替換預覽'}</h3>
          {tab === 'paste' ? <>
            {errors.map((message, index) => <p key={index} role="alert" className="mb-2 text-sm text-red-600 dark:text-red-400">{message}</p>)}
            <p aria-live="polite" className="mb-4 text-sm">{!text.trim() ? '貼上原文後，先確認結果再套用。' : errors.length ? '請修正原文或範圍後再套用。' : range.mode === 'insert' ? `在「${section.title}」第 ${range.start} 小節後插入 ${parsed.bars.length} 小節。` : `以 ${parsed.bars.length} 小節取代「${section.title}」第 ${range.start}–${range.end} 小節。`}</p>
            <div className="grid gap-3 sm:grid-cols-2">{parsed.bars.map((bar, index) => <article key={index} data-testid="bulk-preview-measure" className="min-w-0 rounded-xl border border-[#DEDCD4] bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900"><div className="mb-3 text-xs text-slate-500">第 {firstMeasure + index} 小節</div><div className="space-y-2">{bar.chords.flatMap((chord, col) => chord || bar.lyrics[col] ? [<div key={col} className="min-w-0 break-words"><span className="font-mono font-bold text-[#4d5bd2] dark:text-indigo-300">{chord ?? '—'}</span><p className="mt-1 whitespace-pre-wrap text-sm">{bar.lyrics[col]}</p></div>] : [])}</div></article>)}</div>
          </> : <>
            <p aria-live="polite" className="text-sm">{replacement.count ? `${from} → ${to.trim()}，共 ${replacement.count} 處。` : '選擇原和弦並輸入新和弦，即可查看影響範圍。'}</p>
            <ul className="mt-4 space-y-2 text-sm">{sections.filter(item => scope === 'song' || item.id === section.id).flatMap(item => item.chords.flatMap((row, index) => {
              const count = row.filter(name => name === from).length;
              return count ? [<li key={`${item.id}:${index}`} className="rounded-lg border border-[#DEDCD4] p-3 dark:border-zinc-700">{item.title} · 第 {index + 1} 小節：{count} 處</li>] : [];
            }))}</ul>
          </>}
        </section>
      </div>
      <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-[#DEDCD4] px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-zinc-700"><button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-[#DEDCD4] px-4 dark:border-zinc-700">取消</button><button type="button" disabled={disabled} onClick={() => {
        if (disabled) return;
        onApply(tab === 'replace' ? replacement.sections : sections.map(item => item.id === section.id ? pasteBars(item, parsed.bars, range) : item));
        onClose();
      }} className="min-h-11 rounded-xl bg-[#4d5bd2] px-4 text-sm font-semibold text-white disabled:opacity-40">{tab === 'paste' ? `套用 ${parsed.bars.length} 小節` : `替換 ${replacement.count} 處`}</button></footer>
    </div>
  </div>;
};

export default BulkEditModal;
