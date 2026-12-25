import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../docs/logic.js';
import { DEFAULT_ACCENT, emptyData, parseData, DataError } from '../docs/data.js';

const NOW = '2026-12-25T20:20';
const TODAY = '2026-12-25';
let n = 0;
const ev = (start, end, more = {}) =>
  ({ id: `e${++n}`, title: `予定${n}`, start, end, allDay: false, place: '', source: 'manual', ...more });
const task = (title, dueDate, more = {}) =>
  ({ id: `t${++n}`, title, dueDate, dueTime: null, starred: false, completedOn: null, source: 'manual', ...more });
const titles = (list) => list.map((t) => t.title);

test('ローカル時刻の文字列を作る', () => {
  assert.equal(L.stamp(new Date(2026, 11, 25, 0, 5)), '2026-12-25T00:05');
});

test('21:00開始の予定まで40分', () => {
  const r = L.nextEvent([ev(`${TODAY}T21:00`, `${TODAY}T22:00`)], NOW);
  assert.deepEqual([r.head, r.value, r.minutes, r.note], ['次の予定まで', '40分', 40, '21:00から']);
  assert.equal(L.duration(80), '1時間20分');
  assert.equal(L.duration(120), '2時間');
});

test('今日になければ明日、その先は日付、14日を超えたらなし', () => {
  const on = (d) => L.nextEvent([ev(`${d}T10:00`, `${d}T11:00`)], NOW)?.value;
  assert.equal(on('2026-12-26'), '明日 10:00');
  const tomorrow = L.nextEvent([ev('2026-12-26T10:00', '2026-12-26T11:00')], NOW);
  assert.deepEqual([tomorrow.head, tomorrow.big, tomorrow.note, tomorrow.minutes], ['次の予定は', '10:00', '明日', null]);
  assert.equal(on('2026-12-28'), '12月28日');
  assert.equal(on('2027-01-08'), '1月8日');
  assert.equal(on('2027-01-09'), undefined);
  assert.equal(L.nextEvent([ev(`${TODAY}T21:00`, `${TODAY}T22:00`, { allDay: true })], NOW), null);
});

test('最優先の3つと繰り上がり', () => {
  const late = task('期限切れ', '2026-12-24');
  const list = [task('今日1', TODAY), task('今日2', TODAY), task('星', '2026-12-26', { starred: true }), late];
  let r = L.arrangeTasks(list, NOW);
  assert.deepEqual([titles(r.top), r.moreCount], [['期限切れ', '星', '今日1'], 1]);
  late.completedOn = TODAY;
  r = L.arrangeTasks(list, NOW);
  assert.deepEqual([titles(r.top), r.moreCount], [['星', '今日1', '今日2'], 0]);
  assert.deepEqual(titles(r.today), ['期限切れ']);
  assert.equal(L.arrangeTasks(list, '2026-12-26T00:00').visibleCount, 3);
});

test('期限切れ3件なら星は出ない', () => {
  const list = [task('星', null, { starred: true }), task('c', '2026-12-24'), task('b', '2026-12-23'), task('a', '2026-12-22')];
  const r = L.arrangeTasks(list, NOW);
  assert.deepEqual([titles(r.top), r.moreCount], [['a', 'b', 'c'], 1]);
});

test('期限の時刻', () => {
  const at18 = task('x', TODAY, { dueTime: '18:00' });
  assert.equal(L.isOverdue(at18, NOW), true);
  assert.equal(L.isOverdue(at18, `${TODAY}T18:00`), false);
  assert.equal(L.dueLabel(at18, NOW), '期限切れ 今日 18:00');
  assert.equal(L.dueLabel(at18, `${TODAY}T10:00`), '今日 18:00まで');
  const day = task('y', TODAY);
  assert.equal(L.isOverdue(day, NOW), false);
  assert.equal(L.dueLabel(day, NOW), '今日まで');
});

test('期限なしは要約に入らない。期限切れは文を分けて返す', () => {
  const data = { ...emptyData(NOW), tasks: [task('なし', null)] };
  assert.deepEqual(titles(L.arrangeTasks(data.tasks, NOW).undated), ['なし']);
  assert.deepEqual(L.summary(data, NOW), {
    events: '今日の予定はすべて終わりました', tasks: '今日のタスクは残り0件', overdue: '', habits: '習慣は0/4を達成',
  });
  data.tasks.push(task('a', '2026-12-24'), task('b', TODAY));
  data.events.push(ev(`${TODAY}T21:00`, `${TODAY}T22:00`));
  const s = L.summary(data, NOW);
  assert.deepEqual([s.events, s.tasks, s.overdue], ['今日の予定はあと1件', '今日のタスクは残り2件', 'うち期限切れ1件']);
  data.events.push(ev(`${TODAY}T20:00`, '2026-12-26T01:00', { title: '夜' }));
  assert.equal(L.summary(data, NOW).events, 'いまは「夜」、明日 01:00まで');
});

test('習慣の連続', () => {
  const log = ['2026-12-22', '2026-12-23', '2026-12-24'];
  assert.equal(L.habitStatus(log, TODAY).label, '3日連続');
  assert.equal(L.habitStatus([...log, TODAY], TODAY).label, '4日連続');
  assert.equal(L.habitStatus(['2026-12-23'], TODAY).label, '未');
  assert.equal(L.habitStatus([TODAY], TODAY).label, '達成');
  assert.equal(L.habitStatus([TODAY], '2026-12-26').done, false);
});

