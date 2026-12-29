import React, { useState } from 'react';
import { GuitarSong } from '../types';
import { useModalFocus } from '../hooks/useModalFocus';

interface Props {
  song: GuitarSong;
  onCreate: (title: string) => Promise<boolean>;
  onClose: () => void;
}

const CopySongModal: React.FC<Props> = ({ song, onCreate, onClose }) => {
  const [title, setTitle] = useState(`${song.title} 副本`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ref = useModalFocus<HTMLFormElement>();
  return <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 p-4 sm:items-center">
    <form ref={ref} role="dialog" aria-modal="true" aria-label="建立歌曲副本" className="w-full max-w-md space-y-5 rounded-2xl bg-white p-6 text-slate-900 shadow-xl dark:bg-zinc-900 dark:text-zinc-100"
      onKeyDown={event => { if (event.key === 'Escape' && !busy) onClose(); }}
      onSubmit={async event => {
        event.preventDefault();
        if (busy || !title.trim()) return;
        setBusy(true); setError('');
        try {
          if (await onCreate(title.trim())) onClose();
          else setError('無法建立副本，請再試一次。');
        } catch { setError('無法建立副本，請再試一次。'); }
        finally { setBusy(false); }
      }}>
      <h2 className="text-lg font-bold">建立歌曲副本</h2>
      <label className="block text-sm">副本名稱<input autoFocus required maxLength={255} value={title} onChange={event => setTitle(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-slate-300 bg-transparent px-3 dark:border-zinc-600" /></label>
      <p className="text-sm text-slate-500 dark:text-zinc-400">複製樂譜與歌曲資訊，另存為一首新歌。</p>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={onClose} className="min-h-11 rounded-xl px-4 disabled:opacity-40">取消</button><button type="submit" disabled={busy || !title.trim()} className="min-h-11 rounded-xl bg-[#4d5bd2] px-4 text-white disabled:opacity-40">{busy ? '建立中…' : '建立副本'}</button></div>
    </form>
  </div>;
};

export default CopySongModal;
