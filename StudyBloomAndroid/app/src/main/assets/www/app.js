'use strict';
const $ = s => document.querySelector(s), page = $('#page'), dialog = $('#dialog'), KEY = 'study-bloom-27-v1';
const paths = {
  week: 'M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v6H3z M14 15h7v6h-7z',
  miss: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M10 8l5 3.5-5 3.5z',
  marks: 'M3 3v18h18 M8 16v-5m5 5V6m5 10v-8',
  guide: 'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
  docs: 'M6 2h8l5 5v14H5V2h1 M14 2v6h5M9 12h6m-6 4h6',
  down: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  backup: 'M12 3a9 9 0 0 1 8 13M3 12a9 9 0 0 1 9-9M3 5v7h6m-4 5a9 9 0 0 0 15-1M12 7v5l3 2',
  target: 'M21 12a9 9 0 1 1-9-9 M17 12a5 5 0 1 1-5-5M12 12l8-8m-2-2v4h4',
  ok: 'M3 12l6 6L21 5',
  cal: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v5m10-5v5M3 11h18',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M5 5l14 14M5 19 19 5',
  m: 'M5 2h14a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1M8 6h8v3H8zM8 13h.1m3.9 0h.1m3.9 0h.1M8 17h.1m3.9 0h.1m3.9 0h.1',
  c: 'M9 3h6M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M7 15h10M11 18h.1',
  time: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M12 6v6l4 2',
  settings: 'M4 7h9m4 0h3m-16 10h3m4 0h9M13 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  edit: 'M5 14 17 2l5 5L10 19l-7 2zM14 5l5 5',
  star: 'M12 2q0 10 10 10-10 0-10 10 0-10-10-10Q12 12 12 2Z',
  list: 'M9 6h12M9 12h12M9 18h12M2 5l2 2 2-3m-4 8 2 2 2-3m-4 7 2 2 2-3',
  ai: 'M12 2l2.2 5.8L20 10l-5.8 2.2L12 18l-2.2-5.8L4 10l5.8-2.2zM19 16l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z'
};
function ic(k, size = 20) {
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (k === 'p' ? '<circle cx="12" cy="12" r="1.2" fill="currentColor"/>' + [0, 60, 120].map(a => '<ellipse cx="12" cy="12" rx="10.5" ry="4" transform="rotate(' + a + ' 12 12)"/>').join('') : '<path d="' + paths[k] + '"/>') + '</svg>';
}
const nav = {
  week: 'සතියේ සැලැස්ම',
  ai: 'AI Agent',
  miss: 'මිස් වුණු පන්ති',
  marks: 'පත්‍ර ලකුණු',
  tools: 'අධ්‍යයන මෙවලම්',
  guide: 'මාර්ගෝපදේශය',
  docs: 'PDF සහ පත්‍ර'
};
const navMobile = ['සැලැස්ම', 'AI', 'පන්ති', 'ලකුණු', 'මෙවලම්', 'Guide', 'PDFs'];
const subjects = ['Combined Maths', 'Physics', 'Chemistry'], keys = ['m', 'p', 'c'], pad = x => String(x).padStart(2, '0');
const days = ['සඳුදා', 'අඟහරුවාදා', 'බදාදා', 'බ්‍රහස්පතින්දා', 'සිකුරාදා', 'සෙනසුරාදා', 'ඉරිදා'];
const daysShort = ['සඳු', 'අඟ', 'බදා', 'බ්‍රහස්', 'සිකු', 'සෙන', 'ඉරි'];
const months = ['ජනවාරි', 'පෙබරවාරි', 'මාර්තු', 'අප්‍රේල්', 'මැයි', 'ජූනි', 'ජූලි', 'අගෝස්තු', 'සැප්තැම්බර්', 'ඔක්තෝබර්', 'නොවැම්බර්', 'දෙසැම්බර්'];
const start = Date.UTC(2026, 11, 28);
const DEFAULT_PLAN_CFG = { startDate: '2026-12-28', examDate: '2027-08-01' };
function parseIsoUtcMs(iso, fallbackMs) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return fallbackMs;
  const [y, m, d] = iso.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d);
  return Number.isFinite(ms) ? ms : fallbackMs;
}
function getPlanCfg() {
  try {
    if (typeof db === 'undefined' || !db?.extra?.plan_cfg) return { ...DEFAULT_PLAN_CFG };
    const x = JSON.parse(db.extra.plan_cfg);
    return {
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(x?.startDate || '') ? x.startDate : DEFAULT_PLAN_CFG.startDate,
      examDate: /^\d{4}-\d{2}-\d{2}$/.test(x?.examDate || '') ? x.examDate : DEFAULT_PLAN_CFG.examDate
    };
  } catch {
    return { ...DEFAULT_PLAN_CFG };
  }
}
const getPlanStartMs = () => parseIsoUtcMs(getPlanCfg().startDate, start);
const getExamDateMs = () => parseIsoUtcMs(getPlanCfg().examDate, Date.UTC(2027, 7, 1));

/* ==================== LIVE SRI LANKA TIME ENGINE (UTC+05:30) ==================== */
function getSLClock() {
  const slDate = new Date(Date.now() + 19800000);
  const y = slDate.getUTCFullYear();
  const m = slDate.getUTCMonth();
  const d = slDate.getUTCDate();
  const jsDay = slDate.getUTCDay(); // 0=Sun..6=Sat
  const monDay = (jsDay + 6) % 7; // 0=Mon..6=Sun
  const hh = slDate.getUTCHours();
  const mm = slDate.getUTCMinutes();
  const ss = slDate.getUTCSeconds();
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  const period = hh === 0 ? 'රෑ' : hh < 4 ? 'පාන්දර' : hh < 12 ? 'උදේ' : hh < 16 ? 'දවල්' : hh < 19 ? 'හවස' : 'රෑ';
  const iso = y + '-' + pad(m + 1) + '-' + pad(d);
  const utcDayMidnight = Date.UTC(y, m, d);
  const rawDiffDays = Math.floor((utcDayMidnight - getPlanStartMs()) / 86400000);
  const preStart = rawDiffDays < 0;
  const postEnd = rawDiffDays > 216;
  const clampedDayIndex = Math.max(0, Math.min(216, rawDiffDays));
  const realW = Math.floor(clampedDayIndex / 7);
  const realD = clampedDayIndex % 7;
  const nowMins = hh * 60 + mm;
  const daysLeft = Math.max(0, Math.ceil((getExamDateMs() - utcDayMidnight) / 86400000));
  return {
    y, m, d, jsDay, monDay, hh, mm, ss, iso,
    rawDiffDays, preStart, postEnd, clampedDayIndex, realW, realD, nowMins, daysLeft,
    timeStr: period + ' ' + h12 + ':' + pad(mm) + ':' + pad(ss),
    time24: pad(hh) + ':' + pad(mm),
    dateStr: y + ' ' + months[m] + ' ' + d + ', ' + days[monDay]
  };
}

