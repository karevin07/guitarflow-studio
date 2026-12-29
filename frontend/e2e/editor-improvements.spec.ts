import { expect, test, type Page, type Route } from '@playwright/test';
import type { GuitarSong } from '../types';

// An isolated browser profile and mocked API avoid touching the everyday database.
const setup = async (page: Page) => {
  let userId = 1;
  let failSave = false;
  let holdSave: (() => void) | null = null;
  let held = false;
  let failCreate = false;
  const song: GuitarSong = {
    id: '1', title: '原創練習曲', lastModified: 1000, createdAt: 500,
    artist: '示範作者', favorite: true, originalKey: 'C', tags: [],
    transposeOffset: 0, bpm: 90, voicingPlan: {}, customChords: [], form: [],
    sections: [{ id: '10', title: '主歌', capo: 0, timeSignature: [4, 4], pattern: '',
      measures: [Array.from({ length: 6 }, () => Array(16).fill('-'))],
      chords: [[...['C'], ...Array(15).fill(null)]], lyrics: [[...['原創歌詞'], ...Array(15).fill(null)]],
    }],
  };
  const songs = [song];
  await page.addInitScript(() => {
    localStorage.setItem('guitarflow-auth-token', 'test-session');
    localStorage.setItem('guitarflow-autosave', 'false');
  });
  await page.route('**/api/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me/')) return route.fulfill({ json: { id: userId, username: `示範者${userId}` } });
    if (path.endsWith('/global-chords/') || path.endsWith('/setlists/')) return route.fulfill({ json: [] });
    if (route.request().method() === 'POST' && path.endsWith('/songs/')) {
      if (failCreate) return route.fulfill({ status: 503, json: { detail: '測試斷線' } });
      const data = route.request().postDataJSON();
      const copy = { ...data, id: String(songs.length + 1), createdAt: Date.now(), lastModified: Date.now(),
        sections: data.sections.map((section: GuitarSong['sections'][number], index: number) => ({ ...section, id: String(100 + index) })) };
      songs.push(copy);
      return route.fulfill({ status: 201, json: copy });
    }
    if (route.request().method() === 'PUT') {
      if (failSave) return route.fulfill({ status: 503, json: { detail: '測試斷線' } });
      const data = route.request().postDataJSON();
      if (held) await new Promise<void>(resolve => { holdSave = resolve; });
      const target = songs.find(item => path === `/api/songs/${item.id}/`)!;
      Object.assign(target, data, { lastModified: target.lastModified + 1000 });
      return route.fulfill({ json: target });
    }
    return route.fulfill({ json: path.endsWith('/songs/') ? songs : songs.find(item => path === `/api/songs/${item.id}/`) ?? song });
  });
  await page.goto('/songs/1/create');
  await expect(page.getByRole('textbox', { name: '歌曲名稱' })).toHaveValue(song.title);
  await expect(page.getByText('內容已與伺服器同步')).toBeVisible();
  return { song, songs, failCreate: (fail: boolean) => { failCreate = fail; }, setUser: (id: number) => { userId = id; }, failSave: () => { failSave = true; }, hold: () => { held = true; }, release: () => { held = false; holdSave?.(); } };
};

