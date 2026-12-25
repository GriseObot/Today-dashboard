import test from 'node:test';
import assert from 'node:assert/strict';
import { applyImport, countImported, ImportError, parseImport } from '../docs/import.js';
import { emptyData, parseData } from '../docs/data.js';

const NOW = '2026-12-25T20:20';
const TEXT = `DASH1
#E
見本の予定
2026-12-26 10:00
2026-12-26 11:00
いいえ
見本の場所
2行目
#E
終日の見本
2026/12/27 0:00
2026/12/27 23:59
はい

#R
時刻あり
2026-12-26 18:00
高
#R
時刻なし
2026-12-26 00:00
なし
#R
期限なし

なし
`;

test('予定とリマインダーを読む', () => {
  const r = parseImport(TEXT);
  assert.deepEqual(r, {
    skipped: 0,
    events: [
      { title: '見本の予定', start: '2026-12-26T10:00', end: '2026-12-26T11:00', allDay: false, place: '見本の場所 2行目' },
      { title: '終日の見本', start: '2026-12-27T00:00', end: '2026-12-27T23:59', allDay: true, place: '' },
    ],
    tasks: [
      { title: '時刻あり', dueDate: '2026-12-26', dueTime: '18:00', starred: true },
      { title: '時刻なし', dueDate: '2026-12-26', dueTime: null, starred: false },
      { title: '期限なし', dueDate: null, dueTime: null, starred: false },
    ],
  });
  assert.deepEqual(parseImport(TEXT.replaceAll('\n', '\r\n')), r);
});

test('決まった形でなければ断る', () => {
  for (const text of ['', 'こんにちは', '#E\na', 'DASH2\n#R\na', 'DASH1\n#E\nこわれた予定']) {
    assert.throws(() => parseImport(text), ImportError);
  }
  assert.deepEqual(parseImport('DASH1\n\n\n'), { events: [], tasks: [], skipped: 0 });
});

test('読めない分は飛ばして数える', () => {
  const r = parseImport(`${TEXT}#R\n日付が変\n2026-02-30 10:00\nなし\n#E\n逆\n2026-12-26 11:00\n2026-12-26 10:00\nいいえ`);
  assert.deepEqual([r.events.length, r.tasks.length, r.skipped], [2, 3, 2]);
});

test('手入力は残り、2回取り込んでも増えず、星と完了を引き継ぐ', () => {
  const data = emptyData(NOW);
  data.events.push({ id: 'm', title: '手入力', start: '2026-12-26T10:00', end: '2026-12-26T11:00', allDay: false, place: '', source: 'manual' });
  data.tasks.push({ id: 'n', title: '時刻なし', dueDate: '2026-12-26', dueTime: null, starred: false, completedOn: null, source: 'manual' });
  const once = applyImport(data, parseImport(TEXT), NOW);
  assert.deepEqual(countImported(once), { events: 2, tasks: 3 });
  const done = once.tasks.find((t) => t.title === '時刻なし' && t.source === 'import');
  done.completedOn = '2026-12-25';
  done.starred = true;
  const twice = applyImport(once, parseImport(TEXT), '2026-12-25T21:00');
  assert.deepEqual([twice.events.length, twice.tasks.length], [3, 4]);
  assert.deepEqual(twice.tasks.find((t) => t.id === done.id), done);
  assert.equal(twice.tasks.find((t) => t.id === 'n').completedOn, null);
  assert.equal(twice.settings.lastImportAt, '2026-12-25T21:00');
  assert.deepEqual(parseData(JSON.stringify(twice), NOW), twice);
  const none = applyImport(twice, parseImport('DASH1'), NOW);
  assert.deepEqual([none.events.length, none.tasks.length], [1, 1]);
});

test('HTMLに見える名前もそのまま持つ', () => {
  assert.equal(parseImport('DASH1\n#R\n<b>テスト</b>\n\nなし').tasks[0].title, '<b>テスト</b>');
});