const initSL = getSLClock();
const today = initSL.clampedDayIndex;
const isPreStart = () => getSLClock().preStart;
const dt = (wIdx, dIdx = 0) => new Date(getPlanStartMs() + (wIdx * 7 + dIdx) * 86400000);
const dayName = d => months[d.getUTCMonth()] + ' ' + d.getUTCDate();
const range = wIdx => dayName(dt(wIdx)) + ' - ' + (dt(wIdx).getUTCMonth() === dt(wIdx, 6).getUTCMonth() ? dt(wIdx, 6).getUTCDate() : dayName(dt(wIdx, 6)));

let lastSLISO = initSL.iso;
let lastActiveBlockKey = '';
let w = initSL.realW, day = initSL.realD, route = 'week', filter = 'all', scope = 'all';
let db = { version: 1, counts: [...PLAN.counts], durations: [...PLAN.durations], ticks: {}, clips: {}, scores: {}, notes: {}, times: {}, applied: false, extra: {} }, canSave = true;

function tickSLClock() {
  const sl = getSLClock();
  const entryClock = $('#entry-clock');
  if (entryClock) entryClock.textContent = '🇱🇰 ' + sl.dateStr + ' · ' + sl.timeStr;
  const slTime = $('#sl-time');
  if (slTime) slTime.textContent = sl.timeStr;
  const slDate = $('#sl-date');
  if (slDate) slDate.textContent = sl.dateStr;

  const todayBtn = $('#sl-today-btn');
  const onToday = w === sl.realW && day === sl.realD && route === 'week';
  if (todayBtn) {
    todayBtn.classList.toggle('on-today', onToday);
    todayBtn.textContent = sl.preStart ? '📍 W1 බලන්න' : (onToday ? '✅ අද දවසේ' : '📍 අද දවසට');
  }

  const nowTaskEl = $('#sl-now-task');
  if (nowTaskEl && typeof session !== 'undefined' && session && typeof findActiveBlock === 'function') {
    const ab = findActiveBlock(sl.realW, sl.realD, sl.nowMins);
    if (sl.preStart) {
      nowTaskEl.textContent = '🚀 හෙට (දෙසැ 28) පටන් ගන්නවා!';
    } else if (ab) {
      nowTaskEl.textContent = '🟢 දැන්: ' + ab.task.slice(0, 42) + (ab.task.length > 42 ? '…' : '');
    } else {
      nowTaskEl.textContent = '';
    }
    const newKey = sl.iso + '|' + (ab ? ab.id : '');
    if (sl.iso !== lastSLISO) {
      lastSLISO = sl.iso;
      lastActiveBlockKey = newKey;
      if (dialog.open || document.activeElement?.matches('textarea, input, select')) session.needsRender = true;
      else render();
    } else if (newKey !== lastActiveBlockKey && route === 'week' && w === sl.realW && day === sl.realD) {
      lastActiveBlockKey = newKey;
      if (!dialog.open && !document.activeElement?.matches('textarea, input, select')) render();
    }
  }
}

