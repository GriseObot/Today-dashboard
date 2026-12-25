// 版：段階5-1
// 計算だけを行う。画面にも保存領域にも触れない。
// 日時はタイムゾーンなしのローカル時刻 'YYYY-MM-DDTHH:MM' で扱い、「現在」は引数で受け取る。

export const LOOKAHEAD_DAYS = 14;
export const EXPORT_REMINDER_DAYS = 14;
const GAP_MINUTES = 45;
const DAY_MINUTES = 1440;

const p2 = (n) => String(n).padStart(2, '0');

/** Dateを端末のローカル時刻の文字列にする(UTCでは作らない) */
export const stamp = (d) =>
  `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;

export const dateOf = (s) => s.slice(0, 10);
export const timeOf = (s) => s.slice(11, 16);

const dayNumber = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 864e5;
};
export const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);
export const addDays = (date, n) =>
  new Date((dayNumber(date) + n) * 864e5).toISOString().slice(0, 10);
export const weekday = (date) => '日月火水木金土'[new Date(dayNumber(date) * 864e5).getUTCDay()];

const minuteOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const minutesBetween = (a, b) =>
  daysBetween(dateOf(a), dateOf(b)) * DAY_MINUTES + minuteOf(timeOf(b)) - minuteOf(timeOf(a));

export const monthDay = (date) => `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`;
export const duration = (min) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return (h ? `${h}時間` : '') + (m || !h ? `${m}分` : '');
};
export const relativeDay = (date, today) =>
  ({ 0: '今日', 1: '明日' })[daysBetween(today, date)] ?? monthDay(date);

export const timeRange = (e) => {
  const sameDay = dateOf(e.start) === dateOf(e.end);
  return `${timeOf(e.start)}–${sameDay ? '' : monthDay(dateOf(e.end)) + ' '}${timeOf(e.end)}`;
};

// ---- 予定 ----

const byStart = (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end);
const timed = (events) => events.filter((e) => !e.allDay).sort(byStart);

export const ongoingEvents = (events, now) =>
  timed(events).filter((e) => e.start <= now && now < e.end);

/** 終日の予定。終わりが0:00なら、その日は含まない */
export const allDayOn = (events, date) =>
  events.filter((e) => {
    if (!e.allDay) return false;
    const first = dateOf(e.start);
    let last = dateOf(e.end);
    if (timeOf(e.end) === '00:00' && last > first) last = addDays(last, -1);
    return first <= date && date <= last;
  }).sort(byStart);

const upcoming = (events, now) => timed(events).filter((e) => e.start > now);

/** headは見出しの文、valueは大きく出す部分。minutesは今日の予定までの分数で、今日でなければnull */
export function nextEvent(events, now) {
  const today = dateOf(now);
  const event = upcoming(events, now)[0];
  if (!event || dateOf(event.start) > addDays(today, LOOKAHEAD_DAYS)) return null;
  const date = dateOf(event.start);
  const time = timeOf(event.start);
  if (date === today) {
    const minutes = minutesBetween(now, event.start);
    return { event, minutes, head: '次の予定まで', value: duration(minutes), big: duration(minutes), note: `${time}から` };
  }
  const tomorrow = daysBetween(today, date) === 1;
  return {
    event,
    minutes: null,
    head: '次の予定は',
    value: tomorrow ? `明日 ${time}` : monthDay(date),
    big: tomorrow ? time : monthDay(date),
    note: tomorrow ? '明日' : `${time}から`,
  };
}

/**
 * 1日の時間軸の並び。minMinutesより短い予定も、その長さがあるものとして重なりを避ける。
 */
export function layoutDay(events, date, now, minMinutes = 0) {
  const dayStart = `${date}T00:00`;
  const clamp = (s) => Math.min(DAY_MINUTES, Math.max(0, minutesBetween(dayStart, s)));
  const items = timed(events)
    .map((event) => ({ event, from: clamp(event.start), to: clamp(event.end) }))
    .filter((i) => i.to > i.from || dateOf(i.event.start) === date);

  const nowMinute = dateOf(now) === date ? minuteOf(timeOf(now)) : null;
  let first = 8 * 60;
  let last = 22 * 60;
  if (nowMinute !== null) {
    first = Math.min(first, nowMinute);
    last = Math.max(last, nowMinute + 1);
  }

  const gaps = [];
  let cluster = [];
  let clusterEnd = 0;
  let busyUntil = null;
  let shownUntil = 0;
  const closeCluster = () => {
    const columns = Math.max(0, ...cluster.map((i) => i.column)) + 1;
    for (const i of cluster) i.columns = columns;
    cluster = [];
  };
  for (const item of items) {
    first = Math.min(first, item.from);
    last = Math.max(last, item.to);
    item.shownTo = Math.max(item.to, item.from + minMinutes);
    item.state = item.event.end <= now ? 'past' : item.event.start <= now ? 'on' : 'future';
    if (busyUntil !== null && item.from - busyUntil >= GAP_MINUTES) {
      gaps.push({
        from: busyUntil,
        to: item.from,
        shownFrom: Math.min(shownUntil, item.from),
        label: `空き ${duration(item.from - busyUntil)}`,
      });
    }
    if (cluster.length && item.from >= clusterEnd) closeCluster();
    if (!cluster.length) clusterEnd = 0;
    item.column = 0;
    while (cluster.some((i) => i.column === item.column && i.shownTo > item.from)) item.column++;
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.shownTo);
    busyUntil = Math.max(busyUntil ?? 0, item.to);
    shownUntil = Math.max(shownUntil, item.shownTo);
  }
  closeCluster();
  return {
    fromHour: Math.floor(first / 60),
    toHour: Math.min(24, Math.ceil(last / 60)),
    nowMinute,
    items,
    gaps,
  };
}

/**
 * 「空き」の文字を置く時刻(分)。時刻の線は毎正時に通るので「n時30分」を選び、
 * 現在時刻の線からもclear分は離す。
 */
export function gapLabelAt(gap, nowMinute, clear) {
  const middle = (gap.shownFrom + gap.to) / 2;
  const far = (m) => nowMinute === null || Math.abs(m - nowMinute) >= clear;
  const spots = [];
  for (let m = Math.ceil((gap.shownFrom - 20) / 60) * 60 + 30; m <= gap.to - 10; m += 60) {
    if (m >= gap.shownFrom + 10 && far(m)) spots.push(m);
  }
  if (spots.length) return spots.reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a));
  if (far(middle)) return middle;
  return middle < nowMinute ? nowMinute - clear : nowMinute + clear;
}

// ---- 色 ----

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const luminance = (hex) => channels(hex)
  .map((v) => v / 255)
  .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const toHex = (rgb) => `#${rgb.map((v) => p2(Math.round(v).toString(16))).join('')}`;

