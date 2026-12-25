// 保存データの形と検査。画面にも保存領域にも触れない。

export const VERSION = 1;
export const MAX_HABITS = 5;
export const MAX_HABIT_NAME = 6;

export const newId = () => crypto.randomUUID();

export const emptyData = (now) => ({
  version: VERSION,
  events: [],
  tasks: [],
  habits: ['水分', '運動', '復習', '早寝'].map((name) => ({ id: newId(), name, log: [] })),
  exam: null,
  settings: {
    placeName: null, latitude: null, longitude: null,
    lastImportAt: null, lastExportAt: null, createdAt: now,
  },
});

export const isDate = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
export const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const isStamp = (s) =>
  typeof s === 'string' && s.length === 16 && s[10] === 'T' && isDate(s.slice(0, 10)) && isTime(s.slice(11));

export class DataError extends Error {}

const check = (ok, message) => { if (!ok) throw new DataError(message); };
const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (s) => typeof s === 'string' && s.trim() !== '';
const optional = (value, test, message) => {
  if (value === undefined || value === null || value === '') return null;
  check(test(value), message);
  return value;
};
const list = (value, name, read) => {
  check(Array.isArray(value), `${name}の一覧がありません`);
  const ids = new Set();
  return value.map((x, i) => {
    const where = `${name}の${i + 1}件目`;
    check(isObject(x), `${where}が読めません`);
    check(isText(x.id) && !ids.has(x.id), `${where}の番号が正しくありません`);
    ids.add(x.id);
    return { id: x.id, ...read(x, where) };
  });
};
const source = (x) => (x.source === 'import' ? 'import' : 'manual');

/**
 * 検査して、いまの形にそろえて返す。読めないものはDataErrorを投げる。
 * 後から増えた項目がない古いデータは、初期値で補う。
 */
export function readData(raw, now) {
  check(isObject(raw), 'ダッシュボードのデータではありません');
  check(Number.isInteger(raw.version) && raw.version >= 1, 'ダッシュボードのデータではありません');
  check(raw.version <= VERSION, '新しい版で作られたデータです。アプリを更新してください');

  const events = list(raw.events, '予定', (x, where) => {
    check(isText(x.title), `${where}に名前がありません`);
    check(isStamp(x.start) && isStamp(x.end), `${where}の日時が正しくありません`);
    check(x.end >= x.start, `${where}の終了が開始より前です`);
    return {
      title: x.title, start: x.start, end: x.end, allDay: x.allDay === true,
      place: typeof x.place === 'string' ? x.place : '', source: source(x),
    };
  });
  const tasks = list(raw.tasks, 'タスク', (x, where) => {
    check(isText(x.title), `${where}に名前がありません`);
    const dueDate = optional(x.dueDate, isDate, `${where}の期限が正しくありません`);
    const dueTime = optional(x.dueTime, isTime, `${where}の時刻が正しくありません`);
    return {
      title: x.title, dueDate, dueTime: dueDate ? dueTime : null, starred: x.starred === true,
      completedOn: optional(x.completedOn, isDate, `${where}の完了日が正しくありません`),
      source: source(x),
    };
  });
  const habits = list(raw.habits, '習慣', (x, where) => {
    check(isText(x.name) && [...x.name].length <= MAX_HABIT_NAME, `${where}の名前が正しくありません`);
    check(Array.isArray(x.log) && x.log.every(isDate), `${where}の記録が正しくありません`);
    return { name: x.name, log: [...new Set(x.log)].sort() };
  });
  check(habits.length <= MAX_HABITS, `習慣が${MAX_HABITS}つを超えています`);

  let exam = null;
  if (raw.exam !== null && raw.exam !== undefined) {
    check(isObject(raw.exam) && isText(raw.exam.name) && isDate(raw.exam.date), '試験の内容が正しくありません');
    exam = { name: raw.exam.name, date: raw.exam.date };
  }

  const s = raw.settings ?? {};
  check(isObject(s), '設定が読めません');
  const within = (limit) => (n) => typeof n === 'number' && Math.abs(n) <= limit;
  return {
    version: VERSION, events, tasks, habits, exam,
    settings: {
      placeName: optional(s.placeName, isText, '天気の地点が正しくありません'),
      latitude: optional(s.latitude, within(90), '天気の地点が正しくありません'),
      longitude: optional(s.longitude, within(180), '天気の地点が正しくありません'),
      lastImportAt: optional(s.lastImportAt, isStamp, '取り込んだ日時が正しくありません'),
      lastExportAt: optional(s.lastExportAt, isStamp, '書き出した日時が正しくありません'),
      createdAt: optional(s.createdAt, isStamp, '使い始めた日時が正しくありません') ?? now,
    },
  };
}

export function parseData(text, now) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new DataError('ダッシュボードのデータではありません');
  }
  return readData(raw, now);
}