function valid(x) {
  return x && x.version === 1 && [x.counts, x.durations].every((a, k) => Array.isArray(a) && a.length === 3 && a.every(n => Number.isInteger(n) && n >= (k ? 1 : 0) && n <= (k ? 720 : 150))) && ['clips', 'ticks', 'scores', 'notes', 'times'].every(k => x[k] && typeof x[k] === 'object' && !Array.isArray(x[k]));
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const sum = a => a.reduce((s, x) => s + x, 0);
const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
const hrs = x => Math.floor(x / 60) + 'h' + (x % 60 ? ' ' + x % 60 + 'm' : '');
const num = (v, def = 0) => Number.isFinite(+v) ? +v : def;
function save() { persist(); }
let noticeTimer;
function toast(t) { $('#notice').textContent = t; $('#notice').className = 'show'; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => $('#notice').className = '', 3000); }
function btn(a, label, cls = '', title = '') { return '<button type="button" data-action="' + a + '" class="' + cls + '" ' + (title ? 'aria-label="' + esc(title) + '" title="' + esc(title) + '"' : '') + '>' + label + '</button>'; }
function sym(j, mini = false) { return '<span class="symbol ' + keys[j] + (mini ? ' mini' : '') + '">' + ic(keys[j]) + '</span>'; }
function check(k, label, checkedOverride = null) {
  const isChecked = checkedOverride === null ? !!db.ticks[k] : !!checkedOverride;
  return '<input type="checkbox" data-tick="' + k + '" aria-label="' + esc(label) + '" ' + (isChecked ? 'checked' : '') + '>';
}
function meter(a, b) { return '<div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct(a, b) + '"><i style="width:' + Math.min(100, pct(a, b)) + '%"></i></div>'; }
function modal(title, html) { dialog.innerHTML = '<div class="titlerow"><h2>' + title + '</h2>' + btn('close', ic('close'), 'iconbtn', 'Close') + '</div>' + html; dialog.showModal(); }
function secHead(numBadge, eyebrow, heading, rightHtml = '') {
  return '<div class="sec-head"><div><div class="sec-label"><span class="sec-num">' + numBadge + '</span>' + esc(eyebrow) + '</div><h2>' + heading + '</h2></div>' + rightHtml + '</div>';
}

function recordings() {
  let r = [];
  db.counts.forEach((n, j) => {
    for (let i = 1; i <= n; i++) {
      let id = 'MPC'[j] + pad(i), a = db.clips[id] || {}, total = Math.min(720, Math.max(1, num(a.length, db.durations[j]))), done = Math.max(0, Math.min(total, num(a.seen)));
      r.push({ id, j, name: String(a.name || subjects[j] + ' ' + pad(i)), priority: (i - [.75, .625, .125][j]) / n, total, done, practice: !!a.practice, retry: !!a.retry, finished: done >= total && !!a.practice && !!a.retry, over: a.week });
    }
  });
  r.sort((a, b) => a.priority - b.priority || a.j - b.j);
  let c = 0;
  PLAN.caps.forEach((units, k) => { let from = Math.round(c * r.length / 64); c += units; for (let a = from; a < Math.round(c * r.length / 64); a++) r[a].week = k; });
  for (let a of r) if (Number.isInteger(a.over) && a.over >= 0 && a.over <= 30) a.week = a.over;
  return r.sort((a, b) => a.week - b.week);
}
const assigned = (week = w) => recordings().filter(a => a.week === week);
const paper = (i = w) => ((i % 2 === 1) !== !!db.applied) ? 'Pure' : 'Applied';
function weekNav() {
  return '<div class="navweek">' +
    btn('prev', ic('back', 17), 'iconbtn', 'Previous week').replace('type=', (w === 0 ? 'disabled ' : '') + 'type=') +
    btn('choose', ic('cal', 17) + 'Week ' + pad(w + 1)) +
    btn('next', ic('next', 17), 'iconbtn', 'Next week').replace('type=', (w === 30 ? 'disabled ' : '') + 'type=') +
    '</div>';
}
function dayTask(i = w, d = day) {
  if (i < 2) return PLAN.first[i][d];
  if (i < 5) return PLAN.jan[d];
  let other = paper(i) === 'Pure' ? 'Applied' : 'Pure', s = PLAN.other[i - 5];
  return ['Maths ක්‍රමය පුහුණු වී Physics දුර්වල කොටස සහ Chemistry ගණන් කරන්න.', PLAN.jan[1], other + ' පුහුණුවට විනාඩි 30ක්. ' + (db.applied ? 'කලින් වැරදුණු ප්‍රශ්න දෙකක් කරන්න.' : s + '.'), 'Physics පරීක්ෂණයක දත්ත කියවන්න. Chemistry ලිඛිත පිළිතුරු දෙකක් හදන්න.', PLAN.jan[4], PLAN.jan[5], 'පත්‍ර තුනේ වැරදි පරීක්ෂා කර, අලුත් ප්‍රශ්න තුනක් විසඳන්න. ඊළඟ සතිය සැලසුම් කරන්න.'][d];
}
function subStats(j, r) {
  let a = r.filter(x => x.j === j), done = a.filter(x => x.finished).length;
  return '<div class="stat ' + keys[j] + '"><div class="between"><div class="flex">' + sym(j, true) + '<b>' + subjects[j] + '</b></div><strong>' + done + ' <span class="muted">/ ' + a.length + '</span></strong></div>' + meter(done, a.length) + '</div>';
}
function recRow(a) {
  return '<div class="rec ' + keys[a.j] + '">' + sym(a.j, true) + '<div class="grow"><strong>' + esc(a.name) + '</strong><small>' + a.id + ' · Week ' + pad(a.week + 1) + ' · ' + hrs(a.done) + ' / ' + hrs(a.total) + '</small>' + meter(a.done, a.total) + '</div>' + btn('clip-' + a.id, a.finished ? ic('ok', 18) + ' Done' : 'Update', a.finished ? 'tinted' : 'border', 'Update ' + a.id) + '</div>';
}

function getTopicCheck(weekIdx, col) {
  if (col === 'mp' || col === 'ma') {
    if (Object.hasOwn(db.ticks, weekIdx + '-' + col)) return !!db.ticks[weekIdx + '-' + col];
    return !!db.ticks[weekIdx + '-m'];
  }
  return !!db.ticks[weekIdx + '-' + col];
}

function renderWeek() {
  const sl = getSLClock();
  const tw = topicWeek(w);
  const t = PLAN.topics[tw];
  const ow = typeof getWeekPlan === 'function' ? getWeekPlan(w) : (PLAN.ourWeeks[tw] || PLAN.ourWeeks[0]);
  const ph = PLAN.phases[ow.phase] || PLAN.phases[1];
  const goldenRules = typeof getGoldenRules === 'function' ? getGoldenRules() : PLAN.goldenRules;
  const r = recordings(), thisWeek = r.filter(a => a.week === w), complete = r.filter(x => x.finished).length, finished = thisWeek.filter(x => x.finished).length;
  const subChecks = ['mp', 'ma', 'p', 'c'].filter(col => getTopicCheck(w, col)).length;
  const dayChecks = Array.from({ length: 7 }, (_, i) => !!db.ticks[w + '-d' + i]).filter(Boolean).length;
  const done = subChecks + dayChecks + finished;
  const total = 4 + 7 + thisWeek.length;
  const link = (url, txt) => '<a class="button tinted full topgap" href="#' + url + '">' + txt + '</a>';
  const savedTime = sum(days.map((_, i) => num(db.times[w + '-' + i]?.done)));
  const gymOn = typeof isGymEnabledProfile === 'function' && isGymEnabledProfile();
  const sleepCfg = getSleepCfg();

  // Pre-start live banner for Dec 27 (Sunday)
  const preStartBanner = sl.preStart ? '<section class="card prestart-card"><h3>🚀 අද ' + esc(sl.dateStr) + ' — හෙට (දෙසැම්බර් 28, සඳුදා) Plan එක පටන් ගන්නවා!</h3><p class="sm" style="color:inherit">' + esc(PLAN.tonightTip) + '</p></section>' : '';

  const jumpStrip = '<div class="jump-strip" aria-label="කොටස් වලට යන්න">' +
    '<small style="font-weight:700">කොටස්:</small>' +
    '<a href="#sec-sleep">① දවස &amp; නින්ද (' + sleepCfg.sleepHours + 'h)</a>' +
    '<a href="#sec-schedule">② කාලසටහන (උදේ / දවල් / රෑ)</a>' +
    '<a href="#sec-progress">③ දවසේ ප්‍රගතිය</a>' +
    '<a href="#sec-topics">④ සතියේ පාඩම් 4</a>' +
  '</div>';

  const dayTabsHtml = '<div class="days">' + days.map((s, j) => {
    const early = isEarlyClassDay(j);
    const gym = gymOn && isGymDay(j);
    const isRealToday = !sl.preStart && w === sl.realW && j === sl.realD;
    return btn('day-' + j,
      '<span class="day-icons">' + (early ? '🏫' : '') + (gym ? '🏋️' : '') + '</span>' +
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][j] + '<b>' + dt(w, j).getUTCDate() + '</b>' +
      (isRealToday ? '<span class="today-dot">● අද</span>' : ''),
      (j === day ? 'selected ' : '') + (db.ticks[w + '-d' + j] ? 'done ' : '') + (isRealToday ? 'is-today' : ''), s);
  }).join('') + '</div>';

  // Missed-class daily allocation tip
  const recTime = sum(assigned().map(a => a.total));
  const ratios = recTime <= 240 ? [1, 0, 1, 1, 0, 1, 0] : recTime <= 480 ? [2, 0, 2, 2, 0, 2, 0] : [3, 0, 3, 2, 0, 2, 2];
  const before = sum(ratios.slice(0, day));
  const part = Math.round(recTime * (before + ratios[day]) / sum(ratios)) - Math.round(recTime * before / sum(ratios));
  const tmKey = w + '-' + day, tm = db.times[tmKey] || {}, planned = Math.max(8, Math.min(17, num(tm.goal, 12))), recorded = num(tm.done);

  // Section 1: Day picker + Sleep (5h) & Alarm + Gym banner
  const sec1 = '<section class="card" id="sec-sleep">' +
    secHead('1', 'දවස, නින්ද (' + sleepCfg.sleepHours + 'h) & Alarm', days[day] + ' · ' + dayName(dt(w, day)),
      '<div class="row">' + btn('goAiReplan', '🤖 AI Replan', 'border') + btn('sleepGym', ic('settings', 15) + 'නින්ද' + (gymOn ? ' &amp; Gym' : '') + ' වෙනස් කරන්න', 'tinted') + '</div>') +
    dayTabsHtml +
    renderSleepStrip(day) +
    renderGymBanner(day) +
  '</section>';

  // Section 2: 3-Period Grouped Hour-by-Hour Timeline
  const sec2 = '<section class="card" id="sec-schedule">' +
    secHead('2', 'අද දවසේ කාලසටහන (කොටස් 3කට)', '🕒 උදේ · දවල්/හවස · රෑ වාර',
      '<span class="pill">' + esc((PLAN.dayTypeMeta[getEffectiveDayType(day)] || PLAN.dayTypeMeta.A).short) + '</span>') +
    renderDayTimeline(w, day) +
  '</section>';

  // Section 3: Daily Main Task + Hours Meter + 4 Habits
  const sec3 = '<section class="card" id="sec-progress">' +
    secHead('3', 'අද දවසේ ප්‍රගතිය', '✅ දවසේ පැය &amp; පුරුදු 4', '<small>' + hrs(savedTime) + ' මේ සතියේ</small>') +
    '<label class="todo">' + check(w + '-d' + day, days[day]) + '<span><b>අද ප්‍රධාන ඉලක්කය:</b> ' + esc(dayTask()) + '</span></label>' +
    (part ? '<p class="tip topgap">අද පැරණි මිස් වුණු පන්ති සඳහා <b>' + hrs(part) + '</b> වෙන් කරන්න.</p>' : '') +
    '<div class="subline between"><strong>අද වැඩ කළ පැය</strong>' + btn('hours', ic('edit', 16) + 'කාලය ලියන්න', 'tinted') + '</div>' +
    '<div class="between topgap"><small>' + hrs(recorded) + ' / ' + planned + 'h</small><small>' + pct(recorded, planned * 60) + '%</small></div>' +
    meter(recorded, planned * 60) +
    dayExtras() +
  '</section>';

  // Section 4: Weekly Topics grouped cleanly into Maths & Science
  const sec4 = '<section class="card priority" id="sec-topics">' +
    secHead('4', 'මේ සතියේ පාඩම් 4', '📚 Pure · Applied · Physics · Chemistry', '<span class="pill">' + subChecks + ' / 4</span>') +
    '<div class="topic-group">' +
      '<div class="topic-group-label">📐 Combined Maths (#1 Priority)</div>' +
      '<div class="subjects">' +
        '<label class="subject m">' + sym(0) + '<div><strong>Pure Maths (Paper I)</strong><small class="ink">' + esc(ow.mp) + '</small></div>' + check(w + '-mp', 'Pure Maths', getTopicCheck(w, 'mp')) + '</label>' +
        '<label class="subject m">' + sym(0) + '<div><strong>Applied Maths (Paper II)</strong><small class="ink">' + esc(ow.ma) + '</small></div>' + check(w + '-ma', 'Applied Maths', getTopicCheck(w, 'ma')) + '</label>' +
      '</div>' +
    '</div>' +
    '<div class="topic-group">' +
      '<div class="topic-group-label">🔬 Science Subjects</div>' +
      '<div class="subjects">' +
        '<label class="subject p">' + sym(1) + '<div><strong>Physics</strong><small class="ink">' + esc(ow.p) + '</small></div>' + check(w + '-p', 'Physics', getTopicCheck(w, 'p')) + '</label>' +
        '<label class="subject c">' + sym(2) + '<div><strong>Chemistry</strong><small class="ink">' + esc(ow.c) + '</small></div>' + check(w + '-c', 'Chemistry', getTopicCheck(w, 'c')) + '</label>' +
      '</div>' +
    '</div>' +
    '<details class="subjectdetails"><summary style="padding:0" class="accent sm">පුහුණු වෙන්න ඕන ප්‍රශ්න සහ විස්තර බලන්න</summary>' +
    subjects.map((s, j) => '<p class="' + keys[j] + '"><b>' + s + '</b> · ' + esc(t[j * 2]) + ' — ' + esc(t[j * 2 + 1]) + '</p>').join('') +
    '</details></section>';

  const w1ResetCard = w === 0 ? '<section class="card">' +
    secHead('0', 'Phase 0 – Reset', '🚀 දෙසැ 28 – ජන 3 පළමු සතියේ Checklist', '<span class="pill">' + PLAN.week1Days.filter((_, i) => db.ticks['w1day-' + i]).length + ' / 7</span>') +
    PLAN.week1Days.map((txt, i) => '<label class="todo">' + check('w1day-' + i, 'Day ' + (i + 1)) + '<span>' + esc(txt) + '</span></label>').join('') +
    btn('quiz', '📝 Diagnostic ප්‍රශ්න 15 බලන්න', 'tinted topgap full') + '</section>' : '';

  return '<div class="hero"><img src="study.svg" alt="">' +
    '<span class="pill">' + ic('cal', 16) + 'Week ' + pad(w + 1) + ' / 31 · ' + esc(ph.code) + '</span>' +
    '<h2>' + range(w) + '</h2>' +
    '<small>' + esc(ph.name) + ' &nbsp; · &nbsp; ' + esc(ph.weeklyHours) + 'h/wk &nbsp; · &nbsp; 😴 ' + sleepCfg.sleepHours + 'h නින්ද &nbsp; · &nbsp; විභාගයට දින ' + sl.daysLeft + '</small>' +
    '<div class="hero-tip">' + esc(sl.preStart && w === 0 ? 'හෙට (දෙසැ 28) Week 1 පටන් ගන්නවා — පහළ ① කොටසේ අද රෑ නිදාගන්න වෙලාවයි හෙට alarm එකයි බලන්න.' : (ow.sp || 'Combined Maths #1 Priority – හැමදාම කරන්න!')) + '</div>' +
    '<div class="progress"><div class="between"><small>සතියේ වැඩ ' + done + ' / ' + total + '</small><b class="accent">' + pct(done, total) + '%</b></div>' + meter(done, total) + '</div>' +
    '</div>' +
    preStartBanner +
    jumpStrip +
    '<div class="grid"><div class="stack">' +
    sec1 + sec2 + sec3 + sec4 + w1ResetCard +
    '</div>' +
    '<div class="stack">' +
    '<section class="card"><div class="between"><h2>' + ic('miss', 22) + 'මිස් වුණු පන්ති</h2><span class="pill">' + complete + ' / ' + r.length + '</span></div>' + subjects.map((_, j) => subStats(j, r)).join('') + link('miss', 'පන්ති ලැයිස්තුව') + '</section>' +
    '<section class="card"><div class="between"><h2>🎥 මේ සතියේ recordings</h2><span class="sm">' + hrs(sum(thisWeek.map(a => a.total))) + '</span></div>' + (thisWeek.map(recRow).join('') || '<p class="sm">ඉතිරි පන්ති හෝ වැරදි ප්‍රශ්න බලන්න.</p>') + '</section>' +
    '<section class="card yellow"><h2>' + ic('star') + (w === 0 ? 'මුල් පරීක්ෂණය' : w < 5 ? 'ඉරිදා පුහුණුව' : 'සතිපතා Paper Class') + '</h2><p class="sub">' + (w === 0 ? 'විෂයකට ප්‍රශ්න 5යි. එක විෂයකට විනාඩි 25ක් දෙන්න.' : w < 5 ? 'කලින් සතියේ වැරදි බලලා ඉරිදා ලකුණු ලියන්න.' : 'Maths • ' + paper() + '<br>Physics සහ Chemistry සම්පූර්ණ පත්‍රය බැගින්.') + '</p>' + btn(w === 0 ? 'quiz' : 'goMarks', w === 0 ? 'පරීක්ෂණය බලන්න' : 'ලකුණු ලියන්න', 'topgap border full') + '</section>' +
    quickReview() +
    '<section class="card"><h2>' + ic('edit') + 'සතියේ වැරදි සටහන</h2><p class="sub">' + esc(t[6]) + '</p>' +
    '<label class="field topgap">වැරදුණු ප්‍රශ්නය, හේතුව හා යළි කරන දිනය<textarea id="note" maxlength="3000" placeholder="උදා. Q4 • ඒකක මාරුව • දින 2කින් යළි කරන්න">' + esc(db.notes[w]) + '</textarea></label>' +
    btn('addError', ic('edit', 16) + 'වැරැද්දක් එකතු කරන්න', 'tinted topgap full') + '</section>' +
    '<section class="card"><h2>✨ රන් නීති (මූලික 4)</h2><div class="rules-grid" style="grid-template-columns:1fr;margin-top:8px">' + goldenRules.slice(0, 4).map(([h, tx], idx) => '<div class="rule-box"><b>' + (idx + 1) + '. ' + esc(h) + '</b><div class="sm">' + esc(tx) + '</div></div>').join('') + '</div><a class="button tinted full topgap" href="#guide">සියලු නීති &amp; උපාය මාර්ග</a></section>' +
    '</div></div>';
}

