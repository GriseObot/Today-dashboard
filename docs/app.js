// 版：段階5-4
import * as L from './logic.js';
import * as T from './timer.js';
import { arc, enter, isCalm, morph, morphRows, roll, setGlass, tickDigits } from './look.js';
import { emptyData, isColor, isDate, isTime, MAX_HABITS, MAX_HABIT_NAME, newId, parseData, DataError } from './data.js';
import { applyImport, countImported, ImportError, parseImport } from './import.js';

const KEY = 'today-dashboard:data';
const TIMER = 'today-dashboard:timer';
const BROKEN = 'today-dashboard:broken-';
// 時間軸の寸法(px)。文字が標準より大きいときは、同じ割合で広げる
const HOUR_HEIGHT = 44;
const MIN_HOUR_HEIGHT = 28; // 1画面に収めるときは、ここまで縮める
const MIN_EVENT_HEIGHT = 44;
const AXIS_GUTTER = 48;
const LINE_CLEARANCE = 11; // 「空き」の文字と現在時刻の線の間
const STANDARD_FONT = 17;
const COLORS = [
  ['緑', '#7df0a6'], ['水色', '#7fe3ff'], ['青', '#a6caff'], ['紫', '#d3c2ff'],
  ['ピンク', '#ffbad6'], ['オレンジ', '#ffc48c'], ['黄', '#ffe27a'],
];

const $ = (id) => document.getElementById(id);
const now = () => L.stamp(new Date());

// ---- 部品 ----

/** 文字は必ず文字として入れる。HTMLとしては解釈させない */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === 'style') Object.assign(el.style, value);
    else if (value === true) el.setAttribute(name, '');
    else if (value !== false && value !== undefined) el.setAttribute(name, value);
  }
  el.append(...children.filter((c) => c !== '' && c !== null && c !== undefined));
  return el;
}

const ICONS = {
  check: 'M6 12.5l4 4 8-9',
  star: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.7-5 2.7 1.1-5.5L4 9.7 9.6 9z',
};
const HABIT_ICONS = new Map([
  ['水分', 'M12 3.5s6 6.2 6 10.5a6 6 0 0 1-12 0c0-4.3 6-10.5 6-10.5z'],
  ['運動', 'M3 12h2M19 12h2M7 7v10M17 7v10M7 12h10'],
  ['復習', 'M12 6.5C10 5 7 5 4 5.5v13c3-.5 6-.5 8 1 2-1.5 5-1.5 8-1v-13c-3-.5-6-.5-8 1zM12 6.5v13'],
  ['早寝', 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z'],
]);
function icon(path) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const attrs = {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', path);
  svg.append(p);
  return svg;
}

/** 中身が変わったときだけ書き換える(読み上げやフォーカスを邪魔しないため)。増えたkeyつきの要素を返す */
const rendered = new Map();
function put(id, nodes, write = morph) {
  const list = nodes.filter((n) => n !== '').map((n) => (typeof n === 'string' ? document.createTextNode(n) : n));
  const html = list.map((n) => n.outerHTML ?? `t:${n.data}`).join('');
  if (rendered.get(id) === html) return [];
  const first = !rendered.has(id);
  rendered.set(id, html);
  return write($(id), list, first);
}
const text = (id, value) => put(id, [value]);

// ---- 保存 ----

let data;
let lastRaw = null;
let saveFailed = false;
let isNew = false;
let brokenNotice = '';

function readStorage() {
  let raw;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    saveFailed = true;
    data = emptyData(now());
    return;
  }
  if (raw === null) {
    isNew = true;
    data = emptyData(now());
    return;
  }
  try {
    data = parseData(raw, now());
    lastRaw = raw;
  } catch (error) {
    data = emptyData(now());
    keepBroken(raw, error);
  }
}

let blocked = false; // 壊れたデータを別名で残せなかったときは、上書きしない
function keepBroken(raw, error) {
  try {
    const name = BROKEN + now();
    localStorage.setItem(name, raw);
    if (localStorage.getItem(name) !== raw) throw new Error('not stored');
    brokenNotice = `前の内容を読めませんでした(${error.message})。消さずに別に残してあります。設定の「読めなかったデータ」から取り出せます。`;
    save();
  } catch {
    blocked = true;
    saveFailed = true;
    brokenNotice = '前の内容を読めず、別に残すこともできませんでした。上書きを防ぐため、保存を止めています。';
  }
}

function brokenKeys() {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(BROKEN)).sort();
  } catch {
    return [];
  }
}

function save() {
  try {
    if (blocked) throw new Error('blocked');
    const raw = JSON.stringify(data);
    localStorage.setItem(KEY, raw);
    if (localStorage.getItem(KEY) !== raw) throw new Error('not stored');
    lastRaw = raw;
    saveFailed = false;
  } catch {
    saveFailed = true;
  }
}

/** 別の画面で変わっていたら読み直す。古い内容で上書きしないため */
function syncFromStorage() {
  if (saveFailed) return;
  let raw;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return;
  }
  if (raw === null || raw === lastRaw) return;
  try {
    data = parseData(raw, now());
    lastRaw = raw;
    hideToast();
  } catch { /* 読めない内容は採用しない。次に開いたときに別名で残す */ }
}