test('recovers and discards a local draft without changing the server', async ({ page }) => {
  const state = await setup(page);
  await page.getByRole('textbox', { name: '歌曲名稱' }).fill('草稿名稱');
  await expect(page.getByText('草稿已暫存在這個瀏覽器')).toBeVisible();
  await page.reload();
  const dialog = page.getByRole('dialog', { name: '找到未儲存的草稿' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '復原草稿' }).click();
  await expect(page.getByRole('textbox', { name: '歌曲名稱' })).toHaveValue('草稿名稱');
  expect(state.song.title).toBe('原創練習曲');
  await expect(page.getByText('草稿已暫存在這個瀏覽器')).toBeVisible();
  await page.reload();
  await dialog.getByRole('button', { name: '捨棄草稿' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('textbox', { name: '歌曲名稱' })).toHaveValue('原創練習曲');
  await page.reload();
  await expect(dialog).not.toBeVisible();
});

test('keeps new input when a slower save finishes, and preserves metadata', async ({ page }) => {
  const state = await setup(page);
  state.hold();
  await page.getByRole('textbox', { name: '歌曲名稱' }).fill('送出的版本');
  const sent = page.waitForRequest(request => request.method() === 'PUT');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await sent;
  await page.getByRole('textbox', { name: '歌曲名稱' }).fill('儲存期間的新輸入');
  await expect(page.getByText('草稿已暫存在這個瀏覽器')).toBeVisible();
  state.release();
  await expect.poll(() => state.song.title).toBe('送出的版本');
  await expect(page.getByRole('textbox', { name: '歌曲名稱' })).toHaveValue('儲存期間的新輸入');
  await expect(page.getByText('尚有未儲存的修改')).toBeVisible();
  expect(state.song.favorite).toBe(true);
  expect(state.song.artist).toBe('示範作者');
  await page.reload();
  await expect(page.getByRole('dialog')).toContainText('儲存期間的新輸入');
  await expect(page.getByRole('dialog')).toContainText('伺服器版本已經變更');
});

test('isolates accounts and retains drafts after failed server saves', async ({ page }) => {
  const state = await setup(page);
  state.failSave();
  await page.getByRole('textbox', { name: '歌曲名稱' }).fill('斷線草稿');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByText('草稿已暫存在這個瀏覽器')).toBeVisible();
  state.setUser(2);
  await page.reload();
  await expect(page.getByRole('textbox', { name: '歌曲名稱' })).toHaveValue('原創練習曲');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  state.setUser(1);
  await page.reload();
  await expect(page.getByRole('dialog')).toContainText('斷線草稿');
});

test('reports unavailable local storage while server saving remains usable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get: () => { throw new Error('unavailable'); } }));
  const state = await setup(page);
  await expect(page.getByText('無法暫存本機草稿', { exact: false })).toBeVisible();
  await page.getByRole('textbox', { name: '歌曲名稱' }).fill('仍可儲存');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect.poll(() => state.song.title).toBe('仍可儲存');
  await expect(page.getByText('內容已與伺服器同步')).toBeVisible();
});

test('a successful save removes only its own matching draft', async ({ page }) => {
  await setup(page);
  await page.getByRole('textbox', { name: '歌曲名稱' }).fill('已存好的名稱');
  await expect(page.getByText('草稿已暫存在這個瀏覽器')).toBeVisible();
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByText('內容已與伺服器同步')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('textbox', { name: '歌曲名稱' })).toHaveValue('已存好的名稱');
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('draft transactions cannot remove a newer revision and isolate song keys', async ({ page }) => {
  await setup(page);
  await page.getByRole('textbox', { name: '歌曲名稱' }).fill('第一版草稿');
  await expect(page.getByText('草稿已暫存在這個瀏覽器')).toBeVisible();
  const result = await page.evaluate(async () => {
    const modulePath = '/services/drafts.ts';
    const { listDrafts, writeDraft, removeDraft } = await import(modulePath);
    const [old] = await listDrafts('1', '1');
    const newer = { ...old, revision: 'newer-tab-revision', document: { ...old.document, title: '另一分頁的新內容' } };
    await writeDraft(newer);
    await removeDraft(old.key, old.revision);
    return {
      drafts: await listDrafts('1', '1'),
      otherSong: await listDrafts('1', '2'),
      otherUser: await listDrafts('2', '1'),
    };
  });
  expect(result.drafts).toHaveLength(1);
  expect(result.drafts[0].document.title).toBe('另一分頁的新內容');
  expect(result.otherSong).toEqual([]);
  expect(result.otherUser).toEqual([]);
});

test('undo and redo survive saving and reflect the saved baseline', async ({ page }) => {
  await setup(page);
  const title = page.getByRole('textbox', { name: '歌曲名稱' });
  const undo = page.getByRole('button', { name: '復原', exact: true });
  const redo = page.getByRole('button', { name: '重做', exact: true });
  await title.fill('可撤銷的新名稱');
  await undo.click();
  await expect(title).toHaveValue('原創練習曲');
  await expect(page.getByText('內容已與伺服器同步')).toBeVisible();
  await redo.click();
  await expect(title).toHaveValue('可撤銷的新名稱');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByText('內容已與伺服器同步')).toBeVisible();
  await undo.click();
  await expect(title).toHaveValue('原創練習曲');
  await expect(page.getByText('尚有未儲存的修改')).toBeVisible();
  await redo.click();
  await expect(title).toHaveValue('可撤銷的新名稱');
  await expect(page.getByText('內容已與伺服器同步')).toBeVisible();
});

