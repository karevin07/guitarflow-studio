import React from 'react';
import { SongDraft } from '../services/drafts';

interface Props {
  draft: SongDraft;
  serverModified: number;
  onRestore: () => void;
  onDiscard: () => void;
}

const DraftRecoveryModal: React.FC<Props> = ({ draft, serverModified, onRestore, onDiscard }) => (
  <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
    <section role="dialog" aria-modal="true" aria-labelledby="draft-title" onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button');
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }} className="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-6 text-slate-800 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
      <h2 id="draft-title" className="text-lg font-bold">找到未儲存的草稿</h2>
      <p className="break-words text-sm">「{draft.document.title}」有留在這個瀏覽器裡的修改，要復原嗎？</p>
      <dl className="space-y-2 text-sm"><div>草稿：{new Date(draft.updatedAt).toLocaleString('zh-TW')}</div><div>伺服器：{new Date(serverModified).toLocaleString('zh-TW')}</div></dl>
      {serverModified !== draft.baseModified && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">伺服器版本已經變更。復原會載入草稿供你檢查，不會立刻覆蓋伺服器。</p>}
      <p className="text-xs text-slate-500">復原後會暫停自動儲存，確認內容後可自行儲存或重新開啟。</p>
      <div className="flex justify-end gap-3"><button type="button" onClick={onDiscard} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm">捨棄草稿</button><button type="button" autoFocus onClick={onRestore} className="min-h-11 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white">復原草稿</button></div>
    </section>
  </div>
);

export default DraftRecoveryModal;