let undoTo = null;
/** 設定などの画面を開いていても押せるよう、いちばん手前の画面に置く */
function placeToast() {
  const front = ['confirm', 'paste', 'formDialog', 'settings'].map($).find((d) => d.open);
  (front ?? document.body).append($('toast'));
}
let toastTimer;
function hideToast() {
  undoTo = null;
  clearTimeout(toastTimer);
  $('toast').hidden = true;
}
function toast(message, undo = null) {
  hideToast();
  undoTo = undo;
  $('toastText').textContent = '';
  $('undo').hidden = !undo;
  placeToast();
  $('toast').hidden = false;
  $('toastText').textContent = message; // 出してから文字を入れると、VoiceOverで読まれやすい
  toastTimer = setTimeout(hideToast, 7000);
}

/** 変更して保存する。messageがあれば「元に戻す」を7秒出す */
function change(edit, message) {
  syncFromStorage();
  const before = structuredClone(data);
  edit(data);
  save();
  if (message) toast(message, before);
  else hideToast();
  draw();
}

// ---- 画面 ----

let shownDay = 0; // 時間軸に出す日。0は今日、1は明日
let undatedOpen = false;
let lastDate = null;
let updateReady = false;

/** 文字が標準より大きいときは、寸法と段の数を合わせる */
const fontScale = () => Math.max(1, parseFloat(getComputedStyle(document.documentElement).fontSize) / STANDARD_FONT);
function setColumns() {
  const width = innerWidth / fontScale();
  document.documentElement.dataset.cols = width >= 1100 ? 3 : width >= 700 ? 2 : 1;
}
const setAccent = (color) => document.documentElement.style.setProperty('--hi', L.readableAccent(color));

function taskRow(t, time) {
  const due = L.dueLabel(t, time);
  const late = !t.completedOn && L.isOverdue(t, time);
  return h('div', { class: t.completedOn ? 'row done' : 'row', 'data-key': t.id },
    h('button', { type: 'button', class: 'check', 'data-act': 'check', 'data-id': t.id, 'aria-pressed': String(!!t.completedOn), 'aria-label': `${t.title}を完了` },
      h('i', {}, icon(ICONS.check))),
    h('button', { type: 'button', class: 'name', 'data-act': 'task', 'data-id': t.id }, h('span', {}, t.title),
      due && h('small', { class: late ? 'late' : undefined }, due)),
    h('button', { type: 'button', class: 'star', 'data-act': 'star', 'data-id': t.id, 'aria-pressed': String(t.starred), 'aria-label': `${t.title}に星をつける` },
      icon(ICONS.star)));
}

/** 件数だけを強調の色にする */
const withCounts = (sentence) => sentence.split(/(\d+件|\d+\/\d+)/).map((part, i) => (i % 2 ? h('b', {}, part) : part));

function drawTop(time, today) {
  text('date', `${L.monthDay(today)} ${L.weekday(today)}曜日`);
  roll($('clock'), `${Number(time.slice(11, 13))}:${time.slice(14)}`);
  const next = L.nextEvent(data.events, time);
  text('nextHead', `${next?.head ?? '次の予定は'}、`);
  roll($('nextValue'), next?.value ?? 'ありません');
  text('nextEnd', '。');
  const s = L.summary(data, time);
  put('summary', [h('span', {}, `${s.events}。`),
    h('span', {}, ...withCounts(s.tasks), s.overdue ? '、' : '。'),
    ...(s.overdue ? [h('span', {}, h('b', { class: 'late' }, s.overdue), '。')] : []),
    ...(s.habits ? [h('span', {}, ...withCounts(s.habits), '。')] : [])]);
  text('examName', data.exam?.name ?? '');
  roll($('examDays'), data.exam ? L.examLabel(data.exam.date, today) : '試験日を設定');
  drawNext(next);
}

function drawNext(next) {
  const big = next?.big ?? 'なし';
  $('nextBig').className = /^\d+分$/.test(big) ? '' : 'long';
  roll($('nextBig'), big);
  text('nextNote', next?.note ?? '');
  // 1周を60分とする。それより先の予定では満ちたまま、今日でなければ出さない
  arc($('nextArc'), next && next.minutes !== null ? Math.min(60, next.minutes) / 60 : 0);
  put('next', next
    ? [h('strong', {}, next.event.title),
      h('span', { class: 'sub' }, L.timeRange(next.event) + (next.event.place ? ` ${next.event.place}` : ''))]
    : [h('span', { class: 'sub' }, '「今日の予定」の「追加」から入れられます')]);
}

let held = null; // 完了の印が動き終わるまで、一覧の並べ替えを待たせる
function releaseTasks() {
  clearTimeout(held);
  held = null;
}
function holdTasks() {
  for (const id of ['top3', 'tasks']) rendered.set(id, ''); // 印を直接つけたので、次は必ず書き直す
  held = setTimeout(() => {
    releaseTasks();
    keepFocus(() => drawTasks(now()));
  }, 900);
}
function drawTasks(time) {
  if (held) return;
  const a = L.arrangeTasks(data.tasks, time);
  text('topCount', [
    a.moreCount ? `ほか${a.moreCount}件` : '',
    a.visibleCount ? `${a.doneCount}/${a.visibleCount} 完了` : '',
  ].filter(Boolean).join('、'));
  put('top3', a.top.length
    ? a.top.map((t) => taskRow(t, time))
    : [h('p', { class: 'empty' }, a.doneCount
      ? '急ぎのタスクはすべて終わりました。'
      : '期限切れ、星つき、今日までのタスクが、ここに自動で出ます。')], morphRows);

  const group = (title, list) => (list.length
    ? [h('div', {}, h('h3', {}, title), ...list.map((t) => taskRow(t, time)))] : []);
  const nodes = [...group('今日やること', a.today), ...group('これから', a.upcoming)];
  if (a.undated.length) {
    nodes.push(h('details', { open: undatedOpen, id: 'undated' },
      h('summary', {}, `期限なし ${a.undated.length}件`),
      h('div', {}, ...a.undated.map((t) => taskRow(t, time)))));
  }
  const rest = a.today.length + a.upcoming.length + a.undated.length;
  text('restCount', rest ? `${rest}件` : '');
  put('tasks', nodes.length ? nodes : [h('p', { class: 'empty' }, 'ほかのタスクはありません。')], morphRows);
}

