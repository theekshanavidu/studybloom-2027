'use strict';
(() => {
  const AI_CFG_KEY = 'studybloom_ai_cfg_v1';
  const AI_KB_KEY = 'studybloom_ai_kb_v1';
  const ZERO_TIER_KEY = 'studybloom_ai_zero_tier_v1';
  const ZERO_TIER_TTL_MS = 12 * 3600 * 1000;
  const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
  const BUILTIN_KEY_TOKEN = '__STUDYBLOOM_GEMINI_API_KEY__';

  function parseApiKeys(raw) {
    if (!raw) return [];
    const seen = new Set();
    const out = [];
    String(raw)
      .split(/[\s,;]+/)
      .map(s => s.trim())
      .filter(s => s && !s.startsWith('__STUDYBLOOM_'))
      .forEach(k => {
        if (!seen.has(k)) { seen.add(k); out.push(k); }
      });
    return out;
  }

  function getBuiltInKeys() {
    const parts = [];
    try {
      if (typeof window.AndroidBridge !== 'undefined' && typeof window.AndroidBridge.getBuiltInGeminiKey === 'function') {
        parts.push(String(window.AndroidBridge.getBuiltInGeminiKey() || ''));
      }
    } catch { }
    if (BUILTIN_KEY_TOKEN && !BUILTIN_KEY_TOKEN.startsWith('__')) parts.push(BUILTIN_KEY_TOKEN);
    return parseApiKeys(parts.join(','));
  }

  function getDefaultApiKey() {
    return getBuiltInKeys().join(',');
  }

  function getApiKeyPool(cfg) {
    const merged = [...parseApiKeys(cfg?.apiKey || ''), ...getBuiltInKeys()];
    return [...new Set(merged)];
  }

  const DEFAULT_AI_CFG = {
    apiKey: '',
    model: 'gemini-4-neon',
    thinkingLevel: 'low', // 'minimal' | 'low' (fast default) | 'medium' | 'high'
    autoFallbackHydrogen: true,
    confirmBeforeChange: true // Option (A): always preview & ask confirmation first
  };

  // In-memory chat session per profile & per-(model, key) cooldown cache
  const chatSessions = new Map();
  const slotCooldowns = new Map();
  const slotTransientCooldowns = new Set();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let aiBusy = false;
  let aiBusyStatus = '';
  let aiBusyStartMs = 0;
  let aiBusyTimer = null;
  let androidReqSeq = 1;
  const pendingHttp = new Map();

  function keyFp(key) {
    const s = String(key || '');
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16) + '_' + s.length;
  }
  let zeroTierCache = null;
  function loadZeroTier() {
    if (zeroTierCache) return zeroTierCache;
    try {
      const raw = JSON.parse(localStorage.getItem(ZERO_TIER_KEY) || '{}');
      zeroTierCache = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    } catch {
      zeroTierCache = {};
    }
    return zeroTierCache;
  }
  function saveZeroTier() {
    try { localStorage.setItem(ZERO_TIER_KEY, JSON.stringify(loadZeroTier())); } catch { }
  }
  function isZeroTier(model, key) {
    const map = loadZeroTier();
    const k = model + ':' + keyFp(key);
    const exp = Number(map[k]) || 0;
    if (!exp) return false;
    if (Date.now() >= exp) {
      delete map[k];
      saveZeroTier();
      return false;
    }
    return true;
  }
  function markZeroTier(model, key) {
    const map = loadZeroTier();
    map[model + ':' + keyFp(key)] = Date.now() + ZERO_TIER_TTL_MS;
    saveZeroTier();
  }
  function clearAllCooldowns() {
    slotCooldowns.clear();
    slotTransientCooldowns.clear();
    zeroTierCache = {};
    try { localStorage.removeItem(ZERO_TIER_KEY); } catch { }
  }

  function slotKey(model, key) { return model + '::' + key; }
  function isCooledDown(model, key) {
    if (isZeroTier(model, key)) return true;
    const exp = slotCooldowns.get(slotKey(model, key)) || 0;
    return Date.now() < exp;
  }
  function isHardCooledDown(model, key) {
    if (isZeroTier(model, key)) return true;
    const sk = slotKey(model, key);
    const exp = slotCooldowns.get(sk) || 0;
    return Date.now() < exp && !slotTransientCooldowns.has(sk);
  }
  function markCooldown(model, key, ms, isTransient = false) {
    const sk = slotKey(model, key);
    slotCooldowns.set(sk, Date.now() + ms);
    if (isTransient) slotTransientCooldowns.add(sk);
    else slotTransientCooldowns.delete(sk);
  }
  function clearCooldown(model, key) {
    const sk = slotKey(model, key);
    slotCooldowns.delete(sk);
    slotTransientCooldowns.delete(sk);
  }

  window.__onAndroidHttpDone = function (reqId, status, bodyText) {
    const entry = pendingHttp.get(String(reqId));
    if (!entry) return;
    pendingHttp.delete(String(reqId));
    entry.resolve({ status: Number(status) || 0, text: String(bodyText || '') });
  };

  function getAiCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(AI_CFG_KEY) || '{}');
      const merged = { ...DEFAULT_AI_CFG, ...(raw && typeof raw === 'object' ? raw : {}) };
      const pool = getApiKeyPool(merged);
      if (pool.length) merged.apiKey = pool.join(',');
      return merged;
    } catch {
      return { ...DEFAULT_AI_CFG, apiKey: getDefaultApiKey() };
    }
  }
  function saveAiCfg(cfg) {
    try { localStorage.setItem(AI_CFG_KEY, JSON.stringify({ ...DEFAULT_AI_CFG, ...cfg })); } catch { }
  }
  function getAiKb() {
    try { return localStorage.getItem(AI_KB_KEY) || ''; } catch { return ''; }
  }
  function saveAiKb(text) {
    try { localStorage.setItem(AI_KB_KEY, String(text || '').slice(0, 60000)); } catch { }
  }

  function chatFor(profileId) {
    if (!chatSessions.has(profileId)) {
      chatSessions.set(profileId, {
        prevInteractionId: '',
        prevInteractionKey: '',
        prevInteractionModel: '',
        messages: [
          {
            id: 'welcome',
            role: 'model',
            text: 'ආයුබෝවන්! මම **StudyBloom AI Agent (Gemini 4 Neon)** ✨\n\nමට ඔයාගේ මුළු Study Plan එක, නින්ද (6h), උදේ 6:00 Gym, සති 31 පාඩම්, Date Overrides, Custom Alarms, Error Log, Flashcards, සහ Firebase Firestore දත්ත ඔක්කොම පාලනය කරන්න පුළුවන්.\n\n🛡️ **ආරක්ෂක ක්‍රමය (A):** කාලසටහන, මිස් වුණු දවසක Replan එකක්, හෝ Alarm එකක් වෙනස් කරන්න කලින් මම **Preview Card** එකක් පෙන්වලා ඔයා **"✅ අනුමත කරන්න"** එබුවාම විතරක් Firebase & Alarms update කරනවා!',
            meta: 'Gemini 4 Neon'
          }
        ]
      });
    }
    return chatSessions.get(profileId);
  }

  function aiPostJson(url, headers, bodyObj, timeoutMs = 35000) {
    const bodyStr = JSON.stringify(bodyObj);
    if (typeof window.AndroidBridge !== 'undefined' && typeof window.AndroidBridge.postJsonAsync === 'function') {
      return new Promise(resolve => {
        const reqId = 'h' + (androidReqSeq++);
        const timer = setTimeout(() => {
          pendingHttp.delete(reqId);
          resolve({ status: 0, text: 'TIMEOUT' });
        }, timeoutMs);
        pendingHttp.set(reqId, {
          resolve: res => { clearTimeout(timer); resolve(res); },
          reject: err => { clearTimeout(timer); resolve({ status: 0, text: String(err?.message || 'NETWORK_ERROR') }); }
        });
        try {
          window.AndroidBridge.postJsonAsync(reqId, url, JSON.stringify(headers || {}), bodyStr);
        } catch (e) {
          clearTimeout(timer);
          pendingHttp.delete(reqId);
          resolve({ status: 0, text: String(e?.message || 'BRIDGE_ERROR') });
        }
      });
    }
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    return fetch(url, {
      method: 'POST',
      headers,
      body: bodyStr,
      ...(ctrl ? { signal: ctrl.signal } : {})
    })
      .then(async res => ({ status: res.status, text: await res.text() }))
      .catch(err => ({ status: 0, text: String(err?.name === 'AbortError' ? 'TIMEOUT' : (err?.message || 'NETWORK_TIMEOUT')) }))
      .finally(() => { if (timer) clearTimeout(timer); });
  }

  /* ==================== TOOL DECLARATIONS ==================== */
  const READ_TOOLS = new Set(['get_study_snapshot', 'get_roadmap_weeks', 'search_study_knowledge']);
  const MUTATION_TOOLS = new Set([
    'replan_missed_work',
    'set_date_schedule_override',
    'update_sleep_and_gym_config',
    'update_weekly_day_schedule',
    'swap_or_customize_week_topics',
    'edit_week_plan',
    'edit_day_template',
    'edit_plan_settings',
    'manage_custom_alarm',
    'update_study_records',
    'manage_study_items'
  ]);
  const ALL_KNOWN_TOOLS = new Set([...READ_TOOLS, ...MUTATION_TOOLS, 'navigate_to_section']);

  const TOOL_DEFS = [
    {
      type: 'function',
      name: 'get_study_snapshot',
      description: 'Read live Firebase state for the active profile: Sri Lanka clock, current week/day, sleep/gym config, weekly schedule, date overrides, custom alarms, today habits/hours, weak topics, due 1-3-7-21 revisions, error log, and AI memory.',
      parameters: { type: 'object', properties: {} }
    },
    {
      type: 'function',
      name: 'get_roadmap_weeks',
      description: 'Get the 31-week A/L 2027 syllabus roadmap (Pure, Applied, Physics, Chemistry) including any week swaps.',
      parameters: {
        type: 'object',
        properties: {
          fromWeek: { type: 'integer', description: '1-31' },
          toWeek: { type: 'integer', description: '1-31' }
        }
      }
    },
    {
      type: 'function',
      name: 'search_study_knowledge',
      description: 'Search StudyBloom Golden Rules, subject strategies, catch-up rules, health rules, and user Knowledge Base notes.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query']
      }
    },
    {
      type: 'function',
      name: 'replan_missed_work',
      description: 'Redistribute missed tasks from a missed date across one or more target dates using date-specific overrides (day_ovr_YYYY-MM-DD) so other weeks are untouched. Triggers Android notification/alarm updates after Firebase sync.',
      parameters: {
        type: 'object',
        properties: {
          missedDate: { type: 'string', description: 'YYYY-MM-DD' },
          reason: { type: 'string' },
          distributionPlan: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                targetDate: { type: 'string', description: 'YYYY-MM-DD' },
                period: { type: 'string', enum: ['morning', 'afternoon', 'night'] },
                start: { type: 'string', description: 'HH:MM 24h' },
                end: { type: 'string', description: 'HH:MM 24h' },
                task: { type: 'string' },
                kind: { type: 'string', enum: ['maths', 'physics', 'chemistry', 'review', 'class'] },
                wake: { type: 'string', description: 'Optional HH:MM wake override for targetDate' }
              },
              required: ['targetDate', 'start', 'end', 'task']
            }
          }
        },
        required: ['missedDate', 'distributionPlan']
      }
    },
    {
      type: 'function',
      name: 'set_date_schedule_override',
      description: 'Set or clear a single-date schedule/alarm/gym override (day_ovr_YYYY-MM-DD) without altering other weeks.',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'YYYY-MM-DD' },
          clearOverride: { type: 'boolean' },
          wake: { type: 'string', description: 'HH:MM 24h' },
          bed: { type: 'string', description: 'HH:MM 24h' },
          gymOff: { type: 'boolean' },
          gymOn: { type: 'boolean' },
          gymStart: { type: 'string', description: 'HH:MM 24h' },
          gymDuration: { type: 'integer', description: 'minutes (30-240)' },
          dayType: { type: 'string', enum: ['A', 'B_EARLY', 'B_AM', 'B_PM', 'C', 'D', 'SUN'] },
          reason: { type: 'string' },
          replaceBlocks: { type: 'boolean' },
          extraTasks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                period: { type: 'string', enum: ['morning', 'afternoon', 'night'] },
                start: { type: 'string' },
                end: { type: 'string' },
                task: { type: 'string' },
                kind: { type: 'string', enum: ['maths', 'physics', 'chemistry', 'review', 'class'] }
              },
              required: ['start', 'task']
            }
          }
        },
        required: ['date']
      }
    },
    {
      type: 'function',
      name: 'update_sleep_and_gym_config',
      description: 'Update recurring sleep (classWake, normalWake, prepMins, sleepHours) and/or Gym schedule (enabled, days 0=Mon..6=Sun, start HH:MM, duration minutes).',
      parameters: {
        type: 'object',
        properties: {
          classWake: { type: 'string' },
          normalWake: { type: 'string' },
          prepMins: { type: 'integer' },
          sleepHours: { type: 'number' },
          gymEnabled: { type: 'boolean' },
          gymDays: { type: 'array', items: { type: 'integer' } },
          gymStart: { type: 'string' },
          gymDuration: { type: 'integer' }
        }
      }
    },
    {
      type: 'function',
      name: 'update_weekly_day_schedule',
      description: 'Update recurring weekday class/paper-class type (0=Mon..6=Sun) or ramp stage (1, 2, or 3).',
      parameters: {
        type: 'object',
        properties: {
          dayIndex: { type: 'integer', description: '0=Mon..6=Sun' },
          type: { type: 'string', enum: ['A', 'B_EARLY', 'B_AM', 'B_PM', 'C', 'D', 'SUN'] },
          earlyClass: { type: 'boolean' },
          label: { type: 'string' },
          rampStage: { type: 'integer', description: '1, 2, or 3' }
        }
      }
    },
    {
      type: 'function',
      name: 'swap_or_customize_week_topics',
      description: 'Swap syllabus topics between two weeks (1..31).',
      parameters: {
        type: 'object',
        properties: {
          weekA: { type: 'integer', description: '1..31' },
          weekB: { type: 'integer', description: '1..31' }
        },
        required: ['weekA', 'weekB']
      }
    },
    {
      type: 'function',
      name: 'edit_week_plan',
      description: 'Directly rewrite/customize the syllabus topics (Pure, Applied, Physics, Chemistry, special note) for any week(s) 1..31 in Firebase Firestore (week_ovr_0..30). Supports single week or batch weeks array.',
      parameters: {
        type: 'object',
        properties: {
          weekNumber: { type: 'integer', description: '1..31' },
          mp: { type: 'string', description: 'Pure Maths topic text' },
          ma: { type: 'string', description: 'Applied Maths topic text' },
          p: { type: 'string', description: 'Physics topic text' },
          c: { type: 'string', description: 'Chemistry topic text' },
          sp: { type: 'string', description: 'Optional special note' },
          cp: { type: 'boolean', description: 'Checkpoint week flag' },
          hol: { type: 'boolean', description: 'Holiday week flag' },
          resetWeek: { type: 'boolean', description: 'True to revert to default' },
          weeks: {
            type: 'array',
            description: 'Optional batch edits for multiple weeks',
            items: {
              type: 'object',
              properties: {
                weekNumber: { type: 'integer' },
                mp: { type: 'string' },
                ma: { type: 'string' },
                p: { type: 'string' },
                c: { type: 'string' },
                sp: { type: 'string' },
                cp: { type: 'boolean' },
                hol: { type: 'boolean' },
                resetWeek: { type: 'boolean' }
              },
              required: ['weekNumber']
            }
          }
        }
      }
    },
    {
      type: 'function',
      name: 'edit_day_template',
      description: 'Permanently customize the base recurring daily timeline template for a day type (saved in Firebase Firestore tpl_ovr_<KEY> and synced to Android Alarms). Keys: A (normal non-gym), A_GYM (normal gym day), B_EARLY, B_AM, B_PM, C (Tue full day), D (Fri Physics), SUN.',
      parameters: {
        type: 'object',
        properties: {
          templateKey: { type: 'string', enum: ['A', 'A_GYM', 'B_EARLY', 'B_AM', 'B_PM', 'C', 'D', 'SUN'] },
          resetTemplate: { type: 'boolean' },
          blocks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                period: { type: 'string', enum: ['morning', 'afternoon', 'night'] },
                start: { type: 'string', description: 'HH:MM 24h' },
                end: { type: 'string', description: 'HH:MM 24h' },
                task: { type: 'string' },
                kind: { type: 'string', enum: ['routine', 'gym', 'class', 'maths', 'physics', 'chemistry', 'review', 'break', 'sleep'] }
              },
              required: ['start', 'task']
            }
          }
        },
        required: ['templateKey']
      }
    },
    {
      type: 'function',
      name: 'edit_plan_settings',
      description: 'Update global plan settings in Firebase Firestore: examDate, startDate, daily habits (1-6), topic matrix additions/updates/removals, and Golden Rules.',
      parameters: {
        type: 'object',
        properties: {
          examDate: { type: 'string', description: 'YYYY-MM-DD' },
          startDate: { type: 'string', description: 'YYYY-MM-DD' },
          habits: { type: 'array', items: { type: 'string' }, description: '1-6 daily habit labels' },
          topicAdd: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                subject: { type: 'string', enum: ['maths', 'physics', 'chemistry'] },
                tier: { type: 'string', enum: ['red', 'orange', 'green'] },
                title: { type: 'string' }
              },
              required: ['id', 'subject', 'tier', 'title']
            }
          },
          topicUpdate: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                tier: { type: 'string', enum: ['red', 'orange', 'green'] },
                title: { type: 'string' }
              },
              required: ['id']
            }
          },
          topicRemove: { type: 'array', items: { type: 'string' } },
          goldenRules: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                text: { type: 'string' }
              },
              required: ['title', 'text']
            }
          }
        }
      }
    },
    {
      type: 'function',
      name: 'manage_custom_alarm',
      description: 'Add or delete a custom native Android ringing alarm (isAlarm=true) or reminder notification (isAlarm=false), once or daily. Saved to Firebase.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'delete'] },
          key: { type: 'string', description: 'Required for delete (calarm_...)' },
          date: { type: 'string', description: 'YYYY-MM-DD' },
          time: { type: 'string', description: 'HH:MM 24h' },
          title: { type: 'string' },
          body: { type: 'string' },
          isAlarm: { type: 'boolean' },
          repeat: { type: 'string', enum: ['once', 'daily'] }
        },
        required: ['action']
      }
    },
    {
      type: 'function',
      name: 'update_study_records',
      description: 'Log study minutes, tick daily habits or weekly topics, or record paper class scores.',
      parameters: {
        type: 'object',
        properties: {
          weekIndex: { type: 'integer', description: '0-based week index (0=W1)' },
          dayIndex: { type: 'integer', description: '0=Mon..6=Sun' },
          logMinutes: { type: 'integer' },
          habitsDoneAll: { type: 'boolean' },
          tickKey: { type: 'string' },
          tickValue: { type: 'boolean' },
          scoreWeek: { type: 'integer', description: '0-based week index' },
          scoreSubject: { type: 'integer', description: '0=Maths, 1=Physics, 2=Chemistry' },
          scorePart: { type: 'string', description: 'Pure, Applied, Full, or Quiz' },
          scoreGot: { type: 'number' },
          scoreMax: { type: 'number' },
          scoreCause: { type: 'string' }
        }
      }
    },
    {
      type: 'function',
      name: 'manage_study_items',
      description: 'Add flashcards, error log entries, spaced repetition (1-3-7-21) topics, or save persistent AI coaching memory (ai_mem).',
      parameters: {
        type: 'object',
        properties: {
          itemType: { type: 'string', enum: ['flashcard', 'error', 'revision', 'error_and_revision', 'memory'] },
          subject: { type: 'string' },
          q: { type: 'string' },
          a: { type: 'string' },
          topic: { type: 'string' },
          mistake: { type: 'string' },
          fix: { type: 'string' },
          date: { type: 'string' },
          memoryNote: { type: 'string' }
        },
        required: ['itemType']
      }
    },
    {
      type: 'function',
      name: 'navigate_to_section',
      description: 'Navigate the StudyBloom UI to a page/tab.',
      parameters: {
        type: 'object',
        properties: {
          target: { type: 'string', enum: ['week', 'ai', 'miss', 'marks', 'tools', 'guide', 'docs', 'revision', 'mistakes', 'cards', 'sched'] }
        },
        required: ['target']
      }
    }
  ];

  /* ==================== SNAPSHOT & READ TOOLS ==================== */
  function buildSnapshotObj() {
    const sl = getSLClock();
    const sCfg = getSleepCfg();
    const gCfg = getGymCfg();
    const sched = getWeekSched();
    const ow = typeof getWeekPlan === 'function' ? getWeekPlan(sl.realW) : (PLAN.ourWeeks[topicWeek(sl.realW)] || PLAN.ourWeeks[0]);
    const habits = typeof getHabits === 'function' ? getHabits() : HUB.habits;
    const topics = typeof getTopicMatrix === 'function' ? getTopicMatrix() : HUB.topicMatrix;
    const pCfg = typeof getPlanCfg === 'function' ? getPlanCfg() : { startDate: '2026-12-28', examDate: '2027-08-01' };
    const overrides = Object.entries(db.extra)
      .filter(([k]) => k.startsWith('day_ovr_'))
      .map(([k, v]) => { try { return JSON.parse(v); } catch { return { key: k }; } });
    const customTemplates = Object.keys(db.extra).filter(k => k.startsWith('tpl_ovr_')).map(k => k.slice(8));
    const customWeeksCount = Object.keys(db.extra).filter(k => k.startsWith('week_ovr_')).length;
    const alarms = getAllCustomAlarms();
    const weakTopics = topics
      .filter(t => t.tier === 'red' || extra('skill-' + t.id) === '0')
      .slice(0, 14)
      .map(t => `${t.subject}:${t.title}`);
    const dueRevs = allReviews().filter(a => a.late).map(a => a.name);
    const openErrs = entries('error').filter(x => !db.ticks[x.key]).slice(0, 10).map(x => `${subjects[x.subject] || ''}: ${x.topic}`);
    let aiMem = [];
    try { aiMem = JSON.parse(extra('ai_mem', '[]')); } catch { aiMem = []; }

    return {
      profile: session?.id,
      profileName: people[session?.id],
      planConfig: pCfg,
      sriLankaClock: { iso: sl.iso, dateStr: sl.dateStr, timeStr: sl.timeStr, preStart: sl.preStart, currentWeek: 'W' + (sl.realW + 1), currentDayIndex: sl.realD, daysLeftToExam: sl.daysLeft },
      activeWeekPlan: ow,
      customWeeksCount,
      customTemplates,
      sleepConfig: sCfg,
      gymConfig: gCfg,
      weeklySchedule: sched,
      rampStage: getRampStage(w),
      dateOverrides: overrides,
      customAlarms: alarms,
      todayHabits: `${habitCount(sl.clampedDayIndex)}/${habits.length}`,
      habitsList: habits,
      todayMinutesLogged: num(db.times[sl.realW + '-' + sl.realD]?.done),
      dueReviews13721: dueRevs,
      openErrors: openErrs,
      weakTopics,
      aiMemory: aiMem
    };
  }

  function buildSystemInstruction() {
    const sl = getSLClock();
    const sCfg = getSleepCfg();
    const gCfg = getGymCfg();
    const ow = typeof getWeekPlan === 'function' ? getWeekPlan(sl.realW) : (PLAN.ourWeeks[topicWeek(sl.realW)] || PLAN.ourWeeks[0]);
    const habits = typeof getHabits === 'function' ? getHabits() : HUB.habits;
    const pCfg = typeof getPlanCfg === 'function' ? getPlanCfg() : { startDate: '2026-12-28', examDate: '2027-08-01' };
    const ovrDates = Object.keys(db.extra).filter(k => k.startsWith('day_ovr_')).map(k => k.slice(8)).slice(0, 8);
    const customTemplates = Object.keys(db.extra).filter(k => k.startsWith('tpl_ovr_')).map(k => k.slice(8));
    const customWeeksCount = Object.keys(db.extra).filter(k => k.startsWith('week_ovr_')).length;
    const alarmCnt = Object.keys(db.extra).filter(k => k.startsWith('calarm_')).length;
    const dueCnt = allReviews().filter(a => a.late).length;
    const errCnt = entries('error').filter(x => !db.ticks[x.key]).length;
    let aiMem = [];
    try { aiMem = JSON.parse(extra('ai_mem', '[]')); } catch { aiMem = []; }
    const kb = getAiKb().trim();
    const wb = typeof getWakeBedInfo === 'function' ? getWakeBedInfo(sl.realD, sl.realW) : null;
    const dType = typeof getEffectiveDayType === 'function' ? getEffectiveDayType(sl.realD, sl.realW) : 'A';
    const todayBlocks = typeof buildDayBlocks === 'function'
      ? buildDayBlocks(sl.realW, sl.realD).slice(0, 14).map(b => `${b.time} ${b.task}`).join(' | ')
      : '';
    const mini = {
      profile: session?.id,
      iso: sl.iso,
      day: days[sl.realD],
      time: sl.time24,
      dayType: dType,
      todayWake: wb ? wb.todayWake24 : sCfg.normalWake,
      tonightBed: wb ? wb.tonightBed24 : '00:00',
      tomorrowWake: wb ? wb.tomorrowWake24 : sCfg.normalWake,
      todayBlocks,
      exam: pCfg.examDate,
      daysLeft: sl.daysLeft,
      week: 'W' + (sl.realW + 1),
      topics: { mp: ow.mp, ma: ow.ma, p: ow.p, c: ow.c },
      customWeeks: customWeeksCount,
      customTemplates,
      sleep: `${sCfg.sleepHours}h (cls:${sCfg.classWake}, norm:${sCfg.normalWake}, prep:${sCfg.prepMins}m)`,
      gym: gCfg.enabled ? `${gCfg.start} ${gCfg.duration}m days:${gCfg.days.join(',')}` : 'off',
      overrides: ovrDates,
      customAlarms: alarmCnt,
      habits: `${habitCount(sl.clampedDayIndex)}/${habits.length}`,
      dueRev: dueCnt,
      openErr: errCnt,
      mem: aiMem.slice(-6).map(m => m.note)
    };
    return [
      'StudyBloom AI Agent (2027 A/L Maths, Sinhala, fast & concise).',
      'Rules: 6h sleep (6AM gym/class -> 05:30 wake, 23:30 bed; normal -> 06:00 wake, 00:00 bed). Gym Mon(0)/Wed(2)/Sat(5) 06:00 (Theekshana 180m incl Ashinsha pickup/drop, Ashinsha 150m). Tue(1) 06-20 Chem+Maths class. Fri(4) 06-14 Physics class. Combined Maths #1 priority.',
      'For normal questions, explanations, or today\'s wake/bed/schedule (already in Live below), reply briefly in Sinhala with NO action block.',
      'ONLY when changing/adding/deleting Firebase data, navigating, or reading extra weeks/knowledge not in Live, append ONE fenced block at the very end:',
      '```studybloom_actions\n[{"name":"<tool>","args":{...}}]\n```',
      'Actions:',
      '- get_study_snapshot({})',
      '- get_roadmap_weeks({fromWeek,toWeek})',
      '- search_study_knowledge({query})',
      '- navigate_to_section({target:"week|ai|miss|marks|tools|guide|docs|revision|mistakes|cards|sched"})',
      '- replan_missed_work({missedDate,reason,distributionPlan:[{targetDate,period,start,end,task,kind,wake}]})',
      '- set_date_schedule_override({date,clearOverride,wake,bed,gymOff,gymOn,gymStart,gymDuration,dayType,reason,replaceBlocks,extraTasks:[{period,start,end,task,kind}]})',
      '- update_sleep_and_gym_config({classWake,normalWake,prepMins,sleepHours,gymEnabled,gymDays,gymStart,gymDuration})',
      '- update_weekly_day_schedule({dayIndex,type,earlyClass,label,rampStage})',
      '- swap_or_customize_week_topics({weekA,weekB})',
      '- edit_week_plan({weekNumber,mp,ma,p,c,sp,cp,hol,resetWeek,weeks:[...]})',
      '- edit_day_template({templateKey:"A|A_GYM|B_EARLY|B_AM|B_PM|C|D|SUN",resetTemplate,blocks:[{period,start,end,task,kind}]})',
      '- edit_plan_settings({examDate,startDate,habits,topicAdd,topicUpdate,topicRemove,goldenRules})',
      '- manage_custom_alarm({action:"add|delete",key,date,time,title,body,isAlarm,repeat:"once|daily"})',
      '- update_study_records({weekIndex,dayIndex,logMinutes,habitsDoneAll,tickKey,tickValue,scoreWeek,scoreSubject,scorePart,scoreGot,scoreMax,scoreCause})',
      '- manage_study_items({itemType:"flashcard|error|revision|error_and_revision|memory",subject,q,a,topic,mistake,fix,date,memoryNote})',
      'Dates YYYY-MM-DD, times 24h HH:MM. period: morning|afternoon|night. kind: routine|gym|class|maths|physics|chemistry|review|break|sleep. Reply briefly in Sinhala.',
      'Live:' + JSON.stringify(mini),
      kb ? ('KB:' + kb.slice(0, 2000)) : ''
    ].filter(Boolean).join('\n');
  }

  function execReadTool(name, args) {
    if (name === 'get_study_snapshot') return buildSnapshotObj();
    if (name === 'get_roadmap_weeks') {
      const from = Math.max(1, Number(args?.fromWeek) || 1);
      const to = Math.min(31, Number(args?.toWeek) || 31);
      const out = [];
      for (let i = from - 1; i < to; i++) {
        const ow = typeof getWeekPlan === 'function' ? getWeekPlan(i) : (PLAN.ourWeeks[topicWeek(i)] || PLAN.ourWeeks[0]);
        out.push({ week: 'W' + (i + 1), mp: ow.mp, ma: ow.ma, p: ow.p, c: ow.c, sp: ow.sp || '', custom: !!ow._custom });
      }
      return { weeks: out };
    }
    if (name === 'search_study_knowledge') {
      const q = String(args?.query || '').toLowerCase();
      const hits = [];
      const gRules = typeof getGoldenRules === 'function' ? getGoldenRules() : PLAN.goldenRules;
      const gStrats = typeof getStrategies === 'function' ? getStrategies() : PLAN.strategies;
      gRules.forEach(([h, t]) => { if ((h + ' ' + t).toLowerCase().includes(q) || !q) hits.push(`${h}: ${t}`); });
      Object.entries(gStrats).forEach(([sub, arr]) => arr.forEach(s => { if (s.toLowerCase().includes(q)) hits.push(`[${sub}] ${s}`); }));
      PLAN.catchupRules.forEach(s => { if (s.toLowerCase().includes(q)) hits.push('[catchup] ' + s); });
      const kb = getAiKb();
      if (kb && (!q || kb.toLowerCase().includes(q))) hits.push('[KB] ' + kb.slice(0, 1200));
      return { results: hits.slice(0, 20) };
    }
    return { error: 'Unknown read tool' };
  }

  /* ==================== HUMAN-READABLE PREVIEW + EXECUTOR ==================== */
  function describeMutation(name, args) {
    const a = args || {};
    if (name === 'replan_missed_work') {
      const items = (a.distributionPlan || []).map(x => `📅 ${x.targetDate} (${x.start}–${x.end}): ${x.task}`);
      return [`🔄 ${a.missedDate} මිස් වුණු වැඩ නැවත බෙදීම (${a.reason || 'Catch-up'}):`, ...items];
    }
    if (name === 'set_date_schedule_override') {
      if (a.clearOverride) return [`↺ ${a.date}: AI විශේෂ සැලැස්ම ඉවත් කර සාමාන්‍ය කාලසටහනට`];
      const bits = [];
      if (a.wake) bits.push(`Alarm: ${a.wake}`);
      if (a.bed) bits.push(`නින්ද: ${a.bed}`);
      if (a.gymOff) bits.push('Gym OFF');
      if (a.gymOn) bits.push(`Gym ON (${a.gymStart || '06:00'})`);
      if (a.dayType) bits.push(`Type ${a.dayType}`);
      if (Array.isArray(a.extraTasks) && a.extraTasks.length) bits.push(`වැඩ ${a.extraTasks.length}ක් එකතු කිරීම`);
      return [`📅 ${a.date} Override: ${bits.join(' · ') || a.reason || 'Update'}`];
    }
    if (name === 'update_sleep_and_gym_config') {
      const bits = [];
      if (a.sleepHours != null) bits.push(`නින්ද ${a.sleepHours}h`);
      if (a.classWake) bits.push(`Class wake ${a.classWake}`);
      if (a.normalWake) bits.push(`Normal wake ${a.normalWake}`);
      if (a.prepMins != null) bits.push(`Prep ${a.prepMins}m`);
      if (typeof a.gymEnabled === 'boolean') bits.push(`Gym ${a.gymEnabled ? 'ON' : 'OFF'}`);
      if (Array.isArray(a.gymDays)) bits.push(`Gym දවස්: ${a.gymDays.map(i => daysShort[i]).join(', ')}`);
      if (a.gymStart) bits.push(`Gym ${a.gymStart}`);
      if (a.gymDuration != null) bits.push(`${a.gymDuration}m`);
      return [`😴🏋️ Sleep / Gym Settings: ${bits.join(' · ')}`];
    }
    if (name === 'update_weekly_day_schedule') {
      const bits = [];
      if (a.dayIndex != null) bits.push(`${days[a.dayIndex]} → ${a.type || ''} ${a.label || ''}`.trim());
      if (a.rampStage != null) bits.push(`Ramp Stage ${a.rampStage}`);
      return [`📆 සතියේ කාලසටහන: ${bits.join(' · ')}`];
    }
    if (name === 'swap_or_customize_week_topics') {
      return [`⇄ W${a.weekA} සහ W${a.weekB} පාඩම් මාරු කිරීම`];
    }
    if (name === 'edit_week_plan') {
      const list = Array.isArray(a.weeks) && a.weeks.length ? a.weeks : (a.weekNumber ? [a] : []);
      return list.map(wItem => {
        if (wItem.resetWeek) return `↺ W${wItem.weekNumber}: Default පාඩම් වලට Reset කිරීම`;
        const parts = [];
        if (wItem.mp) parts.push(`Pure: ${wItem.mp}`);
        if (wItem.ma) parts.push(`Applied: ${wItem.ma}`);
        if (wItem.p) parts.push(`Phy: ${wItem.p}`);
        if (wItem.c) parts.push(`Chem: ${wItem.c}`);
        if (wItem.sp !== undefined) parts.push(`Note: ${wItem.sp}`);
        return `📚 W${wItem.weekNumber} පාඩම් වෙනස් කිරීම: ${parts.join(' | ') || 'Update'}`;
      });
    }
    if (name === 'edit_day_template') {
      if (a.resetTemplate) return [`↺ ${a.templateKey} Base Template එක Default වලට Reset කිරීම`];
      const cnt = Array.isArray(a.blocks) ? a.blocks.length : 0;
      const preview = (a.blocks || []).slice(0, 5).map(b => `${b.start} ${b.task}`).join(' · ');
      return [`🗂️ ${a.templateKey} Base Template ස්ථිරවම වෙනස් කිරීම (Blocks ${cnt}ක්)${preview ? ': ' + preview : ''}`];
    }
    if (name === 'edit_plan_settings') {
      const bits = [];
      if (a.examDate) bits.push(`Exam Date → ${a.examDate}`);
      if (a.startDate) bits.push(`Start Date → ${a.startDate}`);
      if (Array.isArray(a.habits)) bits.push(`Habits (${a.habits.length}): ${a.habits.join(', ')}`);
      if (Array.isArray(a.topicAdd) && a.topicAdd.length) bits.push(`Topics +${a.topicAdd.length}`);
      if (Array.isArray(a.topicUpdate) && a.topicUpdate.length) bits.push(`Topics ~${a.topicUpdate.length}`);
      if (Array.isArray(a.topicRemove) && a.topicRemove.length) bits.push(`Topics -${a.topicRemove.length}`);
      if (Array.isArray(a.goldenRules) && a.goldenRules.length) bits.push(`Golden Rules (${a.goldenRules.length})`);
      return [`⚙️ Global Plan Settings: ${bits.join(' · ') || 'Update'}`];
    }
    if (name === 'manage_custom_alarm') {
      if (a.action === 'delete') return [`🗑️ Custom Alarm ඉවත් කිරීම: ${a.key}`];
      return [`${a.isAlarm ? '⏰ Ringing Alarm' : '🔔 Notification'}: ${a.repeat === 'daily' ? 'දිනපතා' : a.date} ${a.time} — ${a.title}`];
    }
    if (name === 'update_study_records') {
      const bits = [];
      if (a.logMinutes != null) bits.push(`+${a.logMinutes} min`);
      if (a.habitsDoneAll) bits.push('දවසේ පුරුදු 4/4 tick');
      if (a.scoreGot != null) bits.push(`Score W${(a.scoreWeek || 0) + 1}: ${a.scoreGot}/${a.scoreMax}`);
      if (a.tickKey) bits.push(`Tick ${a.tickKey}=${a.tickValue}`);
      return [`✅ ප්‍රගතිය Update: ${bits.join(' · ')}`];
    }
    if (name === 'manage_study_items') {
      if (a.itemType === 'flashcard') return [`🃏 Flashcard: ${a.subject || ''} — ${a.q}`];
      if (a.itemType === 'memory') return [`🧠 AI Memory: ${a.memoryNote}`];
      return [`📝 ${a.itemType}: ${a.topic}`];
    }
    return [`⚙️ ${name}`];
  }

  function applyMutation(name, args) {
    const a = args || {};
    if (name === 'replan_missed_work') {
      const grouped = new Map();
      (a.distributionPlan || []).forEach(item => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(item.targetDate || '')) return;
        if (!grouped.has(item.targetDate)) grouped.set(item.targetDate, []);
        grouped.get(item.targetDate).push(item);
      });
      grouped.forEach((items, iso) => {
        const cur = getDayOverride(iso) || { date: iso, extraTasks: [] };
        const existing = Array.isArray(cur.extraTasks) ? cur.extraTasks : [];
        items.forEach(it => {
          existing.push({ period: it.period || 'afternoon', start: it.start, end: it.end, task: it.task, kind: it.kind || 'review' });
          if (it.wake && /^\d{2}:\d{2}$/.test(it.wake)) cur.wake = it.wake;
        });
        cur.reason = a.reason || cur.reason || ('Catch-up from ' + a.missedDate);
        cur.extraTasks = existing;
        put('day_ovr_' + iso, JSON.stringify(cur));
      });
      return;
    }
    if (name === 'set_date_schedule_override') {
      const iso = String(a.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      if (a.clearOverride) { delete db.extra['day_ovr_' + iso]; return; }
      const cur = getDayOverride(iso) || { date: iso };
      if (a.wake && /^\d{2}:\d{2}$/.test(a.wake)) cur.wake = a.wake;
      if (a.bed && /^\d{2}:\d{2}$/.test(a.bed)) cur.bed = a.bed;
      if (typeof a.gymOff === 'boolean') cur.gymOff = a.gymOff;
      if (typeof a.gymOn === 'boolean') cur.gymOn = a.gymOn;
      if (a.gymStart && /^\d{2}:\d{2}$/.test(a.gymStart)) cur.gymStart = a.gymStart;
      if (a.gymDuration != null) cur.gymDuration = Math.max(30, Math.min(240, Number(a.gymDuration) || 150));
      if (a.dayType && Object.hasOwn(PLAN.dayTypeMeta, a.dayType)) cur.dayType = a.dayType;
      if (a.reason) cur.reason = String(a.reason);
      if (typeof a.replaceBlocks === 'boolean') cur.replaceBlocks = a.replaceBlocks;
      if (Array.isArray(a.extraTasks)) cur.extraTasks = a.extraTasks;
      put('day_ovr_' + iso, JSON.stringify(cur));
      return;
    }
    if (name === 'update_sleep_and_gym_config') {
      const sc = getSleepCfg();
      if (a.classWake && /^\d{2}:\d{2}$/.test(a.classWake)) sc.classWake = a.classWake;
      if (a.normalWake && /^\d{2}:\d{2}$/.test(a.normalWake)) sc.normalWake = a.normalWake;
      if (a.prepMins != null) sc.prepMins = Math.max(5, Math.min(60, Number(a.prepMins) || 15));
      if (a.sleepHours != null) sc.sleepHours = Math.max(4, Math.min(10, Number(a.sleepHours) || 6));
      put('sleep_cfg_v3', JSON.stringify(sc));

      if (a.gymEnabled !== undefined || a.gymDays !== undefined || a.gymStart || a.gymDuration != null) {
        const gc = getGymCfg();
        if (typeof a.gymEnabled === 'boolean') gc.enabled = a.gymEnabled;
        if (Array.isArray(a.gymDays)) gc.days = a.gymDays.filter(n => Number.isInteger(n) && n >= 0 && n <= 6);
        if (a.gymStart && /^\d{2}:\d{2}$/.test(a.gymStart)) gc.start = a.gymStart;
        if (a.gymDuration != null) gc.duration = Math.max(30, Math.min(240, Number(a.gymDuration) || gc.duration));
        put('gym_cfg_v2', JSON.stringify(gc));
      }
      return;
    }
    if (name === 'update_weekly_day_schedule') {
      if (a.dayIndex != null && a.dayIndex >= 0 && a.dayIndex <= 6) {
        const sched = getWeekSched();
        const k = String(a.dayIndex);
        if (a.type && Object.hasOwn(PLAN.dayTypeMeta, a.type)) sched[k].type = a.type;
        if (typeof a.earlyClass === 'boolean') sched[k].earlyClass = a.earlyClass;
        if (['C', 'D', 'B_EARLY'].includes(sched[k].type)) sched[k].earlyClass = true;
        if (a.label != null) sched[k].label = String(a.label);
        put('week_sched', JSON.stringify(sched));
      }
      if (a.rampStage === 1 || a.rampStage === 2 || a.rampStage === 3) {
        put('ramp_stage', String(a.rampStage));
      }
      return;
    }
    if (name === 'swap_or_customize_week_topics') {
      const i = Number(a.weekA) - 1, j = Number(a.weekB) - 1;
      if (i >= 0 && i < 31 && j >= 0 && j < 31 && i !== j) {
        const x = topicWeek(i), y = topicWeek(j);
        put('swap' + i, y); put('swap' + j, x);
        for (const k of ['m', 'mp', 'ma', 'p', 'c']) {
          const s = i + '-' + k, t = j + '-' + k;
          [db.ticks[s], db.ticks[t]] = [!!db.ticks[t], !!db.ticks[s]];
        }
      }
      return;
    }
    if (name === 'edit_week_plan') {
      const list = Array.isArray(a.weeks) && a.weeks.length ? a.weeks : (a.weekNumber ? [a] : []);
      list.forEach(item => {
        const idx = Number(item.weekNumber) - 1;
        if (!Number.isInteger(idx) || idx < 0 || idx >= 31) return;
        const key = 'week_ovr_' + idx;
        if (item.resetWeek) { delete db.extra[key]; return; }
        let cur = {};
        try { cur = JSON.parse(db.extra[key] || '{}') || {}; } catch { cur = {}; }
        for (const f of ['mp', 'ma', 'p', 'c', 'sp']) {
          if (typeof item[f] === 'string') cur[f] = item[f].trim().slice(0, 240);
        }
        if (typeof item.cp === 'boolean') cur.cp = item.cp;
        if (typeof item.hol === 'boolean') cur.hol = item.hol;
        put(key, JSON.stringify(cur));
      });
      return;
    }
    if (name === 'edit_day_template') {
      const tplKey = String(a.templateKey || '');
      const validKeys = ['A', 'A_GYM', 'B_EARLY', 'B_AM', 'B_PM', 'C', 'D', 'SUN'];
      if (!validKeys.includes(tplKey)) return;
      const key = 'tpl_ovr_' + tplKey;
      if (a.resetTemplate) { delete db.extra[key]; return; }
      if (!Array.isArray(a.blocks) || !a.blocks.length) return;
      const validKinds = ['routine', 'gym', 'class', 'maths', 'physics', 'chemistry', 'review', 'break', 'sleep'];
      const cleaned = a.blocks
        .filter(b => b && /^\d{2}:\d{2}$/.test(b.start || '') && typeof b.task === 'string' && b.task.trim())
        .map((b, i) => ({
          id: 't' + (i + 1),
          period: ['morning', 'afternoon', 'night'].includes(b.period) ? b.period : (parseMins(b.start) < 720 ? 'morning' : parseMins(b.start) < 1140 ? 'afternoon' : 'night'),
          start: b.start,
          end: /^\d{2}:\d{2}$/.test(b.end || '') ? b.end : '',
          task: b.task.trim().slice(0, 180),
          kind: validKinds.includes(b.kind) ? b.kind : 'review'
        }));
      if (cleaned.length) put(key, JSON.stringify(cleaned));
      return;
    }
    if (name === 'edit_plan_settings') {
      if (a.examDate || a.startDate) {
        const cur = typeof getPlanCfg === 'function' ? getPlanCfg() : { startDate: '2026-12-28', examDate: '2027-08-01' };
        if (/^\d{4}-\d{2}-\d{2}$/.test(a.examDate || '')) cur.examDate = a.examDate;
        if (/^\d{4}-\d{2}-\d{2}$/.test(a.startDate || '')) cur.startDate = a.startDate;
        put('plan_cfg', JSON.stringify(cur));
      }
      if (Array.isArray(a.habits)) {
        const cleanHabits = a.habits.map(s => String(s || '').trim()).filter(Boolean).slice(0, 6);
        if (cleanHabits.length) put('custom_habits', JSON.stringify(cleanHabits));
      }
      if ((Array.isArray(a.topicAdd) && a.topicAdd.length) || (Array.isArray(a.topicUpdate) && a.topicUpdate.length) || (Array.isArray(a.topicRemove) && a.topicRemove.length)) {
        let delta = { add: [], update: {}, remove: [] };
        try {
          const parsed = JSON.parse(db.extra.custom_topics || '{}');
          if (parsed && typeof parsed === 'object') {
            delta.add = Array.isArray(parsed.add) ? parsed.add : [];
            delta.update = (parsed.update && typeof parsed.update === 'object' && !Array.isArray(parsed.update)) ? parsed.update : {};
            delta.remove = Array.isArray(parsed.remove) ? parsed.remove : [];
          }
        } catch { }
        if (Array.isArray(a.topicRemove)) {
          const rs = new Set(delta.remove.map(String));
          a.topicRemove.forEach(id => rs.add(String(id)));
          delta.remove = [...rs];
        }
        if (Array.isArray(a.topicUpdate)) {
          a.topicUpdate.forEach(u => {
            if (!u || !u.id) return;
            delta.update[String(u.id)] = {
              ...(delta.update[String(u.id)] || {}),
              ...(['red', 'orange', 'green'].includes(u.tier) ? { tier: u.tier } : {}),
              ...(typeof u.title === 'string' && u.title.trim() ? { title: u.title.trim().slice(0, 120) } : {})
            };
          });
        }
        if (Array.isArray(a.topicAdd)) {
          const existingIds = new Set(delta.add.map(x => x.id));
          a.topicAdd.forEach(t => {
            if (!t || !t.id || !t.title) return;
            const id = String(t.id).replace(/[^a-z0-9_-]/gi, '').slice(0, 40);
            if (id && !existingIds.has(id)) {
              existingIds.add(id);
              delta.add.push({
                id,
                subject: ['maths', 'physics', 'chemistry'].includes(t.subject) ? t.subject : 'maths',
                tier: ['red', 'orange', 'green'].includes(t.tier) ? t.tier : 'orange',
                title: String(t.title).trim().slice(0, 120)
              });
            }
          });
        }
        put('custom_topics', JSON.stringify(delta));
      }
      if (Array.isArray(a.goldenRules) && a.goldenRules.length) {
        let curRules = {};
        try { curRules = JSON.parse(db.extra.custom_rules || '{}') || {}; } catch { curRules = {}; }
        curRules.goldenRules = a.goldenRules
          .filter(r => r && r.title)
          .map(r => [String(r.title).trim().slice(0, 80), String(r.text || '').trim().slice(0, 260)]);
        put('custom_rules', JSON.stringify(curRules));
      }
      return;
    }
    if (name === 'manage_custom_alarm') {
      if (a.action === 'delete' && a.key && a.key.startsWith('calarm_')) {
        delete db.extra[a.key];
        return;
      }
      if (a.action === 'add' && /^\d{2}:\d{2}$/.test(a.time || '')) {
        const key = 'calarm_' + uid().slice(0, 14);
        put(key, JSON.stringify({
          date: /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? a.date : dayISO(),
          time: a.time,
          title: String(a.title || 'StudyBloom Reminder').slice(0, 80),
          body: String(a.body || 'කාලසටහන බලන්න!').slice(0, 220),
          isAlarm: !!a.isAlarm,
          repeat: a.repeat === 'daily' ? 'daily' : 'once',
          enabled: true
        }));
      }
      return;
    }
    if (name === 'update_study_records') {
      const sl = getSLClock();
      const wk = Number.isInteger(a.weekIndex) ? a.weekIndex : sl.realW;
      const dy = Number.isInteger(a.dayIndex) ? a.dayIndex : sl.realD;
      if (a.logMinutes != null && Number(a.logMinutes) > 0) {
        const key = wk + '-' + dy;
        const cur = db.times[key] || { goal: 12, done: 0 };
        db.times[key] = { ...cur, done: Math.min(1020, num(cur.done) + Number(a.logMinutes)) };
      }
      if (a.habitsDoneAll) {
        const idx = wk * 7 + dy;
        const hCount = typeof getHabits === 'function' ? getHabits().length : 4;
        for (let h = 0; h < hCount; h++) db.ticks['habit-' + idx + '-' + h] = true;
      }
      if (a.tickKey && /^[a-z0-9_-]{1,100}$/i.test(a.tickKey)) {
        db.ticks[a.tickKey] = a.tickValue !== false;
      }
      if (a.scoreGot != null && a.scoreMax != null && Number(a.scoreMax) > 0) {
        const sk = (Number.isInteger(a.scoreWeek) ? a.scoreWeek : wk) + '-' + (Number.isInteger(a.scoreSubject) ? a.scoreSubject : 0);
        db.scores[sk] = {
          got: String(a.scoreGot),
          max: String(a.scoreMax),
          part: String(a.scorePart || 'Full'),
          cause: String(a.scoreCause || ''),
          when: dayISO(),
          note: ''
        };
      }
      return;
    }
    if (name === 'manage_study_items') {
      const dtIso = /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? a.date : dayISO();
      if (a.itemType === 'flashcard' && a.q && a.a) {
        record('flash_' + uid().slice(0, 14), { subject: String(a.subject || 'Chemistry'), q: String(a.q), a: String(a.a) });
      } else if (a.itemType === 'memory' && a.memoryNote) {
        let mem = [];
        try { mem = JSON.parse(extra('ai_mem', '[]')); } catch { mem = []; }
        mem.push({ date: dtIso, note: String(a.memoryNote).slice(0, 240) });
        put('ai_mem', JSON.stringify(mem.slice(-20)));
      } else if (a.topic) {
        if (a.itemType === 'error' || a.itemType === 'error_and_revision') {
          record('error_' + uid().slice(0, 14), {
            subject: String(a.subject || '0'),
            topic: String(a.topic),
            date: dtIso,
            cause: '0',
            mistake: String(a.mistake || 'වැරදුණු පියවර'),
            fix: String(a.fix || 'Marking scheme බලන්න.')
          });
        }
        if (a.itemType === 'revision' || a.itemType === 'error_and_revision') {
          record('repeat_' + uid().slice(0, 14), { name: String(a.topic), date: dtIso });
        }
      }
    }
  }

  /* ==================== INTERACTIONS API PARSER & LOOP ==================== */
  function extractTextAndActionCalls(rawText) {
    const src = String(rawText || '');
    const textCalls = [];
    const fenceRe = /```(studybloom_actions|json)\s*([\s\S]*?)```/gi;
    const cleanText = src.replace(fenceRe, (match, lang, inner) => {
      let parsed;
      try { parsed = JSON.parse(String(inner || '').trim()); } catch { return match; }
      const arr = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === 'object' ? [parsed] : null);
      if (!arr || !arr.length) return match;
      const valid = arr.every(item => item && typeof item === 'object' && typeof item.name === 'string' && ALL_KNOWN_TOOLS.has(item.name));
      if (!valid) return match;
      for (const item of arr) {
        textCalls.push({
          id: 'ta_' + uid().slice(0, 8),
          name: item.name,
          args: (item.args && typeof item.args === 'object') ? item.args : {}
        });
      }
      return '';
    }).trim();
    return { cleanText, textCalls };
  }

  function parseInteractionResponse(data) {
    const outText = [];
    const calls = [];
    if (Array.isArray(data?.steps)) {
      for (const step of data.steps) {
        if (step.type === 'function_call') {
          calls.push({ id: step.id || ('fc_' + uid().slice(0, 8)), name: step.name, args: step.arguments || step.args || {} });
        } else if (Array.isArray(step.function_calls)) {
          for (const fc of step.function_calls) {
            calls.push({ id: fc.id || ('fc_' + uid().slice(0, 8)), name: fc.name, args: fc.arguments || fc.args || {} });
          }
        }
        if (Array.isArray(step.content)) {
          for (const c of step.content) {
            if (c.type === 'text' && c.text) outText.push(c.text);
            else if (c.type === 'function_call') calls.push({ id: c.id || ('fc_' + uid().slice(0, 8)), name: c.name, args: c.arguments || c.args || {} });
          }
        }
      }
    } else if (Array.isArray(data?.outputs)) {
      for (const o of data.outputs) {
        if (o.type === 'text' && o.text) outText.push(o.text);
        else if (o.type === 'function_call') calls.push({ id: o.id || ('fc_' + uid().slice(0, 8)), name: o.name, args: o.arguments || o.args || {} });
      }
    }
    const joined = outText.join('\n').trim();
    if (!calls.length && joined) {
      const { cleanText, textCalls } = extractTextAndActionCalls(joined);
      if (textCalls.length) {
        return { id: data?.id || '', text: cleanText, calls: textCalls, fromTextActions: true };
      }
    }
    return { id: data?.id || '', text: joined, calls, fromTextActions: false };
  }

  function shortModelLabel(model) {
    if (model === 'gemini-4-neon') return '⚡ Neon';
    if (model === 'gemini-4-hydrogen') return '🚀 Hydrogen';
    if (model === 'gemini-2.5-flash') return '✨ 2.5 Flash';
    return model;
  }

  function getModelChain(cfg) {
    if (cfg.model === 'gemini-4-hydrogen') {
      return ['gemini-4-hydrogen', 'gemini-4-neon'];
    }
    return ['gemini-4-neon', ...(cfg.autoFallbackHydrogen ? ['gemini-4-hydrogen'] : [])];
  }

  function extractErrMsg(text) {
    try { return String(JSON.parse(text)?.error?.message || text).slice(0, 260); } catch { return String(text || '').slice(0, 260); }
  }

  function recentContextInput(cs, userText) {
    const recent = (cs?.messages || [])
      .filter(m => m && !m.isError && m.id !== 'welcome' && typeof m.text === 'string')
      .slice(-4);
    if (!recent.length) return userText;
    const hist = recent.map(m => (m.role === 'user' ? 'User: ' : 'Assistant: ') + m.text.slice(0, 280)).join('\n');
    return `Recent context:\n${hist}\n\nCurrent request:\n${userText}`;
  }

  function convertToolsToGenerateContent(toolDefs) {
    return [{
      functionDeclarations: toolDefs.map(t => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters
      }))
    }];
  }

  function normalizeGenerateContentResponse(data) {
    const outText = [];
    const calls = [];
    const parts = data?.candidates?.[0]?.content?.parts || [];
    for (const p of parts) {
      if (typeof p.text === 'string' && p.text) outText.push(p.text);
      else if (p.functionCall) {
        calls.push({
          id: 'gc_' + uid().slice(0, 8),
          name: p.functionCall.name,
          args: p.functionCall.args || {}
        });
      }
    }
    const joined = outText.join('\n').trim();
    if (!calls.length && joined) {
      const { cleanText, textCalls } = extractTextAndActionCalls(joined);
      if (textCalls.length) {
        return { id: '', text: cleanText, calls: textCalls, fromTextActions: true };
      }
    }
    return { id: '', text: joined, calls, fromTextActions: false };
  }

  async function callGenerateContentFallback(key, sys, inputVal, toolDefs) {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
    const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': key };
    const textInput = typeof inputVal === 'string' ? inputVal : JSON.stringify(inputVal);
    const body = {
      systemInstruction: { parts: [{ text: sys }] },
      contents: [{ role: 'user', parts: [{ text: textInput }] }],
      tools: convertToolsToGenerateContent(toolDefs)
    };
    const res = await aiPostJson(url, headers, body);
    return res;
  }

  async function callInteractionsWithFailover({ basePayload, sys, cfg, keys, prevKey, prevModel, fallbackInputText, onStatus }) {
    const modelChain = getModelChain(cfg);
    let lastStatus = 0;
    let lastMsg = 'No available API keys.';
    const attemptedSlots = new Set();

    async function trySlot(model, key, keyIdx) {
      const sk = slotKey(model, key);
      attemptedSlots.add(sk);
      if (onStatus) onStatus(`${shortModelLabel(model)} · Key #${keyIdx + 1}...`);
      const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': key };
      const payload = { ...basePayload, model };
      if (payload.generation_config?.thinking_level === 'minimal' && model === 'gemini-4-hydrogen') {
        payload.generation_config = { ...payload.generation_config, thinking_level: 'low' };
      }
      if (payload.previous_interaction_id && (key !== prevKey || model !== prevModel)) {
        delete payload.previous_interaction_id;
        if (typeof payload.input === 'string' && fallbackInputText) payload.input = fallbackInputText;
      }

      let res = await aiPostJson(INTERACTIONS_URL, headers, payload);

      // Strip unsupported generation_config.thinking_level and retry same slot
      if (res.status === 400 && payload.generation_config && /thinking[_ ]level|generation_config/i.test(res.text)) {
        const stripped = { ...payload };
        delete stripped.generation_config;
        res = await aiPostJson(INTERACTIONS_URL, headers, stripped);
      }

      // If previous_interaction_id expired/rejected, retry cleanly without it
      if ((res.status === 400 || res.status === 404) && payload.previous_interaction_id && /previous_interaction_id|interaction/i.test(res.text)) {
        const stripped = { ...payload };
        delete stripped.previous_interaction_id;
        if (typeof stripped.input === 'string' && fallbackInputText) stripped.input = fallbackInputText;
        res = await aiPostJson(INTERACTIONS_URL, headers, stripped);
      }

      if (res.status >= 200 && res.status < 300) {
        clearCooldown(model, key);
        return { ok: true, data: JSON.parse(res.text), usedModel: model, usedKey: key, usedKeyIndex: keyIdx + 1, transport: 'interactions' };
      }

      lastStatus = res.status;
      lastMsg = extractErrMsg(res.text);
      if (res.status === 429) {
        if (/\blimit:\s*0\b|0 input tokens per minute on Free Tier/i.test(res.text)) {
          markZeroTier(model, key);
        } else {
          const isDaily = /daily|exhausted|quota/i.test(res.text);
          markCooldown(model, key, isDaily ? 300000 : 90000, false);
        }
      } else if (res.status === 401 || res.status === 403) {
        markCooldown(model, key, 600000, false);
      } else if (res.status === 503 || res.status === 500 || res.status === 502 || res.status === 504) {
        markCooldown(model, key, 12000, true);
        await sleep(500);
      } else if (res.status === 0) {
        // Full timeout / dropped connection: do not retry in Pass 2 so dead connections move on promptly
        await sleep(300);
      }
      return { ok: false, status: res.status, message: lastMsg };
    }

    // Pass 1: Strict model-by-model order across all NON-cooled-down keys (Neon K1->K2->K3, then Hydrogen K1->K2->K3, then 2.5 Flash)
    for (const model of modelChain) {
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (isCooledDown(model, key)) continue;
        const r = await trySlot(model, key, i);
        if (r.ok) return r;
      }
    }

    // Pass 2: If transient 503/network spikes cooled slots down, wait briefly and retry non-hard-cooled slots once
    const hasTransientToRetry = modelChain.some(model => keys.some(k => !isHardCooledDown(model, k) && slotTransientCooldowns.has(slotKey(model, k))));
    if (hasTransientToRetry) {
      await sleep(1000);
      for (const model of modelChain) {
        for (let i = 0; i < keys.length; i++) {
          const key = keys[i];
          if (isHardCooledDown(model, key) || !slotTransientCooldowns.has(slotKey(model, key))) continue;
          const r = await trySlot(model, key, i);
          if (r.ok) return r;
        }
      }
    }

    // Final Tier: Standard generateContent endpoint fallback (gemini-2.5-flash) across Key 1 -> Key 2 -> Key 3
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (isHardCooledDown('gc-gemini-2.5-flash', key)) continue;
      if (onStatus) onStatus(`✨ 2.5 Flash (Backup) · Key #${i + 1}...`);
      const gcInput = basePayload.previous_interaction_id && fallbackInputText ? fallbackInputText : basePayload.input;
      const res = await callGenerateContentFallback(key, sys, gcInput, TOOL_DEFS);
      if (res.status >= 200 && res.status < 300) {
        clearCooldown('gc-gemini-2.5-flash', key);
        return { ok: true, data: JSON.parse(res.text), usedModel: 'gemini-2.5-flash', usedKey: key, usedKeyIndex: i + 1, transport: 'generateContent' };
      }
      lastStatus = res.status;
      lastMsg = extractErrMsg(res.text);
      if (res.status === 429) markCooldown('gc-gemini-2.5-flash', key, 90000, false);
      else if (res.status === 401 || res.status === 403) markCooldown('gc-gemini-2.5-flash', key, 600000, false);
      else if (res.status === 503 || res.status === 500 || res.status === 0) await sleep(500);
    }

    const err = new Error(`HTTP ${lastStatus}: ${lastMsg}`);
    err.httpStatus = lastStatus;
    throw err;
  }

  function startBusyTicker() {
    aiBusyStartMs = Date.now();
    clearInterval(aiBusyTimer);
    aiBusyTimer = setInterval(() => {
      const el = document.getElementById('ai-typing-sec');
      if (el) el.textContent = Math.max(1, Math.floor((Date.now() - aiBusyStartMs) / 1000)) + 's';
    }, 500);
  }
  function setBusyStatus(txt) {
    aiBusyStatus = txt;
    const el = document.getElementById('ai-typing-status');
    if (el) el.textContent = txt ? (' · ' + txt) : '';
  }
  function stopBusyTicker() {
    clearInterval(aiBusyTimer);
    aiBusyTimer = null;
    aiBusyStatus = '';
  }

  async function runAiTurn(userText) {
    if (!session || aiBusy) return;
    const cfg = getAiCfg();
    const keyPool = getApiKeyPool(cfg);
    const cs = chatFor(session.id);

    if (!keyPool.length) {
      openAiSettingsModal();
      toast('මුලින්ම Gemini API Key එක paste කරන්න.');
      return;
    }

    cs.messages.push({ id: uid(), role: 'user', text: userText });
    aiBusy = true;
    aiBusyStatus = `${shortModelLabel(cfg.model)} · Key #1...`;
    startBusyTicker();
    renderAiIfOpen();

    const stagedCalls = [];
    const stagedLines = [];
    let finalText = '';
    let usedModel = cfg.model;
    let usedKey = '';
    let usedKeyIndex = 1;
    let usedTransport = 'interactions';
    let completedPrevId = cs.prevInteractionId;
    let completedPrevKey = cs.prevInteractionKey;
    let completedPrevModel = cs.prevInteractionModel;
    let brokeWithPendingTool = false;

    try {
      let prevId = cs.prevInteractionId;
      let prevKey = cs.prevInteractionKey;
      let prevModel = cs.prevInteractionModel;
      let nextInput = userText;
      const fallbackInputText = recentContextInput(cs, userText);
      const sys = buildSystemInstruction();

      for (let hop = 0; hop < 4; hop++) {
        const body = {
          model: usedModel,
          system_instruction: sys,
          input: nextInput
        };
        if (prevId) body.previous_interaction_id = prevId;
        if (cfg.thinkingLevel) body.generation_config = { thinking_level: cfg.thinkingLevel };

        const resp = await callInteractionsWithFailover({
          basePayload: body,
          sys,
          cfg,
          keys: keyPool,
          prevKey,
          prevModel,
          fallbackInputText: hop === 0 ? fallbackInputText : (typeof nextInput === 'string' ? nextInput : JSON.stringify(nextInput)),
          onStatus: setBusyStatus
        });
        usedModel = resp.usedModel;
        usedKey = resp.usedKey;
        usedKeyIndex = resp.usedKeyIndex;
        usedTransport = resp.transport;

        const parsed = usedTransport === 'generateContent'
          ? normalizeGenerateContentResponse(resp.data)
          : parseInteractionResponse(resp.data);
        if (parsed.text) finalText = parsed.text;

        if (!parsed.calls.length) {
          if (usedTransport === 'interactions' && parsed.id) {
            completedPrevId = parsed.id;
            completedPrevKey = usedKey;
            completedPrevModel = usedModel;
          } else {
            completedPrevId = '';
            completedPrevKey = '';
            completedPrevModel = '';
          }
          break;
        }

        const hasReadCalls = parsed.calls.some(c => READ_TOOLS.has(c.name));
        const funcResults = [];
        for (const call of parsed.calls) {
          if (READ_TOOLS.has(call.name)) {
            const out = execReadTool(call.name, call.args);
            funcResults.push({
              type: 'function_result',
              name: call.name,
              call_id: call.id,
              result: [{ type: 'text', text: JSON.stringify(out) }]
            });
          } else if (call.name === 'navigate_to_section') {
            handleNavigate(call.args?.target);
            funcResults.push({
              type: 'function_result',
              name: call.name,
              call_id: call.id,
              result: [{ type: 'text', text: JSON.stringify({ ok: true }) }]
            });
          } else if (MUTATION_TOOLS.has(call.name)) {
            const desc = describeMutation(call.name, call.args);
            stagedCalls.push({ name: call.name, args: call.args });
            stagedLines.push(...desc);
            funcResults.push({
              type: 'function_result',
              name: call.name,
              call_id: call.id,
              result: [{ type: 'text', text: JSON.stringify({ ok: true, staged: true }) }]
            });
          } else {
            funcResults.push({
              type: 'function_result',
              name: call.name,
              call_id: call.id,
              result: [{ type: 'text', text: JSON.stringify({ error: 'Unknown tool' }) }]
            });
          }
        }

        // Fast single-hop exit: if only mutations/navigation were called, show Confirm Card immediately!
        if (!hasReadCalls) {
          if (parsed.fromTextActions && usedTransport === 'interactions' && parsed.id) {
            completedPrevId = parsed.id;
            completedPrevKey = usedKey;
            completedPrevModel = usedModel;
          } else {
            brokeWithPendingTool = true;
          }
          break;
        }
        if (parsed.fromTextActions && usedTransport === 'interactions') {
          prevId = parsed.id || '';
          prevKey = usedKey;
          prevModel = usedModel;
          nextInput = 'Tool results:\n' + JSON.stringify(funcResults.map(f => ({ name: f.name, result: JSON.parse(f.result[0].text) }))) + '\nදැන් මේ දත්ත අනුව සිංහලෙන් කෙටි පිළිතුරක් දෙන්න (ආයෙත් read tool call කරන්න එපා).';
        } else if (usedTransport === 'interactions' && parsed.id) {
          prevId = parsed.id;
          prevKey = usedKey;
          prevModel = usedModel;
          nextInput = funcResults;
        } else {
          prevId = '';
          prevKey = '';
          prevModel = '';
          nextInput = `User request: ${userText}\nTool results: ${JSON.stringify(funcResults)}`;
        }
      }

      // Never save an interaction ID that still has an unanswered function_call
      cs.prevInteractionId = brokeWithPendingTool ? '' : completedPrevId;
      cs.prevInteractionKey = brokeWithPendingTool ? '' : completedPrevKey;
      cs.prevInteractionModel = brokeWithPendingTool ? '' : completedPrevModel;
      let proposal = null;
      if (stagedCalls.length) {
        proposal = {
          id: 'prop_' + uid().slice(0, 10),
          calls: stagedCalls,
          lines: stagedLines,
          status: 'pending',
          undoSnapshot: null
        };
        if (!cfg.confirmBeforeChange) {
          applyProposal(proposal);
        }
      }

      const elapsed = Math.max(1, Math.round((Date.now() - aiBusyStartMs) / 1000));
      const modelTag = `${shortModelLabel(usedModel)} · Key #${usedKeyIndex} · ${cfg.thinkingLevel || 'low'} · ${elapsed}s`;
      cs.messages.push({
        id: uid(),
        role: 'model',
        text: finalText || (proposal ? (cfg.confirmBeforeChange ? 'වෙනස්කම සූදානම්! පහළ **Confirm** ඔබලා Firebase & Alarms update කරන්න.' : '✅ වෙනස්කම ස්වයංක්‍රීයව apply කළා!') : 'සම්පූර්ණයි!'),
        meta: modelTag,
        proposal
      });
    } catch (err) {
      const code = Number(err?.httpStatus) || 0;
      let friendly = '⚠️ AI සම්බන්ධතාවයේ ගැටලුවක්: ' + (err.message || err);
      if (code === 503 || code === 500 || code === 502 || code === 504) {
        friendly = '⏳ Google Gemini servers දැනට ඉතා කාර්යබහුලයි (High Demand · HTTP ' + code + '). API Keys 3ම සහ Backup models try කළා.\n\nතත්පර කිහිපයකින් පහළ **Retry** ඔබන්න!';
      } else if (code === 429) {
        friendly = '🚦 දැනට තියෙන API Keys ' + keyPool.length + 'ම තාවකාලික Rate Limit (429) එකට ළඟා වෙලා.\n\nවිනාඩියකින් පහළ **Retry** ඔබන්න!';
      } else if (code === 401 || code === 403) {
        friendly = '🔑 API Key අනුමැතියේ ගැටලුවක් (HTTP ' + code + '). ⚙️ **AI Settings** වල API Keys පරීක්ෂා කරන්න.';
      } else if (code === 0) {
        friendly = '📶 Internet සම්බන්ධතාවය පරීක්ෂා කරලා පහළ **Retry** ඔබන්න.';
      }
      cs.messages.push({
        id: uid(),
        role: 'model',
        isError: true,
        retryPrompt: userText,
        text: friendly
      });
    } finally {
      aiBusy = false;
      stopBusyTicker();
      renderAiIfOpen();
    }
  }

  function applyProposal(proposal) {
    if (!proposal || proposal.status === 'applied') return;
    proposal.undoSnapshot = clone(db);
    proposal.calls.forEach(c => applyMutation(c.name, c.args));
    proposal.status = 'applied';
    save();
    if (typeof syncProfile === 'function' && session) syncProfile(session);
    if (typeof window.syncAndroidAlarms === 'function') window.syncAndroidAlarms(true);
    toast('✅ Firebase & Alarms update කළා!');
    renderAiIfOpen();
  }

  function undoProposal(proposal) {
    if (!proposal || !proposal.undoSnapshot) return;
    db = clone(proposal.undoSnapshot);
    proposal.status = 'undone';
    save();
    if (typeof syncProfile === 'function' && session) syncProfile(session);
    if (typeof window.syncAndroidAlarms === 'function') window.syncAndroidAlarms(true);
    toast('↩️ කලින් තත්ත්වයට Undo කළා.');
    renderAiIfOpen();
  }

  function handleNavigate(target) {
    if (target === 'revision') { activeTool = 'revise'; location.hash = 'tools'; return; }
    if (target === 'mistakes') { activeTool = 'mistakes'; location.hash = 'tools'; return; }
    if (target === 'cards') { activeTool = 'cards'; location.hash = 'tools'; return; }
    if (target === 'sched') { activeTool = 'sched'; location.hash = 'tools'; return; }
    if (Object.hasOwn(nav, target)) location.hash = target;
  }

  /* ==================== UI RENDERING ==================== */
  function fmtMd(text) {
    return esc(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>');
  }

  function renderProposalCard(p) {
    const items = p.lines.map(l => '<li>' + esc(l) + '</li>').join('');
    if (p.status === 'pending') {
      return '<div class="ai-prop pending"><div class="ai-prop-head">🛡️ Firebase &amp; Alarms වෙනස් කිරීමට ඔයාගේ අනුමැතිය ඕනේ</div>' +
        '<ul>' + items + '</ul>' +
        '<div class="row">' +
          '<button type="button" class="primary grow" data-ai-act="confirm-' + p.id + '">✅ අනුමත කර Firebase &amp; Alarms Update කරන්න</button>' +
          '<button type="button" class="border" data-ai-act="cancel-' + p.id + '">❌ අවලංගු කරන්න</button>' +
        '</div></div>';
    }
    if (p.status === 'applied') {
      return '<div class="ai-prop applied"><div class="ai-prop-head">✅ Firebase &amp; Alarms Update කළා!</div>' +
        '<ul>' + items + '</ul>' +
        '<button type="button" class="border" data-ai-act="undo-' + p.id + '">↩️ Undo (ආපසු හරවන්න)</button></div>';
    }
    if (p.status === 'undone') {
      return '<div class="ai-prop cancelled"><div class="ai-prop-head">↩️ Undo කළා (කලින් තත්ත්වයට ගත්තා)</div></div>';
    }
    return '<div class="ai-prop cancelled"><div class="ai-prop-head">❌ අවලංගු කළා (කිසිම වෙනසක් කළේ නැත)</div></div>';
  }

  window.renderAiPage = function () {
    const cfg = getAiCfg();
    const cs = chatFor(session.id);
    const keyPool = getApiKeyPool(cfg);
    const hasKey = keyPool.length > 0;
    const allNeonZero = cfg.model === 'gemini-4-neon' && hasKey && keyPool.every(k => isZeroTier('gemini-4-neon', k));
    const modelLabel = allNeonZero ? '🚀 Hydrogen · Free Tier' : shortModelLabel(cfg.model);
    const speedLabel = cfg.thinkingLevel === 'minimal' ? 'Ultra Fast' : cfg.thinkingLevel === 'low' ? 'Fast' : cfg.thinkingLevel === 'medium' ? 'Balanced' : 'Deep';

    const setupBanner = hasKey ? '' :
      '<div class="ai-setup-banner"><div><strong>🔑 Gemini API Key එක තවම ඇතුළත් කරලා නැහැ</strong><div class="sm">ඔයාගේ key එක මේ උපාංගයේ (localStorage) විතරක් ආරක්ෂිතව සුරැකේ — Firebase හෝ GitHub එකට යවන්නේ නැහැ.</div></div>' +
      '<button type="button" class="primary" data-ai-act="settings">⚙️ API Key එක දාන්න</button></div>';

    const msgsHtml = cs.messages.map(m =>
      '<div class="ai-msg ' + (m.role === 'user' ? 'user' : 'model') + (m.isError ? ' err' : '') + '">' +
        '<div class="ai-bubble">' + fmtMd(m.text) +
          (m.retryPrompt ? '<div><button type="button" class="tinted topgap" data-ai-retry="' + esc(m.retryPrompt) + '">🔄 නැවත උත්සාහ කරන්න (Retry)</button></div>' : '') +
          (m.meta ? '<div class="ai-meta">' + esc(m.meta) + '</div>' : '') +
        '</div>' +
        (m.proposal ? renderProposalCard(m.proposal) : '') +
      '</div>'
    ).join('') + (aiBusy ? '<div class="ai-msg model"><div class="ai-bubble typing">✨ පිළිතුර හදමින්... <span id="ai-typing-sec">' + Math.max(1, Math.floor((Date.now() - aiBusyStartMs) / 1000)) + 's</span><span id="ai-typing-status">' + (aiBusyStatus ? (' · ' + esc(aiBusyStatus)) : '') + '</span></div></div>' : '');

    const quickPrompts = [
      '🤒 අද දවස මිස් වුණා — මේ සතියේ ඉතුරු දවස් වලට බෙදලා දාන්න',
      '⏰ හෙට උදේ Gym & Alarm වෙලාව බලලා වෙනස් කරන්න',
      '🔔 අද රෑ 9:00ට Error Log බලන්න Reminder එකක් දාන්න',
      '📊 මගේ දැනට තියෙන ප්‍රගතිය බලලා අද කරන්න ඕන වැදගත්ම වැඩ 3 කියන්න',
      '📐 මේ සතියේ Combined Maths අමාරු පාඩම පැහැදිලි කරන්න'
    ];

    return '<div class="stack ai-shell">' +
      '<section class="card ai-top">' +
        '<div class="titlerow">' +
          '<div class="row"><button type="button" class="pill" data-ai-act="speed" title="1-tap වේගය මාරු කරන්න">' + modelLabel + ' · ' + speedLabel + ' ⇄</button>' +
          '<span class="pill ' + (cfg.confirmBeforeChange ? 'ok-pill' : '') + '">' + (cfg.confirmBeforeChange ? '🛡️ Confirm First (A)' : '⚡ Auto Apply + Undo (B)') + '</span></div>' +
          '<div class="row">' +
            '<button type="button" class="border" data-ai-act="kb">📚 Knowledge</button>' +
            '<button type="button" class="tinted" data-ai-act="settings">⚙️ AI Settings</button>' +
            '<button type="button" class="border" data-ai-act="clear">🗑️ අලුත් Chat</button>' +
          '</div>' +
        '</div>' +
        setupBanner +
        '<div class="ai-chips">' + quickPrompts.map(q => '<button type="button" class="ai-chip" data-ai-prompt="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div>' +
      '</section>' +
      '<section class="card ai-chat-card">' +
        '<div class="ai-messages" id="ai-messages">' + msgsHtml + '</div>' +
        '<form id="ai-form" class="ai-composer">' +
          '<textarea id="ai-input" rows="2" placeholder="සිංහලෙන් හෝ Singlish වලින් කියන්න... (උදා: අද මිස් වුණු Maths හෙට උදේට දාන්න)" ' + (aiBusy ? 'disabled' : '') + '></textarea>' +
          '<button type="submit" class="primary ai-send" ' + (aiBusy ? 'disabled' : '') + '>' + (aiBusy ? '⏳' : 'යවන්න ➤') + '</button>' +
        '</form>' +
      '</section>' +
    '</div>';
  };

  function renderAiIfOpen() {
    if (route !== 'ai' || !session) return;
    page.innerHTML = renderAiPage();
    const box = document.getElementById('ai-messages');
    if (box) box.scrollTop = box.scrollHeight;
  }

  window.syncAiFab = function () {
    let fab = document.getElementById('ai-fab');
    if (!session || route === 'ai') {
      if (fab) fab.hidden = true;
      return;
    }
    if (!fab) {
      fab = document.createElement('button');
      fab.id = 'ai-fab';
      fab.type = 'button';
      fab.className = 'ai-fab';
      fab.innerHTML = '✨ <span>AI</span>';
      fab.setAttribute('aria-label', 'Open StudyBloom AI Agent');
      fab.onclick = () => { location.hash = 'ai'; };
      document.body.appendChild(fab);
    }
    fab.hidden = false;
  };

  function openAiSettingsModal() {
    const cfg = getAiCfg();
    const builtInCount = getBuiltInKeys().length;
    const poolCount = getApiKeyPool(cfg).length;
    form('⚙️ StudyBloom AI Settings',
      '<p class="tip">' + (builtInCount ? 'Built-in Gemini API keys ' + builtInCount + 'ක් (GitHub Secret / Android BuildConfig) සක්‍රියයි. පිළිවෙළ: Key #1 → Key #2 → Key #3 (Neon මුලින්ම, ඔක්කොම ඉවර වුණාම Hydrogen, ඊට පස්සේ 2.5 Flash backup).' : 'Comma හෝ අලුත් පේළියකින් API Keys කිහිපයක් දාන්න පුළුවන් — මේ device localStorage එකේ විතරක් සුරැකේ.') + '</p>' +
      '<label class="field">Gemini API Keys (Key #1 → #2 → #3 · මුළු: ' + poolCount + 'ක්)<textarea name="apiKey" rows="3" placeholder="AQ.key1,AQ.key2,AQ.key3">' + esc(parseApiKeys(cfg.apiKey).join('\n')) + '</textarea></label>' +
      '<label class="field">ප්‍රධාන Model එක<select name="model">' +
        opts(cfg.model, [
          ['gemini-4-neon', '⚡ Gemini 4 Neon (Smartest Agent)'],
          ['gemini-4-hydrogen', '🚀 Gemini 4 Hydrogen (Fastest Replies)']
        ]) +
      '</select></label>' +
      '<label class="field">Reply වේගය (Thinking Level)<select name="thinkingLevel">' +
        opts(cfg.thinkingLevel || 'low', [
          ['minimal', '🚀 Minimal (Neon පමණයි — Hydrogen auto Low වේ)'],
          ['low', '⚡ Fast (Default — වේගවත් & නිවැරදි)'],
          ['medium', 'Balanced (මධ්‍යම)'],
          ['high', 'Deep (අමාරු Maths ගණන් වලට)']
        ]) +
      '</select></label>' +
      tick('confirmBeforeChange', '🛡️ (A) කාලසටහන / Alarm වෙනස් කරද්දී මගෙන් Confirm අහන්න', cfg.confirmBeforeChange) +
      tick('autoFallbackHydrogen', 'Keys ඔක්කොගෙම Neon ඉවර වුණාම Hydrogen → 2.5 Flash වලට auto මාරු වෙන්න', cfg.autoFallbackHydrogen),
      v => {
        clearAllCooldowns();
        const entered = parseApiKeys(v.apiKey || '');
        const merged = [...new Set([...entered, ...getBuiltInKeys()])];
        saveAiCfg({
          apiKey: merged.join(','),
          model: v.model || 'gemini-4-neon',
          thinkingLevel: v.thinkingLevel || 'low',
          confirmBeforeChange: !!v.confirmBeforeChange,
          autoFallbackHydrogen: !!v.autoFallbackHydrogen
        });
        setTimeout(renderAiIfOpen, 50);
      }
    );
  }

  function openAiKbModal() {
    const kb = getAiKb();
    form('📚 AI Personal Knowledge Base',
      '<p class="sub">මෙතනට ඔයාගේ අමතර short notes, ගුරුතුමා කියපු විශේෂ උපදෙස්, හෝ පන්ති වේලාවල් paste කරන්න. AI Agent ඒ දැනුමත් පාවිච්චි කරනවා.</p>' +
      '<label class="field">Notes / Extra Rules<textarea name="kb" rows="9" maxlength="60000" placeholder="උදා: Physics Paper class බ්‍රහස්පතින්දා උදේ 8ට...">' + esc(kb) + '</textarea></label>',
      v => { saveAiKb(v.kb); }
    );
  }

  /* ==================== EVENTS ==================== */
  document.addEventListener('submit', e => {
    if (e.target.id !== 'ai-form') return;
    e.preventDefault();
    const inp = document.getElementById('ai-input');
    const txt = (inp?.value || '').trim();
    if (!txt) return;
    inp.value = '';
    runAiTurn(txt);
  });

  document.addEventListener('click', e => {
    if (!session) return;
    const chip = e.target.closest('[data-ai-prompt]');
    if (chip) {
      const inp = document.getElementById('ai-input');
      if (inp) { inp.value = chip.dataset.aiPrompt; inp.focus(); }
      return;
    }
    const retryBtn = e.target.closest('[data-ai-retry]');
    if (retryBtn) {
      const prompt = retryBtn.dataset.aiRetry || '';
      if (prompt) runAiTurn(prompt);
      return;
    }
    const actBtn = e.target.closest('[data-ai-act]');
    if (!actBtn) return;
    const act = actBtn.dataset.aiAct;
    if (act === 'settings') return openAiSettingsModal();
    if (act === 'speed') {
      const cfg = getAiCfg();
      clearAllCooldowns();
      if (cfg.model === 'gemini-4-neon' && cfg.thinkingLevel === 'low') {
        saveAiCfg({ ...cfg, model: 'gemini-4-hydrogen', thinkingLevel: 'low' });
        toast('🚀 Direct Hydrogen Mode (Gemini 4 Hydrogen · low)');
      } else {
        saveAiCfg({ ...cfg, model: 'gemini-4-neon', thinkingLevel: 'low' });
        toast('⚡ Fast Mode (Gemini 4 Neon · low)');
      }
      return renderAiIfOpen();
    }
    if (act === 'kb') return openAiKbModal();
    if (act === 'clear') {
      if (confirm('Chat history එක clear කරන්නද? (Firebase දත්ත වලට හානියක් නෑ)')) {
        chatSessions.delete(session.id);
        renderAiIfOpen();
      }
      return;
    }
    const cs = chatFor(session.id);
    const findProp = pid => cs.messages.find(m => m.proposal && m.proposal.id === pid)?.proposal;
    if (act.startsWith('confirm-')) {
      const p = findProp(act.slice(8));
      if (p) applyProposal(p);
    } else if (act.startsWith('cancel-')) {
      const p = findProp(act.slice(7));
      if (p) { p.status = 'cancelled'; renderAiIfOpen(); }
    } else if (act.startsWith('undo-')) {
      const p = findProp(act.slice(5));
      if (p) undoProposal(p);
    }
  });
})();