/** 暗い背景でも読める明るさにそろえる。まず鮮やかさを上げ、足りなければ白を混ぜる */
export function readableAccent(hex) {
  const enough = (rgb) => luminance(toHex(rgb)) >= 0.58;
  let rgb = channels(hex);
  const top = Math.max(...rgb);
  if (!enough(rgb) && top) rgb = rgb.map((v) => (v * 255) / top);
  while (!enough(rgb)) rgb = rgb.map((v) => v + (255 - v) * 0.05 + 0.1).map((v) => Math.min(255, v));
  return toHex(rgb);
}

// ---- タスク ----

const DUE_LAST = '9999';
const dueKey = (t) => (t.dueDate ? `${t.dueDate}T${t.dueTime ?? '24:00'}` : DUE_LAST);
const byDue = (a, b) => dueKey(a).localeCompare(dueKey(b));

export const isOverdue = (t, now) => {
  if (!t.dueDate) return false;
  return t.dueTime ? `${t.dueDate}T${t.dueTime}` < now : t.dueDate < dateOf(now);
};

const rank = (t, now) => {
  if (isOverdue(t, now)) return 0;
  if (t.starred) return 1;
  return t.dueDate === dateOf(now) ? 2 : null;
};

/** 最優先の3つと、それ以外。完了したタスクは、その日だけ残す */
export function arrangeTasks(tasks, now) {
  const today = dateOf(now);
  const visible = tasks.filter((t) => !t.completedOn || t.completedOn === today);
  const open = visible.filter((t) => !t.completedOn);
  const candidates = open
    .filter((t) => rank(t, now) !== null)
    .sort((a, b) => rank(a, now) - rank(b, now) || byDue(a, b));
  const top = candidates.slice(0, 3);
  const rest = visible
    .filter((t) => !top.includes(t))
    .sort((a, b) => !!a.completedOn - !!b.completedOn || byDue(a, b));
  return {
    top,
    moreCount: candidates.length - top.length,
    doneCount: visible.length - open.length,
    visibleCount: visible.length,
    today: rest.filter((t) => t.dueDate && t.dueDate <= today),
    upcoming: rest.filter((t) => t.dueDate && t.dueDate > today),
    undated: rest.filter((t) => !t.dueDate),
  };
}

export function dueLabel(t, now) {
  if (!t.dueDate) return '';
  const day = relativeDay(t.dueDate, dateOf(now)) + (t.dueTime ? ` ${t.dueTime}` : '');
  return isOverdue(t, now) && !t.completedOn ? `期限切れ ${day}` : `${day}まで`;
}

// ---- 習慣と試験 ----

export function habitStatus(log, today) {
  const done = log.includes(today);
  let count = done ? 1 : 0;
  for (let d = addDays(today, -1); log.includes(d); d = addDays(d, -1)) count++;
  return { done, label: count >= 2 ? `${count}日連続` : done ? '達成' : '未' };
}

export function examLabel(date, today) {
  const n = daysBetween(today, date);
  return n > 0 ? `あと${n}日` : n === 0 ? '今日' : '終了';
}

// ---- 要約と案内 ----

/** 期限切れの部分だけ強調できるよう、文を分けて返す */
export function summary(data, now) {
  const today = dateOf(now);
  const current = ongoingEvents(data.events, now)[0];
  const left = upcoming(data.events, now).filter((e) => dateOf(e.start) === today).length;
  let first;
  if (current) {
    const endDay = dateOf(current.end);
    first = `いまは「${current.title}」、${endDay === today ? '' : relativeDay(endDay, today) + ' '}${timeOf(current.end)}まで`;
  } else {
    first = left ? `今日の予定はあと${left}件` : '今日の予定はすべて終わりました';
  }
  const due = data.tasks.filter((t) => !t.completedOn && t.dueDate && t.dueDate <= today);
  const late = due.filter((t) => isOverdue(t, now)).length;
  const done = data.habits.filter((h) => h.log.includes(today)).length;
  return {
    events: first,
    tasks: `今日のタスクは残り${due.length}件`,
    overdue: late ? `うち期限切れ${late}件` : '',
    habits: data.habits.length ? `習慣は${done}/${data.habits.length}を達成` : '',
  };
}

export const needsExport = (settings, now) =>
  minutesBetween(settings.lastExportAt ?? settings.createdAt, now) >= EXPORT_REMINDER_DAYS * DAY_MINUTES;