test('restored content can be undone without jumping to another song', async ({ page }) => {
  await setup(page);
  await page.getByRole('textbox', { name: '歌曲名稱' }).fill('待復原內容');
  await expect(page.getByText('草稿已暫存在這個瀏覽器')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '復原草稿' }).click();
  await expect(page.getByRole('textbox', { name: '歌曲名稱' })).toHaveValue('待復原內容');
  await page.getByRole('button', { name: '復原', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '歌曲名稱' })).toHaveValue('原創練習曲');
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '歌曲名稱' })).toHaveValue('待復原內容');
});

test('practice controls share the same complete undo history', async ({ page }) => {
  const state = await setup(page);
  await page.locator('header').getByRole('button', { name: '練習', exact: true }).click();
  const undo = page.getByRole('button', { name: '復原', exact: true });
  const redo = page.getByRole('button', { name: '重做', exact: true });
  const tempo = page.getByRole('button', { name: 'Increase tempo' }).locator('..');
  await page.getByRole('button', { name: 'Increase tempo' }).click();
  await expect(tempo).toContainText('95');
  await undo.click();
  await expect(tempo).toContainText('90');
  await redo.click();
  await expect(tempo).toContainText('95');
  await page.getByRole('button', { name: 'Transpose up' }).click();
  await expect(page.getByRole('button', { name: '還原', exact: true })).toBeVisible();
  await undo.click();
  await expect(page.getByRole('button', { name: '還原', exact: true })).not.toBeVisible();
  await redo.click();
  await page.getByRole('button', { name: '編輯順序' }).click();
  await page.getByRole('button', { name: '主歌 多彈一次' }).click();
  await expect(page.getByTestId('song-form')).toContainText('×2');
  await undo.click();
  await expect(page.getByTestId('song-form')).not.toContainText('×2');
  await redo.click();
  await expect(page.getByTestId('song-form')).toContainText('×2');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect.poll(() => state.song.bpm).toBe(95);
  expect(state.song.transposeOffset).toBe(1);
  expect(state.song.form).toEqual([{ section: 0, repeat: 2 }]);
});

test('lyrics, measures and voicing changes can each be undone', async ({ page }) => {
  await setup(page);
  const undo = page.getByRole('button', { name: '復原', exact: true });
  const redo = page.getByRole('button', { name: '重做', exact: true });
  await page.getByRole('tab', { name: '歌詞和弦' }).click();
  const editor = page.getByTestId('lyrics-editor');
  const lyric = editor.getByRole('textbox', { name: '第 1 小節歌詞' }).first();
  await lyric.fill('修改後的歌詞');
  await lyric.press('Enter');
  await undo.click();
  await expect(lyric).toHaveValue('原創歌詞');
  await redo.click();
  await expect(lyric).toHaveValue('修改後的歌詞');
  await editor.getByRole('button', { name: '新增小節' }).click();
  await expect(editor.getByTestId('lyrics-measure')).toHaveCount(2);
  await undo.click();
  await expect(editor.getByTestId('lyrics-measure')).toHaveCount(1);
  await page.locator('header').getByRole('button', { name: '練習', exact: true }).click();
  await page.getByRole('button', { name: '自動配置', exact: true }).click();
  await page.getByRole('button', { name: '套用整首歌', exact: true }).click();
  await expect(page.locator('[aria-label="已配置指法"]').first()).toBeVisible();
  await undo.click();
  await expect(page.locator('[aria-label="已配置指法"]')).toHaveCount(0);
  await redo.click();
  await expect(page.locator('[aria-label="已配置指法"]').first()).toBeVisible();
});