function schedule(goal = 12) {
  return '<p>නින්ද පැය 6කට අනුව උදේ, දවල්/හවස සහ රෑ වාර 3කට දවස බෙදා ඇත.</p>' +
    '<p>උදේ 6:00 පන්ති දවස්වල: උදේ 5:30 නැගිටීම (වි. 10–15න් ලෑස්ති වීම) → කලින් දවසේ රෑ 11:30 නිදාගන්න.<br>' +
    'සාමාන්‍ය දවස්වල: උදේ 6:00 නැගිටීම (6:15 පාඩම) → කලින් දවසේ රෑ 12:00 නිදාගන්න.</p>' +
    (goal > 12 ? '<p>අමතර පැය ' + (goal - 12) + ' සඳහා කලින් වැරදි, කෙටි පිළිතුරු හා මතක පුහුණුව පමණක් තෝරන්න.</p>' : '') +
    '<p>කෑම, ගමන්, Gym හෝ විවේකය වැඩ කළ කාලයට එකතු නොකරන්න.</p>';
}

function missed() {
  let r = recordings(), f = r.filter(a => (filter === 'all' || a.j === +filter) && (scope === 'all' || (scope === 'this' ? a.week === w : scope === 'open' ? !a.finished : scope === 'late' ? a.week < w && !a.finished : a.finished))), mins = sum(r.map(a => a.total)), seen = sum(r.map(a => a.done));
  return '<div class="stack"><section class="card"><div class="titlerow"><h2>පරණ පන්ති ' + r.length + 'ක්</h2>' + btn('settings', ic('settings') + 'ගණන හා කාලය', 'tinted') + '</div>' +
    '<div class="between"><b>' + hrs(seen) + ' / ' + hrs(mins) + '</b><small>ඉතිරි කාලය ' + hrs(mins - seen) + '</small></div>' + meter(seen, mins) +
    '<div class="shelf topgap">' + subjects.map((_, j) => subStats(j, r)).join('') + '</div>' +
    '<p class="sub subline">මුලින් සති 16ක ඇස්තමේන්තුවක්. Update ඔබලා නම, බලපු විනාඩි හා අදාළ සතිය වෙනස් කරන්න.</p></section>' +
    '<section class="card"><div class="titlerow"><div class="tabs">' + ['All', 'Maths', 'Physics', 'Chemistry'].map((s, j) => btn('filter-' + (j ? j - 1 : 'all'), s, filter === (j ? String(j - 1) : 'all') ? 'active' : '')).join('') + '</div>' +
    '<select id="scope" class="filter" aria-label="පන්ති තෝරන්න">' + [['all', 'සියලුම සති'], ['this', 'මේ සතිය'], ['late', 'පසු වූ පන්ති'], ['open', 'තවම ඉතිරි'], ['done', 'සම්පූර්ණයි']].map(([k, v]) => '<option value="' + k + '" ' + (scope === k ? 'selected' : '') + '>' + v + '</option>').join('') + '</select></div>' +
    '<small>පන්ති ' + f.length + ' &nbsp; · &nbsp; ඉතිරි ' + hrs(sum(f.map(a => a.total - a.done))) + '</small>' + (f.map(recRow).join('') || '<p class="empty">මෙම තේරීමට පන්ති නැහැ.</p>') + '</section></div>';
}