function drawHabits(today) {
  $('habits').dataset.count = data.habits.length;
  put('habits', data.habits.length
    ? data.habits.map((x) => {
      const s = L.habitStatus(x.log, today);
      const path = HABIT_ICONS.get(x.name);
      return h('button', { type: 'button', 'data-act': 'habit', 'data-id': x.id, 'data-key': x.id, 'aria-pressed': String(s.done) },
        h('em', { 'aria-hidden': 'true' }, path ? icon(path) : [...x.name][0]),
        h('span', {}, x.name), h('i', {}, s.label));
    })
    : [h('p', { class: 'empty' }, '「編集」から習慣を追加できます。')]);
}

const press = (box, id) => {
  for (const b of $(box).querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === id));
  $(box).classList.toggle('second', $(box).lastElementChild.dataset.id === id);
};

function drawPlan(time, today) {
  const date = L.addDays(today, shownDay);
  text('planTitle', shownDay ? '明日の予定' : '今日の予定');
  press('days', String(shownDay));
  put('planAllDay', L.allDayOn(data.events, date).map((e) =>
    h('button', { type: 'button', 'data-act': 'event', 'data-id': e.id, 'data-key': e.id }, `終日：${e.title}`)));

  const scale = fontScale();
  const single = document.documentElement.dataset.cols === '1';
  const least = (single ? HOUR_HEIGHT : MIN_HOUR_HEIGHT) * scale;
  const { fromHour, toHour } = L.layoutDay(data.events, date, time);
  $('axis').style.minHeight = `${least * (toHour - fromHour) + 8}px`;
  // 枠の高さに合わせて、1時間の高さを決める
  const hourHeight = Math.max(least, ($('axis').clientHeight - 8) / (toHour - fromHour));
  const plan = L.layoutDay(data.events, date, time, Math.min(1, MIN_EVENT_HEIGHT * scale / hourHeight) * 60);
  const clear = LINE_CLEARANCE * scale / hourHeight * 60;
  const y = (minute) => (minute / 60 - plan.fromHour) * hourHeight;
  const px = (n) => `${Math.round(n * 10) / 10}px`;
  const labels = plan.items.length
    ? plan.gaps.map((g) => ({ from: g.from, at: L.gapLabelAt(g, plan.nowMinute, clear), label: g.label }))
    : [{ from: 0, at: L.gapLabelAt({ shownFrom: 600, to: 720 }, plan.nowMinute, clear), label: '予定はありません' }];

  const nodes = [];
  for (let hour = plan.fromHour; hour <= plan.toHour; hour++) {
    const m = hour * 60;
    // 予定や文字に重なる線は引かない
    const covered = plan.items.some((i) => i.from < m && m < i.shownTo) || labels.some((l) => Math.abs(l.at - m) < clear);
    nodes.push(h('div', { class: covered ? 'hour covered' : 'hour', 'aria-hidden': 'true', style: { top: px(y(m)) } }, `${hour}:00`));
  }
  const entries = []; // 読み上げの順番が時刻どおりになるよう、並べてから入れる
  for (const i of plan.items) {
    const height = (i.shownTo - i.from) / 60 * hourHeight;
    const state = { past: '終了 ', on: 'いま ', future: '' }[i.state];
    entries.push([i.from, h('button', {
      type: 'button', class: `event ${i.state}${height > 48 * scale ? ' tall' : ''}`,
      'data-act': 'event', 'data-id': i.event.id, 'data-key': i.event.id,
      style: {
        top: px(y(i.from)), height: px(height),
        left: `calc(var(--gutter) + (100% - var(--gutter)) * ${i.column / i.columns})`,
        width: `calc((100% - var(--gutter)) / ${i.columns})`,
      },
    }, h('b', {}, i.event.title),
    h('span', {}, state + L.timeRange(i.event) + (i.event.place ? ` ${i.event.place}` : '')))]);
  }
  for (const l of labels) entries.push([l.from, h('div', { class: 'gap', style: { top: px(y(l.at)) } }, l.label)]);
  nodes.push(...entries.sort((a, b) => a[0] - b[0]).map(([, node]) => node));
  if (plan.nowMinute !== null) {
    // 進行中の予定があるときは、予定名に線を重ねず、印だけにする
    const inside = plan.items.some((i) => i.state === 'on');
    nodes.push(h('div', { class: inside ? 'now dot' : 'now', 'data-key': 'now', style: { top: px(y(plan.nowMinute)) } }));
  }
  $('axis').style.setProperty('--gutter', px(AXIS_GUTTER * scale));
  enter(put('axis', nodes).filter((n) => n.dataset.key !== 'now'));
}