test('a song copy has independent identity, content and undo history', async ({ page }) => {
  const state = await setup(page);
  state.song.form = [{ section: 0, repeat: 2 }];
  await page.goto('/');
  await page.getByRole('button', { name: '建立 原創練習曲 的副本' }).click();
  const dialog = page.getByRole('dialog', { name: '建立歌曲副本' });
  await dialog.getByRole('textbox', { name: '副本名稱' }).fill('練習用版本');
  await dialog.getByRole('button', { name: '建立副本', exact: true }).click();
  await expect(page).toHaveURL(/\/songs\/2\/create$/);
  await expect(page.getByRole('textbox', { name: '歌曲名稱' })).toHaveValue('練習用版本');
  await expect(page.getByRole('button', { name: '復原', exact: true })).toBeDisabled();
  expect(state.songs[1].createdAt).not.toBe(state.song.createdAt);
  expect(state.songs[1].sections[0].id).not.toBe(state.song.sections[0].id);
  expect(state.songs[1].form).toEqual([{ section: 0, repeat: 2 }]);
  expect(state.songs[1].artist).toBe(state.song.artist);
  expect(state.songs[1].favorite).toBe(true);
  await page.getByRole('textbox', { name: '歌曲名稱' }).fill('副本修改');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect.poll(() => state.songs[1].title).toBe('副本修改');
  expect(state.song.title).toBe('原創練習曲');
});

