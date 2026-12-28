'use strict';
Object.assign(paths, {
  tools: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM17.5 14v7M14 17.5h7',
  moon: 'M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  print: 'M6 9V3h12v6M6 18H3V9h18v9h-3M6 14h12v7H6zM17 11h1'
});

const tabNames = {
  cards: 'Flashcards',
  revise: 'Revision',
  mistakes: 'Error log',
  topics: 'Topics (🔴/🟠/🟢)',
  sched: 'Schedule, Sleep (6h) & Gym',
  sunday: 'Weekly review',
  road: '31 weeks'
};
const mapIds = ['maths', 'physics', 'chemistry'], shortNames = ['Maths', 'Physics', 'Chemistry'], levels = ['හුරු නැහැ', 'පුහුණු වෙනවා', 'තනිව පුළුවන්'];
const subjectsPlus = [...subjects, 'Review'];
const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().replaceAll('-', '') : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const extra = (key, fallback = '') => db.extra[key] ?? fallback;
function put(key, value) { db.extra[key] = String(value); }
const dayISO = () => getSLClock().iso;
const remainingDays = () => getSLClock().daysLeft;
const mapOpts = list => list.map((s, i) => [i, s]);
const choose = (title, k, choices, v) => '<label class="field">' + title + '<select name="' + k + '">' + opts(v, choices) + '</select></label>';

function entries(type) {
  return Object.entries(db.extra).filter(([k]) => k.startsWith(type + '_')).map(([k, v]) => {
    try { const obj = JSON.parse(v); if (!obj || typeof obj !== 'object' || Object.values(obj).some(s => typeof s !== 'string')) return null; return { ...obj, key: k }; }
    catch { return null; }
  }).filter(Boolean).reverse();
}
function record(key, x) { put(key, JSON.stringify(x)); }

let activeTool = 'cards', subjectFilter = 'all', tierFilter = 'all', roadPhaseFilter = 'all', roadSearch = '';
let flipped = false, position = 0, focusClock = null;

function topicWeek(i) { let n = Number(extra('swap' + i, i)); return Number.isInteger(n) && n >= 0 && n < 31 ? n : i; }
/* ==================== 100% FIRESTORE DATABASE-DRIVEN PLAN GETTERS ==================== */
function getWeekPlan(weekIdx) {
  const i = Math.max(0, Math.min(30, Number(weekIdx) || 0));
  const base = { ...(PLAN.ourWeeks[topicWeek(i)] || PLAN.ourWeeks[0]) };
  const raw = typeof db !== 'undefined' && db?.extra ? db.extra['week_ovr_' + i] : '';
  if (!raw) return base;
  try {
    const ov = JSON.parse(raw);
    if (!ov || typeof ov !== 'object' || Array.isArray(ov)) return base;
    for (const k of ['mp', 'ma', 'p', 'c', 'sp']) {
      if (typeof ov[k] === 'string') base[k] = ov[k];
    }
    if (Number.isInteger(ov.phase) && ov.phase >= 0 && ov.phase <= 4) base.phase = ov.phase;
    if (typeof ov.cp === 'boolean') base.cp = ov.cp;
    if (typeof ov.hol === 'boolean') base.hol = ov.hol;
    base._custom = true;
    return base;
  } catch {
    return base;
  }
}
const VALID_TPL_KEYS = ['A', 'A_GYM', 'B_EARLY', 'B_AM', 'B_PM', 'C', 'D', 'SUN'];
const VALID_BLK_KINDS = ['routine', 'gym', 'class', 'maths', 'physics', 'chemistry', 'review', 'break', 'sleep'];
function getDayTemplateOverride(tplKey) {
  if (!VALID_TPL_KEYS.includes(tplKey)) return null;
  const raw = typeof db !== 'undefined' && db?.extra ? db.extra['tpl_ovr_' + tplKey] : '';
  if (!raw) return null;
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr) || !arr.length) return null;
    const valid = arr.filter(b => b && typeof b === 'object' && /^\d{2}:\d{2}$/.test(b.start || '') && typeof b.task === 'string');
    return valid.length ? valid : null;
  } catch {
    return null;
  }
}
function getHabits() {
  const raw = typeof db !== 'undefined' && db?.extra ? db.extra.custom_habits : '';
  if (!raw) return HUB.habits;
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return HUB.habits;
    const clean = arr.map(s => String(s || '').trim()).filter(Boolean).slice(0, 6);
    return clean.length ? clean : HUB.habits;
  } catch {
    return HUB.habits;
  }
}
function getTopicMatrix() {
  let list = HUB.topicMatrix.map(x => ({ ...x }));
  const raw = typeof db !== 'undefined' && db?.extra ? db.extra.custom_topics : '';
  if (!raw) return list;
  try {
    const delta = JSON.parse(raw);
    if (!delta || typeof delta !== 'object' || Array.isArray(delta)) return list;
    if (Array.isArray(delta.remove) && delta.remove.length) {
      const remSet = new Set(delta.remove.map(String));
      list = list.filter(t => !remSet.has(t.id));
    }
    if (delta.update && typeof delta.update === 'object' && !Array.isArray(delta.update)) {
      list = list.map(t => {
        const u = delta.update[t.id];
        if (!u || typeof u !== 'object') return t;
        return {
          ...t,
          tier: ['red', 'orange', 'green'].includes(u.tier) ? u.tier : t.tier,
          title: typeof u.title === 'string' && u.title.trim() ? u.title.trim() : t.title
        };
      });
    }
    if (Array.isArray(delta.add)) {
      const ids = new Set(list.map(t => t.id));
      for (const a of delta.add) {
        if (!a || typeof a !== 'object') continue;
        const id = String(a.id || '').trim().replace(/[^a-z0-9_-]/gi, '').slice(0, 40);
        const title = String(a.title || '').trim();
        const subject = ['maths', 'physics', 'chemistry'].includes(a.subject) ? a.subject : 'maths';
        const tier = ['red', 'orange', 'green'].includes(a.tier) ? a.tier : 'orange';
        if (id && title && !ids.has(id)) {
          ids.add(id);
          list.push({ id, subject, tier, title });
        }
      }
    }
    return list;
  } catch {
    return list;
  }
}
function getGoldenRules() {
  const raw = typeof db !== 'undefined' && db?.extra ? db.extra.custom_rules : '';
  if (!raw) return PLAN.goldenRules;
  try {
    const obj = JSON.parse(raw);
    if (Array.isArray(obj?.goldenRules) && obj.goldenRules.length) {
      const clean = obj.goldenRules
        .filter(r => Array.isArray(r) && r.length >= 2 && String(r[0] || '').trim())
        .map(r => [String(r[0]).trim(), String(r[1] || '').trim()]);
      if (clean.length) return clean;
    }
  } catch { }
  return PLAN.goldenRules;
}
function getStrategies() {
  const base = {
    maths: [...PLAN.strategies.maths],
    physics: [...PLAN.strategies.physics],
    chemistry: [...PLAN.strategies.chemistry]
  };
  const raw = typeof db !== 'undefined' && db?.extra ? db.extra.custom_rules : '';
  if (!raw) return base;
  try {
    const obj = JSON.parse(raw);
    if (obj?.strategies && typeof obj.strategies === 'object') {
      for (const k of ['maths', 'physics', 'chemistry']) {
        if (Array.isArray(obj.strategies[k]) && obj.strategies[k].length) {
          base[k] = obj.strategies[k].map(s => String(s || '').trim()).filter(Boolean);
        }
      }
    }
  } catch { }
  return base;
}
function resetTools() { activeTool = 'cards'; subjectFilter = 'all'; tierFilter = 'all'; roadPhaseFilter = 'all'; roadSearch = ''; flipped = false; position = 0; focusClock = null; document.documentElement.dataset.theme = 'light'; }
function paintTools() {
  document.documentElement.dataset.theme = extra('mode') === 'dark' ? 'dark' : 'light';
  $('#theme').innerHTML = ic(extra('mode') === 'dark' ? 'sun' : 'moon');
  $('#print').innerHTML = ic('print');
  if (!focusClock) resumeTimer();
  showClock();
}

/* ==================== TIME / 6H SLEEP / WAKE-UP HELPERS ==================== */
function parseMins(hhmm) {
  if (!/^\d{1,2}:\d{2}$/.test(String(hhmm || ''))) return 360;
  const [h, m] = hhmm.split(':').map(Number);
  return ((h % 24) * 60 + (m % 60));
}
function fmt24(mins) {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
}
function fmtSI(mins) {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60), mm = m % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (h === 0) return 'රෑ 12:' + pad(mm);
  if (h < 4) return 'පාන්දර ' + h + ':' + pad(mm);
  if (h < 12) return 'උදේ ' + h + ':' + pad(mm);
  if (h < 16) return 'දවල් ' + h12 + ':' + pad(mm);
  if (h < 19) return 'හවස ' + h12 + ':' + pad(mm);
  return 'රෑ ' + h12 + ':' + pad(mm);
}

// Stored under sleep_cfg_v3 so existing profiles immediately upgrade to 6-hour default sleep
function getSleepCfg() {
  const def = PLAN.defaultSleepCfg; // { classWake: "05:30", normalWake: "06:00", prepMins: 15, sleepHours: 6 }
  try {
    const raw = extra('sleep_cfg_v3', '');
    if (!raw) return { ...def };
    const x = JSON.parse(raw);
    return {
      classWake: /^\d{2}:\d{2}$/.test(x.classWake) ? x.classWake : def.classWake,
      normalWake: /^\d{2}:\d{2}$/.test(x.normalWake) ? x.normalWake : def.normalWake,
      prepMins: Math.max(5, Math.min(60, Number(x.prepMins) || def.prepMins)),
      sleepHours: Math.max(4, Math.min(10, Number(x.sleepHours) || def.sleepHours))
    };
  } catch {
    return { ...def };
  }
}