// ---- ポモドーロ ----

let timer;
let timerMessage = '';
let timerLoop;
let audio;
let awake = null;

function loadTimer() {
  let saved = null;
  try {
    saved = localStorage.getItem(TIMER);
  } catch { /* 下で最初の状態にする */ }
  if (saved !== null || !timer) timer = T.readTimer(saved, L.dateOf(now()));
}

function setTimer(next, message = '') {
  timer = next;
  timerMessage = message;
  try {
    localStorage.setItem(TIMER, JSON.stringify(timer));
  } catch { /* 保存できなくても、開いている間は動く */ }
  $('pomo').classList.remove('ended');
  drawTimer();
  keepAwake();
}

/** 動いている間は画面が消えないようにする。消えると終わりの音が鳴らないため */
async function keepAwake() {
  const want = T.isRunning(timer) && !document.hidden;
  try {
    if (want && !awake) {
      awake = navigator.wakeLock.request('screen');
      const lock = await awake;
      lock.addEventListener('release', () => { awake = null; });
      if (!T.isRunning(timer)) await lock.release();
    } else if (!want && awake) {
      await (await awake).release();
    }
  } catch {
    awake = null; // 使えない環境では、そのまま動かす
  }
}

/** 音は、画面を押したときに用意しておかないと鳴らせない */
function prepareSound() {
  try {
    audio ??= new AudioContext();
    audio.resume().catch(() => {});
  } catch { /* 音が使えない環境では、画面だけで知らせる */ }
}
function chime() {
  if (!audio) return;
  audio.resume().catch(() => {});
  [659, 784, 1047].forEach((frequency, i) => {
    const at = audio.currentTime + i * 0.28;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(0.22, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 1.1);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 1.2);
  });
}

function checkTimer() {
  const ms = Date.now();
  const endAt = timer.endAt ?? ms;
  const end = L.stamp(new Date(endAt));
  const { timer: next, ended } = T.settle(timer, ms, L.dateOf(now()), L.dateOf(end));
  if (!ended) {
    if (next !== timer) setTimer(next, timerMessage);
    return;
  }
  const late = ms - endAt > 60000;
  const when = late ? `${showTime(end)}に` : '';
  setTimer(next, ended === 'focus'
    ? `${when}集中が終わりました。${next.total / 60}分休みましょう。`
    : `${when}休憩が終わりました。次の集中へ。`);
  $('pomo').classList.add('ended');
  if (!late) chime();
}

function drawTimer() {
  const seconds = T.secondsLeft(timer, Date.now());
  const running = T.isRunning(timer);
  const started = seconds < timer.total;
  const focus = timer.phase === 'focus';
  tickDigits($('timerClock'), T.clock(seconds));
  $('timerClock').setAttribute('aria-label', `残り${Math.floor(seconds / 60)}分${seconds % 60}秒`);
  arc($('timerArc'), seconds / timer.total);
  $('pomo').classList.toggle('running', running);
  text('timerGo', running ? '一時停止' : started ? '再開' : '開始');
  press('phases', timer.phase);
  [...$('dots').children].forEach((dot, i) => dot.classList.toggle('on', i < T.dots(timer)));
  $('dots').setAttribute('aria-label', `今日の集中は${timer.count}回`);
  const doing = focus ? '集中しています。' : '休憩しています。';
  const ready = focus ? `今日の集中は${timer.count}回。次は${timer.total / 60}分です。` : `${timer.total / 60}分の休憩です。`;
  text('timerNote', timerMessage || (running ? doing : started ? '止めています。' : ready));
  clearInterval(timerLoop);
  if (running) {
    timerLoop = setInterval(() => {
      const left = T.secondsLeft(timer, Date.now());
      if (!left) checkTimer();
      else if (left !== seconds) drawTimer();
    }, 200);
  }
}

function importStatus(time) {
  const at = data.settings.lastImportAt;
  if (!at) return '予定の取り込み：まだ';
  return `${showTime(at)}に取り込み${L.dateOf(at) === L.dateOf(time) ? '' : '(今日はまだ)'}`;
}

function drawNotes(time) {
  text('importStatus', importStatus(time));
  const remind = !isNew && L.needsExport(data.settings, time);
  text('note', `${data.settings.lastExportAt ? '最後の書き出しから' : '使い始めてから'}14日以上たちました。データを書き出しておくと安心です。`);
  $('exportHint').hidden = !remind;
  const message = saveFailed && !blocked
    ? '保存できていません。このまま閉じると、入力した内容が消えます。' : brokenNotice;
  if (message) {
    put('alert', [h('span', {}, message),
      message === brokenNotice && !blocked ? h('button', { type: 'button', 'data-act': 'dismissAlert' }, '閉じる') : '']);
  } else if (updateReady) {
    put('alert', [h('span', {}, '新しい版があります。入力した内容は残ります。'),
      h('button', { type: 'button', 'data-act': 'update' }, '更新する')]);
  }
  $('alert').hidden = !message && !updateReady;
}

/** 並べ替えで場所が変わっても、選んでいたボタンを選んだままにする */
function keepFocus(redraw) {
  const { act, id } = document.activeElement?.dataset ?? {};
  redraw();
  if (act && id && document.activeElement === document.body) {
    [...document.querySelectorAll(`[data-act="${act}"]`)].find((el) => el.dataset.id === id)?.focus({ preventScroll: true });
  }
}

