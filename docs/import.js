// 版：段階3-1
// ショートカットがコピーした文字を読む。画面にも保存領域にも触れない。

import { isDate, isStamp, newId } from './data.js';

export const HEADER = 'DASH1';
const EVENT = '#E';
const REMINDER = '#R';

export class ImportError extends Error {}

const clean = (s) => s.replace(/\s+/g, ' ').trim();

/** 「2026-12-26 10:00」や「2026/12/26 9:00」を保存用の形にそろえる。読めなければnull */
function readStamp(s) {
  const m = clean(s).match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T ](\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const [, y, ...rest] = m;
  const [mo, d, h, mi] = rest.map((x) => x.padStart(2, '0'));
  const stamp = `${y}-${mo}-${d}T${h}:${mi}`;
  return isStamp(stamp) ? stamp : null;
}

function readEvent([title = '', start = '', end = '', allDay = '', ...place]) {
  const event = {
    title: clean(title), start: readStamp(start), end: readStamp(end),
    allDay: { はい: true, いいえ: false }[clean(allDay)],
    place: clean(place.join(' ')), // 場所には改行が入ることがある
  };
  const ok = event.title && event.start && event.end && event.end >= event.start && event.allDay !== undefined;
  return ok ? event : null;
}

function readReminder([title = '', due = '', priority = '']) {
  const task = { title: clean(title), dueDate: null, dueTime: null, starred: clean(priority) === '高' };
  if (!task.title) return null;
  if (clean(due)) {
    const stamp = readStamp(due);
    if (!stamp || !isDate(stamp.slice(0, 10))) return null;
    task.dueDate = stamp.slice(0, 10);
    // 時刻なしのリマインダーは0:00と出る(iPadで確認済み)
    task.dueTime = stamp.endsWith('T00:00') ? null : stamp.slice(11);
  }
  return task;
}

/** 読めない分は飛ばして数える。こちらの形でなければImportErrorを投げる */
export function parseImport(text) {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r\n|\r|\n/);
  if (lines[0].trim() !== HEADER) {
    throw new ImportError('ショートカットでコピーした内容ではありません。ショートカットを実行してから、もう一度押してください');
  }
  const result = { events: [], tasks: [], skipped: 0 };
  const blocks = [];
  for (const line of lines.slice(1)) {
    const mark = line.trim();
    if (mark === EVENT || mark === REMINDER) blocks.push({ mark, fields: [] });
    else if (blocks.length) blocks.at(-1).fields.push(line);
    else if (mark) result.skipped++;
  }
  for (const { mark, fields } of blocks) {
    const item = mark === EVENT ? readEvent(fields) : readReminder(fields);
    if (!item) result.skipped++;
    else (mark === EVENT ? result.events : result.tasks).push(item);
  }
  if (result.skipped && !result.events.length && !result.tasks.length) {
    throw new ImportError('1件も読めませんでした。ショートカットの作り方を確かめてください');
  }
  return result;
}

const taskKey = (t) => JSON.stringify([t.title, t.dueDate, t.dueTime]);
const manual = (x) => x.source !== 'import';

/** 前回取り込んだ分だけを置き換えた、新しいデータを返す */
export function applyImport(data, imported, now) {
  const previous = new Map();
  for (const t of data.tasks.filter((x) => !manual(x))) {
    previous.set(taskKey(t), [...(previous.get(taskKey(t)) ?? []), t]);
  }
  const tasks = imported.tasks.map((t) => {
    const old = previous.get(taskKey(t))?.shift();
    return {
      ...t, id: old?.id ?? newId(), starred: t.starred || !!old?.starred,
      completedOn: old?.completedOn ?? null, source: 'import',
    };
  });
  return {
    ...data,
    events: [...data.events.filter(manual), ...imported.events.map((e) => ({ ...e, id: newId(), source: 'import' }))],
    tasks: [...data.tasks.filter(manual), ...tasks],
    settings: { ...data.settings, lastImportAt: now },
  };
}

export const countImported = (data) => ({
  events: data.events.filter((x) => !manual(x)).length,
  tasks: data.tasks.filter((x) => !manual(x)).length,
});