function isGymEnabledProfile() {
  return Boolean(typeof session !== 'undefined' && session && (session.id === 'theekshana' || session.id === 'ashinsha'));
}
function getGymCfg() {
  const def = (typeof session !== 'undefined' && session && session.id === 'ashinsha') ? PLAN.defaultGymCfgAshinsha : PLAN.defaultGymCfg;
  try {
    const raw = extra('gym_cfg_v2', '');
    if (!raw) return { ...def, days: [...def.days] };
    const x = JSON.parse(raw);
    return {
      enabled: typeof x.enabled === 'boolean' ? x.enabled : def.enabled,
      days: Array.isArray(x.days) ? x.days.filter(n => Number.isInteger(n) && n >= 0 && n <= 6) : [...def.days],
      start: /^\d{2}:\d{2}$/.test(x.start) ? x.start : def.start,
      duration: Math.max(30, Math.min(240, Number(x.duration) || def.duration))
    };
  } catch {
    return { ...def, days: [...def.days] };
  }
}
/* ==================== DATE OVERRIDES & CUSTOM ALARMS ==================== */
function dateISOFor(weekIdx = w, dIdx = day) {
  return dt(weekIdx, dIdx).toISOString().slice(0, 10);
}
function getDayOverride(iso) {
  if (!iso || typeof db === 'undefined' || !db?.extra) return null;
  try {
    const raw = db.extra['day_ovr_' + iso];
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? obj : null;
  } catch {
    return null;
  }
}
function getAllCustomAlarms() {
  if (typeof db === 'undefined' || !db?.extra) return [];
  return Object.entries(db.extra)
    .filter(([k]) => k.startsWith('calarm_'))
    .map(([key, v]) => {
      try {
        const o = JSON.parse(v);
        if (!o || typeof o !== 'object') return null;
        return { ...o, key };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.time || '').localeCompare(String(b.time || '')));
}
function getCustomAlarmsForDate(iso) {
  return getAllCustomAlarms()
    .filter(a => a.enabled !== false && (a.repeat === 'daily' || a.date === iso))
    .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
}

function isGymDay(dIdx, weekIdx = w) {
  if (!isGymEnabledProfile()) return false;
  const ovr = getDayOverride(dateISOFor(weekIdx, dIdx));
  if (ovr && ovr.gymOff === true) return false;
  if (ovr && ovr.gymOn === true) return true;
  const g = getGymCfg();
  return g.enabled && g.days.includes(dIdx);
}
function getEffectiveGymCfg(dIdx, weekIdx = w) {
  const g = getGymCfg();
  const ovr = getDayOverride(dateISOFor(weekIdx, dIdx));
  if (!ovr) return g;
  return {
    ...g,
    start: /^\d{2}:\d{2}$/.test(ovr.gymStart || '') ? ovr.gymStart : g.start,
    duration: Number.isFinite(+ovr.gymDuration) && +ovr.gymDuration >= 30 && +ovr.gymDuration <= 240 ? +ovr.gymDuration : g.duration
  };
}

function getWeekSched() {
  const def = PLAN.defaultWeekSchedule;
  try {
    const x = JSON.parse(extra('week_sched', ''));
    const out = {};
    for (let i = 0; i < 7; i++) {
      const k = String(i);
      const item = x[k] || def[k];
      out[k] = {
        type: Object.hasOwn(PLAN.dayTypeMeta, item.type) ? item.type : def[k].type,
        earlyClass: typeof item.earlyClass === 'boolean' ? item.earlyClass : def[k].earlyClass,
        label: String(item.label ?? def[k].label)
      };
    }
    return out;
  } catch {
    return JSON.parse(JSON.stringify(def));
  }
}

function getEffectiveDayType(dIdx, weekIdx = w) {
  const ovr = getDayOverride(dateISOFor(weekIdx, dIdx));
  if (ovr && ovr.dayType && Object.hasOwn(PLAN.dayTypeMeta, ovr.dayType)) return ovr.dayType;
  const s = getWeekSched()[String(dIdx)];
  return s ? s.type : 'A';
}
function isEarlyClassDay(dIdx, weekIdx = w) {
  const ovr = getDayOverride(dateISOFor(weekIdx, dIdx));
  if (ovr && ovr.dayType && Object.hasOwn(PLAN.dayTypeMeta, ovr.dayType)) {
    return ['C', 'D', 'B_EARLY'].includes(ovr.dayType);
  }
  const s = getWeekSched()[String(dIdx)];
  if (!s) return false;
  return Boolean(s.earlyClass || s.type === 'C' || s.type === 'D' || s.type === 'B_EARLY');
}

function dayNeedsEarlyWake(idx, weekIdx = w) {
  const earlyClass = isEarlyClassDay(idx, weekIdx);
  const g = getEffectiveGymCfg(idx, weekIdx);
  const earlyGym = isGymDay(idx, weekIdx) && parseMins(g.start) <= 390;
  return { earlyClass, earlyGym, early: earlyClass || earlyGym };
}

function getWakeBedInfo(dIdx, weekIdx = w) {
  const cfg = getSleepCfg();
  const todayIso = dateISOFor(weekIdx, dIdx);
  const nextIso = plusDays(todayIso, 1);
  const ovrToday = getDayOverride(todayIso);
  const ovrTomorrow = getDayOverride(nextIso);
  const g = getEffectiveGymCfg(dIdx, weekIdx);
  const nextIdx = (dIdx + 1) % 7;
  const nextWeekIdx = dIdx === 6 ? Math.min(30, weekIdx + 1) : weekIdx;
  const todayFlags = dayNeedsEarlyWake(dIdx, weekIdx);
  const tomorrowFlags = dayNeedsEarlyWake(nextIdx, nextWeekIdx);
  const calcWake = (flags, gymCfg, ovr) => {
    if (ovr && /^\d{2}:\d{2}$/.test(ovr.wake || '')) return parseMins(ovr.wake);
    if (flags.earlyGym) return Math.min(parseMins(cfg.classWake), parseMins(gymCfg.start) - cfg.prepMins);
    if (flags.earlyClass) return parseMins(cfg.classWake);
    return parseMins(cfg.normalWake);
  };
  const gNext = getEffectiveGymCfg(nextIdx, nextWeekIdx);
  const todayWakeMins = calcWake(todayFlags, g, ovrToday);
  const tomorrowWakeMins = calcWake(tomorrowFlags, gNext, ovrTomorrow);
  const tonightBedMins = (ovrToday && /^\d{2}:\d{2}$/.test(ovrToday.bed || ''))
    ? parseMins(ovrToday.bed)
    : (tomorrowWakeMins - cfg.sleepHours * 60 + 1440) % 1440;
  // For night timeline math relative to today's day (midnight = 1440)
  const tonightBedRel = tonightBedMins < 360 ? tonightBedMins + 1440 : tonightBedMins;
  return {
    cfg,
    todayIso,
    nextIso,
    ovrToday,
    ovrTomorrow,
    todayEarly: todayFlags.early || Boolean(ovrToday?.wake && parseMins(ovrToday.wake) <= 345),
    todayEarlyClass: todayFlags.earlyClass,
    todayEarlyGym: todayFlags.earlyGym,
    tomorrowEarly: tomorrowFlags.early || Boolean(ovrTomorrow?.wake && parseMins(ovrTomorrow.wake) <= 345),
    tomorrowEarlyClass: tomorrowFlags.earlyClass,
    tomorrowEarlyGym: tomorrowFlags.earlyGym,
    nextIdx,
    todayWakeMins,
    tomorrowWakeMins,
    tonightBedMins,
    tonightBedRel,
    todayWake24: fmt24(todayWakeMins),
    tomorrowWake24: fmt24(tomorrowWakeMins),
    tonightBed24: fmt24(tonightBedMins),
    todayWakeSI: fmtSI(todayWakeMins),
    tomorrowWakeSI: fmtSI(tomorrowWakeMins),
    tonightBedSI: fmtSI(tonightBedMins)
  };
}

function renderSleepStrip(dIdx) {
  const info = getWakeBedInfo(dIdx, w);
  const g = getEffectiveGymCfg(dIdx, w);
  const leaveMins = info.todayWakeMins + info.cfg.prepMins;
  const todaySub = info.todayEarlyGym
    ? 'වි. ' + info.cfg.prepMins + 'න් ලෑස්ති වී ' + fmtSI(parseMins(g.start)) + ' 🏋️ Gym පිටත්වීම'
    : info.todayEarlyClass
      ? 'වි. ' + info.cfg.prepMins + 'න් ලෑස්ති වී 6:00 පන්ති පිටත්වීම'
      : 'වි. ' + info.cfg.prepMins + 'න් ලෑස්ති වී ' + fmtSI(leaveMins) + ' උදේ පාඩම';
  const tomorrowSub = info.tomorrowEarlyClass
    ? '🏫 හෙට උදේ 6:00 පන්ති! · අද රෑම alarm දාන්න'
    : info.tomorrowEarlyGym
      ? '🏋️ හෙට උදේ ' + fmtSI(parseMins(getEffectiveGymCfg(info.nextIdx, dIdx === 6 ? Math.min(30, w + 1) : w).start)) + ' Gym! · අද රෑම alarm දාන්න'
      : 'සාමාන්‍ය දවසක් · අද රෑම alarm දාන්න';
  const ovrHtml = info.ovrToday
    ? '<div class="ai-ovr-banner"><div><strong>🤖 AI විශේෂ සැලැස්ම (' + esc(info.todayIso) + '):</strong> ' + esc(info.ovrToday.reason || 'වෙනස් කළ කාලසටහන') + '</div>' + btn('clearOvr-' + info.todayIso, '↺ සාමාන්‍ය පරිදි', 'border') + '</div>'
    : '';
  const customAlarms = getCustomAlarmsForDate(info.todayIso);
  const calarmHtml = customAlarms.length
    ? '<div class="calarm-chips">' + customAlarms.map(a =>
        '<span class="calarm-chip' + (a.isAlarm ? ' ring' : '') + '">' +
          (a.isAlarm ? '⏰' : '🔔') + ' <b>' + esc(fmtSI(parseMins(a.time))) + '</b> ' + esc(a.title || '') +
          (a.repeat === 'daily' ? ' <small>(දිනපතා)</small>' : '') +
          ' <button type="button" class="calarm-del" data-action="delCalarm-' + esc(a.key) + '" aria-label="Delete alarm">✕</button>' +
        '</span>'
      ).join('') + '</div>'
    : '';
  return '<div class="sleep-strip">' +
    '<div class="sleep-tile">' +
      '<span class="st-label">☀️ අද උදේ (' + days[dIdx] + ') නැගිටීම</span>' +
      '<span class="st-time">' + esc(info.todayWakeSI) + '</span>' +
      '<span class="st-sub">' + todaySub + (info.ovrToday?.wake ? ' · 🤖 AI' : '') + '</span>' +
    '</div>' +
    '<div class="sleep-tile bed">' +
      '<span class="st-label">🌙 අද රෑ නිදාගන්න ඕනෙ වෙලාව</span>' +
      '<span class="st-time">' + esc(info.tonightBedSI) + '</span>' +
      '<span class="st-sub">පැය ' + info.cfg.sleepHours + 'ක නින්දක් (හෙට වෙලාව අනුව)' + (info.ovrToday?.bed ? ' · 🤖 AI' : '') + '</span>' +
    '</div>' +
    '<div class="sleep-tile alarm">' +
      '<span class="st-label">⏰ හෙට උදේ (' + days[info.nextIdx] + ') Alarm</span>' +
      '<span class="st-time">' + esc(info.tomorrowWakeSI) + '</span>' +
      '<span class="st-sub">' + tomorrowSub + (info.ovrTomorrow?.wake ? ' · 🤖 AI' : '') + '</span>' +
    '</div>' +
  '</div>' + ovrHtml + calarmHtml;
}

function renderGymBanner(dIdx) {
  if (!isGymEnabledProfile()) return '';
  const g = getEffectiveGymCfg(dIdx, w);
  const ovr = getDayOverride(dateISOFor(w, dIdx));
  if (!g.enabled && !ovr?.gymOn) {
    return '<div class="gym-banner rest"><span>🏋️ Gym schedule දැනට off කරලා තියෙනවා.</span>' + btn('sleepGym', 'සක්‍රිය කරන්න', 'border') + '</div>';
  }
  if (ovr?.gymOff) {
    return '<div class="gym-banner rest"><span>🤖 අද (' + esc(dateISOFor(w, dIdx)) + ') Gym නිවාඩු කරලා තියෙනවා (AI Override).</span>' + btn('clearOvr-' + dateISOFor(w, dIdx), '↺ සාමාන්‍ය පරිදි', 'border') + '</div>';
  }
  const startM = parseMins(g.start);
  const endM = startM + g.duration;
  const dayList = g.days.slice().sort().map(i => daysShort[i]).join(', ') || 'තෝරලා නෑ';
  const isTheek = session && session.id === 'theekshana';
  const detailTxt = isTheek
    ? 'එක්කන් යාම + Workout + ගිහින් දැමීම: ' + hrs(g.duration)
    : 'ගමන + Workout: ' + hrs(g.duration);
  if (isGymDay(dIdx, w)) {
    return '<div class="gym-banner"><div><strong>🏋️ අද Gym දවසක්! ' + fmtSI(startM) + ' – ' + fmtSI(endM) + '</strong> <span class="sm" style="color:inherit">(' + detailTxt + ')</span><div class="sm" style="color:inherit">දවසම Fresh පිට පාඩම් පටන් ගමු!</div></div>' + btn('sleepGym', 'වෙනස් කරන්න', 'border') + '</div>';
  }
  return '<div class="gym-banner rest"><span>🏋️ අද Gym Rest දවසක් (Gym දවස්: ' + esc(dayList) + ' · ' + fmtSI(startM) + ')</span>' + btn('sleepGym', 'වෙනස් කරන්න', 'border') + '</div>';
}

function getRampStage(weekIdx) {
  const s = Number(extra('ramp_stage', '0'));
  if (s === 1 || s === 2 || s === 3) return s;
  return weekIdx === 0 ? 1 : weekIdx < 4 ? 2 : 3;
}

/* ==================== 3-PERIOD 6H-SLEEP DAILY BLOCKS ==================== */
function mkBlk(id, period, startM, endM, task, kind, ramp) {
  const timeTxt = endM != null ? fmt24(startM) + ' – ' + fmt24(endM) : fmt24(startM);
  return { id, period, startM, endM: endM != null ? endM : startM + 30, time: timeTxt, task, kind, ramp };
}

function applyDayOverrideBlocks(baseBlocks, weekIdx, dIdx, info, gymOn, g) {
  const ovr = getDayOverride(dateISOFor(weekIdx, dIdx));
  if (!ovr || !Array.isArray(ovr.extraTasks) || !ovr.extraTasks.length) return baseBlocks;
  const aiBlks = ovr.extraTasks.map((t, i) => {
    const sM = /^\d{2}:\d{2}$/.test(t.start || '') ? parseMins(t.start) : 840 + i * 75;
    const eM = /^\d{2}:\d{2}$/.test(t.end || '') ? parseMins(t.end) : sM + 60;
    const per = ['morning', 'afternoon', 'night'].includes(t.period)
      ? t.period
      : (sM < 720 ? 'morning' : sM < 1140 ? 'afternoon' : 'night');
    return mkBlk('ai_' + (i + 1), per, sM, eM > sM ? eM : eM + 1440, '🤖 ' + String(t.task || 'Catch-up'), t.kind || 'review');
  });
  let merged;
  if (ovr.replaceBlocks) {
    const keepRoutine = baseBlocks.filter(b => b.kind === 'routine' || b.kind === 'sleep' || (gymOn && b.kind === 'gym'));
    merged = [...keepRoutine, ...aiBlks];
  } else {
    merged = [...baseBlocks, ...aiBlks];
  }
  return merged.sort((a, b) => a.startM - b.startM);
}

function buildDayBlocks(weekIdx, dIdx) {
  const info = getWakeBedInfo(dIdx, weekIdx);
  const tType = getEffectiveDayType(dIdx, weekIdx);
  const gymOn = isGymDay(dIdx, weekIdx);
  const g = getEffectiveGymCfg(dIdx, weekIdx);
  const studyStart = info.todayWakeMins + info.cfg.prepMins; // e.g., 06:15 on normal days
  const bedRel = info.tonightBedRel; // 1410 (23:30) or 1440 (00:00) for 6h sleep
  const nightEnd = Math.max(1320, bedRel - 15); // 23:15 (Mon/Thu) or 23:45 (others)
  let baseBlocks;

  const tplKey = (tType === 'A' && gymOn) ? 'A_GYM' : tType;
  const customTpl = getDayTemplateOverride(tplKey);
  if (customTpl) {
    baseBlocks = customTpl.map((tb, idx) => {
      const sM = parseMins(tb.start);
      const eRaw = /^\d{2}:\d{2}$/.test(tb.end || '') ? parseMins(tb.end) : null;
      const eM = eRaw !== null ? (eRaw <= sM ? eRaw + 1440 : eRaw) : null;
      const per = ['morning', 'afternoon', 'night'].includes(tb.period)
        ? tb.period
        : (sM < 720 ? 'morning' : sM < 1140 ? 'afternoon' : 'night');
      const kind = VALID_BLK_KINDS.includes(tb.kind) ? tb.kind : 'review';
      return mkBlk(String(tb.id || ('tpl_' + (idx + 1))), per, sM, eM, String(tb.task || 'Study block'), kind);
    });
    if (!baseBlocks.some(b => b.kind === 'sleep')) {
      baseBlocks.push(mkBlk('tpl_sleep', 'night', bedRel, null, '🌙 නිදාගන්න! (' + info.tonightBedSI + ' · හෙට උදේ ' + info.tomorrowWakeSI + ' alarm)', 'sleep'));
    }
    baseBlocks.sort((a, b) => a.startM - b.startM);
  } else if (tType === 'C') {
    // Tuesday: 06:00-20:00 classes + post-class review until 23:45 -> 00:00 sleep
    baseBlocks = [
      mkBlk('c1', 'morning', info.todayWakeMins, 360, 'නැගිටීම, මුහුණ සෝදා ඇඳගැනීම (වි. ' + info.cfg.prepMins + ') – 6:00 පිටත්වීම', 'routine'),
      mkBlk('c2', 'morning', 360, 720, '🧪 Chemistry Class (උදේ වාරය)', 'class'),
      mkBlk('c3', 'afternoon', 720, 1200, '📐 Combined Maths Class (හවස/රෑ වාරය – 8:00 PM දක්වා)', 'class'),
      mkBlk('c4', 'night', 1200, 1260, 'ගෙදර ඇවිත් නාන්න + රෑ කෑම + විවේකය', 'break'),
      mkBlk('c5', 'night', 1260, 1335, '🧪 Chemistry අද class notes review + වැදගත් කරුණු', 'chemistry'),
      mkBlk('c6', 'night', 1340, nightEnd, '📐 Combined Maths අද class ගණන් 2–3ක් තනියම නැවත හදන්න', 'maths'),
      mkBlk('c7', 'night', bedRel, null, '🌙 නිදාගන්න! (' + info.tonightBedSI + ' · හෙට උදේ ' + info.tomorrowWakeSI + ' alarm)', 'sleep')
    ];
  } else if (tType === 'D') {
    // Friday: 06:00-14:00 Physics class, home ~17:00, review + Combined recording Part 1 -> 00:00 sleep
    baseBlocks = [
      mkBlk('d1', 'morning', info.todayWakeMins, 360, 'නැගිටීම, ලෑස්ති වීම (වි. ' + info.cfg.prepMins + ') – 6:00 පිටත්වීම', 'routine'),
      mkBlk('d2', 'morning', 360, 720, '⚛️ Physics Class (උදේ වාරය)', 'class'),
      mkBlk('d3', 'afternoon', 720, 840, '⚛️ Physics Class (2:00 PM දක්වා – Combined class recording සෙනසුරාදා)', 'class'),
      mkBlk('d4', 'afternoon', 840, 1020, 'ගෙදර යාම (~5:00 PM) + නාන්න + විවේකය', 'break'),
      mkBlk('d5', 'afternoon', 1020, 1065, 'කෑම / තේ + විවේකය', 'break'),
      mkBlk('d6', 'afternoon', 1065, 1155, '⚛️ Physics class review + homework', 'physics'),
      mkBlk('d7', 'night', 1155, 1200, 'රෑ කෑම + පවුලේ අය එක්ක', 'break'),
      mkBlk('d8', 'night', 1200, 1320, '🎥 සිකුරාදා Combined Maths Recording – කොටස 1 (pause කරලා හදන්න)', 'maths'),
      mkBlk('d9', 'night', 1330, nightEnd, '📐 Maths Part A + 🧪 Chem calc drill 3 + Error log', 'review'),
      mkBlk('d10', 'night', bedRel, null, '🌙 නිදාගන්න! (' + info.tonightBedSI + ' · හෙට උදේ ' + info.tomorrowWakeSI + ' alarm)', 'sleep')
    ];
  } else if (tType === 'B_EARLY' || tType === 'B_AM') {
    baseBlocks = [
      mkBlk('ba1', 'morning', info.todayWakeMins, studyStart, 'නැගිටීම, මුහුණ සෝදා ඇඳගැනීම (වි. ' + info.cfg.prepMins + ')', 'routine'),
      mkBlk('ba2', 'morning', studyStart, 720, '🏫 Class / Paper Class (උදේ පැය 3–5)', 'class'),
      mkBlk('ba3', 'afternoon', 720, 810, 'කෑම + විවේකය', 'break'),
      mkBlk('ba4', 'afternoon', 810, 960, '📐 Combined Maths (එදා Maths class නම් → Physics / Chem)', 'maths'),
      mkBlk('ba5', 'afternoon', 975, 1080, '📝 Class review / paper marking (පැය 24–48 නීතිය)', 'review'),
      mkBlk('ba6', 'night', 1080, 1140, 'රෑ කෑම + විවේකය', 'break'),
      mkBlk('ba7', 'night', 1140, 1260, '🧪 Chemistry / Physics (අද අඩු වුණු විෂය)', 'chemistry'),
      mkBlk('ba8', 'night', 1275, nightEnd, '🌙 Night Deep Focus: Maths Part A + MCQ + Error log', 'maths'),
      mkBlk('ba9', 'night', bedRel, null, '🌙 නිදාගන්න! (' + info.tonightBedSI + ' · හෙට උදේ ' + info.tomorrowWakeSI + ' alarm)', 'sleep')
    ];
  } else if (tType === 'B_PM') {
    const gStart = parseMins(g.start), gEnd = gStart + g.duration;
    baseBlocks = [
      mkBlk('bp1', 'morning', info.todayWakeMins, studyStart, 'නැගිටීම, ලෑස්ති වීම', 'routine'),
      mkBlk('bp2', 'morning', studyStart, gymOn ? gStart : 540, '📐 Combined Maths (උදේ පාඩම)', 'maths'),
      ...(gymOn ? [mkBlk('gym', 'morning', gStart, gEnd, '🏋️ Gym (යන්න එන්න + Workout ' + hrs(g.duration) + ')', 'gym')] : []),
      mkBlk('bp3', 'morning', gymOn ? gEnd + 15 : 555, 720, '⚛️ Physics හෝ 🧪 Chemistry (class නැති විෂය)', 'physics'),
      mkBlk('bp4', 'afternoon', 720, 810, 'දවල් කෑම + විවේකය', 'break'),
      mkBlk('bp5', 'afternoon', 840, 1140, '🏫 Class / Paper Class (හවස)', 'class'),
      mkBlk('bp6', 'night', 1140, 1200, 'රෑ කෑම + නාන්න', 'break'),
      mkBlk('bp7', 'night', 1200, 1290, '📝 අද class note review + MCQ 15', 'review'),
      mkBlk('bp8', 'night', 1300, nightEnd, '🌙 Night Revision: Maths / Error log / Flashcards', 'maths'),
      mkBlk('bp9', 'night', bedRel, null, '🌙 නිදාගන්න! (' + info.tonightBedSI + ' · හෙට උදේ ' + info.tomorrowWakeSI + ' alarm)', 'sleep')
    ];
  } else if (tType === 'SUN') {
    baseBlocks = [
      mkBlk('s1', 'morning', info.todayWakeMins, studyStart, 'නැගිටීම, ලෑස්ති වීම + උදේ කෑම', 'routine'),
      mkBlk('s2', 'morning', studyStart, 510, '📐 සැහැල්ලු Warm-up: Formula පොත + Error log', 'review'),
      mkBlk('s3', 'morning', 510, 690, '📝 Weekly Test (Phase 3+: class එකේ නොලියන Combined කොටස – Pure/Applied)', 'maths'),
      mkBlk('s4', 'afternoon', 690, 780, 'දවල් කෑම + විවේකය', 'break'),
      mkBlk('s5', 'afternoon', 780, 900, '📋 සතියේ Review (Checklist, පැය, ලකුණු, ලබන සතියේ plan)', 'review'),
      mkBlk('s6', 'afternoon', 900, 1140, '🌿 නිදහස් හවස – විවේකය / Treat!', 'break'),
      mkBlk('s7', 'night', 1140, 1275, '📐 සතියේ දුර්වල topic එකෙන් past paper ප්‍රශ්න 3–4ක්', 'maths'),
      mkBlk('s8', 'night', 1285, nightEnd, '🌙 Spaced Repetition (1-3-7-21) + හෙට උදේ පොත් ලෑස්ති', 'review'),
      mkBlk('s9', 'night', bedRel, null, '🌙 නිදාගන්න! (' + info.tonightBedSI + ' · හෙට උදේ ' + info.tomorrowWakeSI + ' alarm)', 'sleep')
    ];
  } else if (gymOn) {
    const gStart = parseMins(g.start);
    const gEnd = gStart + g.duration;
    const isTheek = session && session.id === 'theekshana';
    const gymDesc = isTheek
      ? '🏋️ Gym (එක්කන් යාම + Workout + ගිහින් දැමීම – ' + hrs(g.duration) + ')'
      : '🏋️ Gym (ගමන + Workout – ' + hrs(g.duration) + ')';

    if (gStart <= 420) {
      // Early Morning Fresh Gym (default 06:00 AM -> Gym FIRST, then Fresh Study!)
      const afterGym = gEnd + 30; // 09:30 (Theekshana) / 09:00 (Ashinsha)
      const b1End = Math.max(afterGym + 120, 705); // 11:45 (Theekshana & Ashinsha)
      const b2Start = b1End + 10; // 11:55
      const b2End = b2Start + 110; // 13:45
      baseBlocks = [
        mkBlk('ga0', 'morning', info.todayWakeMins, gStart, 'නැගිටීම, මුහුණ සෝදා Gym ඇඳගැනීම (වි. ' + info.cfg.prepMins + ')', 'routine', [1, 2, 3]),
        mkBlk('gym', 'morning', gStart, gEnd, gymDesc, 'gym', [1, 2, 3]),
        mkBlk('ga2', 'morning', gEnd, afterGym, 'නාන්න + Post-workout / උදේ කෑම (දවසම Fresh!)', 'break', [1, 2, 3]),
        mkBlk('ga1', 'morning', afterGym, b1End, '📐 Block 1: Combined Maths (Fresh පිට අමාරු පාඩම!)', 'maths', [1, 2, 3]),
        mkBlk('ga3', 'afternoon', b2Start, b2End, '⚛️ Block 2: Physics (theory + ගණන්)', 'physics', [1, 2, 3]),
        mkBlk('ga4', 'afternoon', b2End, b2End + 45, 'දවල් කෑම + විවේකය', 'break', [1, 2, 3]),
        mkBlk('ga5', 'afternoon', b2End + 45, b2End + 150, '📐 Block 3: Combined Maths (past paper ප්‍රශ්න)', 'maths', [2, 3]),
        mkBlk('ga6', 'afternoon', b2End + 160, b2End + 280, '🧪 Block 4: Chemistry', 'chemistry', [1, 2, 3]),
        mkBlk('ga7', 'afternoon', b2End + 290, 1175, '📝 Block 5: Class homework / tutes / recording', 'review', [3]),
        mkBlk('ga8', 'night', 1175, 1215, 'රෑ කෑම + පවුලේ අය එක්ක / විවේකය', 'break', [1, 2, 3]),
        mkBlk('ga9', 'night', 1215, 1300, '🧪 Block 6: MCQ (Phy 15 + Chem 15) + Chem calc drill 3', 'chemistry', [2, 3]),
        mkBlk('ga10', 'night', 1310, nightEnd, '🌙 Night Deep Focus: Combined Maths Part A + Error log', 'maths', [2, 3]),
        mkBlk('ga11', 'night', bedRel, null, '🌙 නිදාගන්න! (' + info.tonightBedSI + ' · හෙට උදේ ' + info.tomorrowWakeSI + ' alarm)', 'sleep', [1, 2, 3])
      ];
    } else {
      // Later morning Gym fallback (if user customizes start > 07:00)
      const afterGym = gEnd + 20;
      baseBlocks = [
        mkBlk('ga0', 'morning', info.todayWakeMins, studyStart, 'නැගිටීම, මුහුණ සෝදා වතුර වීදුරුවක් (වි. ' + info.cfg.prepMins + ')', 'routine', [1, 2, 3]),
        mkBlk('ga1', 'morning', studyStart, gStart, '📐 Block 1: Combined Maths (උදේ පාඩම – Gym යන්න කලින්!)', 'maths', [1, 2, 3]),
        mkBlk('gym', 'morning', gStart, gEnd, gymDesc, 'gym', [1, 2, 3]),
        mkBlk('ga2', 'morning', gEnd, afterGym, 'නාන්න + Post-workout / උදේ කෑම', 'break', [1, 2, 3]),
        mkBlk('ga3', 'morning', afterGym, afterGym + 120, '⚛️ Block 2: Physics (theory + ගණන්)', 'physics', [1, 2, 3]),
        mkBlk('ga4', 'afternoon', 740, 795, 'දවල් කෑම + විවේකය', 'break', [1, 2, 3]),
        mkBlk('ga5', 'afternoon', 795, 900, '📐 Block 3: Combined Maths (past paper ප්‍රශ්න)', 'maths', [2, 3]),
        mkBlk('ga6', 'afternoon', 915, 1035, '🧪 Block 4: Chemistry', 'chemistry', [1, 2, 3]),
        mkBlk('ga7', 'afternoon', 1050, 1140, '📝 Block 5: Class homework / tutes / recording', 'review', [3]),
        mkBlk('ga8', 'night', 1140, 1185, 'රෑ කෑම + පවුලේ අය එක්ක / විවේකය', 'break', [1, 2, 3]),
        mkBlk('ga9', 'night', 1185, 1275, '🧪 Block 6: MCQ (Phy 15 + Chem 15) + Chem calc drill 3', 'chemistry', [2, 3]),
        mkBlk('ga10', 'night', 1285, nightEnd, '🌙 Night Deep Focus: Combined Maths Part A + Error log', 'maths', [2, 3]),
        mkBlk('ga11', 'night', bedRel, null, '🌙 නිදාගන්න! (' + info.tonightBedSI + ' · හෙට උදේ ' + info.tomorrowWakeSI + ' alarm)', 'sleep', [1, 2, 3])
      ];
    }
  } else {
    // Standard Type A (6h sleep -> rich Night Focus block!)
    const wedNote = dIdx === 2 ? ' (බදාදා: අඟහරුවාදා notes review 6:15–7:45)' : '';
    baseBlocks = [
      mkBlk('a0', 'morning', info.todayWakeMins, studyStart, 'නැගිටීම, මුහුණ සෝදා වතුර වීදුරුවක් (වි. ' + info.cfg.prepMins + ')', 'routine', [1, 2, 3]),
      mkBlk('a1', 'morning', studyStart, 510, '📐 Block 1: Combined Maths (අලුත් / අමාරු පාඩම)' + wedNote, 'maths', [1, 2, 3]),
      mkBlk('a2', 'morning', 510, 545, 'උදේ කෑම + විවේකය', 'break', [1, 2, 3]),
      mkBlk('a3', 'morning', 545, 675, '⚛️ Block 2: Physics (theory + ගණන්)', 'physics', [1, 2, 3]),
      mkBlk('a4', 'afternoon', 690, 795, '📐 Block 3: Combined Maths (past paper ප්‍රශ්න)', 'maths', [2, 3]),
      mkBlk('a5', 'afternoon', 795, 855, 'දවල් කෑම + මිනිත්තු 20ක විවේකය', 'break', [1, 2, 3]),
      mkBlk('a6', 'afternoon', 855, 990, '🧪 Block 4: Chemistry', 'chemistry', [1, 2, 3]),
      mkBlk('a7', 'afternoon', 990, 1035, 'ව්‍යායාම / ඇවිදීම / විවේකය (phone ok)', 'break', [1, 2, 3]),
      mkBlk('a8', 'afternoon', 1035, 1140, '📝 Block 5: Class homework / tutes / recording', 'review', [3]),
      mkBlk('a9', 'night', 1140, 1185, 'රෑ කෑම + පවුලේ අය එක්ක', 'break', [1, 2, 3]),
      mkBlk('a10', 'night', 1185, 1275, '🧪 Block 6: MCQ (Phy 15 + Chem 15) + Chem calc drill 3', 'chemistry', [2, 3]),
      mkBlk('a11', 'night', 1285, nightEnd, '🌙 Night Deep Focus: Combined Maths Part A + Error log', 'maths', [2, 3]),
      mkBlk('a12', 'night', bedRel, null, '🌙 නිදාගන්න! (' + info.tonightBedSI + ' · හෙට උදේ ' + info.tomorrowWakeSI + ' alarm)', 'sleep', [1, 2, 3])
    ];
  }

  return applyDayOverrideBlocks(baseBlocks, weekIdx, dIdx, info, gymOn, g);
}

function findActiveBlock(weekIdx, dIdx, nowMins) {
  const blocks = buildDayBlocks(weekIdx, dIdx);
  // Check normal daytime/evening match first
  let match = blocks.find(b => b.endM > b.startM && nowMins >= b.startM && nowMins < b.endM);
  if (match) return match;
  // Also match post-midnight blocks (e.g., 00:05 when block is 23:00–00:30 => 1380–1470)
  const postM = nowMins + 1440;
  match = blocks.find(b => b.endM > 1440 && postM >= b.startM && postM < b.endM);
  return match || null;
}

function renderDayTimeline(weekIdx, dIdx) {
  const blocks = buildDayBlocks(weekIdx, dIdx);
  const stage = getRampStage(weekIdx);
  const sl = getSLClock();
  const isRealToday = !sl.preStart && weekIdx === sl.realW && dIdx === sl.realD;
  const activeBlk = isRealToday ? findActiveBlock(weekIdx, dIdx, sl.nowMins) : null;
  const sleepCfg = getSleepCfg();

  const periods = [
    { key: 'morning', cls: 'p-morning', title: '🌅 1. උදේ වාරය (Morning)' },
    { key: 'afternoon', cls: 'p-afternoon', title: '☀️ 2. දවල් සහ හවස වාරය (Afternoon)' },
    { key: 'night', cls: 'p-night', title: '🌙 3. රෑ වාරය සහ නින්ද (' + sleepCfg.sleepHours + 'h Sleep)' }
  ];

  return '<div class="period-groups">' + periods.map(p => {
    const items = blocks.filter(b => b.period === p.key);
    if (!items.length) return '';
    const doneCnt = items.filter(b => !!db.ticks['blk-' + weekIdx + '-' + dIdx + '-' + b.id]).length;
    const rowsHtml = items.map(b => {
      const tk = 'blk-' + weekIdx + '-' + dIdx + '-' + b.id;
      const done = !!db.ticks[tk];
      const dimmed = b.ramp && !b.ramp.includes(stage);
      const isNow = activeBlk && activeBlk.id === b.id;
      return '<label class="timeline-row kind-' + b.kind + (done ? ' checked' : '') + (dimmed ? ' dimmed' : '') + (isNow ? ' is-now' : '') + '">' +
        check(tk, b.time + ' ' + b.task) +
        '<span class="t-time">' + esc(b.time) + '</span>' +
        '<span class="t-task">' + esc(b.task) +
          (isNow ? '<span class="now-badge">🟢 දැන්</span>' : '') +
          (dimmed ? ' <small>(W5+)</small>' : '') +
        '</span>' +
      '</label>';
    }).join('');
    return '<div class="period-group ' + p.cls + '">' +
      '<div class="period-head"><span>' + p.title + '</span><small>' + doneCnt + ' / ' + items.length + '</small></div>' +
      '<div class="period-body">' + rowsHtml + '</div>' +
    '</div>';
  }).join('') + '</div>';
}

function sleepGymModal() {
  const cfg = getSleepCfg();
  const gymOn = isGymEnabledProfile();
  const g = getGymCfg();
  const profileLabel = session && people[session.id] ? people[session.id] : '';
  const gymHtml = gymOn ? '<div class="subline"><h3>🏋️ ' + esc(profileLabel) + ' – උදේ Gym කාලසටහන</h3>' +
    tick('gym_enabled', 'Gym Schedule සක්‍රියයි', g.enabled) +
    '<div class="pair topgap">' +
      input('gymStart', 'Gym පටන් ගන්නා වෙලාව', g.start, 'time', 'required') +
      input('gymDuration', 'මුළු කාලය (ගමන + Workout, විනාඩි)', g.duration, 'number', 'min="30" max="240" required') +
    '</div>' +
    '<div class="topgap"><small>Gym දවස් තෝරන්න (සතියට 3ක් හොඳයි):</small><div class="day-checks topgap">' +
      daysShort.map((ds, i) => '<label><input type="checkbox" name="gymday_' + i + '" ' + (g.days.includes(i) ? 'checked' : '') + '>' + ds + '</label>').join('') +
    '</div></div></div>' : '';

  form('නින්ද' + (gymOn ? ' &amp; Gym' : '') + ' වෙලාවල්',
    '<p class="sub">හෙට උදේ නැගිටින්න ඕනෙ වෙලාව කලින් දවසෙම, අද රෑ නිදාගන්න වෙලාවත් එක්ක ඉබේම ගණනය වෙනවා. Default නින්ද පැය 6යි.</p>' +
    '<div class="pair">' +
      input('classWake', 'උදේ 6:00 පන්ති දවසේ නැගිටීම', cfg.classWake, 'time', 'required') +
      input('normalWake', 'සාමාන්‍ය දවසේ නැගිටීම', cfg.normalWake, 'time', 'required') +
    '</div>' +
    '<div class="pair">' +
      input('prepMins', 'මූණ හෝදලා ඇඳගන්න කාලය (විනාඩි)', cfg.prepMins, 'number', 'min="5" max="60" required') +
      input('sleepHours', 'නින්දට වෙන් කරන පැය', cfg.sleepHours, 'number', 'min="4" max="10" step="0.5" required') +
    '</div>' + gymHtml,
    v => {
      put('sleep_cfg_v3', JSON.stringify({
        classWake: v.classWake,
        normalWake: v.normalWake,
        prepMins: Number(v.prepMins) || 15,
        sleepHours: Number(v.sleepHours) || 6
      }));
      if (gymOn) {
        const chosen = [];
        for (let i = 0; i < 7; i++) if (v['gymday_' + i]) chosen.push(i);
        put('gym_cfg_v2', JSON.stringify({
          enabled: !!v.gym_enabled,
          days: chosen,
          start: v.gymStart,
          duration: Number(v.gymDuration) || (session && session.id === 'ashinsha' ? 150 : 180)
        }));
      }
    });
}

/* ==================== BACKUP / MIGRATION / HABITS ==================== */
function oldBackup() {
  try {
    let v = JSON.parse(localStorage.getItem(KEY));
    if (!importSafe(v) || !records.some(key => Object.keys(v[key] || {}).length)) return '';
    return btn('migrate', 'කලින් StudyBloom සටහන් ගන්න', 'border') + '<small>මෙම browser එකේ තිබුණු පැරණි දත්ත.</small>';
  } catch { return ''; }
}
function migrate() {
  if (!confirm('කලින් මේ browser එකේ තිබුණු සටහන් ' + people[session.id] + ' profile එකට එකතු කරන්නද?')) return;
  try { const old = cleanState(JSON.parse(localStorage.getItem(KEY))); db = mergeStudy(emptyState(), db, old); save(); dialog.close(); render(); toast('පැරණි සටහන් එකතු කළා.'); } catch { toast('පැරණි දත්ත පරීක්ෂා කරන්න.'); }
}
function habitCount(i) { return getHabits().filter((_, k) => db.ticks['habit-' + i + '-' + k]).length; }
function streak() {
  const sl = getSLClock();
  if (sl.preStart) return 0;
  const target = getHabits().length;
  let n = 0, i = sl.clampedDayIndex;
  if (habitCount(i) < target) i--;
  while (i >= 0 && habitCount(i) === target) { n++; i--; }
  return n;
}
function dayExtras() {
  let i = w * 7 + day;
  const habits = getHabits();
  return '<div class="subline"><div class="titlerow"><h3>දවසේ පුරුදු ' + habitCount(i) + '/' + habits.length + '</h3><span class="pill">' + streak() + ' day streak</span></div>' +
    '<div class="habitgrid">' + habits.map((s, j) => '<label class="check">' + check('habit-' + i + '-' + j, s) + esc(s) + '</label>').join('') + '</div></div>';
}
function quickReview() {
  let due = allReviews().filter(a => a.late).length, open = entries('error').filter(x => !db.ticks[x.key]).length;
  return '<section class="card"><div class="between"><h2>' + ic('list') + 'යළි බලන්න</h2>' + btn('tool-sunday', 'Weekly review', 'tinted') + '</div><div class="row">' + btn('tool-revise', 'Revision · ' + due, 'border grow') + btn('tool-mistakes', 'වැරදි · ' + open, 'border grow') + btn('tool-cards', 'Flashcards', 'border grow') + '</div></section>';
}
function causeSelect(v = '', optional = false) { return choose('ලකුණු අහිමි වුණු හේතුව', 'cause', [...(optional ? [['', 'අදාළ නම් තෝරන්න']] : []), ...mapOpts(HUB.causes)], v); }
function milestones(past) {
  let goal = HUB.scoreMilestones.find(g => +g.week.slice(1) >= w + 1) || HUB.scoreMilestones.at(-1);
  return '<section class="card"><div class="titlerow"><h2>අවසන් පත්‍ර 4ක සාමාන්‍යය</h2><span class="pill">' + esc(goal.week) + ' ඉලක්කය</span></div><div class="table"><table><tr><th>කොටස</th><th>පත්‍ර</th><th>සාමාන්‍යය</th><th>ඉලක්කය</th></tr>' +
    ['Pure', 'Applied', 'Physics', 'Chemistry'].map((s, j) => {
      const arr = past.filter(a => a.i <= w && a.i >= 5 && (j < 2 ? a.j === 0 && a.part === s : a.j === j - 1)).slice(0, 4);
      const avg = arr.length ? Math.round(sum(arr.map(a => 100 * a.got / a.max)) / arr.length) : null;
      return '<tr><td>' + s + '</td><td>' + arr.length + '</td><td>' + (avg === null ? '—' : avg + '%') + '</td><td>' + goal[mapIds[Math.max(j - 1, 0)]] + '%</td></tr>';
    }).join('') + '</table></div><small>තෝරාගත් සතිය දක්වා ඇති ලකුණු. පත්‍ර 4කට අඩු නම් තිබෙන පත්‍ර පමණක් ගනී.</small></section>';
}

/* ==================== STUDY TOOLS SUB-TABS ==================== */
function studyTools() {
  let subnav = Object.entries(tabNames).map(([k, s]) => btn('tool-' + k, s, k === activeTool ? 'active' : '')).join('');
  return '<div class="tabs tooltabs">' + subnav + '</div><div class="stack">' + ({ cards: flashcards, topics: mastery, revise: revision, mistakes: errorLog, sched: scheduleTool, sunday: weeklyReview, road: roadmap })[activeTool]() + '</div>';
}

function scheduleTool() {
  const sched = getWeekSched();
  const cfg = getSleepCfg();
  const gymOn = isGymEnabledProfile();
  const g = getGymCfg();
  const totalHrs = sum(days.map((_, i) => (PLAN.dayTypeMeta[sched[String(i)].type] || PLAN.dayTypeMeta.A).hrs));
  const phaseTarget = w < 13 ? 37 : w < 22 ? 41 : 43;
  const stage = getRampStage(w);

  const schedRows = days.map((dn, i) => {
    const s = sched[String(i)];
    const early = isEarlyClassDay(i);
    const gym = gymOn && isGymDay(i);
    return '<div class="sched-row ' + (early ? 'early ' : '') + (gym ? 'gym-on' : '') + '">' +
      '<div><strong>' + dn + '</strong>' + (gym ? ' <span class="tier-badge tier-green">🏋️ Gym</span>' : '') + '</div>' +
      '<select data-sched-day="' + i + '" data-sched-field="type">' + opts(s.type, Object.values(PLAN.dayTypeMeta).map(m => [m.code, m.short])) + '</select>' +
      '<input type="text" data-sched-day="' + i + '" data-sched-field="label" value="' + esc(s.label) + '" placeholder="Class / paper විස්තරය">' +
      '<label class="check" style="white-space:nowrap"><input type="checkbox" data-sched-day="' + i + '" data-sched-field="earlyClass" ' + (s.earlyClass ? 'checked' : '') + '>6AM</label>' +
    '</div>';
  }).join('');

  const sleepTable = days.map((dn, i) => {
    const info = getWakeBedInfo(i);
    return '<tr><td><strong>' + dn + '</strong></td><td>' + esc(info.todayWakeSI) + (info.todayEarly ? ' 🏫' : '') + '</td><td><strong>' + esc(info.tonightBedSI) + '</strong></td><td>' + esc(info.tomorrowWakeSI) + ' (' + daysShort[info.nextIdx] + ')</td></tr>';
  }).join('');

  const gymSummaryCard = gymOn ? '<section class="card"><div class="titlerow"><h2>🏋️ ' + esc(people[session.id]) + ' – උදේ Gym කාලසටහන</h2>' + btn('sleepGym', ic('settings', 16) + 'Gym වෙනස් කරන්න', 'primary') + '</div>' +
    '<p class="sub">' + (g.enabled ? 'සතියට දවස් ' + g.days.length + 'ක් (' + g.days.slice().sort().map(i => days[i]).join(', ') + ') · ' + fmtSI(parseMins(g.start)) + ' – ' + fmtSI(parseMins(g.start) + g.duration) + ' (' + hrs(g.duration) + '). දවසම Fresh පිට පාඩම් පටන් ගමු!' : 'Gym schedule දැනට off.') + '</p></section>' : '';

  const customTpls = Object.keys(db.extra).filter(k => k.startsWith('tpl_ovr_'));
  const customTplHtml = customTpls.length
    ? '<section class="card"><div class="titlerow"><h3>☁️ Custom Base Templates (Firebase)</h3><small>AI / DB මඟින් වෙනස් කළ දවස් Templates</small></div><div class="calarm-chips">' +
      customTpls.map(k => '<span class="calarm-chip">' + esc(k.slice(8)) + ' <button type="button" class="calarm-del" data-action="clearTpl-' + esc(k) + '" aria-label="Reset template">↺</button></span>').join('') +
      '</div></section>'
    : '';

  return '<section class="card"><div class="titlerow"><h2>📅 සතියේ නම්‍යශීලී කාලසටහන</h2>' +
    '<div class="row">' + btn('sleepGym', ic('settings', 16) + 'නින්ද' + (gymOn ? ' &amp; Gym' : ''), 'tinted') + btn('resetSched', '↺ Default', 'border') + '</div></div>' +
    '<p class="sub">Rapid Revision හෝ පෙබරවාරි Paper Class දවස් දැනගත්තාම ඒ දවස Type B / C කරන්න. 6AM box එක tick කළොත් ඒ දවසට උදේ ' + esc(cfg.classWake) + ' නැගිටීම &amp; කලින් දවසේ රෑ නිදාගන්න වෙලාව ඉබේම හැදෙනවා!</p>' +
    '<div class="sumfocus"><div class="between"><span>සැලසුම් කළ self-study: <strong>' + totalHrs.toFixed(1) + 'h / wk</strong></span><span class="pill">ඉලක්කය: ~' + phaseTarget + 'h</span></div>' + meter(totalHrs, phaseTarget) +
    '<div class="tabs topgap">' + [1, 2, 3].map(r => btn('ramp-' + r, r === 1 ? 'W1 (~5h)' : r === 2 ? 'W2–W4 (~7h)' : 'W5+ (Full)', stage === r ? 'active' : '')).join('') + '</div></div>' +
    '<div class="sched-grid topgap">' + schedRows + '</div></section>' +
    customTplHtml +
    gymSummaryCard +
    '<section class="card"><div class="titlerow"><h2>😴 නින්ද, අද රෑ නිදාගන්න වෙලාව &amp; හෙට Alarm (පැය ' + cfg.sleepHours + ')</h2>' + btn('sleepGym', 'වෙනස් කරන්න', 'border') + '</div>' +
    '<div class="table"><table><thead><tr><th>දවස</th><th>අද නැගිටීම</th><th>🌙 අද රෑ නිදාගැනීම</th><th>⏰ හෙට උදේ Alarm</th></tr></thead><tbody>' + sleepTable + '</tbody></table></div></section>' +
    '<section class="card"><h2>⏱️ සතියේ අවම පැය (Section 2.4)</h2><div class="table"><table><thead><tr><th>කොටස</th><th>Phase 1</th><th>Phase 2</th><th>Phase 3</th></tr></thead><tbody>' +
    PLAN.weeklyHourTargets.map((row, idx) => '<tr' + (idx === 4 ? ' style="font-weight:700;background:var(--lav)"' : '') + '>' + row.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div></section>';
}

function selectSubject() {
  return '<div class="tabs">' + ['All', ...shortNames].map((s, j) => btn('subj-' + (j ? j - 1 : 'all'), s, subjectFilter === (j ? String(j - 1) : 'all') ? 'active' : '')).join('') + '</div>';
}
function cardList() {
  return [...HUB.defaultFlashcards.map(a => ({ ...a, key: a.id })), ...entries('flash')].filter(a => subjectFilter === 'all' || a.subject === shortNames[+subjectFilter]);
}
function flashcards() {
  let arr = cardList(); position = (position + arr.length) % arr.length; let c = arr[position];
  return '<section class="card"><div class="titlerow"><h2>Flashcards</h2>' + btn('addCard', '+ New card', 'primary') + '</div>' + selectSubject() +
    '<div class="between topgap"><small>' + esc(c.subject) + ' · ' + (position + 1) + ' / ' + arr.length + '</small><small>මතකයි ' + arr.filter(o => db.ticks['learn-' + o.key]).length + ' / ' + arr.length + '</small></div>' +
    '<button class="flash full topgap ' + (flipped ? 'revealed' : '') + '" data-action="flip"><small>' + (flipped ? 'පිළිතුර' : 'ප්‍රශ්නය') + '</small>' + esc(flipped ? c.a : c.q) + '<small>' + (flipped ? 'ප්‍රශ්නය බලන්න' : 'පිළිතුර බලන්න') + '</small></button>' +
    '<div class="row topgap">' + btn('priorCard', 'Previous', 'border grow') + btn('nextCard', 'Next', 'primary grow') + '</div>' +
    '<div class="between topgap"><label class="check">' + check('learn-' + c.key, 'මතකයි') + 'මතකයි</label>' + btn('planCard', 'Revision එකට', 'tinted') + '</div>' +
    (c.key.startsWith('flash_') ? '<div class="row topgap">' + btn('editCard-' + c.key, 'Edit', 'border') + btn('remove-' + c.key, 'Delete', 'border') + '</div>' : '') + '</section>';
}
function cardEditor(k) {
  let a = entries('flash').find(x => x.key === k) || {};
  form(k ? 'Edit flashcard' : 'New flashcard', choose('විෂය', 'subject', shortNames.map(s => [s, s]), a.subject || shortNames[+subjectFilter] || 'Chemistry') + input('q', 'ප්‍රශ්නය', a.q, 'text', 'required maxlength="280"') + '<label class="field">පිළිතුර<textarea name="a" required maxlength="1400">' + esc(a.a) + '</textarea></label>', x => {
    if (!x.q.trim() || !x.a.trim()) return 'ප්‍රශ්නය සහ පිළිතුර ලියන්න.';
    let key = k || 'flash_' + uid(); record(key, x); subjectFilter = String(shortNames.indexOf(x.subject)); position = cardList().findIndex(o => o.key === key); flipped = false;
  });
}

function mastery() {
  let items = getTopicMatrix().filter(a => (subjectFilter === 'all' || a.subject === mapIds[+subjectFilter]) && (tierFilter === 'all' || a.tier === tierFilter));
  let known = items.filter(a => extra('skill-' + a.id) === '2').length;
  const tierLabels = { red: '🔴 ගොඩක් අමාරුයි', orange: '🟠 අමාරුයි', green: '🟢 ලොකු ප්‍රශ්නයක් නෑ' };
  return '<section class="card"><div class="titlerow"><h2>පාඩම් අනුව ප්‍රගතිය (Self-Assessment)</h2><span class="pill">' + known + ' / ' + items.length + '</span></div>' +
    '<div class="row">' + selectSubject() + '<div class="tabs">' + [['all', 'All'], ['red', '🔴'], ['orange', '🟠'], ['green', '🟢']].map(([k, v]) => btn('tier-' + k, v, tierFilter === k ? 'active' : '')).join('') + '</div></div>' +
    meter(known, items.length) +
    items.map(a => '<div class="skill-row"><label for="' + a.id + '"><small>' + shortNames[mapIds.indexOf(a.subject)] + '</small> <span class="tier-badge tier-' + a.tier + '">' + tierLabels[a.tier] + '</span><br><strong>' + esc(a.title) + '</strong></label><select id="' + a.id + '" data-skill="' + a.id + '" data-level="' + esc(extra('skill-' + a.id)) + '">' + opts(extra('skill-' + a.id), [['', 'තෝරන්න'], ...mapOpts(levels)]) + '</select></div>').join('') +
    '</section>';
}

const offsets = [1, 3, 7, 21];
function plusDays(startDate, n) { const t = Date.parse(startDate); return Number.isFinite(t) && t > 0 && t < 4e12 ? new Date(t + n * 86400000).toISOString().slice(0, 10) : ''; }
function allReviews() {
  return entries('repeat').map(a => {
    const dates = offsets.map(n => plusDays(a.date, n)), i = dates.findIndex((_, j) => !db.ticks[a.key + '-' + j]);
    return { ...a, dates, next: dates[i] || '9999-12-31', late: i >= 0 && dates[i] <= dayISO(), complete: i < 0 };
  }).sort((a, b) => a.next.localeCompare(b.next));
}
function revision() {
  const list = allReviews();
  return '<section class="card"><div class="titlerow"><h2>මතක පුහුණුව (Spaced Repetition 1-3-7-21)</h2>' + btn('addReview', '+ Add topic', 'primary') + '</div>' +
    '<p class="sub">පාඩම කළ දවසේ සිට දින 1, 3, 7 හා 21කින් නැවත බලන්න. අද කරන්න ඇති වාර ඉහළින් පෙන්වයි.</p>' +
    (list.map(a => '<div class="taskentry"><div class="titlerow"><b>' + esc(a.name) + '</b><small>' + (a.complete ? 'සම්පූර්ණයි' : a.late ? 'අද බලන්න' : 'ඊළඟට ' + esc(a.next)) + '</small></div><div class="reviewdays">' + a.dates.map((date, j) => '<label class="check ' + (date <= dayISO() && !db.ticks[a.key + '-' + j] ? 'late' : '') + '">Day ' + offsets[j] + check(a.key + '-' + j, date) + '<small>' + esc(date.slice(5)) + '</small></label>').join('') + '</div><div class="row topgap"><small class="grow">' + esc(a.date) + '</small>' + btn('editRev-' + a.key, 'Edit', 'border') + btn('remove-' + a.key, 'Delete', 'border') + '</div></div>').join('') || '<p class="empty">පාඩමක් එකතු කරන්න. Flashcard එකකිනුත් මෙතැනට එන්න පුළුවන්.</p>') + '</section>';
}
function addReview(k, s = '') {
  let a = entries('repeat').find(x => x.key === k) || {};
  form('Revision', input('name', 'පාඩම හෝ ප්‍රශ්නය', a.name || s, 'text', 'required maxlength="280"') + input('date', 'පාඩම් කළ දිනය', a.date || dayISO(), 'date', 'min="2025-01-01" max="2030-12-31" required'), x => {
    if (!x.name.trim()) return 'පාඩමේ නම ලියන්න.';
    record(k || 'repeat_' + uid(), x); if (k && a.date !== x.date) offsets.forEach((_, i) => delete db.ticks[k + '-' + i]); activeTool = 'revise'; location.hash = 'tools';
  });
}

function errorLog() {
  let list = entries('error').filter(a => subjectFilter === 'all' || a.subject === subjectFilter);
  return '<section class="card"><div class="titlerow"><h2>වැරදි පොත (Error Log)</h2>' + btn('addError', '+ New entry', 'primary') + '</div>' + selectSubject() +
    (list.map(a => '<div class="taskentry"><small>' + esc(subjects[a.subject]) + ' · ' + esc(a.date) + '</small><h3>' + esc(a.topic) + '</h3><p>' + esc(a.mistake) + '</p><small>' + esc(HUB.causes[a.cause] || '') + ' · ' + esc(HUB.advice[a.cause] || '') + '</small><p class="tip topgap">' + esc(a.fix) + '</p><div class="row topgap"><label class="check grow">' + check(a.key, 'යළි කළා') + 'යළි කළා</label>' + btn('reviewError-' + a.key, 'Revision', 'tinted') + btn('editError-' + a.key, 'Edit', 'border') + btn('remove-' + a.key, 'Delete', 'border') + '</div></div>').join('') || '<p class="empty">ප්‍රශ්නයේ අංකය, වැරදුණු පියවර හා හරි ක්‍රමය ලියන්න.</p>') + '</section>';
}
function errorEditor(k) {
  const a = entries('error').find(obj => obj.key === k) || {};
  form('වැරදි පොත', choose('විෂය', 'subject', mapOpts(subjects), a.subject || (subjectFilter === 'all' ? '0' : subjectFilter)) + input('topic', 'පාඩම හෝ ප්‍රශ්න අංකය', a.topic, 'text', 'required maxlength="130"') + input('date', 'දිනය', a.date || dayISO(), 'date', 'required') + causeSelect(a.cause) + input('mistake', 'වැරදුණු පියවර', a.mistake, 'text', 'required maxlength="350"') + '<label class="field">නිවැරදි ක්‍රමය / Keyword<textarea name="fix" maxlength="800" required>' + esc(a.fix) + '</textarea></label>', x => {
    record(k || 'error_' + uid(), x); activeTool = 'mistakes'; subjectFilter = 'all'; location.hash = 'tools';
  });
}

function weeklyReview() {
  let n = sum(days.map((_, i) => num(db.times[w + '-' + i]?.done)));
  return '<section class="card"><div class="titlerow"><h2>Week ' + pad(w + 1) + ' · ඉරිදා සමාලෝචනය</h2><span class="pill">' + hrs(n) + '</span></div><p class="sub">' + range(w) + '</p>' +
    '<div class="sumfocus"><b>Timer එකෙන් එකතු කළ කාලය</b><div>' + subjectsPlus.map((subject, j) => '<span>' + subject + '<strong>' + hrs(sum(days.map((_, i) => num(extra('focus-' + w + '-' + i + '-' + j))))) + '</strong></span>').join('') + '</div><small>මේ කාලය දවසේ මුළු පැයවලට දැනටමත් එකතු වෙලා.</small></div>' +
    HUB.sundayChecklist.map((s, i) => '<label class="todo">' + check('sunday-' + w + '-' + i, s) + '<span>' + esc(s) + '</span></label>').join('') +
    '<div class="pair topgap">' + input('questions', 'Past paper ප්‍රශ්න', extra('qs' + w), 'number', 'id="weeklyCount" min="0" max="9999"') + input('mcq', 'MCQ සාමාන්‍යය (%)', extra('mcq' + w), 'number', 'id="weeklyMCQ" min="0" max="100" step="any"') + '</div>' +
    '<label class="field topgap">ඊළඟ සතියට<textarea id="nextNote" maxlength="1200">' + esc(extra('next' + w)) + '</textarea></label></section>' +
    '<section class="card"><h2>🎒 W31 Exam Kit (විභාගයට සූදානම)</h2>' + HUB.examKitItems.map((s, i) => '<label class="todo">' + check('exam-' + i, s) + '<span>' + esc(s) + '</span></label>').join('') + '</section>';
}

function roadmap() {
  const q = roadSearch.trim().toLowerCase();
  const rows = PLAN.ourWeeks.map((_, i) => ({ i, ow: getWeekPlan(i) })).filter(({ ow }) => {
    if (roadPhaseFilter !== 'all' && String(ow.phase) !== String(roadPhaseFilter)) return false;
    if (!q) return true;
    return (ow.id + ' ' + ow.mp + ' ' + ow.ma + ' ' + ow.p + ' ' + ow.c + ' ' + (ow.sp || '')).toLowerCase().includes(q);
  });
  return '<section class="card"><div class="titlerow"><h2>සති 31ක සම්පූර්ණ සැලැස්ම</h2><div class="row">' + btn('swap', '⇄ සති මාරු කරන්න', 'tinted') + btn('resetSwap', 'Default පිළිවෙල', 'border') + '</div></div>' +
    '<div class="row"><div class="tabs">' + [['all', 'All'], ...PLAN.phases.map(p => [String(p.id), p.code])].map(([k, v]) => btn('rphase-' + k, v, String(roadPhaseFilter) === k ? 'active' : '')).join('') + '</div><input type="search" id="roadSearch" class="filter" value="' + esc(roadSearch) + '" placeholder="Topic සොයන්න..."></div>' +
    '<div class="topgap">' + (rows.map(({ i, ow }) => {
      const doneCnt = ['mp', 'ma', 'p', 'c'].filter(col => getTopicCheck(i, col)).length;
      return '<div class="road ' + (w === i ? 'act ' : '') + (ow.cp ? 'cp ' : '') + (ow.hol ? 'hol' : '') + '">' +
        btn('jump-' + i, 'Week ' + pad(i + 1), 'border') +
        '<div><strong>' + range(i) + ' · ' + esc((PLAN.phases[ow.phase] || PLAN.phases[1]).code) + (ow.cp ? ' · ✅ CHECKPOINT' : '') + (ow.hol ? ' · 🎉 අවුරුදු' : '') + (ow._custom ? ' · <span class="tier-badge tier-green">☁️ Custom</span>' : '') + '</strong>' +
        '<p><b>P:</b> ' + esc(ow.mp) + ' · <b>A:</b> ' + esc(ow.ma) + '<br><b>Phy:</b> ' + esc(ow.p) + ' · <b>Chem:</b> ' + esc(ow.c) + '</p></div>' +
        '<div class="row" style="gap:6px"><small>' + doneCnt + ' / 4</small>' + btn('editWeek-' + i, '✏️', 'border', 'Edit Week ' + (i + 1)) + '</div></div>';
    }).join('') || '<p class="empty">ගැලපෙන සතියක් නැහැ.</p>') + '</div></section>' +
    '<section class="card"><h2>Phase 3 (W23 – W28): Paper Classes + ගෙදර Papers</h2><div class="table"><table><thead><tr><th>වැඩේ</th><th>කවදාද</th><th>කාලය</th></tr></thead><tbody>' +
    PLAN.phase3Grid.map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div></section>';
}

function editWeekModal(weekIdx) {
  const i = Math.max(0, Math.min(30, Number(weekIdx) || 0));
  const ow = getWeekPlan(i);
  const hasCustom = !!db.extra['week_ovr_' + i];
  form('✏️ Week ' + pad(i + 1) + ' පාඩම් වෙනස් කරන්න (' + range(i) + ')',
    '<p class="sub">මෙම වෙනස්කම් Firebase Firestore එකේ සුරැකෙන අතර Android Alarms වලටත් ඉබේම sync වෙනවා.</p>' +
    input('mp', 'Pure Maths (Paper I)', ow.mp, 'text', 'required maxlength="220"') +
    input('ma', 'Applied Maths (Paper II)', ow.ma, 'text', 'required maxlength="220"') +
    input('p', 'Physics', ow.p, 'text', 'required maxlength="220"') +
    input('c', 'Chemistry', ow.c, 'text', 'required maxlength="220"') +
    input('sp', 'විශේෂ සටහන (Optional)', ow.sp || '', 'text', 'maxlength="220"') +
    (hasCustom ? btn('resetWeek-' + i, '↺ Default පාඩම් වලට Reset කරන්න', 'border') : ''),
    v => {
      put('week_ovr_' + i, JSON.stringify({
        mp: String(v.mp || '').trim(),
        ma: String(v.ma || '').trim(),
        p: String(v.p || '').trim(),
        c: String(v.c || '').trim(),
        sp: String(v.sp || '').trim()
      }));
    });
}

function swapTopics() {
  form('පාඩම් මාරු කරන්න', '<label class="field">පළමු සතිය<select name="a">' + chooseWeeks(w) + '</select></label><label class="field">දෙවැනි සතිය<select name="b">' + chooseWeeks(Math.min(w + 1, 30)) + '</select></label>', v => {
    const a = +v.a, b = +v.b; if (a === b) return 'වෙනස් සති දෙකක් තෝරන්න.';
    const x = topicWeek(a), y = topicWeek(b); put('swap' + a, y); put('swap' + b, x);
    for (const k of ['m', 'mp', 'ma', 'p', 'c']) { let s = a + '-' + k, t = b + '-' + k; [db.ticks[s], db.ticks[t]] = [!!db.ticks[t], !!db.ticks[s]]; }
  });
}

/* ==================== STUDY TIMER ==================== */
const presets = [50, 10, 60, 120, 180], presetLabels = ['50m Study', '10m Break', '1h Part A', '2h MCQ', '3h Paper'];
function clockKey() { return 'StudyBloom-clock-' + session.id; }
function freshClock(m = 50) { return { duration: m, left: m * 60000, until: 0, subject: 0, week: w, day, logged: false }; }
function resumeTimer() {
  try { let v = JSON.parse(localStorage.getItem(clockKey())); focusClock = v && presets.includes(v.duration) && Number.isFinite(v.left) && Number.isInteger(v.week) && Number.isInteger(v.day) ? v : freshClock(); } catch { focusClock = freshClock(); }
}
function rememberTimer() { try { localStorage.setItem(clockKey(), JSON.stringify(focusClock)); } catch { } }
function clockSeconds() { return Math.max(0, Math.ceil((focusClock.until ? focusClock.until - Date.now() : focusClock.left) / 1000)); }
function showClock() {
  if (!focusClock || !session) return;
  const s = clockSeconds(), clock = pad(Math.floor(s / 60)) + ':' + pad(s % 60);
  if (!s && focusClock.until) { focusClock.left = 0; focusClock.until = 0; rememberTimer(); toast('වාරය අවසන්.'); }
  $('#timerkey').innerHTML = ic('time', 17) + clock;
  $('#timerkey').classList.toggle('running', !!focusClock.until);
  if (!dialog.open || !$('#clock')) return;
  $('#clock').textContent = clock;
  $('#toggleClock').textContent = focusClock.until ? 'Pause' : s ? 'Start' : 'Finished';
  $('#toggleClock').disabled = !s;
  $('#logTime').hidden = !!s || focusClock.duration === 10 || focusClock.logged;
  $('#timerMessage').textContent = focusClock.logged ? 'කාලය එකතු කළා.' : focusClock.duration === 10 ? 'විවේක කාලය පැයවලට එකතු වෙන්නේ නැහැ.' : 'Week ' + pad(focusClock.week + 1) + ' · ' + days[focusClock.day] + ' · ' + dayName(dt(focusClock.week, focusClock.day));
}
function clockDialog() {
  if (!focusClock.until && focusClock.left === focusClock.duration * 60000) { focusClock.week = w; focusClock.day = day; }
  modal('Study timer', '<div class="stack"><div class="timerface" id="clock"></div><div class="tabs">' + presets.map((m, j) => btn('preset-' + m, presetLabels[j], focusClock.duration === m ? 'active' : '')).join('') + '</div><label class="field">විෂය<select id="clockSubject">' + opts(focusClock.subject, mapOpts(subjectsPlus)) + '</select></label><small id="timerMessage"></small><div class="row"><button id="toggleClock" class="primary grow" data-action="startClock">Start</button>' + btn('resetClock', 'Reset', 'border') + '</div><button id="logTime" class="tinted" data-action="logTime">දවසේ පැයවලට එකතු කරන්න</button></div>');
  showClock();
}
function clockAction(a, b) {
  if (a === 'timer') clockDialog();
  if (a === 'preset' || a === 'resetClock') {
    if ((focusClock.until || focusClock.left !== focusClock.duration * 60000 && !focusClock.logged) && !confirm('දැනට තියෙන timer එක නැවත සකසන්නද?')) return;
    let j = focusClock.subject; focusClock = freshClock(b ? Number(b) : focusClock.duration); focusClock.subject = j; rememberTimer(); clockDialog();
  }
  if (a === 'startClock') {
    if (focusClock.until) { focusClock.left = Math.max(0, focusClock.until - Date.now()); focusClock.until = 0; }
    else if (focusClock.left > 0) focusClock.until = Date.now() + focusClock.left;
    rememberTimer(); showClock();
  }
  if (a === 'logTime' && !clockSeconds() && !focusClock.logged && focusClock.duration !== 10) {
    let k = focusClock.week + '-' + focusClock.day, dtm = db.times[k] || { goal: 12, done: 0 }, total = num(dtm.done) + focusClock.duration;
    if (total > 1020) { $('#timerMessage').textContent = 'පැය 17 ඉක්මවයි.'; return; }
    db.times[k] = { ...dtm, done: total };
    const stats = 'focus-' + k + '-' + focusClock.subject; put(stats, num(extra(stats)) + focusClock.duration);
    focusClock.logged = true; rememberTimer(); save(); render(); showClock();
  }
}
setInterval(showClock, 700);

/* ==================== EVENTS ==================== */
document.addEventListener('click', e => {
  const who = e.target.closest('[data-user]'); if (who) { switchTo(who.dataset.user); return; }
  const tap = e.target.closest('[data-action]'); if (!session || !tap) return;
  const [a, b] = tap.dataset.action.split('-');
  if (a === 'account') accountPanel();
  if (a === 'profiles') { signOut(); return; }
  if (a === 'refresh') { dialog.close(); syncProfile(); }
  if (a === 'print') window.print();
  if (a === 'theme') { put('mode', extra('mode') === 'dark' ? 'light' : 'dark'); save(); paintTools(); }
  if (a === 'migrate') migrate();
  if (a === 'sleepGym') sleepGymModal();
  if (a === 'goAiReplan') {
    location.hash = 'ai';
    setTimeout(() => {
      const inp = document.getElementById('ai-input');
      if (inp && !inp.value.trim()) {
        inp.value = 'අද (' + dateISOFor(w, day) + ') දවස මිස් වුණා. වැඩ ටික මේ සතියේ ඉතුරු දවස් වලට බෙදලා දාන්න.';
        inp.focus();
      }
    }, 120);
    return;
  }
  if (a === 'clearOvr') {
    const iso = tap.dataset.action.slice('clearOvr-'.length);
    if (confirm(iso + ' දවසේ AI විශේෂ සැලැස්ම ඉවත් කරලා සාමාන්‍ය කාලසටහනට reset කරන්නද?')) {
      delete db.extra['day_ovr_' + iso];
      save(); render(); toast('සාමාන්‍ය කාලසටහනට reset කළා.');
    }
    return;
  }
  if (a === 'delCalarm') {
    const key = tap.dataset.action.slice('delCalarm-'.length);
    if (key.startsWith('calarm_') && confirm('මෙම custom alarm/notification එක මකන්නද?')) {
      delete db.extra[key];
      save(); render(); toast('Alarm එක ඉවත් කළා.');
    }
    return;
  }
  if (a === 'resetSched') { delete db.extra.week_sched; save(); render(); toast('Default කාලසටහනට reset කළා.'); }
  if (a === 'ramp') { put('ramp_stage', b); save(); render(); }
  if (a === 'tool') { activeTool = b; subjectFilter = 'all'; flipped = false; position = 0; if (route !== 'tools') location.hash = 'tools'; else render(); }
  if (a === 'subj') { subjectFilter = b; flipped = false; position = 0; render(); }
  if (a === 'tier') { tierFilter = b; render(); }
  if (a === 'rphase') { roadPhaseFilter = b; render(); }
  if (a === 'flip') { flipped = !flipped; render(); }
  if (a === 'nextCard' || a === 'priorCard') { position += a === 'nextCard' ? 1 : -1; flipped = false; render(); }
  if (a === 'addCard' || a === 'editCard') cardEditor(b);
  if (a === 'planCard') addReview(null, cardList()[position]?.q || '');
  if (a === 'addReview' || a === 'editRev') addReview(b);
  if (a === 'addError' || a === 'editError') errorEditor(b);
  if (a === 'reviewError') addReview(null, entries('error').find(z => z.key === b)?.topic || '');
  if (a === 'remove' && /^(error|flash|repeat)_/.test(b) && confirm('මෙම සටහන මකන්නද?')) {
    delete db.extra[b]; delete db.ticks[b]; delete db.ticks['learn-' + b]; offsets.forEach((_, i) => delete db.ticks[b + '-' + i]); flipped = false; position = 0; save(); render();
  }
  if (a === 'jump') { w = +b; day = 0; location.hash = 'week'; }
  if (a === 'editWeek') { editWeekModal(+b); return; }
  if (a === 'resetWeek') {
    const idx = +b;
    if (confirm('Week ' + (idx + 1) + ' default පාඩම් වලට reset කරන්නද?')) {
      delete db.extra['week_ovr_' + idx];
      dialog.close(); save(); render(); toast('Week ' + (idx + 1) + ' default පාඩම් වලට reset කළා.');
    }
    return;
  }
  if (a === 'clearTpl') {
    const key = tap.dataset.action.slice('clearTpl-'.length);
    if (key.startsWith('tpl_ovr_') && confirm(key.slice(8) + ' template එක default වලට reset කරන්නද?')) {
      delete db.extra[key];
      save(); render(); toast('Template එක default වලට reset කළා.');
    }
    return;
  }
  if (a === 'swap') swapTopics();
  if (a === 'resetSwap') { for (let i = 0; i < 31; i++) delete db.extra['swap' + i]; save(); render(); toast('Default සති පිළිවෙල restore කළා.'); }
  clockAction(a, b);
});
document.addEventListener('change', e => {
  if (!session) return; let t = e.target;
  if (t.id === 'clockSubject') { focusClock.subject = +t.value; rememberTimer(); }
  if (t.dataset.skill) { put('skill-' + t.dataset.skill, t.value); save(); render(); }
  if (t.dataset.schedDay !== undefined && t.dataset.schedField) {
    const sched = getWeekSched();
    const k = t.dataset.schedDay;
    const f = t.dataset.schedField;
    sched[k][f] = f === 'earlyClass' ? t.checked : t.value;
    if (f === 'type' && ['C', 'D', 'B_EARLY'].includes(t.value)) sched[k].earlyClass = true;
    put('week_sched', JSON.stringify(sched));
    save(); render(); toast('කාලසටහන & නින්ද වෙලාවල් update කළා.');
  }
});
document.addEventListener('input', e => {
  if (!session) return; let t = e.target;
  if (t.id === 'roadSearch') { roadSearch = t.value; const pos = t.selectionStart; render(); const el = $('#roadSearch'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } return; }
  const names = { weeklyCount: 'qs', weeklyMCQ: 'mcq', nextNote: 'next' };
  if (Object.hasOwn(names, t.id) && t.validity.valid) { put(names[t.id] + w, t.value); save(); }
});
dialog.addEventListener('close', () => { if (session?.needsRender) render(); });