function draw() {
  const time = now();
  const today = L.dateOf(time);
  if (lastDate !== today) {
    shownDay = 0;
    lastDate = today;
  }
  setColumns();
  setAccent(data.settings.accent);
  keepFocus(() => {
    drawTop(time, today);
    drawTasks(time);
    drawHabits(today);
    drawPlan(time, today);
    drawNotes(time);
    checkTimer();
    if ($('settings').open) drawSettings();
  });
}

// ---- 入力の画面 ----

let onFormSave;
let onFormDelete;
function openForm(title, fields, onSave, onDelete) {
  $('formTitle').textContent = title;
  $('fields').replaceChildren(...fields);
  $('formError').textContent = '';
  onFormSave = onSave;
  onFormDelete = onDelete;
  $('formDelete').hidden = !onDelete;
  $('formDialog').showModal();
  placeToast();
}
const value = (id) => $(id).value.trim();
const field = (id, label, type, initial, more = {}) =>
  h('label', {}, label, h('input', { id, type, value: initial ?? '', maxlength: type === 'text' ? 80 : undefined, autocomplete: 'off', ...more }));
const clearable = (id, label, type, initial, what) =>
  h('div', { class: 'clear' }, field(id, label, type, initial),
    h('button', { type: 'button', class: 'text', 'data-clear': id, 'aria-label': `${what}を消す` }, '消す'));

const importedNote = (item) => (item?.source === 'import'
  ? [h('p', { class: 'sub' }, '取り込んだ内容です。ここで変えても、次に取り込むと元の内容に戻ります。')] : []);

function editEvent(event) {
  let start = event?.start;
  let end = event?.end;
  if (!event) {
    const time = now();
    const today = L.dateOf(time);
    // 次の正時から1時間。22時以降は日付をまたがないようにする
    const hour = shownDay ? 9 : Math.min(22, Number(time.slice(11, 13)) + 1);
    const at = (n) => `${L.addDays(today, shownDay)}T${String(n).padStart(2, '0')}:00`;
    start = at(hour);
    end = at(hour + 1);
  }
  let endDate = L.dateOf(end);
  // 終日で0:00終わりの予定は、最終日の翌日ではなく最終日を見せる
  if (event?.allDay && L.timeOf(end) === '00:00' && endDate > L.dateOf(start)) endDate = L.addDays(endDate, -1);
  const allDay = h('input', { id: 'fAllDay', type: 'checkbox', checked: event?.allDay === true });
  const startTime = field('fStartTime', '開始の時刻', 'time', event?.allDay ? '09:00' : L.timeOf(start));
  const endTime = field('fEndTime', '終了の時刻', 'time', event?.allDay ? '10:00' : L.timeOf(end));
  const showTimes = () => { startTime.hidden = endTime.hidden = allDay.checked; };
  allDay.addEventListener('change', showTimes);
  showTimes();
  const startDate = field('fStart', '開始の日付', 'date', L.dateOf(start));
  const endDateField = field('fEnd', '終了の日付', 'date', endDate);
  // 開始日を動かしたら、終了日も同じ日数だけ動かす
  let previous = L.dateOf(start);
  startDate.querySelector('input').addEventListener('change', ({ target }) => {
    if (!isDate(target.value)) return;
    if (isDate($('fEnd').value)) $('fEnd').value = L.addDays($('fEnd').value, L.daysBetween(previous, target.value));
    previous = target.value;
  });

  openForm(event ? '予定を編集' : '予定を追加', [
    ...importedNote(event),
    field('fTitle', '予定', 'text', event?.title),
    h('label', { class: 'toggle' }, allDay, '終日'),
    h('div', { class: 'two' }, startDate, startTime),
    h('div', { class: 'two' }, endDateField, endTime),
    field('fPlace', '場所(なくても可)', 'text', event?.place),
  ], () => {
    const title = value('fTitle');
    if (!title) return '予定の名前を入れてください';
    if (!isDate(value('fStart')) || !isDate(value('fEnd'))) return '日付を入れてください';
    const whole = allDay.checked;
    if (!whole && (!isTime(value('fStartTime')) || !isTime(value('fEndTime')))) return '時刻を入れてください';
    const from = `${value('fStart')}T${whole ? '00:00' : value('fStartTime')}`;
    const to = `${value('fEnd')}T${whole ? '23:59' : value('fEndTime')}`;
    if (to <= from) return '終了は開始より後にしてください';
    const next = { title, start: from, end: to, allDay: whole, place: value('fPlace') };
    change((d) => {
      const target = event && d.events.find((e) => e.id === event.id);
      if (target) Object.assign(target, next);
      else d.events.push({ id: newId(), ...next, source: 'manual' });
    }, event && '予定を変更しました');
  }, event && (() => change((d) => { d.events = d.events.filter((e) => e.id !== event.id); }, '予定を削除しました')));
}