test('試験までの日数', () => {
  assert.equal(L.examLabel('2027-01-24', TODAY), 'あと30日');
  assert.equal(L.examLabel(TODAY, TODAY), '今日');
  assert.equal(L.examLabel('2026-12-24', TODAY), '終了');
});

test('時間軸：空き、範囲、重なり、日またぎ', () => {
  const list = [
    ev(`${TODAY}T13:00`, `${TODAY}T16:00`), ev(`${TODAY}T18:30`, `${TODAY}T19:30`),
    ev(`${TODAY}T19:00`, `${TODAY}T19:15`), ev(`${TODAY}T23:00`, '2026-12-26T07:00'),
  ];
  const r = L.layoutDay(list, TODAY, NOW, 44);
  assert.deepEqual(r.gaps.map((g) => g.label), ['空き 2時間30分', '空き 3時間30分']);
  assert.deepEqual([r.fromHour, r.toHour, r.nowMinute], [8, 24, 1220]);
  assert.deepEqual(r.items.map((i) => [i.column, i.columns]), [[0, 1], [0, 2], [1, 2], [0, 1]]);
  assert.deepEqual([r.items[3].from, r.items[3].to], [1380, 1440]);
  const next = L.layoutDay(list, '2026-12-26', NOW, 44);
  assert.deepEqual([next.fromHour, next.items[0].from, next.items[0].to, next.nowMinute], [0, 0, 420, null]);
  const gap = (end) => L.layoutDay([ev(`${TODAY}T09:00`, `${TODAY}T10:00`), ev(`${TODAY}T${end}`, `${TODAY}T12:00`)], TODAY, NOW).gaps.length;
  assert.deepEqual([gap('10:44'), gap('10:45')], [0, 1]);
});

test('「空き」の文字は、時刻の線と現在時刻の線を避ける', () => {
  const at = (from, to, now) => L.gapLabelAt({ shownFrom: from, to }, now, 15);
  assert.equal(at(630, 780, null), 690);
  assert.equal(at(900, 990, 950), 930);
  for (let now = 900; now <= 990; now++) assert.ok(Math.abs(at(900, 990, now) - now) >= 15, String(now));
  assert.equal(at(585, 630, null), 607.5);
});

test('選んだ色は、暗い背景で読める明るさになる', () => {
  assert.equal(L.readableAccent('#7df0a6'), '#7df0a6');
  for (const c of ['#000000', '#102080', '#ff0000', '#0000ff', '#333333', '#ffffff']) {
    assert.match(L.readableAccent(c), /^#[0-9a-f]{6}$/);
    assert.ok(L.luminance(L.readableAccent(c)) >= 0.58, c);
  }
});

test('終日の予定は、0:00終わりでも最終日を数えすぎない', () => {
  const list = [ev(`${TODAY}T00:00`, '2026-12-26T00:00', { allDay: true })];
  assert.equal(L.allDayOn(list, TODAY).length, 1);
  assert.equal(L.allDayOn(list, '2026-12-26').length, 0);
});

test('書き出しの案内は14日後から', () => {
  const s = { lastExportAt: null, createdAt: '2026-12-11T20:21' };
  assert.equal(L.needsExport(s, NOW), false);
  assert.equal(L.needsExport({ ...s, createdAt: '2026-12-11T20:20' }, NOW), true);
  assert.equal(L.needsExport({ lastExportAt: '2026-12-20T00:00', createdAt: '2026-01-01T00:00' }, NOW), false);
});

test('書き出して読み込むと同じ状態に戻る', () => {
  const data = emptyData(NOW);
  data.events.push(ev(`${TODAY}T21:00`, `${TODAY}T22:00`));
  data.tasks.push(task('<b>テスト</b>', TODAY, { dueTime: '18:00', starred: true }));
  data.exam = { name: '試験', date: '2027-01-24' };
  assert.deepEqual(parseData(JSON.stringify(data), '2030-01-01T00:00'), data);
});

test('古いデータは初期値で補い、壊れたデータは断る', () => {
  const old = parseData('{"version":1,"events":[],"tasks":[{"id":"a","title":"x"}],"habits":[]}', NOW);
  assert.equal(old.tasks[0].dueDate, null);
  assert.equal(old.settings.createdAt, NOW);
  const before = emptyData(NOW);
  Object.assign(before.settings, { placeName: null, latitude: null, longitude: null });
  assert.deepEqual(Object.keys(parseData(JSON.stringify(before), NOW).settings), ['lastImportAt', 'lastExportAt', 'createdAt', 'accent']);
  assert.equal(old.settings.accent, DEFAULT_ACCENT);
  before.settings.accent = 'red;}';
  assert.equal(parseData(JSON.stringify(before), NOW).settings.accent, DEFAULT_ACCENT);
  const bad = (change) => {
    const d = emptyData(NOW);
    change(d);
    assert.throws(() => parseData(JSON.stringify(d), NOW), DataError);
  };
  bad((d) => { d.version = 2; });
  bad((d) => { delete d.events; });
  bad((d) => { d.tasks.push(task('x', '2026-02-30')); });
  bad((d) => { d.events.push(ev('2026-12-25T10:00', '2026-12-25T09:00')); });
  bad((d) => { d.habits.push(d.habits[0]); });
  for (const text of ['', '[]', 'null', '{', '{"a":1}']) assert.throws(() => parseData(text, NOW), DataError);
});