function renderScoreChart(past) {
  const W = 740, H = 250, pL = 44, pR = 20, pT = 22, pB = 30, pw = W - pL - pR, ph = H - pT - pB;
  const xOf = wn => pL + ((wn - 6) / (31 - 6)) * pw;
  const yOf = sc => pT + ph - (Math.max(0, Math.min(100, sc)) / 100) * ph;
  let out = '';
  [0, 25, 50, 75, 100].forEach(v => {
    const y = yOf(v);
    out += '<line x1="' + pL + '" y1="' + y + '" x2="' + (W - pR) + '" y2="' + y + '" stroke="var(--line)" stroke-width="1"/>';
    out += '<text x="' + (pL - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="var(--muted)">' + v + '%</text>';
  });
  [6, 10, 13, 18, 22, 26, 28, 30, 31].forEach(wn => {
    out += '<text x="' + xOf(wn) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11" fill="var(--muted)">W' + wn + '</text>';
  });
  HUB.scoreMilestones.forEach(m => {
    const x = xOf(Number(m.week.slice(1)));
    out += '<line x1="' + x + '" y1="' + pT + '" x2="' + x + '" y2="' + (pT + ph) + '" stroke="var(--muted)" stroke-dasharray="4 4" opacity=".4"/>';
    out += '<text x="' + x + '" y="' + (pT - 6) + '" text-anchor="middle" font-size="10" fill="var(--muted)">' + m.week + '</text>';
  });
  const series = [
    { name: 'Maths', color: '#7046d6', fn: a => a.j === 0 },
    { name: 'Physics', color: '#278abf', fn: a => a.j === 1 },
    { name: 'Chemistry', color: '#179782', fn: a => a.j === 2 }
  ];
  let hasPts = false;
  series.forEach(s => {
    const pts = past.filter(a => a.i >= 5 && s.fn(a)).map(a => ({ wn: a.i + 1, sc: pct(a.got, a.max) })).sort((a, b) => a.wn - b.wn);
    if (!pts.length) return;
    hasPts = true;
    if (pts.length > 1) {
      out += '<path d="' + pts.map((p, k) => (k ? 'L' : 'M') + xOf(p.wn).toFixed(1) + ' ' + yOf(p.sc).toFixed(1)).join(' ') + '" fill="none" stroke="' + s.color + '" stroke-width="2.6" stroke-linejoin="round"/>';
    }
    pts.forEach(p => {
      out += '<circle cx="' + xOf(p.wn).toFixed(1) + '" cy="' + yOf(p.sc).toFixed(1) + '" r="4.5" fill="' + s.color + '"><title>' + s.name + ' W' + p.wn + ': ' + p.sc + '%</title></circle>';
    });
  });
  if (!hasPts) {
    out += '<text x="' + (pL + pw / 2) + '" y="' + (pT + ph / 2) + '" text-anchor="middle" font-size="13" fill="var(--muted)">පෙබරවාරි (W6) සිට ලකුණු ඇතුළත් කළාම ප්‍රස්තාරය මෙතැන ඇඳෙනවා 📈</text>';
  }
  return '<div class="chart-box"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Paper marks trend">' + out + '</svg></div>' +
    '<div class="chart-legend"><span><i class="leg-dot" style="background:#7046d6"></i>Combined Maths</span><span><i class="leg-dot" style="background:#278abf"></i>Physics</span><span><i class="leg-dot" style="background:#179782"></i>Chemistry</span><small>--- W13 / W22 / W28 / W30 ඉලක්ක</small></div>';
}

function marks() {
  let past = Object.entries(db.scores).map(([key, a]) => { let [i, j] = key.split('-').map(Number); return { ...a, i, j }; }).filter(a => Number.isInteger(a.i) && a.i >= 0 && a.i < 31 && keys[a.j] && Number.isInteger(a.j) && a.got !== '' && a.got != null && num(a.max) > 0).sort((a, b) => b.i - a.i || a.j - b.j);
  return '<div class="stack"><p class="tip">' + range(w) + ' · ' + (w < 5 ? 'ඉරිදා කෙටි පරීක්ෂණ ලකුණු ලියන්න.' : 'සම්පූර්ණ Physics හා Chemistry පත්‍රය බැගින්. Maths සතියක් Pure, අනිත් සතිය Applied.') + '</p>' +
    '<p class="tip warn">පෙබරවාරි – මාර්තු papers වල ලකුණු අඩු වුණාට බය වෙන්න එපා! ඒ කාලේ ඉලක්කය MCQ ඔක්කොටම උත්තර දීම + දැනටමත් revise කරපු topics වල ලකුණු ඔක්කොම ගැනීම.</p>' +
    '<div class="shelf papergrid">' + subjects.map((s, j) => {
      const a = db.scores[w + '-' + j] || {};
      return '<section class="card ' + keys[j] + '"><div class="flex">' + sym(j, true) + '<strong>' + s + '</strong></div><p class="sub">' + (w < 5 ? 'කෙටි පරීක්ෂණය' : j ? 'Full paper' : esc(a.part || paper())) + '</p><h2 class="topgap">' + (a.got !== '' && a.max && a.got != null ? esc(a.got) + ' / ' + esc(a.max) + ' · ' + pct(a.got, a.max) + '%' : '— / —') + '</h2><p class="sub">' + esc(a.when || 'දිනය යොදන්න') + '</p><div class="checks topgap">' + ['ලිව්වා', 'ලකුණු බැලුවා', 'වැරදි යළි කළා'].map((v, k) => '<label class="check">' + check('paper-' + w + '-' + j + '-' + k, v) + v + '</label>').join('') + '</div>' + btn('mark-' + j, ic('edit', 17) + 'සටහන් කරන්න', 'border full topgap') + '</section>';
    }).join('') + '</div>' +
    '<label class="check"><input type="checkbox" id="alternate" ' + (db.applied ? 'checked' : '') + '>පෙබරවාරි මුල් සතිය Applied වලින් පටන් ගන්න.</label>' +
    '<section class="card">' + secHead('1', 'Progress Chart', '📈 Paper Class Trend Chart (W6 – W31)') + renderScoreChart(past) + '</section>' +
    milestones(past) +
    '<section class="card">' + secHead('2', 'Error Analysis', 'ලකුණු අහිමි වෙන වර්ග 6') + '<div class="rules-grid">' + HUB.causes.map((c, idx) => '<div class="rule-box"><b>' + esc(c) + '</b><div class="sm">' + esc(HUB.advice[idx]) + '</div></div>').join('') + '</div></section>' +
    (past.length ? '<section class="card"><h2>සියලු ලකුණු</h2><div class="table"><table><thead><tr><th>Week</th><th>Subject</th><th>Marks</th><th>%</th></tr></thead><tbody>' + past.map(a => '<tr><td>' + btn('week-' + a.i, pad(a.i + 1), 'tinted') + '</td><td>' + subjects[a.j] + ' · ' + esc(a.part) + '</td><td>' + esc(a.got) + ' / ' + esc(a.max) + '</td><td>' + pct(a.got, a.max) + '%</td></tr>').join('') + '</tbody></table></div></section>' : '') +
    '</div>';
}

function guide() {
  const gRules = typeof getGoldenRules === 'function' ? getGoldenRules() : PLAN.goldenRules;
  const gStrats = typeof getStrategies === 'function' ? getStrategies() : PLAN.strategies;
  const rulesCard = '<section class="card"><h2>✨ රන් නීති (' + gRules.length + ' Golden Rules)</h2><div class="rules-grid topgap">' + gRules.map(([h, tx], i) => '<div class="rule-box"><b>' + (i + 1) + '. ' + esc(h) + '</b><div class="sm">' + esc(tx) + '</div></div>').join('') + '</div></section>';
  const stratCard = '<details class="card" open><summary>🎯 විෂය අනුව උපාය මාර්ග (Combined Maths · Physics · Chemistry)</summary><div class="article">' +
    '<h3>📐 Combined Maths (F → C/B)</h3><ul>' + gStrats.maths.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
    '<h3>⚛️ Physics (S → B/A)</h3><ul>' + gStrats.physics.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
    '<h3>🧪 Chemistry (S → B/A)</h3><ul>' + gStrats.chemistry.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
    '</div></details>';
  const healthCard = '<details class="card"><summary>🌿 සෞඛ්‍යය, නින්ද (6h) &amp; මානසිකත්වය</summary><div class="article"><div class="rules-grid topgap">' + PLAN.healthRules.map(([h, tx]) => '<div class="rule-box"><b>' + esc(h) + '</b><div class="sm">' + esc(tx) + '</div></div>').join('') + '</div></div></details>';
  const catchCard = '<details class="card"><summary>🛟 පස්සට ගියොත් මොකද කරන්නේ?</summary><div class="article"><ul>' + PLAN.catchupRules.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div></details>';

  let extras = { '01   /   අනුමාපන': 'H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O\nn(NaOH) = 0.100 × 0.0200 = 0.00200 mol\nn(H₂SO₄) = 0.00100 mol\nc(H₂SO₄) = 0.00100 / 0.0250 = 0.0400 mol dm⁻³', '02   /   ශක්ති': 'q = 100 × 4.2 × 5.0 = +2.1 kJ. ප්‍රතික්‍රියාවෙන් නිකුත් වූ තාපය අනුව ΔH = −2.1 / 0.050 = −42 kJ mol⁻¹.' };
  let accord = PLAN.guide.map(([i, t, s, rows]) => '<details class="card"><summary>' + t + '</summary><div class="article"><p>' + s + '</p>' + rows.map(([a, b], k) => { let lead = (i === 6 && (k === 1 || k === 4)); return (a ? '<h3>' + a + '</h3>' : '') + (b ? '<p>' + b + '</p>' : '') + (lead ? '<p class="answer">' + extras[k === 1 ? '01   /   අනුමාපන' : '02   /   ශක්ති'] + '</p>' : ''); }).join('') + '</div></details>').join('');
  return '<div class="stack">' + rulesCard + stratCard +
    '<details class="card" id="quiz"><summary>මුල් පරීක්ෂණය · ප්‍රශ්න 15ක් (Diagnostic)</summary><div class="article"><p>විෂයකට විනාඩි 25යි. නිවැරදි නම් 2යි. ක්‍රමය පමණක් හරි නම් 1යි. පටන් ගන්න බැරි නම් 0යි.</p>' + PLAN.quiz.map(([qs, answers], j) => '<h3>' + subjects[j] + '</h3>' + qs.map((q, k) => '<p>' + (k + 1) + '. ' + q + '</p><details><summary style="padding:4px 0" class="sm">පිළිතුර බලන්න</summary><p class="answer">' + answers[k] + '</p></details>').join('')).join('') + '</div></details>' +
    healthCard + catchCard + accord + '<a class="button primary" href="#docs">PDF downloads</a></div>';
}

function docs() {
  return '<div class="stack"><section class="card"><h2>StudyBloom · A/L 2027</h2><p class="sub">මාස හතරේ පන්ති හා සති 31ක සැලැස්ම ඇතුළත් PDF දෙක සහ Markdown plan එක.</p>' +
    ['Study Guide', 'Weekly Planner'].map((s, j) => { let url = 'docs/StudyBloom-' + (j ? 'Planner' : 'Guide') + '-2027.pdf'; return '<div class="file"><span class="symbol ' + keys[j] + '">' + ic(j ? 'cal' : 'guide') + '</span><div class="grow"><strong>' + s + '</strong><small>' + (j ? 'පිටු 35 · පුරවන්න පුළුවන් PDF එකක්' : 'පිටු 10 · කාලසටහන්, පාඩම් හා මූලික පරීක්ෂණය') + '</small></div><div class="row"><a class="button border" target="_blank" rel="noopener" href="' + url + '">Open</a><a class="button primary" href="' + url + '" download>' + ic('down', 17) + 'Download</a></div></div>'; }).join('') +
    '<div class="file"><span class="symbol c">' + ic('docs') + '</span><div class="grow"><strong>AL_2027_Study_Plan.md</strong><small>අපේ සම්පූර්ණ සිංහල සැලැස්ම (Source Document)</small></div><div class="row"><a class="button border" target="_blank" rel="noopener" href="AL_2027_Study_Plan.md">Open</a></div></div>' +
    '</section><section class="card"><h2>පසුගිය ප්‍රශ්න පත්‍ර (e-thaksalawa)</h2><div class="row topgap">' + subjects.map((s, j) => '<a class="button border" href="https://e-thaksalawa.moe.gov.lk/lcms/course/section.php?id=' + [1127, 714, 1083][j] + '&lang=si" target="_blank" rel="noopener">' + s + '</a>').join('') + '</div></section></div>';
}

function render() {
  if (!session) return;
  session.needsRender = false;
  paintTools();
  route = Object.hasOwn(nav, location.hash.slice(1)) ? location.hash.slice(1) : 'week';
  let control = ['week', 'miss', 'marks', 'tools'].includes(route) ? weekNav() : '';
  $('#header').innerHTML = '<h1>' + nav[route] + '</h1><div class="controls">' + control + '</div>';
  $('#nav').innerHTML = Object.entries(nav).map(([k, v], i) => (i === 0 ? '<div class="kicker">A/L 2027</div>' : i === 4 ? '<div class="kicker">RESOURCES</div>' : '') + '<a href="#' + k + '" class="' + (route === k ? 'on' : '') + '" ' + (route === k ? 'aria-current="page"' : '') + '>' + ic(k, 21) + '<span class="hideSmall">' + v + '</span><span class="mobile">' + navMobile[i] + '</span></a>').join('');
  page.innerHTML = ({ week: renderWeek, ai: () => (typeof renderAiPage === 'function' ? renderAiPage() : ''), miss: missed, marks, tools: studyTools, guide, docs })[route]();
  if (typeof syncAiFab === 'function') syncAiFab();
  tickSLClock();
}

function opts(current, arr) { return arr.map(([k, v]) => '<option value="' + k + '" ' + (String(current) === String(k) ? 'selected' : '') + '>' + v + '</option>').join(''); }
function chooseWeeks(current) { return opts(current, Array.from({ length: 31 }, (_, i) => [i, 'Week ' + pad(i + 1) + ' · ' + range(i)])); }
function form(title, body, onSave) {
  modal(title, '<form class="stack">' + body + '<p id="error" class="error" role="alert"></p><div class="row"><button class="primary grow">Save</button>' + btn('close', 'Cancel', 'border') + '</div></form>');
  dialog.querySelector('form').onsubmit = e => { e.preventDefault(); let values = Object.fromEntries(new FormData(e.target)); let error = onSave(values); if (error) { $('#error').textContent = error; return; } dialog.close(); save(); render(); if (canSave) toast('සටහන් කළා.'); };
}
function input(k, t, v = '', type = 'text', attrs = '') { return '<label class="field">' + t + '<input name="' + k + '" value="' + esc(v) + '" type="' + type + '" ' + attrs + '></label>'; }
function tick(k, t, v) { return '<label class="check"><input type="checkbox" name="' + k + '" ' + (v ? 'checked' : '') + '>' + t + '</label>'; }

function planClip(id) {
  let a = recordings().find(r => r.id === id); if (!a) return;
  form(subjects[a.j] + ' · ' + a.id,
    input('name', 'පාඩමේ නම / පන්තියේ දිනය', db.clips[id]?.name || '', 'text', 'maxlength="100"') +
    '<label class="field">බලන සතිය<select name="week">' + chooseWeeks(a.week) + '</select></label>' +
    '<div class="pair">' + input('total', 'මුළු විනාඩි', a.total, 'number', 'min="1" max="720" required') + input('done', 'බැලූ විනාඩි', a.done, 'number', 'min="0" max="720" required') + '</div>' +
    btn('watched', 'මුළු පන්තියම බැලුවා', 'tinted') +
    tick('practice', 'තනිවම ප්‍රශ්න 2ක් කළා', a.practice) + tick('retry', 'දවස් 2කින් නැවත කළා', a.retry),
    x => {
      if (+x.done > +x.total) return 'බැලූ විනාඩි මුළු කාලයට වඩා වැඩියි.';
      let entry = { name: x.name.trim(), seen: +x.done, practice: !!x.practice, retry: !!x.retry };
      if (+x.total !== db.durations[a.j]) entry.length = +x.total;
      if (+x.week !== a.week || a.over != null) entry.week = +x.week;
      db.clips[id] = entry;
    });
}
function setup() {
  form('පරණ පන්ති සකසන්න', '<p class="sub">මුල් අගයන් සති 16කට. එක පන්තියක කාලය විනාඩි වලින් දාන්න.</p><div class="settings"><b>Subject</b><b>ගණන</b><b>විනාඩි</b>' + subjects.map((s, j) => '<label for="ct' + j + '">' + s + '</label><input id="ct' + j + '" name="count' + j + '" type="number" min="0" max="150" required value="' + db.counts[j] + '"><input aria-label="' + s + ' minutes" name="duration' + j + '" type="number" min="1" max="720" required value="' + db.durations[j] + '">').join('') + '</div>', v => { db.counts = keys.map((_, i) => +v['count' + i]); db.durations = keys.map((_, i) => +v['duration' + i]); });
}
function paperForm(j) {
  let k = w + '-' + j, a = db.scores[k] || {};
  form(subjects[j] + ' · Week ' + pad(w + 1),
    (w >= 5 && !j ? '<label class="field">පත්‍රය<select name="part">' + opts(a.part || paper(), [['Pure', 'Pure'], ['Applied', 'Applied']]) + '</select></label>' : '') +
    input('when', 'දිනය හා වෙලාව', a.when, 'text', 'maxlength="60" placeholder="Wed 08.00"') +
    '<div class="pair">' + input('got', 'ලැබුණු ලකුණු', a.got, 'number', 'min="0" step="any"') + input('max', 'මුළු ලකුණු', a.max, 'number', 'min="0.01" step="any"') + '</div>' +
    causeSelect(a.cause, true) +
    '<label class="field">අහිමි ලකුණු හා ඊළඟට කරන්න ඕනේ දේ<textarea name="note" maxlength="1500">' + esc(a.note) + '</textarea></label>',
    x => {
      if ((x.got === '') !== (x.max === '') || +x.got > +x.max) return 'ලැබුණු හා මුළු ලකුණු පරීක්ෂා කරන්න.';
      db.scores[k] = { ...x, part: w < 5 ? 'Quiz' : j ? 'Full' : x.part };
      if (x.got !== '') for (let n = 0; n < 2; n++) db.ticks['paper-' + k + '-' + n] = true;
    });
}
function showTime() {
  let k = w + '-' + day, a = db.times[k] || {};
  form(days[day] + ' · ' + dayName(dt(w, day)),
    '<label class="field">දවසේ ඉලක්කය<select name="goal">' + opts(a.goal || 12, [8, 9, 10, 12, 13, 14, 15, 16, 17].map(i => [i, i + ' h'])) + '</select></label>' +
    '<div class="pair">' + input('hours', 'වැඩ කළ පැය', Math.floor(num(a.done) / 60), 'number', 'min="0" max="17" required') + input('minutes', 'අමතර විනාඩි', num(a.done) % 60, 'number', 'min="0" max="59" required') + '</div>' +
    '<p class="sub">පන්ති සහ පත්‍ර ඇතුළත්ව දවසේ මුළු කාලය ලියන්න. Gym, කෑම හා විවේකය එකතු නොකරන්න. උපරිම පැය 17යි (පැය 6 නින්ද නිසා).</p>',
    v => { let done = +v.hours * 60 + (+v.minutes); if (done > 1020) return 'උපරිම පැය 17යි.'; db.times[k] = { goal: +v.goal, done }; });
}
function backup() {
  modal('Backup &amp; restore', '<div class="stack"><p>' + people[session.id] + ' profile එකේ දත්ත JSON එකක් ලෙස බාගන්න. Firestore sync නැති විටත් පිටපතක් තියාගන්න පුළුවන්.</p>' + btn('export', ic('down') + 'Download backup', 'primary') + oldBackup() + '<label class="field">Restore from file<input id="import" accept=".json,application/json" type="file"></label><small>Restore කළොත් දැනට ඇති සටහන් වෙනුවට ගොනුවේ සටහන් යොදයි.</small><p id="error" class="error"></p></div>');
}
function exportFile() {
  let url = URL.createObjectURL(new Blob([JSON.stringify({ ...db, owner: session.id })], { type: 'application/json' })), a = document.createElement('a');
  a.href = url; a.download = 'StudyBloom-' + people[session.id] + '-Backup.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function importSafe(x) {
  if (!valid(x) || typeof x.applied !== 'boolean') return false;
  for (let k of ['clips', 'scores', 'times']) if (Object.values(x[k]).some(v => !v || typeof v !== 'object' || Object.values(v).some(z => !['number', 'string', 'boolean'].includes(typeof z)))) return false;
  return Object.values(x.notes).every(n => typeof n === 'string') && Object.values(x.ticks).every(n => typeof n === 'boolean');
}

document.addEventListener('change', async e => {
  let el = e.target; if (!session) return;
  if (el.dataset.tick) {
    const tk = el.dataset.tick;
    db.ticks[tk] = el.checked;
    const m = /^(\d+)-(mp|ma)$/.exec(tk);
    if (m) {
      const wi = Number(m[1]);
      const other = m[2] === 'mp' ? 'ma' : 'mp';
      if (!Object.hasOwn(db.ticks, wi + '-' + other)) db.ticks[wi + '-' + other] = !!db.ticks[wi + '-m'];
      db.ticks[wi + '-m'] = !!db.ticks[wi + '-mp'] && !!db.ticks[wi + '-ma'];
    }
    save(); render();
  }
  if (el.id === 'alternate') { db.applied = el.checked; save(); render(); }
  if (el.id === 'scope') { scope = el.value; render(); }
  if (el.id === 'import' && el.files[0]) try {
    const owner = session; let t = el.files[0]; if (t.size > 4000000) throw Error();
    let x = JSON.parse(await t.text()); if (owner !== session || !dialog.open) return;
    if (x.owner && x.owner !== session.id) { $('#error').textContent = 'මේ backup එක අනෙක් profile එකට අයිතියි.'; return; }
    x = cleanState(x);
    if (confirm(people[session.id] + ' profile එකේ සටහන් වෙනුවට මේ backup එක යොදන්නද?')) { db = x; session.replace = true; save(); dialog.close(); render(); toast('Backup එක යෙදුවා.'); }
  } catch { $('#error').textContent = 'StudyBloom backup ගොනුව පරීක්ෂා කරන්න.'; }
});
document.addEventListener('input', e => { if (e.target.id === 'note') { db.notes[w] = e.target.value; save(); } });
document.addEventListener('click', e => {
  let el = e.target.closest('[data-action]'); if (!el || !session) return; let [a, b] = el.dataset.action.split('-');
  if (a === 'goToday') { const sl = getSLClock(); w = sl.realW; day = sl.realD; location.hash = 'week'; render(); scrollTo(0, 0); return; }
  if (a === 'prev' || a === 'next' || a === 'week') { w = a === 'week' ? Number(b) : Math.min(30, Math.max(0, w + (a === 'next' ? 1 : -1))); day = 0; render(); scrollTo(0, 0); }
  if (a === 'choose') form('සතිය තෝරන්න', '<label class="field">සති 31<select name="week">' + chooseWeeks(w) + '</select></label>', x => { w = +x.week; day = 0; });
  if (a === 'close') dialog.close();
  if (a === 'day') { day = +b; render(); }
  if (a === 'clip') planClip(b);
  if (a === 'filter') { filter = b; render(); }
  if (a === 'watched') dialog.querySelector('[name=done]').value = dialog.querySelector('[name=total]').value;
  if (a === 'settings') setup();
  if (a === 'hours') showTime();
  if (a === 'mark') paperForm(+b);
  if (a === 'goMarks') location.hash = 'marks';
  if (a === 'backup') backup();
  if (a === 'export') exportFile();
  if (a === 'quiz') { location.hash = 'guide'; setTimeout(() => { let q = $('#quiz'); if (q) { q.open = true; q.scrollIntoView(); } }, 100); }
});
window.addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
$('#goal').innerHTML = ic('target', 27);
$('#backup').innerHTML = ic('backup') + 'Backup &amp; restore';
setInterval(tickSLClock, 1000);
tickSLClock();