function editTask(task) {
  openForm('タスクを編集', [
    ...importedNote(task),
    field('fTitle', 'タスク', 'text', task.title),
    h('div', { class: 'two' },
      clearable('fDate', '期限(なくても可)', 'date', task.dueDate, '期限'),
      clearable('fTime', '時刻(なくても可)', 'time', task.dueTime, '時刻')),
  ], () => {
    const title = value('fTitle');
    const dueDate = value('fDate') || null;
    const dueTime = value('fTime') || null;
    if (!title) return 'タスクの名前を入れてください';
    if (dueTime && !dueDate) return '時刻を使うときは、期限の日付も入れてください';
    if ((dueDate && !isDate(dueDate)) || (dueTime && !isTime(dueTime))) return '期限を確かめてください';
    change((d) => {
      const target = d.tasks.find((t) => t.id === task.id);
      if (target) Object.assign(target, { title, dueDate, dueTime });
    }, 'タスクを変更しました');
  }, () => change((d) => { d.tasks = d.tasks.filter((t) => t.id !== task.id); }, 'タスクを削除しました'));
}

function editHabits() {
  const old = data.habits;
  const slots = Array.from({ length: MAX_HABITS }, (_, i) => i);
  openForm(`習慣を編集(${MAX_HABITS}つまで)`, [
    h('p', { class: 'sub' }, `名前は${MAX_HABIT_NAME}字まで。名前を変えても記録は残ります。空にすると、その習慣と記録を消します。`),
    ...slots.map((i) => field(`fHabit${i}`, `習慣 ${i + 1}`, 'text', old[i]?.name, { maxlength: MAX_HABIT_NAME })),
  ], () => {
    const names = slots.map((i) => value(`fHabit${i}`));
    if (names.some((n) => [...n].length > MAX_HABIT_NAME)) return `名前は${MAX_HABIT_NAME}字までにしてください`;
    change((d) => {
      d.habits = slots.filter((i) => names[i]).map((i) => {
        const current = old[i] && d.habits.find((x) => x.id === old[i].id);
        return { id: current?.id ?? newId(), name: names[i], log: current?.log ?? [] };
      });
    }, '習慣を変更しました');
  });
}

function editExam() {
  const { exam } = data;
  openForm('試験日', [
    field('fTitle', '試験の名前', 'text', exam?.name),
    field('fDate', '日付', 'date', exam?.date),
  ], () => {
    const name = value('fTitle');
    const date = value('fDate');
    if (!name || !isDate(date)) return '名前と日付を入れてください';
    change((d) => { d.exam = { name, date }; }, exam && '試験日を変更しました');
  }, exam && (() => change((d) => { d.exam = null; }, '試験日を削除しました')));
}

let onConfirm;
function confirmWith(title, body, ok, action) {
  $('confirmTitle').textContent = title;
  $('confirmBody').textContent = body;
  $('confirmOk').textContent = ok;
  onConfirm = action;
  $('confirm').showModal();
  placeToast();
}

// ---- 設定、書き出し、読み込み ----

let persistState = '確認中';
const showTime = (s) => `${L.monthDay(L.dateOf(s))} ${L.timeOf(s).replace(/^0/, '')}`;

/** 色の見本。「自由に」は、端末の色を選ぶ画面を開く */
function makeColors() {
  const swatch = (color) => {
    const face = h('i', {}, icon(ICONS.check));
    if (color) face.style.background = color;
    return face;
  };
  const free = h('input', { type: 'color', id: 'freeColor', 'aria-label': '自由に色を選ぶ' });
  let wait;
  free.addEventListener('input', () => {
    setAccent(free.value);
    clearTimeout(wait); // 選んでいる間は続けて届くので、落ち着いてから保存する
    wait = setTimeout(() => chooseColor(free.value), 300);
  });
  $('colors').replaceChildren(
    ...COLORS.map(([name, color]) => h('button', { type: 'button', class: 'color', 'data-act': 'color', 'data-id': color }, swatch(color), name)),
    h('label', { class: 'color free' }, swatch(), '自由に', free),
  );
}
function chooseColor(color) {
  if (isColor(color)) change((d) => { d.settings.accent = color; });
}
function drawColors() {
  const { accent } = data.settings;
  const listed = COLORS.some(([, color]) => color === accent);
  for (const b of $('colors').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === accent));
  const free = $('colors').querySelector('.free');
  free.classList.toggle('on', !listed);
  free.querySelector('i').style.background = listed ? '' : L.readableAccent(accent);
  if (document.activeElement !== $('freeColor')) $('freeColor').value = accent;
}

function drawSettings() {
  drawColors();
  text('setHabits', data.habits.map((x) => x.name).join('、') || 'なし');
  text('setExam', data.exam ? `${data.exam.name} ${L.monthDay(data.exam.date)}` : 'なし');
  text('setImport', importStatus(now()));
  text('setExport', `最後に書き出した日：${data.settings.lastExportAt ? showTime(data.settings.lastExportAt) : 'まだありません'}`);
  text('setPersist', `保存領域の保護：${persistState}`);
  $('brokenBox').hidden = !brokenKeys().length;
}

function openSettings() {
  $('exportBox').hidden = true;
  $('exportText').value = '';
  $('loadBox').hidden = true;
  $('loadText').value = '';
  $('setMessage').textContent = '';
  drawSettings();
  $('settings').showModal();
  placeToast();
}

/** 書き出す内容には、この書き出しの日時も入れておく */
function exportText(time) {
  return JSON.stringify({ ...data, settings: { ...data.settings, lastExportAt: time } }, null, 1);
}
function exported(time) {
  change((d) => { d.settings.lastExportAt = time; });
}

function showExportText(text, message = '') {
  $('exportText').value = text;
  $('exportBox').hidden = false;
  $('setMessage').textContent = message;
  $('exportBox').scrollIntoView({ block: 'nearest' });
}