test('failed copying keeps the dialog and can be retried', async ({ page }) => {
  const state = await setup(page);
  state.failCreate(true);
  await page.goto('/');
  await page.getByRole('button', { name: '建立 原創練習曲 的副本' }).click();
  const dialog = page.getByRole('dialog', { name: '建立歌曲副本' });
  await dialog.getByRole('button', { name: '建立副本', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('無法建立副本，請再試一次。');
  expect(state.songs).toHaveLength(1);
  await expect(page).toHaveURL(/\/songs$/);
  state.failCreate(false);
  await dialog.getByRole('button', { name: '建立副本', exact: true }).click();
  await expect(page).toHaveURL(/\/songs\/2\/create$/);
});

test('section copying is independent and one undo while preserving the song form', async ({ page }) => {
  const state = await setup(page);
  state.song.form = [{ section: 0, repeat: 2 }];
  await page.reload();
  await page.getByRole('button', { name: '複製段落', exact: true }).click();
  await page.getByRole('tab', { name: '歌詞和弦' }).click();
  const lyric = page.getByTestId('lyrics-editor').getByRole('textbox', { name: '第 1 小節歌詞' }).first();
  await expect(lyric).toHaveValue('原創歌詞');
  await lyric.fill('副本歌詞');
  await lyric.press('Enter');
  await page.getByRole('button', { name: '復原', exact: true }).click();
  await expect(lyric).toHaveValue('原創歌詞');
  await page.getByRole('button', { name: '復原', exact: true }).click();
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect.poll(() => state.song.sections.length).toBe(2);
  expect(state.song.sections[0].id).not.toBe(state.song.sections[1].id);
  expect(state.song.sections[1].title).toBe('主歌 副本');
  expect(state.song.form).toEqual([{ section: 0, repeat: 2 }]);
  expect(state.song.sections[0].lyrics).toEqual(state.song.sections[1].lyrics);
});

test('bulk paste previews insertion and replacement as single undoable changes', async ({ page }) => {
  const state = await setup(page);
  await page.getByRole('button', { name: '批次編輯', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '歌詞和弦批次編輯' });
  const source = dialog.getByRole('textbox', { name: '歌詞和弦原文' });
  await source.fill('[C]沿著海岸 [G]walking home\n[Am]慢慢走 [F]with you');
  await expect(dialog.getByTestId('bulk-preview-measure')).toHaveCount(4);
  expect(state.song.sections[0].measures).toHaveLength(1);
  await dialog.getByRole('button', { name: '套用 4 小節' }).click();
  await expect(page.getByTestId('lyrics-measure')).toHaveCount(5);
  await page.getByRole('button', { name: '復原', exact: true }).click();
  await expect(page.getByTestId('lyrics-measure')).toHaveCount(1);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await page.getByRole('button', { name: '批次編輯', exact: true }).click();
  await source.fill('[Dm]替換歌詞');
  await dialog.getByRole('radio', { name: '取代小節範圍' }).check();
  await dialog.getByRole('spinbutton', { name: '起始小節' }).fill('2');
  await dialog.getByRole('spinbutton', { name: '結束小節' }).fill('3');
  await expect(dialog).toContainText('以 1 小節取代「主歌」第 2–3 小節');
  await dialog.getByRole('button', { name: '套用 1 小節' }).click();
  await expect(page.getByTestId('lyrics-measure')).toHaveCount(4);
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect.poll(() => state.song.sections[0].measures.length).toBe(4);
  expect(state.song.sections[0].lyrics.map(row => row.filter(Boolean).join(''))).toEqual(['原創歌詞', '替換歌詞', '慢慢走', 'with you']);
  await page.getByRole('button', { name: '復原', exact: true }).click();
  await expect(page.getByTestId('lyrics-measure')).toHaveCount(5);
});

test('bulk edit blocks invalid input, cancels cleanly and replaces exact chords on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await setup(page);
  state.song.sections[0].chords[0][4] = 'C/G';
  state.song.sections[0].chords[0][8] = 'Cmaj7';
  await page.reload();
  await page.getByRole('button', { name: '批次編輯', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '歌詞和弦批次編輯' });
  await dialog.getByRole('textbox', { name: '歌詞和弦原文' }).fill('[C]原文 [Hmaj9]錯誤');
  await expect(dialog.getByRole('alert')).toContainText('無法辨識和弦');
  await expect(dialog.getByRole('button', { name: /^套用/ })).toBeDisabled();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByText('內容已與伺服器同步')).toBeVisible();
  await page.getByRole('button', { name: '批次編輯', exact: true }).click();
  await dialog.getByRole('tab', { name: '替換和弦' }).click();
  await dialog.getByRole('combobox', { name: '替換範圍' }).selectOption('song');
  await dialog.getByRole('textbox', { name: '新和弦' }).fill('Dm');
  await expect(dialog.getByRole('region', { name: '批次編輯預覽' })).toContainText('共 1 處');
  const box = await dialog.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390);
  await dialog.getByRole('button', { name: '替換 1 處' }).click();
  await page.getByRole('button', { name: '復原', exact: true }).click();
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect.poll(() => state.song.sections[0].chords[0][0]).toBe('Dm');
  expect(state.song.sections[0].chords[0][4]).toBe('C/G');
  expect(state.song.sections[0].chords[0][8]).toBe('Cmaj7');
});