let textExportTime = null; // 文字で出した内容が、いまのデータの書き出しかどうか
function exportAsText(message) {
  textExportTime = now();
  showExportText(exportText(textExportTime), message);
}

async function exportFile() {
  $('setMessage').textContent = '';
  const time = now();
  const file = new File([exportText(time)], `today-dashboard-${L.dateOf(time)}.json`, { type: 'application/json' });
  if (!navigator.canShare?.({ files: [file] })) {
    exportAsText('この環境ではファイルにできません。下の文字をコピーして残してください。');
    return;
  }
  try {
    await navigator.share({ files: [file] });
    exported(time);
    toast('書き出しました');
  } catch (error) {
    if (error.name === 'AbortError') return; // 利用者が共有シートを閉じた
    exportAsText('ファイルに書き出せませんでした。下の文字をコピーして残してください。');
  }
}

async function copyExport() {
  const time = textExportTime;
  try {
    await navigator.clipboard.writeText($('exportText').value);
    if (time) exported(time);
    toast('コピーしました。「メモ」などに貼り付けてください');
  } catch {
    $('exportText').focus();
    $('exportText').select();
    $('setMessage').textContent = 'コピーできませんでした。上の文字を長押しして「すべてを選択」「コピー」をしてください。';
  }
}

function loadFrom(text) {
  $('setMessage').textContent = '';
  let next;
  try {
    next = parseData(text, now());
  } catch (error) {
    if (!(error instanceof DataError)) throw error;
    $('setMessage').textContent = `読み込めませんでした。${error.message}。いまの内容は変わっていません。`;
    return;
  }
  const count = (d) => `予定${d.events.length}件、タスク${d.tasks.length}件、習慣${d.habits.length}件`;
  confirmWith('データを置き換えますか?', `いまの内容(${count(data)})を消して、読み込んだ内容(${count(next)})にします。`, '置き換える', () => {
    $('settings').close();
    change(() => { data = next; }, 'データを読み込みました');
  });
}

// ---- 取り込み ----

function askPaste(message) {
  $('pasteMessage').textContent = message;
  $('pasteText').value = '';
  if (!$('paste').open) $('paste').showModal();
}

/** 決まった形でない文字は、表示も保存もしない */
function importFrom(text) {
  let imported;
  try {
    imported = parseImport(text);
  } catch (error) {
    if (!(error instanceof ImportError)) throw error;
    askPaste(`${error.message}。いまの内容は変わっていません。`);
    return;
  }
  $('paste').close();
  $('pasteText').value = '';
  const before = countImported(data);
  const found = { events: imported.events.length, tasks: imported.tasks.length };
  const empty = !found.events && !found.tasks;
  const lines = [`読み込んだ内容：予定${found.events}件、リマインダー${found.tasks}件`];
  if (imported.skipped) lines.push(`読めずに飛ばしたもの：${imported.skipped}件`);
  if (before.events || before.tasks) {
    lines.push(`前回取り込んだ予定${before.events}件、リマインダー${before.tasks}件と置き換えます。`);
    if (before.events && !found.events) lines.push('前回の予定はすべて消えます。');
    if (before.tasks && !found.tasks) lines.push('前回のリマインダーはすべて消えます。');
  }
  lines.push('手入力の予定とタスクは変わりません。');
  confirmWith(empty ? '取り込む内容が0件です。続けますか?' : '取り込みますか?', lines.join('\n'),
    empty ? '0件にする' : '置き換える', () => {
      change((d) => { data = applyImport(d, imported, now()); },
        `取り込みました(予定${found.events}件、リマインダー${found.tasks}件)`);
    });
}

async function importClipboard() {
  let text;
  try {
    text = await navigator.clipboard.readText();
  } catch {
    askPaste('コピーした内容を読めませんでした。');
    return;
  }
  importFrom(text);
}

// ---- 操作 ----

const find = (list, id) => list.find((x) => x.id === id);
const actions = {
  check(id, button) {
    const task = find(data.tasks, id);
    if (!task) return;
    const finish = !task.completedOn;
    const message = !finish ? '未完了に戻しました'
      : task.source === 'import' ? '完了しました。リマインダーでも完了にしてください' : '完了しました';
    releaseTasks();
    if (finish && !isCalm()) {
      button.setAttribute('aria-pressed', 'true');
      button.parentElement.classList.add('done');
      holdTasks();
    }
    change((d) => {
      const target = find(d.tasks, id);
      if (target) target.completedOn = finish ? L.dateOf(now()) : null;
    }, message);
  },
  star: (id) => change((d) => {
    const target = find(d.tasks, id);
    if (target) target.starred = !target.starred;
  }),
  habit: (id) => change((d) => {
    const target = find(d.habits, id);
    const today = L.dateOf(now());
    if (target) target.log = target.log.includes(today) ? target.log.filter((x) => x !== today) : [...target.log, today];
  }, '習慣を変更しました'),
  task: (id) => { const task = find(data.tasks, id); if (task) editTask(task); },
  event: (id) => { const event = find(data.events, id); if (event) editEvent(event); },
  update: () => location.reload(),
  dismissAlert: () => { brokenNotice = ''; draw(); },
  addEvent: () => editEvent(),
  day: (id) => { shownDay = Number(id); draw(); },
  timer() {
    prepareSound();
    setTimer((T.isRunning(timer) ? T.pause : T.start)(timer, Date.now()));
  },
  timerReset: () => setTimer(T.choose(timer, timer.phase)),
  phase: (id) => setTimer(T.choose(timer, id)),
  color: chooseColor,
  habits: editHabits,
  exam: editExam,
  settings: openSettings,
  import: importClipboard,
  readPaste: () => importFrom($('pasteText').value),
  export: exportFile,
  exportText: () => exportAsText(''),
  copyExport,
  exportBroken() {
    textExportTime = null;
    showExportText(brokenKeys().map((k) => localStorage.getItem(k)).join('\n\n'));
  },
  load: () => $('loadFile').click(),
  loadText: () => { $('loadBox').hidden = false; $('loadText').focus(); },
  readLoadText: () => loadFrom($('loadText').value),
};