test('print preview paginates long content and exports A4 without changing the editor', async ({ page }) => {
  const state = await setup(page);
  state.song.sections[0].capo = 2;
  const source = state.song.sections[0];
  source.measures = Array.from({ length: 24 }, () => structuredClone(source.measures[0]));
  source.chords = Array.from({ length: 24 }, () => ['C', ...Array(15).fill(null)]);
  source.lyrics = Array.from({ length: 24 }, () => ['沿著海岸慢慢走，這是用來確認換行的原創長歌詞。'.repeat(4), ...Array(15).fill(null)]);
  state.song.sections.push({ ...structuredClone(source), id: '11', title: '副歌' });
  await page.reload();
  await expect(page.getByText('內容已與伺服器同步')).toBeVisible();
  const title = page.getByRole('textbox', { name: '歌曲名稱' });
  await title.fill('尚未儲存的長歌名'.repeat(8));
  await page.getByRole('button', { name: '匯出', exact: true }).click();
  await page.getByRole('button', { name: '列印樂譜' }).click();
  const dialog = page.getByRole('dialog', { name: '列印樂譜', exact: true });
  const print = dialog.getByRole('button', { name: '列印／存成 PDF' });
  await expect(print).toBeEnabled();
  await dialog.getByRole('combobox', { name: '每行小節數' }).selectOption('2');
  await dialog.getByRole('combobox', { name: '字級', exact: true }).selectOption('16');
  await dialog.getByRole('checkbox', { name: '每個段落換頁' }).check();
  await dialog.getByRole('combobox', { name: '音高', exact: true }).selectOption('concert');
  await expect(print).toBeEnabled();
  const papers = dialog.getByTestId('print-page');
  expect(await papers.count()).toBeGreaterThan(2);
  await expect(papers.first().getByTestId('print-chord').first()).toHaveText('D');
  await expect(papers.first().getByText('不夾 Capo（原 Capo 2）')).toBeVisible();
  const overflow = await papers.evaluateAll(elements => elements.some(paper => [...paper.querySelectorAll('.gflow-print-measure')].some(element => element.scrollWidth > element.clientWidth + 1)));
  expect(overflow).toBe(false);
  await dialog.screenshot({ path: test.info().outputPath('print-desktop.png') });
  const pdf = await page.pdf({ path: test.info().outputPath('portrait.pdf'), preferCSSPageSize: true });
  const pdfText = pdf.toString('latin1');
  expect((pdfText.match(/\/Type \/Page\b/g) ?? []).length).toBe(await papers.count());
  expect(pdfText).toMatch(/\/MediaBox \[0 0 59[45][.\d]* 84[12][.\d]*\]/);
  await page.evaluate(() => { window.print = () => { window.dispatchEvent(new Event('afterprint')); }; });
  await print.click();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page).toHaveURL(/\/songs\/1\/create$/);
  await expect(title).toHaveValue('尚未儲存的長歌名'.repeat(8));
  expect(state.song.title).toBe('原創練習曲');
  await page.getByRole('button', { name: '復原', exact: true }).click();
  await expect(title).toHaveValue('原創練習曲');
});

test('mobile printing remembers output preferences and renders landscape chord diagrams', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.getByRole('button', { name: '匯出', exact: true }).click();
  await page.getByRole('button', { name: '列印樂譜' }).click();
  const dialog = page.getByRole('dialog', { name: '列印樂譜', exact: true });
  await dialog.getByRole('combobox', { name: '紙張方向' }).selectOption('landscape');
  await dialog.getByRole('combobox', { name: '每行小節數' }).selectOption('3');
  const print = dialog.getByRole('button', { name: '列印／存成 PDF' });
  await expect(print).toBeEnabled();
  await expect(dialog.getByTestId('print-page').locator('.gflow-print-diagram svg')).toHaveCount(1);
  await dialog.screenshot({ path: test.info().outputPath('print-mobile.png') });
  const pdf = await page.pdf({ path: test.info().outputPath('landscape.pdf'), preferCSSPageSize: true });
  expect(pdf.toString('latin1')).toMatch(/\/MediaBox \[0 0 84[12][.\d]* 59[45][.\d]*\]/);
  await page.evaluate(() => { window.print = () => { window.dispatchEvent(new Event('afterprint')); }; });
  await print.click();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '匯出', exact: true }).click();
  await page.getByRole('button', { name: '列印樂譜' }).click();
  await expect(dialog.getByRole('combobox', { name: '紙張方向' })).toHaveValue('landscape');
  await expect(dialog.getByRole('combobox', { name: '每行小節數' })).toHaveValue('3');
  await dialog.getByRole('checkbox', { name: '顯示和弦圖' }).uncheck();
  await expect(print).toBeEnabled();
  await expect(dialog.getByTestId('print-page').locator('.gflow-print-diagram')).toHaveCount(0);
  const box = await dialog.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390);
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '練習', exact: true }).click();
  await page.getByRole('button', { name: '更多歌曲操作' }).click();
  await page.getByRole('button', { name: '列印樂譜', exact: true }).click();
  await expect(print).toBeEnabled();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByRole('button', { name: '更多歌曲操作' })).toHaveAttribute('aria-expanded', 'false');
});