document.addEventListener('click', (e) => {
  const { target } = e;
  if (target === $('settings')) { // 設定の外側を押したら閉じる
    const box = target.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) target.close();
    return;
  }
  const button = target.closest('button');
  if (!button) return;
  if (button.dataset.act) actions[button.dataset.act](button.dataset.id, button);
  else if (button.dataset.clear) $(button.dataset.clear).value = '';
  else if ('close' in button.dataset) button.closest('dialog').close();
});
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const error = onFormSave();
  $('formError').textContent = error ?? '';
  if (!error) $('formDialog').close();
});
$('formDelete').addEventListener('click', () => {
  $('formDialog').close();
  onFormDelete();
});
$('confirmOk').addEventListener('click', () => {
  $('confirm').close();
  onConfirm();
});
$('quick').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = value('quickTitle');
  if (!title) return $('quickTitle').focus();
  $('quickTitle').value = '';
  change((d) => d.tasks.push({
    id: newId(), title, dueDate: L.dateOf(now()), dueTime: null, starred: false, completedOn: null, source: 'manual',
  }));
});
$('loadFile').addEventListener('change', async ({ target }) => {
  const [file] = target.files;
  if (!file) return;
  try {
    loadFrom(await file.text());
  } catch {
    $('setMessage').textContent = 'ファイルを開けませんでした。いまの内容は変わっていません。';
  }
  target.value = '';
});
$('undo').addEventListener('click', () => {
  if (!undoTo) return;
  data = undoTo;
  save();
  hideToast();
  releaseTasks();
  draw();
});
// 画面を閉じるとき、その中に置いた「元に戻す」が一緒に隠れないようにする
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('close', placeToast);
}
document.addEventListener('toggle', (e) => {
  if (e.target.id === 'undated') undatedOpen = e.target.open;
}, true);

// ---- 起動 ----

function tick() {
  draw();
  setTimeout(tick, 60000 - Date.now() % 60000 + 50);
}
const refresh = () => { syncFromStorage(); loadTimer(); draw(); drawTimer(); keepAwake(); };
document.addEventListener('visibilitychange', () => (document.hidden ? keepAwake() : refresh()));
addEventListener('storage', refresh);
new ResizeObserver(() => requestAnimationFrame(() => drawPlan(now(), L.dateOf(now())))).observe($('axis'));
addEventListener('resize', () => {
  const { cols } = document.documentElement.dataset;
  setColumns();
  if (cols !== document.documentElement.dataset.cols) draw();
});

function showIntro() {
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const lines = standalone ? [
    '予定は「今日の予定」の「追加」、タスクは「今日のタスクを追加」から入れます。',
    '右上の「試験日を設定」で、試験までの日数が出ます。カレンダーとリマインダーは「取り込む」で読み込めます。色は右上の丸いボタンの設定で変えられます。',
    '入力した内容は、このiPadの中だけに保存されます。ときどき「設定」から書き出しておくと安心です。',
  ] : [
    'いまはSafariの中で開いています。Safariとホーム画面のアプリでは、保存場所が別です。',
    '入力を始める前に、共有ボタンから「ホーム画面に追加」をして、ホーム画面のアイコンから開いてください。',
  ];
  $('introTitle').textContent = standalone ? 'はじめに' : '先にホーム画面へ追加してください';
  $('introBody').replaceChildren(...lines.map((s) => h('p', {}, s)));
  $('introOk').textContent = standalone ? 'はじめる' : 'わかりました';
  $('intro').addEventListener('close', () => {
    if (standalone) {
      isNew = false;
      save();
      draw();
    }
  }, { once: true });
  $('intro').showModal();
}

readStorage();
loadTimer();
makeColors();
tick();
drawTimer();
keepAwake();
setGlass($('app'), $('scene'));
// 最初の色は動かさずに出し、その後の変更だけをなめらかに変える
requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add('ready')));
if (isNew) showIntro();

try {
  persistState = (await navigator.storage.persist()) ? '認められました' : '認められていません。ときどき書き出しておいてください';
} catch {
  persistState = 'この環境では確認できません。ときどき書き出しておいてください';
}
if ($('settings').open) drawSettings();

if (navigator.serviceWorker) {
  // 初めて開いたときの準備完了は、更新ではないので知らせない
  let hadVersion = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    updateReady = hadVersion;
    hadVersion = true;
    draw();
  });
  try {
    const registration = await navigator.serviceWorker.register('sw.js');
    // 閉じずに使い続けても、画面に戻ったときに新しい版を探す
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) registration.update().catch(() => {});
    });
  } catch { /* 機内モードでは失敗する。保存済みの版で動く */ }
}
